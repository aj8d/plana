import { remapPassages, type PassageRange } from './passage-range';
import type { GoalColor } from './goal-colors';

export const GOAL_WORKSPACE_KEY = 'plana.goal-workspace.v1';

export type WorkspaceNote = { id: string; title: string; body: string; softBreaks?: number[] };
export type NoteText = Pick<WorkspaceNote, 'body' | 'softBreaks'>;
export type StepSource = PassageRange & { noteId: string };
export type WorkspaceStep = {
  id: string;
  source: StepSource;
  parentId: string | null;
  completedOn: string | null;
};
export type WorkspaceGoal = {
  id: string;
  title: string;
  color?: GoalColor;
  activeNoteId: string;
  notes: WorkspaceNote[];
  steps: WorkspaceStep[];
  todayIds: string[];
};
export type GoalWorkspace = { activeGoalId: string; goals: WorkspaceGoal[] };

export function newNote(id: string = crypto.randomUUID()): WorkspaceNote {
  return { id, title: '', body: '' };
}

export function newGoal(title: string, id: string = crypto.randomUUID(), note = newNote()): WorkspaceGoal {
  return { id, title, activeNoteId: note.id, notes: [note], steps: [], todayIds: [] };
}

export function sampleWorkspace(): GoalWorkspace {
  const project = newGoal('卒業制作', 'graduation', {
    id: 'review-note',
    title: 'WBSの見直し',
    body: '先生から、テスト項目をもう少し具体的にしてほしいと言われた。\n別の人が読んでも同じ手順でテストできるようにしたい。\n\nまずは、ログインに失敗する入力例を1件書く。\n入力例を書けたら、期待する結果も隣に書いてみる。',
  });
  const learning = newGoal('Web表現を学ぶ', 'web-motion', {
    id: 'motion-note',
    title: '気になる動き',
    body: 'メニューが開くときに、何が動くと気持ちよく感じるのか。\nまずは、ボタンを押したときの余韻をCSSで試してみる。\n見比べられるように、動きの長さを2通り用意する。',
  });
  return { activeGoalId: project.id, goals: [project, learning] };
}

export function readGoalWorkspace(raw: string | null): GoalWorkspace {
  try {
    const saved = raw ? JSON.parse(raw) : null;
    if (typeof saved?.activeGoalId === 'string' && Array.isArray(saved.goals) && saved.goals.length > 0
      && saved.goals.every(isWorkspaceGoal)) return saved;
  } catch { /* Use the sample if the stored snapshot cannot be read. */ }
  return sampleWorkspace();
}

function isWorkspaceGoal(goal: WorkspaceGoal | null) {
  return !!goal && typeof goal.id === 'string' && typeof goal.title === 'string'
    && typeof goal.activeNoteId === 'string' && Array.isArray(goal.notes) && goal.notes.length > 0
    && goal.notes.every(note => note && typeof note.id === 'string' && typeof note.title === 'string' && typeof note.body === 'string')
    && Array.isArray(goal.steps) && goal.steps.every(step => step && typeof step.id === 'string'
      && (step.parentId === null || typeof step.parentId === 'string')
      && (step.completedOn === null || typeof step.completedOn === 'string')
      && step.source && typeof step.source.noteId === 'string' && typeof step.source.text === 'string'
      && !!step.source.text && Number.isInteger(step.source.start) && step.source.start >= -1)
    && Array.isArray(goal.todayIds) && goal.todayIds.every(id => typeof id === 'string');
}

export function reviseWorkspaceNote(goal: WorkspaceGoal, note: WorkspaceNote, body: string, softBreaks?: number[],
  movedPassage?: (passage: PassageRange) => number | undefined): WorkspaceGoal {
  if (!movedPassage && note.body === body && (note.softBreaks ?? []).join() === (softBreaks ?? []).join()) return goal;
  const remap = remapPassages(note.body, body);
  return {
    ...goal,
    notes: goal.notes.map(entry => entry.id === note.id ? { ...entry, body, softBreaks } : entry),
    steps: goal.steps.map(step => step.source.noteId === note.id
      ? { ...step, source: { ...step.source, start: movedPassage?.(step.source) ?? remap(step.source) } }
      : step),
  };
}

