import type { Context, Turn } from '../../roadmap/types';

export type Plan = Context & { current: string | null; finished: boolean };
export const blank: Plan = { goal: '', steps: [], current: null, finished: false };

export function addTurn(plan: Plan, turn: Turn): Plan {
  const goal = plan.goal || turn.goal.trim();
  const known = new Set([goal, ...plan.steps]);
  const added = new Set(turn.steps.map(title => title.trim()));
  // A model can mention the current milestone only in the current field.
  const current = turn.current?.trim() || null;
  if (current) added.add(current);
  const fresh = [...added].filter(title => title && !known.has(title));
  if (!goal || (plan.goal && !fresh.length && !current)) return plan;
  // In goal-first order, work after an explicit prior milestone sits above it.
  const anchor = turn.after ? plan.steps.indexOf(turn.after) : -1;
  const index = anchor < 0 ? plan.steps.length : anchor;
  const steps = [...plan.steps.slice(0, index), ...fresh, ...plan.steps.slice(index)];
  return { goal, steps, current, finished: false };
}

export function planText(plan: Plan) {
  const rows = [plan.goal, ...plan.steps].map((s, i) =>
    (i === 0 ? 'ゴール　' : '　　　　') + s + (s === plan.current ? '　← 現在地' : ''));
  return ['Plana  /  ロードマップ', '', ...rows].join('\n');
}
