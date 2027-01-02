import { registerGoal, sameTitle, type FirstDay } from '../focus/journey';
import { empty } from '../focus/workspace';
import { validDay } from '../focus/dates';

export const previousKey = 'plana.tabs.personal.1';
export const personalKey = 'plana.tabs.ai.1';
export const palette = ['#32957e', '#5278b4', '#9770c2', '#cf8752', '#d16c83', '#78808d'];
export const defaultLevels = ['簡単', '普通', '難しい'].map((label, i) => ({
  label, value: [25, 50, 100][i], color: palette[i],
}));

type Task = {
  key: string; id: string; pi: number; parent: string | null; title: string;
  memo: string; due: string; createdOn: string;
  level: number; weight: number; weightLabel: string; color: string;
  day: boolean; active?: boolean; done: boolean; doneOn?: string; before: string[];
  plannedOn?: string; startDate?: string; bin?: number;
  reports?: { day: string; time: string; text: string; title: string; savedAt?: number; next?: string; manualNext?: boolean }[];
};
type Group = { id: string; name: string; sky: string; start: string; end: string; ids: string[] };
type DayRow = Pick<Task, 'key' | 'title' | 'pi' | 'done'> & { slot: string; planned: boolean };
export type Personal = {
  preferences?: { startPage: 'home' | 'day'; checkInMinutes: number; showLastReport: boolean };
  timing?: Record<string, { minutes: number; start?: number; step?: string }>;
  fixed?: { id: string; title: string; start: number; end: number }[];
  currentWork?: { day: string; key: string };
  dayTemplate?: Group[];
  tasks: Task[]; levels: typeof defaultLevels; serial: number; groups: Group[];
  journal: { day: string; entries: Record<string, DayRow[]> };
};

export function blankPlanner(day: string): Personal {
  return {
    tasks: [], levels: structuredClone(defaultLevels), serial: 1,
    groups: [
      { id: 'am', name: '午前', sky: 'rise', start: '09:00', end: '12:00', ids: [] },
      { id: 'pm', name: '午後', sky: 'blue', start: '13:00', end: '17:00', ids: [] },
      { id: 'night', name: '夜', sky: 'moon', start: '19:00', end: '22:00', ids: [] },
    ],
    journal: { day, entries: {} },
  };
}

type Draft = Omit<Task, 'id' | 'key'>;

export function draftTask(data: Personal, title: string, parent: Task | undefined, day: string): Draft {
  const weight = data.levels[1];
  return {
    pi: parent?.pi ?? -1, parent: parent?.key ?? null, title,
    memo: '', due: '', createdOn: day,
    level: 1, weight: weight.value, weightLabel: weight.label, color: weight.color,
    day: true, done: false, before: [],
  };
}

// A cancelled draft must never claim an ID or appear in a day snapshot.
export function taskRecord(data: Personal, draft: Draft): Task {
  const key = 'u' + data.serial++;
  return { ...draft, key, id: key };
}

// Save a snapshot with the placement, even if the tab closes before the board mounts.
function recordDay(data: Personal) {
  const { journal, groups, tasks } = data;
  const byKey = new Map(tasks.map(t => [t.key, t]));
  const rows = new Map<string, DayRow>();
  function append(t: Task, slot = '') {
    if (t.bin || t.id === 'root') return;
    const done = t.done && t.doneOn === journal.day;
    const planned = !!slot || t.plannedOn === journal.day;
    if (!planned && !done) return;
    const row = rows.get(t.key);
    if (row) {
      if (slot) row.slot += '・' + slot;
      return;
    }
    rows.set(t.key, { key: t.key, title: t.title, pi: t.pi, slot, planned, done });
  }
  for (const group of groups) {
    for (const key of group.ids) {
      const task = byKey.get(key);
      if (task?.day) append(task, group.name);
    }
  }
  for (const task of tasks) append(task);
  journal.entries[journal.day] = Array.from(rows.values());
}

export function changeDay(data: Personal, day: string) {
  if (data.journal.day === day) return false;
  data.journal.day = day;
  delete data.currentWork;
  delete data.timing;
  delete data.fixed;
  if (data.dayTemplate) {
    // The board holds a reference to the groups array even across midnight.
    data.groups.splice(0, data.groups.length, ...data.dayTemplate);
    delete data.dayTemplate;
  }
  for (const group of data.groups) group.ids = [];
  for (const task of data.tasks) {
    if (task.plannedOn === day && !task.done && !task.bin) task.day = true;
  }
  return true;
}

export const periodIds = { morning: 'am', afternoon: 'pm', evening: 'night' };

// Reuse JourneySetup's registration rules for separate actions, current step and
// explicit completions. The board owns the result; there is no second live copy.
export function addRoadmap(previous: Personal, day: string, input: FirstDay, slotId = periodIds[input.period]) {
  const goals = previous.tasks.filter(t => t.id === 'root');
  if (goals.some(g => sameTitle(g.title, input.goal))) throw new Error('同じ目標がすでにあります。');
  const plan = registerGoal(empty, day, input);
  const [goal] = plan.goals;
  if (!goal || !plan.currentId) throw new Error('目標と今日の作業を確認してください。');

  const data = structuredClone(previous);
  changeDay(data, day);
  const pi = goals.length;
  const root = taskRecord(data, draftTask(data, goal.title, undefined, day));
  Object.assign(root, { key: 'g' + pi + '-root', id: 'root', pi, day: false, memo: goal.purpose || '' });
  data.tasks.push(root);

  const added = new Map<string, Task>();
  let prior: Task | undefined;
  for (const task of plan.tasks) {
    const parent = task.parentId ? added.get(task.parentId) : root;
    const next = taskRecord(data, draftTask(data, task.title, parent, day));
    next.active = next.day = task.id === plan.currentId;
    next.done = !!task.doneOn;
    if (task.doneOn) next.doneOn = task.doneOn;
    if (parent === root) {
      if (prior) next.before = [prior.key];
      prior = next;
    }
    if (next.active) {
      next.memo = input.target.trim();
      data.groups.find(g => g.id === slotId)?.ids.push(next.key);
    }
    added.set(task.id, next);
    data.tasks.push(next);
  }
  return data;
}