export function groupStepsByParent(steps: WorkspaceStep[]) {
  const ids = new Set(steps.map(step => step.id));
  const byParent = new Map<string | null, WorkspaceStep[]>();
  for (const step of steps) {
    const parent = step.parentId && ids.has(step.parentId) ? step.parentId : null;
    const children = byParent.get(parent) ?? [];
    children.push(step);
    byParent.set(parent, children);
  }
  return byParent;
}

export function stepsFromNote(steps: WorkspaceStep[], noteId: string): WorkspaceStep[] {
  const byId = new Map(steps.map(step => [step.id, step]));
  const byParent = groupStepsByParent(steps);

  const fromNote = steps.filter(step => step.source.noteId === noteId);
  const branch = new Set(fromNote.map(step => step.id));
  const descendants = [...fromNote];
  for (const step of descendants) {
    for (const child of byParent.get(step.id) ?? []) {
      if (branch.has(child.id)) continue;
      branch.add(child.id);
      descendants.push(child);
    }
  }
  for (const step of fromNote) {
    let parentId = step.parentId;
    while (parentId && !branch.has(parentId)) {
      branch.add(parentId);
      parentId = byId.get(parentId)?.parentId ?? null;
    }
  }
  return steps.filter(step => branch.has(step.id));
}

export type TodayInsertion = { targetId: string; edge: 'before' | 'after' };

function insertTodayId(ids: string[], id: string, { targetId, edge }: TodayInsertion) {
  if (targetId === id || !ids.includes(targetId)) return ids;
  const next = ids.filter(entry => entry !== id);
  const index = next.indexOf(targetId) + (edge === 'after' ? 1 : 0);
  next.splice(index, 0, id);
  return next.length === ids.length && next.every((entry, position) => entry === ids[position]) ? ids : next;
}

export function movePlannedStep(goal: WorkspaceGoal, id: string, insertion: TodayInsertion): WorkspaceGoal {
  if (!goal.todayIds.includes(id)) return goal;
  const next = insertTodayId(goal.todayIds, id, insertion);
  return next === goal.todayIds ? goal : { ...goal, todayIds: next };
}

export function extractStep(goal: WorkspaceGoal, source: StepSource, id: string, parentId: string | null,
  schedule: boolean, today: string, insertion?: TodayInsertion): WorkspaceGoal {
  const note = goal.notes.find(entry => entry.id === source.noteId);
  if (source.start < 0 || !source.text.trim() || !note?.body.startsWith(source.text, source.start)) return goal;

  const existing = goal.steps.find(step => step.source.noteId === source.noteId
    && step.source.start === source.start && step.source.text === source.text);
  if (existing) return schedule ? planStep(goal, existing.id, today, insertion) : goal;

  const step: WorkspaceStep = { id, source, parentId, completedOn: null };
  const next = { ...goal, steps: [...goal.steps, step] };
  return schedule ? planStep(next, id, today, insertion) : next;
}

export function planStep(goal: WorkspaceGoal, id: string, today: string, insertion?: TodayInsertion): WorkspaceGoal {
  const step = goal.steps.find(entry => entry.id === id);
  if (!step || step.completedOn) return goal;
  const todayIds = goal.todayIds.filter(entry => {
    const existing = goal.steps.find(task => task.id === entry);
    return existing && (!existing.completedOn || existing.completedOn === today);
  });
  const next = insertion ? insertTodayId(todayIds, id, insertion) : todayIds;
  if (next !== todayIds) return { ...goal, todayIds: next };
  return todayIds.includes(id) ? goal : { ...goal, todayIds: [...todayIds, id] };
}
