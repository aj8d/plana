import type { Context, Turn } from './types';

export type Plan = Context & { current: string | null; finished: boolean };
export const blank: Plan = { goal: '', steps: [], current: null, finished: false };

export function addTurn(plan: Plan, turn: Turn): Plan {
  const goal = plan.goal || turn.goal.trim();
  const all = new Set([goal, ...plan.steps]);
  for (const title of turn.steps) if (title.trim()) all.add(title.trim());
  // A model can mention the current milestone only in the current field.
  const current = turn.current?.trim() || null;
  if (current) all.add(current);
  if (!goal || (plan.goal && all.size === plan.steps.length + 1 && !current)) return plan;
  return { goal, steps: Array.from(all).slice(1), current, finished: false };
}

export function planText(plan: Plan) {
  const rows = [plan.goal, ...plan.steps].map((s, i) =>
    (i === 0 ? 'ゴール　' : '　　　　') + s + (s === plan.current ? '　← 現在地' : ''));
  return ['Plana  /  ロードマップ', '', ...rows].join('\n');
}
