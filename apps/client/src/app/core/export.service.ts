import { inject, Injectable } from '@angular/core';
import { Filesystem, Directory, Encoding } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { Capacitor } from '@capacitor/core';
import { BackupPayload } from '@fynvo/shared';
import Papa from 'papaparse';
import { jsPDF } from 'jspdf';
import { FinanceStore } from './finance.store';

interface ElectronBridge {
  isDesktop: boolean;
  saveFile(options: {
    defaultPath: string;
    filters?: Array<{ name: string; extensions: string[] }>;
    content: string;
    encoding?: 'utf8' | 'base64';
  }): Promise<{ saved: boolean; filePath?: string }>;
  openFile(options?: {
    filters?: Array<{ name: string; extensions: string[] }>;
  }): Promise<{ canceled: boolean; filePath?: string; content?: string }>;
}

declare global {
  interface Window {
    electronBridge?: ElectronBridge;
  }
}

@Injectable({ providedIn: 'root' })
export class ExportService {
  private readonly store = inject(FinanceStore);

  async exportCsv(): Promise<boolean> {
    const accountMap = new Map(this.store.activeAccounts().map((a) => [a.id, a.name]));
    const categoryMap = new Map(this.store.activeCategories().map((c) => [c.id, c.name]));
    const dec = this.store.settings().decimalPlaces;
    const factor = Math.pow(10, dec);

    const rows = this.store.filteredPeriodTransactions().map((tx) => ({
      Date: new Date(tx.occurredAt).toLocaleString(),
      Type: tx.type.toUpperCase(),
      Account: accountMap.get(tx.accountId) ?? '',
      ToAccount: tx.toAccountId ? accountMap.get(tx.toAccountId) ?? '' : '',
      Category: tx.categoryId ? categoryMap.get(tx.categoryId) ?? '' : 'Transfer',
      Amount: (tx.amountMinor / factor).toFixed(dec),
      Currency: this.store.settings().currencyCode,
      Note: tx.note,
      ItemDetails: (tx.items ?? [])
        .map((item) => {
          const qtySuffix = (item.quantity ?? 1) !== 1 ? ` x${item.quantity}` : '';
          return `${item.title}${qtySuffix}: ${(item.amountMinor / factor).toFixed(dec)}`;
        })
        .join(' | ')
    }));

    const csv = Papa.unparse(rows);
    const filename = `fynvo-records-${new Date().toISOString().slice(0, 10)}.csv`;
    return this.saveTextFile(filename, csv, 'text/csv;charset=utf-8;', [{ name: 'CSV Files', extensions: ['csv'] }]);
  }

  async exportPdf(): Promise<boolean> {
    const doc = new jsPDF({ unit: 'pt', format: 'a4' });
    const totals = this.store.periodTotals();
    const accountMap = new Map(this.store.activeAccounts().map((a) => [a.id, a.name]));
    const categoryMap = new Map(this.store.activeCategories().map((c) => [c.id, c.name]));

    let y = 48;
    doc.setFontSize(18);
    doc.text('Fynvo — Financial Report', 40, y);
    y += 22;
    doc.setFontSize(11);
    doc.text(`Period: ${this.store.periodLabel()}`, 40, y);
    y += 18;
    doc.text(
      `Income: ${this.store.formatMoney(totals.incomeMinor)}   |   Expense: ${this.store.formatMoney(totals.expenseMinor)}   |   Net: ${this.store.formatMoney(totals.netMinor, true)}`,
      40,
      y
    );
    y += 24;

    doc.setFontSize(10);
    doc.text('Date', 40, y);
    doc.text('Category / Transfer', 145, y);
    doc.text('Account', 295, y);
    doc.text('Amount', 460, y);
    y += 8;
    doc.line(40, y, 555, y);
    y += 14;

    for (const tx of this.store.filteredPeriodTransactions()) {
      if (y > 780) {
        doc.addPage();
        y = 48;
      }
      const dateStr = new Date(tx.occurredAt).toLocaleDateString();
      const catLabel =
        tx.type === 'transfer'
          ? `Transfer -> ${accountMap.get(tx.toAccountId ?? '') ?? ''}`
          : categoryMap.get(tx.categoryId ?? '') ?? 'Uncategorized';
      const accLabel = accountMap.get(tx.accountId) ?? '';
      const sign = tx.type === 'income' ? '+' : tx.type === 'expense' ? '-' : '';
      const amtStr = `${sign}${this.store.formatMoney(tx.amountMinor)}`;

      doc.text(dateStr.slice(0, 16), 40, y);
      doc.text(catLabel.slice(0, 26), 145, y);
      doc.text(accLabel.slice(0, 24), 295, y);
      doc.text(amtStr, 460, y);
      y += 16;

      if (tx.items && tx.items.length > 0) {
        doc.setFontSize(8.5);
        for (const item of tx.items) {
          if (y > 780) {
            doc.addPage();
            y = 48;
          }
          const qtySuffix = (item.quantity ?? 1) !== 1 ? ` x${item.quantity}` : '';
          const detailLine = `• ${item.title}${qtySuffix}${item.note ? ' (' + item.note + ')' : ''}`;
          doc.text(detailLine.slice(0, 62), 54, y);
          doc.text(this.store.formatMoney(item.amountMinor), 460, y);
          y += 13;
        }
        doc.setFontSize(10);
      }
    }

    const base64 = doc.output('datauristring').split(',')[1] ?? '';
    const filename = `fynvo-report-${new Date().toISOString().slice(0, 10)}.pdf`;

    if (window.electronBridge?.isDesktop) {
      const res = await window.electronBridge.saveFile({
        defaultPath: filename,
        filters: [{ name: 'PDF Document', extensions: ['pdf'] }],
        content: base64,
        encoding: 'base64'
      });
      return res.saved;
    }

    if (Capacitor.isNativePlatform()) {
      const writeResult = await Filesystem.writeFile({
        path: filename,
        data: base64,
        directory: Directory.Cache
      });
      await this.shareUri(filename, writeResult.uri);
      return true;
    }

    doc.save(filename);
    return true;
  }

