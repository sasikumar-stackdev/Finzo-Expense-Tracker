import { inject, Injectable } from '@angular/core';
import {
  cleanMerchantName,
  computeDedupeHash,
  matchAccountForText,
  matchCategoryForText,
  matchMerchantRule,
  parseMajorToMinor,
  TransactionType
} from '@fynvo/shared';
import Papa from 'papaparse';
import * as XLSX from 'xlsx';
import { FinanceStore } from './finance.store';

export interface ParsedCsvRow {
  include: boolean;
  isDuplicate: boolean;
  type: TransactionType;
  amountMinor: number;
  accountId: string;
  categoryId: string | null;
  note: string;
  rawNote: string;
  matchedRuleId?: string | null;
  occurredAt: string;
}

export interface LoadedStatementWorkbook {
  fileName: string;
  sheetNames: string[];
  parseSheet: (sheetName?: string, overrideAccountId?: string) => ParsedCsvRow[];
}

const MONTH_MAP: Record<string, number> = {
  jan: 0, january: 0,
  feb: 1, february: 1,
  mar: 2, march: 2,
  apr: 3, april: 3,
  may: 4,
  jun: 5, june: 5,
  jul: 6, july: 6,
  aug: 7, august: 7,
  sep: 8, sept: 8, september: 8,
  oct: 9, october: 9,
  nov: 10, november: 10,
  dec: 11, december: 11
};

@Injectable({ providedIn: 'root' })
export class ImportService {
  private readonly store = inject(FinanceStore);

  async loadStatementFile(file: File): Promise<LoadedStatementWorkbook> {
    const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
    const isTextCsv = ext === 'csv' || ext === 'tsv' || ext === 'txt';

    if (isTextCsv) {
      const text = await file.text();
      // Some Indian banks export HTML tables inside .xls/.txt; detect HTML fallback via XLSX
      if (/<table[\s>]/i.test(text)) {
        const wb = XLSX.read(text, { type: 'string', cellDates: false });
        return this.wrapWorkbook(file.name, wb);
      }
      const parsed = Papa.parse<unknown[]>(text, {
        header: false,
        skipEmptyLines: true
      });
      return {
        fileName: file.name,
        sheetNames: ['Statement'],
        parseSheet: (_sheetName, overrideAccountId) =>
          this.parseMatrixRows(parsed.data, overrideAccountId)
      };
    }

    const buffer = await file.arrayBuffer();
    const workbook = XLSX.read(buffer, { type: 'array', cellDates: false });
    return this.wrapWorkbook(file.name, workbook);
  }

  parseCsvText(csvText: string, fallbackAccountId?: string): ParsedCsvRow[] {
    const parsed = Papa.parse<unknown[]>(csvText, {
      header: false,
      skipEmptyLines: true
    });
    return this.parseMatrixRows(parsed.data, fallbackAccountId);
  }

