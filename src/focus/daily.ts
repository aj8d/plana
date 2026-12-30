import { validDay } from './dates';
import type { Task, Workspace } from './types';

export const periodLabel = { morning: '午前', afternoon: '午後', evening: '夜' };
export type Period = keyof typeof periodLabel;
export const periods = Object.keys(periodLabel) as Period[];
export type PlanItem = { id: string; period: Period; time?: string } & (
  { kind: 'task'; taskId: string } | { kind: 'break'; title: string }
);
export type FixedEvent = { id: string; time: string; title: string };
export type DayPlan = { items: PlanItem[]; fixed: FixedEvent[]; targets: Record<string, string> };
export type Placement = { taskId: string; period: Period };

export function periodAt(time: string): Period {
  return time < '12:00' ? 'morning' : time < '18:00' ? 'afternoon' : 'evening';
}

const validTime = (time: string) => typeof time === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(time);

// Keep untimed work in its chosen order. Pinned events precede it until an
// earlier start time places a task or break ahead of the event.
export function periodRows(plan: DayPlan, period: Period): (PlanItem | FixedEvent)[] {
  const events = plan.fixed.filter(f => periodAt(f.time) === period).sort((a, b) => a.time.localeCompare(b.time));
  const rows: (PlanItem | FixedEvent)[] = plan.items.filter(i => i.period === period);
  for (const event of events.reverse()) {
    let at = rows.length;
    while (at && (rows[at - 1].time ?? event.time) >= event.time) at--;
    rows.splice(at, 0, event);
  }
  return rows;
}

export function newId() {
  return globalThis.crypto?.randomUUID?.() ?? Date.now().toString(36) + Math.random().toString(36).slice(2);
}

// A day is a separate commitment. Ordering today's work must never rewrite
// the roadmap, the original scheduled date, or a previous day's plan.
export function getPlan(data: Workspace, day: string): DayPlan {
  return data.plans?.[day] ?? { items: [], fixed: [], targets: {} };
}

export function savePlan(data: Workspace, day: string, plan: DayPlan): Workspace {
  return { ...data, plans: { ...data.plans, [day]: plan } };
}

export function setTarget(data: Workspace, day: string, taskId: string, value: string): Workspace {
  const plan = getPlan(data, day);
  const targets = { ...plan.targets };
  if (value.trim()) targets[taskId] = value.trim();
  else delete targets[taskId];
  return savePlan(data, day, { ...plan, targets });
}

export function candidates(data: Workspace, today: string): Task[] {
  const scheduled = new Set(getPlan(data, today).items.filter(i => i.kind === 'task').map(i => i.taskId));
  const rank = (task: Task) => task.day && task.day > today ? 4
    : task.id === data.currentId ? 0 : task.day === today ? 1 : task.day ? 2 : 3;
  return data.tasks.filter(t => !t.doneOn && !scheduled.has(t.id)).sort((a, b) => rank(a) - rank(b));
}

export function moveItem(plan: DayPlan, item: PlanItem, beforeId?: string): DayPlan {
  if (item.id === beforeId) return plan;
  const items = plan.items.filter(i => i.id !== item.id);
  const index = items.findIndex(i => i.period === item.period && i.id === beforeId);
  let at = index < 0 ? items.length : index;
  if (item.time !== undefined) {
    if (!validTime(item.time) || periodAt(item.time) !== item.period) return plan;
    // Move only this item, and only as far as needed to respect start times.
    for (const [i, row] of items.entries()) {
      if (row.period !== item.period || !row.time) continue;
      if (row.time < item.time) at = Math.max(i + 1, at);
      if (row.time > item.time) at = Math.min(i, at);
    }
  }
  items.splice(at, 0, item);
  items.sort((a, b) => periods.indexOf(a.period) - periods.indexOf(b.period));
  return { ...plan, items };
}

export function setItemTime(plan: DayPlan, id: string, time?: string): DayPlan {
  const index = plan.items.findIndex(i => i.id === id);
  if (index < 0 || plan.items[index].time === time) return plan;
  const item = plan.items[index];
  return moveItem(plan, { ...item, time, period: time ? periodAt(time) : item.period }, plan.items[index + 1]?.id);
}

export function removeItem(plan: DayPlan, id: string): DayPlan {
  return { ...plan, items: plan.items.filter(i => i.id !== id) };
}

export function addPlacements(plan: DayPlan, picks: Placement[]) {
  let next = plan;
  for (const { taskId, period } of picks) {
    if (!next.items.some(i => i.id === taskId))
      next = moveItem(next, { id: taskId, kind: 'task', taskId, period });
  }
  return next;
}

export function prunePlans(data: Workspace): Workspace {
  if (!data.plans) return data;
  const ids = new Set(data.tasks.map(t => t.id));
  const plans = Object.fromEntries(Object.entries(data.plans).map(([day, plan]) => [day, {
    ...plan,
    items: plan.items.filter(i => i.kind === 'break' || ids.has(i.taskId)),
    targets: Object.fromEntries(Object.entries(plan.targets).filter(([id]) => ids.has(id))),
  }]));
  return { ...data, plans };
}

export function validPlans(plans: Workspace['plans'], ids: ReadonlyMap<string, string>): boolean {
  if (plans === undefined) return true;
  if (!plans || typeof plans !== 'object' || Array.isArray(plans)) return false;
  return Object.entries(plans).every(([day, plan]) => {
    if (!validDay(day) || !Array.isArray(plan.items) || !Array.isArray(plan.fixed)
      || !plan.targets || typeof plan.targets !== 'object' || Array.isArray(plan.targets)) return false;
    const all = [...plan.items, ...plan.fixed];
    return all.every(i => typeof i.id === 'string') && new Set(all.map(i => i.id)).size === all.length
      && plan.items.every(i => periods.includes(i.period)
        && (i.time === undefined || (validTime(i.time) && periodAt(i.time) === i.period))
        && (i.kind === 'task'
        ? i.id === i.taskId && ids.has(i.taskId) : i.kind === 'break' && typeof i.title === 'string'))
      && plan.fixed.every(i => typeof i.title === 'string' && validTime(i.time))
      && Object.entries(plan.targets).every(([id, text]) => ids.has(id) && typeof text === 'string');
  });
}
