import { homePlan } from './homePlan';
import type { Personal } from './personal';

type Slot = Personal['groups'][number];
type Fixed = NonNullable<Personal['fixed']>;

export function clock(n: number): string {
  return [Math.floor(n / 60), n % 60].map(part => String(part).padStart(2, '0')).join(':');
}

export function minutesOfDay(): number {
  const now = new Date();
  return now.getHours() * 60 + now.getMinutes();
}

export function minute(value: string) {
  const [hour, minute] = value.split(':').map(Number);
  return hour * 60 + minute;
}

function appointments(data: Personal) {
  return [...(data.fixed ?? [])].sort((a, b) => a.start - b.start);
}

// Blocking intervals must be sorted by start. Finishing exactly at a boundary is allowed.
export function firstGap(earliest: number, end: number, minutes: number,
  fixed: { start: number; end: number }[]): number | null {
  let start = earliest;
  for (const event of fixed) {
    if (start + minutes <= event.start) break;
    start = Math.max(start, event.end);
  }
  return start + minutes <= Math.min(end, 1440) ? start : null;
}

function available(slot: Slot, earliest: number, minutes: number, fixed: Fixed): number | null {
  if (!slot.start || !slot.end) return null;
  return firstGap(Math.max(earliest, minute(slot.start)), minute(slot.end), minutes, fixed);
}

// homePlan owns candidate filtering, board order and the first placement rule.
export function schedule(data: Personal) {
  const fixed = appointments(data);
  let cursor = 0;
  return homePlan(data).queue.map(({ task, slot }) => {
    const timing = data.timing?.[task.key];
    const minutes = timing?.minutes ?? 30;
    const start = available(slot, Math.max(cursor, timing?.start ?? 0), minutes, fixed);
    if (start !== null) cursor = start + minutes;
    return { task, slot, start, minutes };
  });
}

export function reschedule(data: Personal, key: string, now: number, remaining: number) {
  const blocked = () => ({ plan: structuredClone(data), confirm: false, blocked: true });
  const rows = schedule(data);
  const index = rows.findIndex(row => row.task.key === key);
  const current = rows[index];
  const fixed = appointments(data);
  // Work is already in progress. Never defer it to resolve a conflict, and
  // measure the remaining duration from the clock, not the planned end.
  if (!current || !Number.isInteger(now) || !Number.isInteger(remaining) || remaining < 1
    || available(current.slot, now, remaining, fixed) !== now
    || rows.slice(0, index).some(row => row.start !== null && row.start + row.minutes > now)) {
    return blocked();
  }

  const plan = structuredClone(data);
  const timing = plan.timing ??= {};
  timing[key] = { ...timing[key], start: now, minutes: remaining };
  let cursor = now + remaining;
  let target = data.groups.indexOf(current.slot);
  let confirm = false;
  // Transferred tasks precede tasks originally in the later slot. Buffer
  // them in queue order so moving several rows doesn't reverse their order.
  const incoming = plan.groups.map((): string[] => []);
  for (const row of rows.slice(index + 1)) {
    const id = row.task.key;
    const source = data.groups.indexOf(row.slot);
    const earliest = Math.max(cursor, row.start ?? timing[id]?.start ?? 0);
    target = Math.max(target, source);
    let start: number | null = null;
    while (target < data.groups.length) {
      const slot = data.groups[target];
      start = available(slot, earliest, row.minutes, fixed);
      if (start !== null) break;
      target++;
    }
    if (start === null) return blocked();
    if (target !== source) {
      // Crossing a later manual placement would silently make it the first.
      if (data.groups.slice(source + 1, target + 1).some(slot => slot.ids.includes(id))) return blocked();
      plan.groups[source].ids = plan.groups[source].ids.filter(other => other !== id);
      incoming[target].push(id);
      confirm = true;
    } else if (start > earliest) {
      confirm = true;
    }
    timing[id] = { ...timing[id], start, minutes: row.minutes };
    cursor = start + row.minutes;
  }
  plan.groups.forEach((slot, i) => slot.ids.unshift(...incoming[i]));
  return { plan, confirm, blocked: false };
}
