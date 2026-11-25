import { findTask, isWorkspace, type Task } from './model';
import { localDay } from './today-schedule';

// Trial values for the time-axis prototype; all times are local minutes from midnight.
export const STEP = 15;
export const DAY = 24 * 60;
export const PLAN_KEY = 'plana.portfolio-plan.v1';
export type Slot = { id: string; day: string; start: number | null; duration: number; fixed: boolean };
export type Plan = { version: 1; root: Task; slots: Slot[]; estimates: Record<string, number> };
export type Placement = { slots: Slot[]; slot: Slot; shifted: number } | { error: string };

export function clockTime(minute: number) {
  return [Math.floor(minute / 60), minute % 60].map(n => String(n).padStart(2, '0')).join(':');
}
export function nextDay(day: string, offset = 1) {
  const date = new Date(day + 'T12:00:00');
  date.setDate(date.getDate() + offset);
  return localDay(date);
}
export function initialPlan(day = localDay()): Plan {
  const items: [string, string, number][] = [
    ['works', '作品を3つ選ぶ', 30], ['research', '参考サイトを調べる', 30],
    ['outline', 'トップページの構成を考える', 45], ['design', 'デザインを作成する', 60], ['readme', 'READMEを書く', 30],
  ];
  const children = items.map(([id, title]) => ({ id, title, note: '', completed: false, children: [] }));
  const slot = (id: string, start: number, duration: number): Slot => ({ id, day, start, duration, fixed: false });
  return { version: 1, root: { id: 'portfolio', title: 'ポートフォリオを制作する', children, note: '', completed: false },
    estimates: Object.fromEntries(items.map(([id,, minutes]) => [id, minutes])),
    slots: [slot('research', 540, 30), slot('works', 600, 30), slot('design', 780, 60)] };
}
export function durationOf(plan: Plan, id: string) {
  return Object.hasOwn(plan.estimates, id) ? plan.estimates[id]! : 30;
}
const validDuration = (n: number) => Number.isInteger(n) && n >= STEP && n <= DAY && n % STEP === 0;
function validSlot(s: Slot) {
  return s && typeof s.id === 'string' && typeof s.day === 'string' && /^\d{4}-\d\d-\d\d$/.test(s.day) &&
    typeof s.fixed === 'boolean' && validDuration(s.duration) && (s.start === null ? !s.fixed :
      Number.isInteger(s.start) && s.start >= 0 && s.start % STEP === 0 && s.start + s.duration <= DAY);
}
export function loadPlan(raw: string | null, day = localDay()): Plan {
  if (raw) {
    try {
      const value = JSON.parse(raw);
      if (isWorkspace(value) && 'slots' in value && Array.isArray(value.slots) &&
        value.slots.every(s => validSlot(s) && findTask(value.root, s.id)) &&
        'estimates' in value && value.estimates && typeof value.estimates === 'object' &&
        Object.values(value.estimates).every(validDuration)) return value as Plan;
    } catch { /* An incomplete prototype save can be reopened with the sample. */ }
  }
  return initialPlan(day);
}

// Preview and commit use the same transaction. Only overlapping successors move;
// a gap absorbs the shift and a fixed appointment or midnight rejects the entire edit.
export function placeSlot(slots: Slot[], candidate: Slot, sourceDay = candidate.day): Placement {
  const source = slots.find(s => s.day === sourceDay && s.id === candidate.id);
  if (source?.fixed && candidate.fixed && (source.day !== candidate.day || source.start !== candidate.start))
    return { error: '時刻の固定を外すと移動できます。' };
  if (sourceDay !== candidate.day && slots.some(s => s.day === candidate.day && s.id === candidate.id))
    return { error: '移動先の日に同じ作業があります。' };
  if (!validSlot(candidate)) return { error: '15分単位で、日付内に収まる時間を選んでください。' };
  if (source?.day === candidate.day && source.start === candidate.start && source.duration === candidate.duration && source.fixed === candidate.fixed)
    return { slots, slot: source, shifted: 0 };
  const rest = slots.filter(s => s !== source);
  if (candidate.start === null) return { slots: [...rest, candidate], slot: candidate, shifted: 0 };
  const day = rest.filter(s => s.day === candidate.day && s.start !== null).sort((a,b) => a.start! - b.start!);
  if (day.some(s => s.start! < candidate.start! && s.start! + s.duration > candidate.start!))
    return { error: '先の予定と重なります。予定の前後か空白を選んでください。' };
  const shifted = new Map<Slot, Slot>();
  let end = candidate.start + candidate.duration;
  for (const slot of day) {
    if (slot.start! < candidate.start) continue;
    if (slot.start! >= end) break;
    if (slot.fixed) return { error: '固定された予定と重なります。' };
    shifted.set(slot, { ...slot, start: end });
    end += slot.duration;
    if (end > DAY) return { error: '後ろの予定が翌日にはみ出します。' };
  }
  return { slot: candidate, slots: [...rest.map(s => shifted.get(s) ?? s), candidate], shifted: shifted.size };
}
