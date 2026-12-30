import { getPlan, newId as id, periodAt, prunePlans, type DayPlan } from './daily';
import { noteText, snapshot } from './handoff';
import { dayLabel, shiftDay, validDay } from './dates';
import type { Change, Entry, Goal, ReportContext, Review, Task, Workspace } from './types';

export const empty: Workspace = { goals: [], tasks: [], currentId: null, activeGoalId: null, reports: [] };

export function sample(today: string, now?: Date): Workspace {
  const goal = { id: 'demo', title: '卒業制作で Plana を実演する', doneOn: null };
  const steps = [
    'アプリの要件をまとめる', 'ログインの流れを決める', '画面レイアウトを決める',
    'ログイン画面の見た目を整える', '入力欄と送信ボタンをつなぐ', 'ログインの動作を確認する',
    'デモ用のデータを準備する', '発表をリハーサルする',
  ];
  const tasks = steps.map((title, i) => {
    const day = shiftDay(today, i < 4 ? i - 3 : i - 2);
    return { id: 'demo-' + i, goalId: goal.id, title, parentId: null, day,
      doneOn: i < 3 ? day : null, note: i === 3 ? '入力欄の配置まで決めた。次は送信ボタンの位置と余白を調整する。' : '' };
  });
  // Seed just the first visit to the sample. Never shift saved plans on reload.
  const plan: DayPlan = { fixed: [], items: [], targets: {} };
  if (now) {
    const start = Math.ceil((now.getHours() * 60 + now.getMinutes() + 30) / 15) * 15;
    const hhmm = (mins: number) => String(Math.floor(mins / 60)).padStart(2, '0') + ':' + String(mins % 60).padStart(2, '0');
    if (start < 1440) {
      const time = hhmm(start);
      plan.items.push({ id: 'demo-rest', kind: 'break', title: '休憩', time, period: periodAt(time) });
    }
    if (start + 15 < 1440) {
      plan.fixed.push({ id: 'demo-meeting', time: hhmm(start + 15), title: 'チームで進捗を共有する' });
    }
  }
  return { goals: [goal], tasks, plans: now ? { [today]: plan } : undefined, currentId: tasks[3].id, activeGoalId: goal.id, reports: [
    { id: 'first', day: shiftDay(today, -1), goalId: goal.id, text: tasks[3].note, summary: ['完了　' + tasks[2].title] },
  ] };
}

export function context(data: Workspace, today: string): ReportContext {
  const goal = data.goals.find(g => g.id === data.activeGoalId) ?? null;
  return { today, goal, targets: getPlan(data, today).targets, current: data.tasks.find(t => t.id === data.currentId) ?? null,
    tasks: data.tasks.filter(t => t.goalId === goal?.id),
    recent: data.reports.filter(r => r.goalId === goal?.id || r.relatedGoalId === goal?.id || !r.goalId).slice(0, 5) };
}

// The order in storage is chronological. A user-selected task stays pinned until it
// is done. Simply scrolling through the trail never changes the task being worked on.
export function focus(data: Workspace, goalId = data.activeGoalId, currentId = data.currentId): Workspace {
  const activeGoalId = data.goals.find(g => g.id === goalId)?.id ?? data.goals[0]?.id ?? null;
  const open = data.tasks.filter(t => t.goalId === activeGoalId && !t.doneOn);
  const switching = activeGoalId !== data.activeGoalId;
  const resume = switching && data.goals.find(g => g.id === activeGoalId)?.resumeId;
  // A completed first step should not send the user back to an unrelated
  // earlier milestone. An explicitly chosen task and today's plan take priority.
  const justFinished = !switching && data.tasks.find(t => t.id === data.currentId && t.doneOn);
  const parent = justFinished && open.find(t => t.id === justFinished.parentId);
  const following = justFinished && data.tasks.slice(data.tasks.indexOf(justFinished) + 1)
    .find(t => t.goalId === activeGoalId && !t.doneOn);
  const current = open.find(t => t.id === currentId) ?? open.find(t => t.id === resume)
    ?? (parent || following || open[0]);
  const goals = !switching ? data.goals : data.goals.map(g => {
    if (g.id === data.activeGoalId && data.currentId) return { ...g, resumeId: data.currentId };
    if (g.id !== activeGoalId || !g.resumeId) return g;
    const { resumeId, ...active } = g;
    return active;
  });
  return { ...data, goals, activeGoalId, currentId: current?.id ?? null };
}

export function putGoal(data: Workspace, goal: Goal) {
  if (goal.id) return { ...data, goals: data.goals.map(g => g.id === goal.id ? { ...g, ...goal } : g) };
  const created = { ...goal, id: id() };
  return focus({ ...data, goals: [...data.goals, created] }, created.id);
}

export function putTask(data: Workspace, task: Task) {
  if (task.id) {
    const tasks = data.tasks.map(t => t.id === task.id ? task : t);
    return focus({ ...data, tasks });
  }
  const created = { ...task, id: id() };
  const tasks = [...data.tasks];
  const index = task.parentId ? branchEnd(tasks, task.parentId) : tasks.length;
  tasks.splice(index, 0, created);
  const preferred = task.parentId === data.currentId && task.parentId ? created.id : data.currentId;
  return focus({ ...data, tasks }, task.goalId, preferred);
}

// Keep a subtree together, both when the user moves it and when inserting a sibling.
function branchEnd(tasks: Task[], parent: string) {
  const branch = new Set([parent]);
  let i = tasks.findIndex(t => t.id === parent) + 1;
  while (i < tasks.length && branch.has(tasks[i].parentId ?? '')) branch.add(tasks[i++].id);
  return i;
}

