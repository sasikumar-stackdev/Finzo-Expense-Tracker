import { CurrencyPosition, TransactionLineItem } from '../models/entities.js';

export interface CurrencyDefinition {
  code: string;
  symbol: string;
  name: string;
  decimalPlaces: number;
  defaultPosition: CurrencyPosition;
}

export const DEFAULT_CURRENCIES: readonly CurrencyDefinition[] = [
  { code: 'INR', symbol: '₹', name: 'Indian Rupee', decimalPlaces: 2, defaultPosition: 'prefix' },
  { code: 'USD', symbol: '$', name: 'US Dollar', decimalPlaces: 2, defaultPosition: 'prefix' },
  { code: 'EUR', symbol: '€', name: 'Euro', decimalPlaces: 2, defaultPosition: 'prefix' },
  { code: 'GBP', symbol: '£', name: 'British Pound', decimalPlaces: 2, defaultPosition: 'prefix' },
  { code: 'JPY', symbol: '¥', name: 'Japanese Yen', decimalPlaces: 0, defaultPosition: 'prefix' },
  { code: 'AED', symbol: 'د.إ', name: 'UAE Dirham', decimalPlaces: 2, defaultPosition: 'prefix' },
  { code: 'SGD', symbol: 'S$', name: 'Singapore Dollar', decimalPlaces: 2, defaultPosition: 'prefix' },
  { code: 'AUD', symbol: 'A$', name: 'Australian Dollar', decimalPlaces: 2, defaultPosition: 'prefix' },
  { code: 'CAD', symbol: 'C$', name: 'Canadian Dollar', decimalPlaces: 2, defaultPosition: 'prefix' }
];

export interface FormatMoneyOptions {
  symbol: string;
  position: CurrencyPosition;
  decimalPlaces: number;
  currencyCode?: string;
  showPlusSign?: boolean;
}

export function formatMinorAmount(amountMinor: number, options: FormatMoneyOptions): string {
  const factor = Math.pow(10, Math.max(0, options.decimalPlaces));
  const isNegative = amountMinor < 0;
  const absMajor = Math.abs(amountMinor) / factor;

  const locale = options.currencyCode === 'INR' ? 'en-IN' : 'en-US';
  const formattedNumber = absMajor.toLocaleString(locale, {
    minimumFractionDigits: options.decimalPlaces,
    maximumFractionDigits: options.decimalPlaces
  });

  const sign = isNegative ? '-' : options.showPlusSign && amountMinor > 0 ? '+' : '';
  if (options.position === 'suffix') {
    return `${sign}${formattedNumber} ${options.symbol}`;
  }
  return `${sign}${options.symbol}${formattedNumber}`;
}

export function parseMajorToMinor(value: string | number, decimalPlaces: number): number {
  const numeric = typeof value === 'number' ? value : Number.parseFloat(String(value).replace(/,/g, '').trim());
  if (!Number.isFinite(numeric)) {
    return 0;
  }
  const factor = Math.pow(10, Math.max(0, decimalPlaces));
  return Math.round(numeric * factor);
}

export function minorToMajor(amountMinor: number, decimalPlaces: number): number {
  const factor = Math.pow(10, Math.max(0, decimalPlaces));
  return amountMinor / factor;
}

export function normalizeLineItems(items?: readonly TransactionLineItem[]): TransactionLineItem[] {
  if (!items || items.length === 0) return [];
  const clean: TransactionLineItem[] = [];
  for (const item of items) {
    const title = item.title.trim();
    const amountMinor = Number.isFinite(item.amountMinor) ? Math.round(item.amountMinor) : 0;
    if (!title || amountMinor === 0) continue;
    const qty =
      typeof item.quantity === 'number' && Number.isFinite(item.quantity) && item.quantity > 0
        ? Math.round(item.quantity * 100) / 100
        : 1;
    const note = item.note?.trim() || undefined;
    clean.push({
      id: item.id,
      title,
      amountMinor,
      quantity: qty,
      ...(note ? { note } : {})
    });
  }
  return clean;
}

export function computeLineItemsTotalMinor(
  items?: readonly Pick<TransactionLineItem, 'amountMinor'>[]
): number {
  if (!items || items.length === 0) return 0;
  let sum = 0;
  for (const item of items) {
    if (Number.isFinite(item.amountMinor) && item.amountMinor !== 0) {
      sum += Math.round(item.amountMinor);
    }
  }
  return sum;
}

/**
 * Keeps an existing/captured overall payment intact by defaulting Auto-sum OFF
 * whenever an amount already exists without matching itemized entries.
 */
export function shouldAutoSyncLineItems(
  overallAmountMinor: number,
  items?: readonly Pick<TransactionLineItem, 'amountMinor'>[]
): boolean {
  if (items && items.length > 0) {
    return computeLineItemsTotalMinor(items) === Math.round(overallAmountMinor);
  }
  return overallAmountMinor <= 0;
}
