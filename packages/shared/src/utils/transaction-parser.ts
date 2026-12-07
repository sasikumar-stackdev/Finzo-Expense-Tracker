import {
  Account,
  CaptureConfidence,
  Category,
  RecurringFrequency,
  TransactionType
} from '../models/entities.js';
import { parseMajorToMinor } from './currency.js';

export interface ParsedTransactionDraft {
  type: TransactionType;
  amountMinor: number;
  merchant: string;
  accountHint: string | null;
  note: string;
  confidence: CaptureConfidence;
  dedupeHash: string;
}

const STRICT_IGNORE_PATTERNS: readonly RegExp[] = [
  /(?:^|\s)[A-Z]{2}-[A-Z0-9]{2,12}-P\b/,
  /\botp\b/i,
  /one[\s-]*time[\s-]*password/i,
  /verification[\s-]*code/i,
  /\bdo\s+not\s+share\b/i,
  /\brequest(?:ed)?\s+money\b/i,
  /\bcollect\s+request\b/i,
  /\bwill\s+be\s+debited\b/i,
  /\btotal\s+(?:amount\s+)?due\b/i,
  /\bminimum\s+(?:amount\s+)?due\b/i,
  /\bstatement\s+(?:is\s+)?generated\b/i,
  /\binsufficient\s+bal/i,
  /\b(?:transaction|payment|txn)\s+(?:has\s+)?(?:failed|declined|unsuccessful)\b/i,
  /\b(?:out\s+for\s+delivery|arriving\s+today|order\s+(?:shipped|dispatched|delivered)|track\s+(?:your\s+)?(?:package|order))\b/i,
  /\b(?:payment\s+reminder|pay\s+before|due\s+(?:on|today|tomorrow)|upcoming\s+(?:emi|bill|autopay)|mandate\s+(?:created|active)|autopay\s+(?:scheduled|paused))\b/i,
  /\b(?:battery\s+(?:charged|low|full)|fully\s+charged|\d+\s*%\s*charged|charging\s+\d+\s*%)\b/i,
  /\b(?:processing\s+payment|initiating\s+payment|\d+\s+(?:new|unread)\s+messages?)\b/i,
  /\b(?:price(?:s)?\s+(?:just\s+)?drop(?:ped)?|price(?:s)?\s+start(?:ing)?|shop\s+now|buy\s+now|order\s+now|grab\s+(?:it\s+)?now|apply\s+now|pre[\s-]*approved|win\s+up\s+to|earn\s+up\s+to|avail\s+(?:a\s+)?loan|flash\s+sale|limited\s+time\s+offer)\b/i
];

const EXPENSE_PATTERNS: readonly RegExp[] = [
  /\bdebited\b/i,
  /\bdebit\b/i,
  /\bspent\b/i,
  /\bpaid\b/i,
  /\bsent\b/i,
  /\bwithdrawn\b/i,
  /\bpurchase\b/i,
  /\bcharged\b/i,
  /\bdeducted\b/i,
  /\bpayment\s+of\b/i,
  /\bauto-?debit\b/i
];

const INCOME_PATTERNS: readonly RegExp[] = [
  /\bcredited\b/i,
  /\bcredit\b/i,
  /\breceived\b/i,
  /\bdeposited\b/i,
  /\brefund(?:ed)?\b/i,
  /\bcashback\b/i,
  /\bsalary\b/i
];

const AMOUNT_REGEX =
  /(?:₹|\brs\.?|\binr\.?)\s*([1-9][0-9,]*(?:\.[0-9]{1,2})?|0\.[0-9]{1,2})|([1-9][0-9,]*(?:\.[0-9]{1,2})?)\s*(?:rs\.?|inr\.?)(?!\w)/i;

const VERB_AMOUNT_REGEX =
  /\b(?:debited|credited|paid|spent|withdrawn|deducted)\s+(?:by|of|for|amt)?\s*([1-9][0-9,]*(?:\.[0-9]{1,2})?)(?!\s*(?:%|gb|mb|kb|tb|items?|days?|hrs?|min|sec|msgs?|messages?|photos?|files?|km|x|\/|:|am|pm|st|nd|rd|th)\b)\b/i;

const MERCHANT_PATTERNS: readonly RegExp[] = [
  /(?:paid\s+to|sent\s+to|trf\s+to|to)\s+([A-Za-z0-9@._&\-\s]{2,40}?)(?=\s+(?:via|using|from|on|for|ref|refno|upi|a\/c|acct|avl|\.)|$)/i,
  /(?:at|merchant)\s+([A-Za-z0-9@._&\-\s]{2,40}?)(?=\s+(?:via|using|from|on|for|ref|refno|upi|a\/c|acct|avl|\.)|$)/i,
  /(?:info\s*:?\s*(?:upi|imps|neft)\/(?:[0-9]+\/)?([A-Za-z0-9@._&\-\s]{2,40}?)(?=\/|$))/i,
  /(?:from)\s+([A-Za-z0-9@._&\-\s]{2,40}?)(?=\s+(?:via|using|into|on|for|ref|refno|upi|a\/c|acct|avl|\.)|$)/i,
  /vpa\s+([A-Za-z0-9._-]+@[A-Za-z0-9]+)/i
];