  parseMatrixRows(matrix: readonly (readonly unknown[])[], fallbackAccountId?: string): ParsedCsvRow[] {
    if (!matrix || matrix.length === 0) return [];

    const headerIdx = findHeaderRowIndex(matrix);
    const headerRow = matrix[headerIdx] ?? [];
    const headers = headerRow.map((cell) => normalizeHeader(cell));

    // Collect bank/account hints from banner rows above the statement table header
    const preambleText = matrix
      .slice(0, headerIdx)
      .flat()
      .map((v) => String(v ?? '').trim())
      .filter(Boolean)
      .join(' ');

    const accounts = this.store.activeAccounts();
    const categories = this.store.activeCategories();
    const decimals = this.store.settings().decimalPlaces;
    const defaultAccId =
      fallbackAccountId ||
      matchAccountForText(preambleText, accounts, this.store.settings().defaultCaptureAccountId)?.id ||
      accounts[0]?.id ||
      '';

    const col = {
      date: findColIndex(headers, ['date', 'txn date', 'transaction date', 'value date', 'value dt', 'tran date', 'posting date', 'time']),
      type: findColIndex(headers, ['type', 'dr/cr', 'cr/dr', 'direction', 'txn type', 'transaction type']),
      debit: findColIndex(headers, ['withdrawal', 'withdrawal amt', 'debit', 'debit amt', 'debit amount', 'dr']),
      credit: findColIndex(headers, ['deposit', 'deposit amt', 'credit', 'credit amt', 'credit amount', 'cr']),
      amount: findColIndex(headers, ['amount', 'txn amount', 'transaction amount', 'value']),
      category: findColIndex(headers, ['category']),
      account: findColIndex(headers, ['account', 'account name', 'bank']),
      note: findColIndex(headers, ['narration', 'particulars', 'description', 'transaction remarks', 'remarks', 'details', 'notes', 'note'])
    };

    const existingHashes = new Set(
      this.store.activeTransactions().map((t) => computeDedupeHash(t.type, t.amountMinor, t.note, t.occurredAt))
    );

    const rows: ParsedCsvRow[] = [];

    for (let r = headerIdx + 1; r < matrix.length; r++) {
      const rawRow = matrix[r];
      if (!rawRow || rawRow.every((c) => String(c ?? '').trim() === '')) continue;

      const cellAt = (idx: number): unknown => (idx >= 0 && idx < rawRow.length ? rawRow[idx] : '');
      const strAt = (idx: number): string => String(cellAt(idx) ?? '').trim();

      const dateCell = cellAt(col.date);
      const dateStr = String(dateCell ?? '').trim();
      const noteRaw = strAt(col.note);
      const categoryRaw = strAt(col.category);
      const accountRaw = strAt(col.account);
      const typeRaw = strAt(col.type);

      // Skip repeated headers or bank summary/footer rows
      const rowJoinedLower = `${dateStr} ${noteRaw}`.toLowerCase();
      if (
        rowJoinedLower.includes('opening balance') ||
        rowJoinedLower.includes('closing balance') ||
        rowJoinedLower.includes('statement summary') ||
        rowJoinedLower.includes('end of statement') ||
        (dateStr && normalizeHeader(dateCell) === 'date')
      ) {
        continue;
      }

      const debitVal = parseSignedAmount(strAt(col.debit));
      const creditVal = parseSignedAmount(strAt(col.credit));

      let type: TransactionType = 'expense';
      let amountMajor = 0;

      if (debitVal.magnitude > 0 || creditVal.magnitude > 0) {
        if (creditVal.magnitude > 0 && debitVal.magnitude === 0) {
          type = 'income';
          amountMajor = creditVal.magnitude;
        } else if (debitVal.magnitude > 0 && creditVal.magnitude === 0) {
          type = 'expense';
          amountMajor = debitVal.magnitude;
        } else if (creditVal.magnitude >= debitVal.magnitude) {
          type = 'income';
          amountMajor = creditVal.magnitude;
        } else {
          type = 'expense';
          amountMajor = debitVal.magnitude;
        }
      } else {
        const amtRaw = strAt(col.amount);
        const amtParsed = parseSignedAmount(amtRaw);
        if (amtParsed.magnitude === 0) continue;

        const lowerType = `${typeRaw} ${amtParsed.tag}`.toLowerCase();
        if (
          lowerType.includes('income') ||
          lowerType.includes('(+)') ||
          lowerType === 'cr' ||
          lowerType.includes('credit') ||
          lowerType.includes('deposit')
        ) {
          type = 'income';
        } else if (lowerType.includes('transfer')) {
          type = 'transfer';
        } else if (
          lowerType.includes('expense') ||
          lowerType.includes('(-)') ||
          lowerType === 'dr' ||
          lowerType.includes('debit') ||
          lowerType.includes('withdrawal')
        ) {
          type = 'expense';
        } else if (amtParsed.explicitSign === '+') {
          type = 'income';
        } else if (amtParsed.explicitSign === '-') {
          type = 'expense';
        } else {
          type = 'expense';
        }
        amountMajor = amtParsed.magnitude;
      }

      const amountMinor = parseMajorToMinor(amountMajor.toFixed(decimals), decimals);
      if (amountMinor <= 0) continue;

      const occurredAt = parseCellDate(dateCell);
      const rawNoteText = (noteRaw || categoryRaw || 'Imported record').trim();
      const searchText = `${categoryRaw} ${noteRaw}`.trim();
      const matchedRule = matchMerchantRule(searchText, this.store.activeMerchantRules());

      const ruleAcc = matchedRule?.accountId
        ? accounts.find((a) => a.id === matchedRule.accountId)
        : undefined;
      const matchedAcc = fallbackAccountId
        ? accounts.find((a) => a.id === fallbackAccountId)
        : ruleAcc ?? matchAccountForText(accountRaw || `${searchText} ${preambleText}`, accounts, defaultAccId);

      const ruleCat =
        matchedRule?.categoryId && type !== 'transfer'
          ? categories.find((c) => c.id === matchedRule.categoryId && c.type === type)
          : undefined;
      const cleanedPayee = matchedRule?.cleanName || cleanMerchantName(noteRaw || '');
      const matchedCat =
        type === 'transfer'
          ? null
          : ruleCat ?? matchCategoryForText(`${cleanedPayee} ${searchText}`, type, categories);

      const note = cleanedPayee || rawNoteText;
      const hash = computeDedupeHash(type, amountMinor, note, occurredAt);
      const isDuplicate = existingHashes.has(hash);

      rows.push({
        include: !isDuplicate,
        isDuplicate,
        type,
        amountMinor,
        accountId: matchedAcc?.id ?? defaultAccId,
        categoryId: matchedCat?.id ?? null,
        note,
        rawNote: rawNoteText,
        matchedRuleId: matchedRule?.id ?? null,
        occurredAt
      });
    }

    return rows;
  }