// Keep the former fields in their original reading order. The combined memo
// only reaches storage on the next ordinary save, with the same stale-tab guard.
function mergeLegacyMemo(task: Task & { aim?: string }) {
  const { aim = '', memo = '' } = task;
  task.memo = memo;
  if (aim.trim() && aim.trim() !== memo.trim()) {
    task.memo = memo.trim() ? aim + '\n\n' + memo : aim;
  }
  delete task.aim;
}

function validPlanner(data: Personal) {
  if (!Array.isArray(data.levels) || data.levels.length < defaultLevels.length
    || !data.levels.every(w => typeof w.label === 'string' && w.label.trim()
      && Number.isFinite(w.value) && w.value >= 0 && /^#[a-f0-9]{6}$/i.test(w.color))) return false;
  if (!Array.isArray(data.tasks) || !Number.isSafeInteger(data.serial)
    || !Array.isArray(data.groups) || !validDay(data.journal?.day)
    || !Array.isArray(data.journal.entries[data.journal.day])) return false;
  const minute = (n: number) => Number.isInteger(n) && n >= 0 && n < 1440;
  if (data.timing !== undefined && (!data.timing || typeof data.timing !== 'object' || Array.isArray(data.timing)
    || Object.entries(data.timing).some(([key, t]) => !/^u\d+$/.test(key) || !t || !Number.isInteger(t.minutes)
      || t.minutes < 1 || t.minutes > 1440 || (t.start != null && !minute(t.start))
      || (t.step != null && typeof t.step !== 'string')))) return false;
  if (data.fixed !== undefined && (!Array.isArray(data.fixed)
    || data.fixed.some(f => !f || typeof f.id !== 'string' || typeof f.title !== 'string'
      || !minute(f.start) || !(minute(f.end) || f.end === 1440) || f.end <= f.start))) return false;
  const roots = data.tasks.filter(t => t.id === 'root');
  if (!roots.length || roots.some((g, i) => g.pi !== i || g.key !== 'g' + i + '-root' || g.parent !== null)) return false;
  const tasks = new Map(data.tasks.map(t => [t.key, t]));
  if (tasks.size !== data.tasks.length) return false;
  for (const t of data.tasks) {
    if (typeof t.title !== 'string' || !Array.isArray(t.before) ||
      ('memo' in t && typeof t.memo !== 'string') || ('aim' in t && typeof t.aim !== 'string') ||
      (t.id !== 'root' && (!/^u\d+$/.test(t.key) || t.id !== t.key))) return false;
    let ancestor = t;
    for (let count = 0; ancestor.parent; count++) {
      const parent = tasks.get(ancestor.parent);
      if (count >= tasks.size || !parent || parent.pi !== t.pi) return false;
      ancestor = parent;
    }
    if (t.pi !== -1 && ancestor !== roots[t.pi]) return false;
  }
  const validGroup = (g: Group) => g && /^(am|pm|night|new\d+)$/.test(g.id) && typeof g.name === 'string'
    && ['rise', 'blue', 'moon', 'dusk', 'leaf'].includes(g.sky) && Array.isArray(g.ids)
    && [g.start, g.end].every(t => /^([0-2]\d:[0-5]\d)?$/.test(t));
  return data.groups.every(validGroup) && (data.dayTemplate === undefined ||
    (Array.isArray(data.dayTemplate) && data.dayTemplate.every(g => validGroup(g) && !g.ids.length)));
}

type PlannerStorage = Pick<Storage, 'getItem' | 'setItem'> & Partial<Pick<Storage, 'removeItem'>>;

// A single write covers the tree, slots and dated history. Never replace an
// unreadable save or overwrite another tab's changes with a stale snapshot.
export function openPlanner(storage: PlannerStorage) {
  let raw = storage.getItem(personalKey);
  const data: Personal | null = raw === null ? null : JSON.parse(raw);
  if (raw !== null && (!data || !validPlanner(data))) throw new Error('保存データを読み取れません。');
  data?.tasks.forEach(mergeLegacyMemo);
  function checkCurrent() {
    if (storage.getItem(personalKey) !== raw) {
      throw new Error('別のタブで更新されています。再読み込みしてください。');
    }
  }
  function save(next: Personal) {
    checkCurrent();
    recordDay(next);
    const value = JSON.stringify(next);
    if (raw === value) return;
    storage.setItem(personalKey, value);
    raw = value;
  }
  function reset() {
    checkCurrent();
    if (raw === null || !storage.removeItem) throw new Error('保存データを削除できません。');
    storage.removeItem(personalKey);
    // Keep raw so pending callbacks from this page fail checkCurrent after removal.
  }
  return { data, save, reset };
}