  async exportBackupJson(): Promise<boolean> {
    const payload = this.store.createBackupPayload();
    const json = JSON.stringify(payload, null, 2);
    const filename = `fynvo-backup-${new Date().toISOString().slice(0, 10)}.json`;
    return this.saveTextFile(filename, json, 'application/json', [{ name: 'JSON Backup', extensions: ['json'] }]);
  }

  async importBackupFromFile(file?: File): Promise<BackupPayload | null> {
    let rawJson: string | undefined;

    if (file) {
      rawJson = await file.text();
    } else if (window.electronBridge?.isDesktop) {
      const res = await window.electronBridge.openFile({
        filters: [{ name: 'JSON Backup', extensions: ['json'] }]
      });
      if (res.canceled || !res.content) return null;
      rawJson = res.content;
    }

    if (!rawJson) return null;
    const parsed = JSON.parse(rawJson) as BackupPayload;
    if (!parsed || !Array.isArray(parsed.accounts) || !Array.isArray(parsed.categories)) {
      throw new Error('Invalid backup file format.');
    }
    await this.store.restoreBackupPayload(parsed);
    return parsed;
  }

  async shareSplitSummary(title: string, summaryText: string): Promise<'shared' | 'copied' | 'failed'> {
    if (Capacitor.isNativePlatform()) {
      try {
        await Share.share({
          title,
          text: summaryText,
          dialogTitle: title
        });
        return 'shared';
      } catch {
        // Fallback to clipboard below if share sheet fails or is unavailable
      }
    }

    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({ title, text: summaryText });
        return 'shared';
      } catch {
        // Fall through to clipboard copy if user dismissed or web share unsupported
      }
    }

    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(summaryText);
        return 'copied';
      } catch {
        return 'failed';
      }
    }

    return 'failed';
  }

  private async saveTextFile(
    filename: string,
    content: string,
    mimeType: string,
    filters: Array<{ name: string; extensions: string[] }>
  ): Promise<boolean> {
    if (window.electronBridge?.isDesktop) {
      const res = await window.electronBridge.saveFile({
        defaultPath: filename,
        filters,
        content,
        encoding: 'utf8'
      });
      return res.saved;
    }

    if (Capacitor.isNativePlatform()) {
      const writeResult = await Filesystem.writeFile({
        path: filename,
        data: content,
        directory: Directory.Cache,
        encoding: Encoding.UTF8
      });
      await this.shareUri(filename, writeResult.uri);
      return true;
    }

    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    return true;
  }

  private async shareUri(title: string, url: string): Promise<void> {
    try {
      await Share.share({ title, url });
    } catch {
      // User dismissed native share sheet; file was already generated cleanly.
    }
  }
}