  async commitRows(rows: readonly ParsedCsvRow[]): Promise<{ imported: number; skippedDuplicates: number }> {
    const selected = rows.filter((r) => r.include && r.accountId);
    const result = await this.store.importBatchTransactions(
      selected.map((r) => ({
        type: r.type,
        amountMinor: r.amountMinor,
        accountId: r.accountId,
        toAccountId: null,
        categoryId: r.categoryId,
        note: r.note,
        occurredAt: r.occurredAt
      }))
    );

    // Apply auto-split rules / hit counts on newly imported transactions when rules matched
    const rulesById = new Map(this.store.activeMerchantRules().map((r) => [r.id, r]));
    const activeTxs = this.store.activeTransactions();
    for (const row of selected) {
      if (!row.matchedRuleId) continue;
      const rule = rulesById.get(row.matchedRuleId);
      if (!rule) continue;
      const matchedTx = activeTxs.find(
        (t) =>
          t.amountMinor === row.amountMinor &&
          t.occurredAt === row.occurredAt &&
          t.note === row.note.trim()
      );
      if (matchedTx) {
        await this.store.recordRuleMatchAndAutoSplit(matchedTx, rule);
      }
    }

    return result;
  }

  private wrapWorkbook(fileName: string, workbook: XLSX.WorkBook): LoadedStatementWorkbook {
    const sheetNames = workbook.SheetNames.length > 0 ? workbook.SheetNames : ['Sheet1'];
    return {
      fileName,
      sheetNames,
      parseSheet: (sheetName?: string, overrideAccountId?: string) => {
        const target = sheetName && workbook.Sheets[sheetName] ? sheetName : sheetNames[0];
        const sheet = workbook.Sheets[target];
        if (!sheet) return [];
        const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
          header: 1,
          raw: true,
          defval: ''
        });
        return this.parseMatrixRows(matrix, overrideAccountId);
      }
    };
  }
}