const BALANCE_SEGMENT_REGEX =
  /\b(?:avl\.?|available|curr\.?|closing|clear)\s+(?:bal(?:ance)?|lmt|limit)[^.]*/gi;

const NOISE_NUMBER_SEGMENT_REGEX =
  /(?:\b(?:upi\s*ref|ref\.?\s*(?:no|id|#)?|utr|rrn|txn\s*(?:id|no|#)?|order\s*(?:id|no|#)?|invoice\s*(?:no|#)?|card\s*(?:ending|no)|a\/c|acct)\s*[:#-]?\s*[a-z0-9*x-]{3,}|\b\d{1,2}[\/-]\d{1,2}[\/-]\d{2,4}\b|\b\d{1,3}(?:\.\d+)?\s*%)/gi;

const CARD_OR_LIMIT_LABEL_REGEX = /\b(?:credit|debit)\s+(?:card|limit|score)\b/gi;

const ACCOUNT_HINT_REGEX =
  /(?:a\/c|acct|account|card|xx)\s*(?:no\.?)?\s*[:#-]?\s*([x*\d]{2,8}|\b(?:hdfc|sbi|icici|axis|rbl|kotak|salary_acc)\b)/i;

export function computeDedupeHash(
  type: TransactionType,
  amountMinor: number,
  merchantOrNote: string,
  occurredAtIso: string
): string {
  const ts = new Date(occurredAtIso).getTime();
  const tenMinBucket = Number.isFinite(ts) ? Math.floor(ts / (10 * 60 * 1000)) : 0;
  const normalized = merchantOrNote.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 24);
  const key = `${type}|${amountMinor}|${tenMinBucket}|${normalized}`;

  let hash = 2166136261;
  for (let i = 0; i < key.length; i += 1) {
    hash ^= key.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

const RECEIPT_SUCCESS_PATTERNS: readonly RegExp[] = [
  /\bpaid\s+successfully\b/i,
  /\bpayment\s+successful\b/i,
  /\btransaction\s+successful\b/i,
  /\bcompleted\b/i
];

export function parseTransactionText(
  rawText: string,
  options: { decimalPlaces?: number; occurredAtIso?: string; allowBareReceiptAmount?: boolean } = {}
): ParsedTransactionDraft | null {
  const lines = rawText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const text = rawText.replace(/\s+/g, ' ').trim();
  if (!text) return null;

  for (const ignore of STRICT_IGNORE_PATTERNS) {
    if (ignore.test(text)) {
      return null;
    }
  }

  // Mask "Credit Card" / "Debit Card" labels before matching expense vs income verbs.
  const textForVerbs = text.replace(CARD_OR_LIMIT_LABEL_REGEX, ' ');

  const isExpense =
    EXPENSE_PATTERNS.some((rx) => rx.test(textForVerbs)) ||
    RECEIPT_SUCCESS_PATTERNS.some((rx) => rx.test(textForVerbs));
  const isIncome = INCOME_PATTERNS.some((rx) => rx.test(textForVerbs));

  // Require an explicit debit/credit/receipt signal so promotional alerts like "Wakefit prices dropped ₹14,699" never false-capture
  if (!isExpense && !isIncome) {
    return null;
  }

  const heroMatch = rawText.match(/\[HERO_AMOUNT\]\s*(?:₹|rs\.?|inr)?\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)/i);
  const textWithoutHeroTag = text.replace(/\[HERO_AMOUNT\]\s*[^\s]+/gi, ' ').trim();
  const textForAmount = textWithoutHeroTag
    .replace(BALANCE_SEGMENT_REGEX, ' ')
    .replace(NOISE_NUMBER_SEGMENT_REGEX, ' ')
    .trim();
  const currencyMatch =
    textForAmount.match(AMOUNT_REGEX) ?? textWithoutHeroTag.replace(BALANCE_SEGMENT_REGEX, ' ').match(AMOUNT_REGEX);
  const verbMatch = currencyMatch ? null : textForAmount.match(VERB_AMOUNT_REGEX);
  let verbAmount = verbMatch?.[1];
  if (verbAmount && !verbAmount.includes('.') && !verbAmount.includes(',') && verbAmount.length >= 6) {
    verbAmount = undefined;
  }
  let rawAmount = heroMatch?.[1] ?? currencyMatch?.[1] ?? currencyMatch?.[2] ?? verbAmount;

  if (!rawAmount && options.allowBareReceiptAmount) {
    for (const line of lines) {
      // Match standalone receipt amount lines (allowing OCR symbols like ?/R misread for ₹)
      const m = line.match(/^(?:[₹?R]\s*)?([1-9][0-9,]{0,5}(?:\.[0-9]{1,2})?)$/i);
      if (!m?.[1]) continue;
      const numeric = Number.parseFloat(m[1].replace(/,/g, ''));
      if (!Number.isFinite(numeric) || numeric <= 0) continue;
      if (Number.isInteger(numeric) && numeric >= 2020 && numeric <= 2035) continue;
      rawAmount = m[1];
      break;
    }
  }
  if (!rawAmount) return null;

  const decimalPlaces = options.decimalPlaces ?? 2;
  const amountMinor = parseMajorToMinor(rawAmount, decimalPlaces);
  if (amountMinor <= 0 || amountMinor >= 10_000_000 * Math.pow(10, decimalPlaces)) return null;

  // If both match (e.g. "A/c debited... credited to merchant"), check which appears first/stronger.
  let type: TransactionType = 'expense';
  let confidence: CaptureConfidence = 'medium';

  if (isIncome && !isExpense) {
    type = 'income';
    confidence = 'high';
  } else if (isExpense && !isIncome) {
    type = 'expense';
    confidence = 'high';
  } else if (isExpense && isIncome) {
    const expIdx = textForVerbs.search(/\b(debited|paid|spent|sent|withdrawn|deducted)\b/i);
    const incIdx = textForVerbs.search(/\b(credited|received|deposited|refund|salary)\b/i);
    type = incIdx !== -1 && (expIdx === -1 || incIdx < expIdx) ? 'income' : 'expense';
    confidence = 'medium';
  } else {
    confidence = 'low';
  }

  const cleanedForMerchant = text.replace(/\[HERO_AMOUNT\]\s*[^\s]+/gi, ' ').trim();
  let merchant = '';
  for (const rx of MERCHANT_PATTERNS) {
    const m = cleanedForMerchant.match(rx);
    if (m?.[1]) {
      const cand = m[1].trim();
      if (!/^(?:bank|a\/c|acct|x+\d+|xxxx|\*+\d+|your|account|card)$/i.test(cand)) {
        merchant = cand;
        break;
      }
    }
  }

  const accountMatch = cleanedForMerchant.match(ACCOUNT_HINT_REGEX);
  const accountHint = accountMatch?.[1]?.trim() ?? null;
  const occurredAtIso = options.occurredAtIso ?? new Date().toISOString();
  const note = merchant ? `${merchant} (Auto-captured)` : cleanedForMerchant.slice(0, 80);

  return {
    type,
    amountMinor,
    merchant,
    accountHint,
    note,
    confidence,
    dedupeHash: computeDedupeHash(type, amountMinor, merchant || text, occurredAtIso)
  };
}

const DEFAULT_KEYWORD_RULES: ReadonlyArray<{ keywords: string[]; categoryNames: string[]; type: 'expense' | 'income' }> = [
  { keywords: ['coffee', 'tea', 'starbucks', 'cafe', 'chai'], categoryNames: ['coffee_', 'Food'], type: 'expense' },
  { keywords: ['swiggy', 'zomato', 'restaurant', 'pizza', 'burger', 'lunch', 'dinner', 'breakfast', 'biryani'], categoryNames: ['Food'], type: 'expense' },
  { keywords: ['blinkit', 'zepto', 'instamart', 'bigbasket', 'online_groceries'], categoryNames: ['online_groceries', 'Groceries'], type: 'expense' },
  { keywords: ['grocery', 'groceries', 'veggies', 'vegetable', 'milk', 'dmart', 'reliance smart', 'supermarket'], categoryNames: ['Groceries', 'Shopping'], type: 'expense' },
  { keywords: ['rbl', 'credit card', 'cc bill', 'hdfc_upi credit', 'swipe_card', 'card bill'], categoryNames: ['Credit_card_bill', 'Bills'], type: 'expense' },
  { keywords: ['rent', 'landlord'], categoryNames: ['Rent', 'Home'], type: 'expense' },
  { keywords: ['maintenance', 'maintaience', 'society'], categoryNames: ['Maintaience_payment', 'Home', 'Bills'], type: 'expense' },
  { keywords: ['loan', 'emi', 'repayment'], categoryNames: ['loan_repayment', 'Bills'], type: 'expense' },
  { keywords: ['chit', 'chit fund'], categoryNames: ['chit_fund', 'Bills'], type: 'expense' },
  { keywords: ['uber', 'ola', 'rapido', 'metro', 'bus', 'train', 'irctc', 'auto'], categoryNames: ['Transportation'], type: 'expense' },
  { keywords: ['petrol', 'diesel', 'fuel', 'shell', 'hpcl', 'bpcl', 'fastag', 'car'], categoryNames: ['Car', 'Transportation'], type: 'expense' },
  { keywords: ['electricity', 'bescom', 'water', 'gas', 'broadband', 'wifi', 'jio', 'airtel', 'recharge', 'bill'], categoryNames: ['Bills', 'Telephone'], type: 'expense' },
  { keywords: ['pharmacy', 'apollo', 'hospital', 'clinic', 'doctor', 'medical', 'health'], categoryNames: ['Health'], type: 'expense' },
  { keywords: ['amazon', 'flipkart', 'myntra', 'shopping', 'mall'], categoryNames: ['Shopping'], type: 'expense' },
  { keywords: ['movie', 'netflix', 'spotify', 'prime', 'bookmyshow', 'hotstar'], categoryNames: ['Entertainment'], type: 'expense' },
  { keywords: ['salary', 'payroll', 'stipend'], categoryNames: ['Salary'], type: 'income' },
  { keywords: ['refund', 'reversal'], categoryNames: ['Refunds'], type: 'income' },
  { keywords: ['cashback', 'reward', 'coupon'], categoryNames: ['Coupons', 'Awards'], type: 'income' },
  { keywords: ['rent received', 'rental'], categoryNames: ['Rental'], type: 'income' }
];

function containsWordOrPhrase(haystack: string, phrase: string): boolean {
  const trimmed = phrase.trim();
  if (!trimmed) return false;
  const escaped = trimmed.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`\\b${escaped}\\b`, 'i').test(haystack);
}

export function matchCategoryForText(
  text: string,
  type: TransactionType,
  categories: readonly Category[]
): Category | null {
  if (type === 'transfer') return null;
  const targetType = type === 'income' ? 'income' : 'expense';
  const typedCategories = categories.filter((c) => !c.deletedAt && c.type === targetType);
  if (typedCategories.length === 0) return null;

  const lower = text.toLowerCase();

  // 1. Direct whole-word/phrase match against user category names (longest name first)
  const sortedByLen = [...typedCategories].sort((a, b) => b.name.length - a.name.length);
  for (const cat of sortedByLen) {
    const clean = cat.name.toLowerCase().replace(/[_-]+/g, ' ').trim();
    if (containsWordOrPhrase(lower, cat.name) || (clean.length >= 3 && containsWordOrPhrase(lower, clean))) {
      return cat;
    }
  }

  // 2. Whole-word keyword rule lookup
  for (const rule of DEFAULT_KEYWORD_RULES) {
    if (rule.type !== targetType) continue;
    if (!rule.keywords.some((kw) => containsWordOrPhrase(lower, kw))) continue;

    for (const candidateName of rule.categoryNames) {
      const found = typedCategories.find((c) => c.name.toLowerCase() === candidateName.toLowerCase());
      if (found) return found;
    }
  }

  return typedCategories[0] ?? null;
}

export function matchAccountForText(
  text: string,
  accounts: readonly Account[],
  fallbackAccountId?: string | null
): Account | null {
  const active = accounts.filter((a) => !a.deletedAt);
  if (active.length === 0) return null;

  const lower = text.toLowerCase();
  for (const acc of active) {
    const clean = acc.name.toLowerCase().replace(/[_-]+/g, ' ').trim();
    if (lower.includes(acc.name.toLowerCase()) || (clean.length >= 3 && lower.includes(clean))) {
      return acc;
    }
  }

  if (fallbackAccountId) {
    const fallback = active.find((a) => a.id === fallbackAccountId);
    if (fallback) return fallback;
  }

  return active[0] ?? null;
}

export function advanceRecurringIsoDate(isoDate: string, frequency: RecurringFrequency): string {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) {
    return new Date().toISOString();
  }

  const next = new Date(date);
  switch (frequency) {
    case 'daily':
      next.setDate(next.getDate() + 1);
      break;
    case 'weekly':
      next.setDate(next.getDate() + 7);
      break;
    case 'monthly': {
      const targetDay = next.getDate();
      next.setDate(1);
      next.setMonth(next.getMonth() + 1);
      const lastDayOfMonth = new Date(next.getFullYear(), next.getMonth() + 1, 0).getDate();
      next.setDate(Math.min(targetDay, lastDayOfMonth));
      break;
    }
    case 'yearly':
      next.setFullYear(next.getFullYear() + 1);
      break;
  }
  return next.toISOString();
}
