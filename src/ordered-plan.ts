import { clockTime, readLegacyPlan } from './day-plan';
import { findTask, isWorkspace, type Task } from './model';
import { localDay, validDay } from './today-schedule';

export const ORDERED_PLAN_KEY = 'plana.portfolio-plan.v2';
export type Effort = 'light' | 'medium' | 'heavy';
export type CueType = 'routine' | 'time' | 'completion';
export type TaskItem = {
  kind: 'task';
  id: string;
  done: boolean;
  start: string;
  cueId: string | null;
  duration?: number; // An estimate specific to a migrated occurrence.
};
export type CueItem = { kind: 'cue'; id: string; cueType: CueType; value: string };
export type PlanItem = TaskItem | CueItem;
export type OrderedPlan = {
  version: 2;
  root: Task;
  estimates: Record<string, number>;
  efforts: Record<string, Effort>;
  days: Record<string, PlanItem[]>;
};

const effortLabels: Record<Effort, string> = { light: '軽い', medium: '普通', heavy: '重い' };
export const effortLabel = (effort: Effort) => effortLabels[effort];
const validClock = (value: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

export function makeTaskItem(id: string): TaskItem {
  return { kind: 'task', id, start: '', done: false, cueId: null };
}

export function makeCueItem(cueType: CueType, value: string): CueItem {
  return { kind: 'cue', id: 'cue-' + crypto.randomUUID(), cueType, value: value.trim() };
}

export function cueLabel(cue: CueItem, root: Task): string {
  if (cue.cueType === 'time') return cue.value + 'になったら';
  if (cue.cueType === 'completion') return '「' + (findTask(root, cue.value)?.title ?? '作業') + '」が終わったら';
  return cue.value;
}

function validItem(item: unknown, root: Task): item is PlanItem {
  if (!isRecord(item) || typeof item.id !== 'string' || !item.id.trim()) return false;
  const node = findTask(root, item.id);
  if (item.kind === 'task') {
    return !!node && typeof item.done === 'boolean' && typeof item.start === 'string' &&
      (item.start === '' || validClock(item.start)) && (item.cueId === null || typeof item.cueId === 'string') &&
      (item.duration === undefined || (typeof item.duration === 'number' && Number.isInteger(item.duration) && item.duration > 0));
  }
  if (item.kind !== 'cue' || node || typeof item.value !== 'string' || !item.value.trim()) return false;
  if (item.cueType === 'time') return validClock(item.value);
  if (item.cueType === 'completion') return !!findTask(root, item.value);
  return item.cueType === 'routine';
}

function canLink(taskId: string, cue: PlanItem | undefined) {
  return cue?.kind === 'cue' && !(cue.cueType === 'completion' && cue.value === taskId);
}

// Conditions belong to a day's explicit cue, irrespective of adjacency.
function cleanLinks(items: PlanItem[]): PlanItem[] {
  const cues = new Map(items.filter(item => item.kind === 'cue').map(cue => [cue.id, cue]));
  return items.map(item => item.kind === 'task' && item.cueId !== null && !canLink(item.id, cues.get(item.cueId))
    ? { ...item, cueId: null } : item);
}

function readOrdered(raw: string): OrderedPlan | undefined {
  const value: unknown = JSON.parse(raw);
  if (!isRecord(value) || value.version !== 2) return;
  const workspace = { version: 1, root: value.root };
  if (!isWorkspace(workspace)) return;
  const { root } = workspace;
  const days: OrderedPlan['days'] = {};
  for (const [day, stored] of Object.entries(isRecord(value.days) ? value.days : {})) {
    if (!validDay(day) || !Array.isArray(stored)) continue;
    const ids = new Set<string>();
    const items: PlanItem[] = [];
    for (const item of stored) {
      if (validItem(item, root) && !ids.has(item.id)) {
        ids.add(item.id);
        items.push(item);
      }
    }
    days[day] = cleanLinks(items);
  }
  const estimates: OrderedPlan['estimates'] = Object.create(null);
  const efforts: OrderedPlan['efforts'] = Object.create(null);
  if (isRecord(value.estimates)) {
    for (const [id, minutes] of Object.entries(value.estimates)) {
      if (findTask(root, id) && typeof minutes === 'number' && Number.isInteger(minutes) && minutes > 0) {
        estimates[id] = minutes;
      }
    }
  }
  if (isRecord(value.efforts)) {
    for (const [id, effort] of Object.entries(value.efforts)) {
      if (findTask(root, id) && (effort === 'light' || effort === 'medium' || effort === 'heavy')) {
        efforts[id] = effort;
      }
    }
  }
  return { version: 2, root, estimates, efforts, days };
}

export function loadOrderedPlan(raw: string | null, legacyRaw: string | null, day = localDay()): OrderedPlan {
  if (raw) {
    try {
      const saved = readOrdered(raw);
      if (saved) return saved;
    } catch { /* Fall back to the original portfolio save. */ }
  }
  const legacy = legacyRaw ? readLegacyPlan(legacyRaw) : undefined;
  if (legacy) {
    const { root, estimates, slots } = legacy;
    const days: OrderedPlan['days'] = {};
    // Array.sort is stable, so untimed tasks keep their previous relative order.
    for (const slot of [...slots].sort((a, b) => (a.start ?? Infinity) - (b.start ?? Infinity))) {
      const items = days[slot.day] ??= [];
      if (items.some(item => item.id === slot.id)) continue;
      items.push({ ...makeTaskItem(slot.id), done: findTask(root, slot.id)!.completed, duration: slot.duration,
        start: slot.start === null ? '' : clockTime(slot.start) });
    }
    return { version: 2, root, estimates, efforts: Object.create(null), days };
  }
  const examples: [string, string, number, Effort][] = [
    ['works', '作品を3つ選ぶ', 30, 'medium'], ['research', '参考サイトを調べる', 30, 'light'],
    ['outline', 'トップページの構成を考える', 45, 'medium'], ['design', 'デザインを作成する', 60, 'heavy'],
    ['readme', 'READMEを書く', 30, 'light'],
  ];
  const root: Task = {
    id: 'portfolio', title: 'ポートフォリオを制作する', note: '', completed: false,
    children: examples.map(([id, title]) => ({ id, title, completed: false, children: [], note: '' })),
  };
  const estimates = Object.fromEntries(examples.map(([id, , minutes]) => [id, minutes]));
  const efforts = Object.fromEntries(examples.map(([id, , , effort]) => [id, effort]));
  const dinner: CueItem = { kind: 'cue', id: 'cue-dinner', cueType: 'routine', value: '夕食を食べ終えたら' };
  return { version: 2, root, estimates, efforts,
    days: { [day]: [makeTaskItem('research'), dinner, { ...makeTaskItem('works'), cueId: dinner.id }, makeTaskItem('design')] } };
}

function replaceDay(plan: OrderedPlan, day: string, items: PlanItem[]): OrderedPlan {
  return { ...plan, days: { ...plan.days, [day]: items } };
}

// The same anchor is used for a drop preview, pointer release and keyboard move.
export function insertItem(plan: OrderedPlan, day: string, candidate: PlanItem, beforeId: string | null = null): OrderedPlan {
  if (!validDay(day) || !validItem(candidate, plan.root) || candidate.id === beforeId) return plan;
  const items = plan.days[day] ?? [];
  const existing = items.find(item => item.id === candidate.id);
  if (existing && existing.kind !== candidate.kind) return plan;
  const rest = items.filter(item => item !== existing);
  const nextIndex = beforeId === null ? rest.length : rest.findIndex(item => item.id === beforeId);
  if (nextIndex < 0 || (existing && items.indexOf(existing) === nextIndex)) return plan;
  rest.splice(nextIndex, 0, existing ?? candidate);
  return replaceDay(plan, day, cleanLinks(rest));
}

export function removeItem(plan: OrderedPlan, day: string, id: string): OrderedPlan {
  if (!validDay(day)) return plan;
  const items = plan.days[day];
  if (!items?.some(item => item.id === id)) return plan;
  return replaceDay(plan, day, cleanLinks(items.filter(item => item.id !== id)));
}

export function transferItems(plan: OrderedPlan, fromDay: string, toDay: string, ids: readonly string[]): OrderedPlan {
  if (!validDay(fromDay) || !validDay(toDay) || fromDay === toDay) return plan;
  const source = plan.days[fromDay] ?? [];
  const destination = plan.days[toDay] ?? [];
  const requested = new Set(ids);
  const occupied = new Set(destination.map(item => item.id));
  const moving = source.filter(item => requested.has(item.id) && !occupied.has(item.id));
  if (!moving.length) return plan;
  const moved = new Set(moving.map(item => item.id));
  return { ...plan, days: { ...plan.days,
    [fromDay]: cleanLinks(source.filter(item => !moved.has(item.id))),
    [toDay]: [...destination, ...cleanLinks(moving)],
  } };
}

export function updateTaskItem(plan: OrderedPlan, day: string, id: string, patch: Partial<Pick<TaskItem, 'start' | 'cueId' | 'done'>>): OrderedPlan {
  if (!validDay(day)) return plan;
  const items = plan.days[day] ?? [];
  const current = items.find(item => item.id === id);
  if (current?.kind !== 'task') return plan;
  const next = { ...current, ...patch };
  if (!validItem(next, plan.root) || (next.cueId !== null && !canLink(id, items.find(item => item.id === next.cueId)))) return plan;
  if (next.done === current.done && next.start === current.start && next.cueId === current.cueId) return plan;
  return replaceDay(plan, day, items.map(item => item === current ? next : item));
}

export function updateCueItem(plan: OrderedPlan, day: string, id: string, cueType: CueType, value: string): OrderedPlan {
  if (!validDay(day)) return plan;
  const items = plan.days[day] ?? [];
  const current = items.find(item => item.id === id);
  if (current?.kind !== 'cue') return plan;
  const next = { ...current, cueType, value: value.trim() };
  if ((next.cueType === current.cueType && next.value === current.value) || !validItem(next, plan.root)) return plan;
  return replaceDay(plan, day, cleanLinks(items.map(item => item === current ? next : item)));
}

export function setEffort(plan: OrderedPlan, id: string, effort: Effort): OrderedPlan {
  if (!Object.hasOwn(effortLabels, effort) || !findTask(plan.root, id) || (plan.efforts[id] ?? 'medium') === effort) return plan;
  const efforts: OrderedPlan['efforts'] = Object.assign(Object.create(null), plan.efforts);
  efforts[id] = effort;
  return { ...plan, efforts };
}