function normalizeHeader(cell: unknown): string {
  return String(cell ?? '')
    .trim()
    .toLowerCase()
    .replace(/[._:()[\]]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function findHeaderRowIndex(matrix: readonly (readonly unknown[])[]): number {
  const limit = Math.min(matrix.length, 45);
  let bestIdx = 0;
  let bestScore = -1;

  for (let i = 0; i < limit; i++) {
    const row = matrix[i] ?? [];
    const normalized = row.map(normalizeHeader).filter(Boolean);
    if (normalized.length < 2) continue;

    let score = 0;
    const hasDate = normalized.some((h) => h === 'time' || h.includes('date'));
    const hasDesc = normalized.some(
      (h) =>
        h.includes('narration') ||
        h.includes('particular') ||
        h.includes('description') ||
        h.includes('remark') ||
        h.includes('note') ||
        h.includes('detail')
    );
    const hasAmt = normalized.some(
      (h) =>
        h.includes('withdrawal') ||
        h.includes('deposit') ||
        h.includes('debit') ||
        h.includes('credit') ||
        h.includes('amount')
    );
    if (hasDate) score += 2;
    if (hasDesc) score += 2;
    if (hasAmt) score += 2;
    if (normalized.some((h) => h.includes('balance') || h === 'type' || h.includes('dr cr'))) score += 1;

    if (score > bestScore) {
      bestScore = score;
      bestIdx = i;
    }
    if (score >= 6) break;
  }
  return bestIdx;
}

function findColIndex(headers: readonly string[], aliases: readonly string[]): number {
  // Exact match first, then prefix/substring match
  for (const alias of aliases) {
    const idx = headers.findIndex((h) => h === alias);
    if (idx !== -1) return idx;
  }
  for (const alias of aliases) {
    const idx = headers.findIndex((h) => h.includes(alias));
    if (idx !== -1) return idx;
  }
  return -1;
}

function parseSignedAmount(raw: string): { magnitude: number; explicitSign: '+' | '-' | ''; tag: string } {
  if (!raw) return { magnitude: 0, explicitSign: '', tag: '' };
  const trimmed = raw.trim();
  let explicitSign: '+' | '-' | '' = '';
  if (trimmed.startsWith('+')) explicitSign = '+';
  else if (trimmed.startsWith('-') || /^\(.*\)$/.test(trimmed)) explicitSign = '-';

  const tagMatch = trimmed.match(/\b(cr|credit|dr|debit)\b/i);
  const tag = tagMatch?.[1]?.toLowerCase() ?? '';
  const numericText = trimmed.replace(/[₹$,\s()]/g, '').replace(/\b(cr|credit|dr|debit|inr|rs\.?)\b/gi, '');
  const n = Number.parseFloat(numericText);
  if (!Number.isFinite(n) || n === 0) return { magnitude: 0, explicitSign: '', tag: '' };
  return { magnitude: Math.abs(n), explicitSign, tag };
}

function parseCellDate(rawCell: unknown): string {
  if (rawCell instanceof Date && !Number.isNaN(rawCell.getTime())) {
    return rawCell.toISOString();
  }

  // Handle Excel serial date numbers (e.g. 46350) without timezone drift
  if (typeof rawCell === 'number' && Number.isFinite(rawCell) && rawCell > 20000 && rawCell < 90000) {
    const utcDays = Math.floor(rawCell - 25569);
    const ms = utcDays * 86400 * 1000;
    const d = new Date(ms);
    if (!Number.isNaN(d.getTime())) {
      return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 12, 0, 0).toISOString();
    }
  }

  const raw = String(rawCell ?? '').trim();
  if (!raw) return new Date().toISOString();

  // Check DD/MM/YYYY or DD-MM-YYYY before native Date.parse (which swaps DD/MM to MM/DD!)
  const dmyNum = raw.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})(?:\s+(\d{1,2}):(\d{2}))?/);
  if (dmyNum) {
    const day = Number(dmyNum[1]);
    const month = Number(dmyNum[2]) - 1;
    const yearRaw = Number(dmyNum[3]);
    const year = yearRaw < 100 ? 2000 + yearRaw : yearRaw;
    const hr = dmyNum[4] ? Number(dmyNum[4]) : 12;
    const min = dmyNum[5] ? Number(dmyNum[5]) : 0;
    const parsed = new Date(year, month, day, hr, min, 0);
    if (!Number.isNaN(parsed.getTime())) return parsed.toISOString();
  }

  // Check DD MMM YYYY / DD-MMM-YY (e.g. 07-Dec-2026 or 07 Dec 26)
  const dmyAlpha = raw.match(/^(\d{1,2})[\s/-]+([A-Za-z]{3,9})[\s/-]+(\d{2,4})/);
  if (dmyAlpha) {
    const day = Number(dmyAlpha[1]);
    const month = MONTH_MAP[dmyAlpha[2].toLowerCase()];
    if (month !== undefined) {
      const yearRaw = Number(dmyAlpha[3]);
      const year = yearRaw < 100 ? 2000 + yearRaw : yearRaw;
      const parsed = new Date(year, month, day, 12, 0, 0);
      if (!Number.isNaN(parsed.getTime())) return parsed.toISOString();
    }
  }

  const fallback = new Date(raw);
  if (!Number.isNaN(fallback.getTime())) return fallback.toISOString();
  return new Date().toISOString();
}
