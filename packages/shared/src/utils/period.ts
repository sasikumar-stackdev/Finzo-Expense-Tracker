import { PeriodGranularity } from '../models/entities.js';

export interface DateRange {
  start: Date;
  end: Date;
}

export function getMonthKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

export function getPeriodRange(
  anchor: Date,
  granularity: PeriodGranularity,
  firstDayOfWeek = 1,
  customRange?: DateRange
): DateRange | null {
  if (granularity === 'all') {
    return null;
  }

  if (granularity === 'custom' && customRange) {
    const start = new Date(customRange.start);
    start.setHours(0, 0, 0, 0);
    const end = new Date(customRange.end);
    end.setHours(23, 59, 59, 999);
    return { start, end };
  }

  const start = new Date(anchor);
  const end = new Date(anchor);

  switch (granularity) {
    case 'daily': {
      start.setHours(0, 0, 0, 0);
      end.setHours(23, 59, 59, 999);
      return { start, end };
    }
    case 'weekly': {
      const day = start.getDay();
      const diff = (day - firstDayOfWeek + 7) % 7;
      start.setDate(start.getDate() - diff);
      start.setHours(0, 0, 0, 0);
      end.setTime(start.getTime());
      end.setDate(start.getDate() + 6);
      end.setHours(23, 59, 59, 999);
      return { start, end };
    }
    case 'monthly': {
      start.setDate(1);
      start.setHours(0, 0, 0, 0);
      end.setFullYear(start.getFullYear(), start.getMonth() + 1, 0);
      end.setHours(23, 59, 59, 999);
      return { start, end };
    }
    case 'yearly': {
      start.setMonth(0, 1);
      start.setHours(0, 0, 0, 0);
      end.setMonth(11, 31);
      end.setHours(23, 59, 59, 999);
      return { start, end };
    }
    default:
      return null;
  }
}

export function shiftPeriodAnchor(anchor: Date, granularity: PeriodGranularity, delta: -1 | 1): Date {
  const next = new Date(anchor);
  switch (granularity) {
    case 'daily':
      next.setDate(next.getDate() + delta);
      break;
    case 'weekly':
      next.setDate(next.getDate() + delta * 7);
      break;
    case 'monthly':
      next.setMonth(next.getMonth() + delta);
      break;
    case 'yearly':
      next.setFullYear(next.getFullYear() + delta);
      break;
    default:
      break;
  }
  return next;
}

export function formatPeriodLabel(
  anchor: Date,
  granularity: PeriodGranularity,
  firstDayOfWeek = 1,
  customRange?: DateRange
): string {
  if (granularity === 'all') {
    return 'All Time';
  }
  if (granularity === 'custom' && customRange) {
    return `${customRange.start.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })} - ${customRange.end.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}`;
  }
  if (granularity === 'daily') {
    return anchor.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  }
  if (granularity === 'weekly') {
    const range = getPeriodRange(anchor, 'weekly', firstDayOfWeek);
    if (!range) return '';
    const s = range.start.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
    const e = range.end.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
    return `${s} - ${e}`;
  }
  if (granularity === 'yearly') {
    return String(anchor.getFullYear());
  }
  return anchor.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
}
