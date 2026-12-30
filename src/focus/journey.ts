import { addPlacements, getPlan, newId, savePlan, setTarget, type Period } from './daily';
import { focus } from './workspace';
import type { Goal, Task, Workspace } from './types';
import type { RoadmapDraft } from './setupNano';

export const sameTitle = (a: string, b: string) => {
  const key = (s: string) => s.normalize('NFKC').toLowerCase().replace(/[\s。]+/g, '');
  return key(a) === key(b);
};

export type FirstDay = {
  goal: string; purpose: string; steps: string[]; current: number;
  action: string; target: string; period: Period; closeEarlier: boolean;
};

// An accepted suggestion splits one gap. Only gaps before it in time move
// one position farther from the goal. Unaccepted proposals are never tasks.
export function acceptProposal(draft: RoadmapDraft, gap: number): RoadmapDraft {
  const item = draft.proposals.find(p => p.gap === gap);
  if (!item) return draft;
  const steps = [...draft.steps];
  steps.splice(steps.length - gap, 0, item.title);
  return { ...draft, steps, proposals: draft.proposals.filter(p => p !== item)
    .map(p => p.gap > gap ? { ...p, gap: p.gap + 1 } : p) };
}

export function startToday(data: Workspace, day: string, taskId: string, target: string, period: Period) {
  const task = data.tasks.find(t => t.id === taskId && !t.doneOn);
  if (!task) return data;
  const plan = addPlacements(getPlan(data, day), [{ taskId, period }]);
  const selected = focus(savePlan(data, day, plan), task.goalId, taskId);
  return setTarget(selected, day, taskId, target);
}

// A single workspace change, including the current task and today's placement.
// Earlier milestones may have been parallel work. Never infer completion from position.
export function registerGoal(data: Workspace, day: string, plan: FirstDay): Workspace {
  const title = plan.goal.trim();
  const action = plan.action.trim();
  if (!title || !action || data.goals.some(g => sameTitle(g.title, title))) return data;
  const goal: Goal = { id: newId(), title, purpose: plan.purpose.trim(), doneOn: null };
  const tasks: Task[] = plan.steps.map((text, i) => ({
    id: newId(), goalId: goal.id, title: text.trim(), parentId: null,
    day: null, doneOn: plan.closeEarlier && i < plan.current ? day : null, note: '',
  }));
  const current = tasks[plan.current];
  let selected = current;
  if (!current || !sameTitle(current.title, action)) {
    selected = { id: newId(), title: action, day: null, doneOn: null, note: '',
      goalId: goal.id, parentId: current?.id ?? null };
    tasks.splice(plan.current + 1, 0, selected);
  }
  return startToday({ ...data, goals: [...data.goals, goal], tasks: [...data.tasks, ...tasks] },
    day, selected.id, plan.target, plan.period);
}