export function moveTask(data: Workspace, taskId: string, offset: 1 | -1): Workspace {
  const task = data.tasks.find(t => t.id === taskId);
  if (!task) return data;
  const siblings = data.tasks.filter(t => t.goalId === task.goalId && t.parentId === task.parentId);
  const to = siblings[siblings.indexOf(task) + offset];
  if (!to) return data;
  const tasks = [...data.tasks];
  const start = tasks.indexOf(task);
  const group = tasks.splice(start, branchEnd(tasks, taskId) - start);
  tasks.splice(offset === -1 ? tasks.indexOf(to) : branchEnd(tasks, to.id), 0, ...group);
  return { ...data, tasks };
}

export function removeItem(data: Workspace, kind: 'goal' | 'task', target: string) {
  if (kind === 'goal') return prunePlans(focus({ ...data,
    goals: data.goals.filter(g => g.id !== target), tasks: data.tasks.filter(t => t.goalId !== target) }));
  const parent = data.tasks.find(t => t.id === target)?.parentId ?? null;
  const tasks = data.tasks.filter(t => t.id !== target).map(t => t.parentId === target ? { ...t, parentId: parent } : t);
  return prunePlans(focus({ ...data, tasks }));
}

const normalize = (s: string) => s.normalize('NFKC').toLowerCase().replace(/[\s。]+/g, '');
export function describe(action: Change) {
  const label = { task: '追加', complete: '完了', progress: '経過', schedule: '予定', goal: '目標' }[action.kind];
  return label + '　' + action.title + (action.day ? '（' + dayLabel(action.day) + '）' : '');
}

// Only checked changes reach here. Existing tasks are identified by id in the
// original goal; a proposed new goal can never absorb or complete other tasks.
export function record(data: Workspace, text: string, changes: Change[], today: string): Workspace {
  const original = data.activeGoalId;
  const goal = changes.find(c => c.kind === 'goal');
  let next = data;
  if (goal) {
    const match = data.goals.find(g => normalize(g.title) === normalize(goal.title));
    next = match ? focus(data, match.id) : putGoal(data, { id: '', title: goal.title, doneOn: null });
  }
  if (!next.activeGoalId && changes.some(c => c.kind === 'task' || c.kind === 'complete')) {
    next = putGoal(next, { id: '', title: '日々のタスク', doneOn: null });
  }
  let suggested: string | null = null;
  const tasks = [...next.tasks];
  const summary: string[] = [];
  const reviews: Review[] = [];
  const targets = getPlan(data, today).targets;
  if (goal) summary.push(describe(goal));
  for (const c of changes) {
    if (c.kind === 'goal' || !c.title.trim()) continue;
    const day = c.day && validDay(c.day) ? c.day : null;
    let i = c.taskId ? tasks.findIndex(t => t.id === c.taskId && t.goalId === original) : -1;
    if (c.taskId && i < 0) continue;
    if (!c.taskId && (c.kind === 'task' || c.kind === 'complete')) {
      i = tasks.findIndex(t => t.goalId === next.activeGoalId && normalize(t.title) === normalize(c.title));
      if (i < 0 && next.activeGoalId) {
        const created = { id: id(), goalId: next.activeGoalId, title: c.title, parentId: null,
          doneOn: c.kind === 'complete' ? today : null, day, note: '' };
        tasks.push(created);
        if (!created.doneOn) suggested ??= created.id;
        summary.push(describe(c));
        continue;
      }
    }
    const match = tasks[i];
    if (match && match.doneOn) continue;
    if (c.kind === 'progress' || c.kind === 'complete') {
      if (!match && c.kind === 'progress') {
        summary.push('報告　' + (c.handoff ? noteText(c.handoff) : c.title));
        continue;
      }
      if (match) {
        const review = snapshot(match, c, targets[match.id] ?? '');
        reviews.push(review);
        tasks[i] = {
          ...match,
          doneOn: c.kind === 'complete' ? today : null,
          note: c.handoff ? noteText(review) || match.note : c.kind === 'progress' ? c.title : match.note,
        };
      }
    } else if (!match) continue;
    else if (day) {
      tasks[i] = { ...match, day };
      suggested ??= match.id;
    } else continue;
    summary.push(describe(c));
  }
  // A single report may also introduce a new goal. Keep it discoverable in both
  // places and stay on the ongoing work unless the new goal has a new task.
  const entry: Entry = { id: id(), day: today, text, goalId: next.activeGoalId, summary };
  if (reviews.length) entry.reviews = reviews;
  if (original && original !== next.activeGoalId && changes.some(c => c.taskId)) {
    entry.relatedGoalId = original;
    if (!changes.some(c => c.kind === 'task')) next = focus(next, original, data.currentId);
  }
  const current = tasks.find(t => t.id === next.currentId);
  const saved = focus({ ...next, tasks, reports: [entry, ...next.reports] }, next.activeGoalId,
    current?.doneOn || !current ? suggested : current.id);
  return followPlan(data, saved, today);
}

// Follow the user's day order only when the active planned task was finished.
// Merely editing a plan or another task must not change the current work.
export function followPlan(before: Workspace, after: Workspace, day: string) {
  if (before.activeGoalId !== after.activeGoalId || !before.currentId ||
      !after.tasks.find(t => t.id === before.currentId)?.doneOn) return after;
  const order = getPlan(after, day).items.filter(i => i.kind === 'task').map(i => i.taskId);
  const index = order.indexOf(before.currentId);
  if (index < 0) return after;
  const open = new Map(after.tasks.filter(t => !t.doneOn).map(t => [t.id, t]));
  const nextId = [...order.slice(index + 1), ...order.slice(0, index)].find(id => open.has(id));
  const task = nextId && open.get(nextId);
  return task ? focus(after, task.goalId, task.id) : after;
}
