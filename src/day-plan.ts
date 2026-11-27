import { findTask, isWorkspace } from './model';
import { localDay, validDay } from './today-schedule';

// Saved by the previous time-axis prototype. Migration only reads this key.
export const PLAN_KEY = 'plana.portfolio-plan.v1';

export function nextDay(day: string, offset = 1) {
  const date = new Date(day + 'T12:00:00');
  date.setDate(date.getDate() + offset);
  return localDay(date);
}

export function clockTime(minute: number) {
  return [Math.floor(minute / 60), minute % 60].map(n => String(n).padStart(2, '0')).join(':');
}

type LegacySlot = { id: string; day: string; start: number | null; duration: number };

function validSlot(value: unknown): value is LegacySlot {
  if (typeof value !== 'object' || value === null) return false;
  const row = value as Partial<LegacySlot>;
  return typeof row.id === 'string' && typeof row.day === 'string' && validDay(row.day) &&
    typeof row.duration === 'number' && Number.isInteger(row.duration) && row.duration > 0 && row.duration <= 1440 &&
    (row.start === null || (typeof row.start === 'number' && Number.isInteger(row.start) &&
      row.start >= 0 && row.start + row.duration <= 1440));
}

export function readLegacyPlan(raw: string) {
  try {
    const value: unknown = JSON.parse(raw);
    if (!isWorkspace(value)) return;
    const { root } = value;
    const slots = 'slots' in value && Array.isArray(value.slots)
      ? value.slots.filter((s): s is LegacySlot => validSlot(s) && !!findTask(root, s.id)) : [];
    const estimates: Record<string, number> = Object.create(null);
    if ('estimates' in value && typeof value.estimates === 'object' && value.estimates !== null) {
      for (const [id, minutes] of Object.entries(value.estimates)) {
        if (typeof minutes === 'number' && Number.isInteger(minutes) && minutes > 0 && findTask(root, id)) {
          estimates[id] = minutes;
        }
      }
    }
    return { root, slots, estimates };
  } catch {
    return;
  }
}
