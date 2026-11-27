import type { SavedInteraction } from './clock-interaction';

export const SCHEDULE_DAY_KEY = 'plana.schedule-day.v1';

export function localDay(date = new Date()): string {
  if (Number.isNaN(date.getTime())) throw new RangeError('A valid date is required.');
  return `${String(date.getFullYear()).padStart(4, '0')}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function validDay(value: string | null): value is string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number) as [number, number, number];
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return month >= 1 && month <= 12 && day >= 1 && day <= days[month - 1]!;
}

// The clock is a bucket for today's assignments, not a multi-day calendar.
// Legacy hours without a valid day marker remain usable on first upgrade.
export function forToday(saved: SavedInteraction, storedDay: string | null, today = localDay()): SavedInteraction {
  if (!validDay(storedDay) || storedDay === today) return saved;
  return { ...saved, hours: Object.create(null) as Record<string, number> };
}
