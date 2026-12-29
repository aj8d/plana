import type { Plan } from './plan';
import type { Proposal, ReviewContext } from './types';

// Pending proposals live on the undo snapshot, never in the editable/exported steps.
export type Review = {
  source: 'nano' | 'demo';
  pending: Proposal[];
  failed?: boolean;
  feedback?: string;
};
export type Draft = Plan & { review?: Review };

function key(name: string) {
  return name.normalize('NFKC').toLowerCase().replace(/[\s。、.]+/g, '').replace(/を?(?:行う|実施する|する)$/, '');
}

export function checkProposals(context: ReviewContext, proposals: Proposal[]): Proposal[] {
  const route = [context.goal, ...context.steps];
  const position = route.indexOf(context.current);
  const names = new Set(route.map(key));
  const result: Proposal[] = [];
  for (const proposal of proposals) {
    const { gap } = proposal;
    if (!Number.isInteger(gap) || gap < 0 || gap >= position || result.some(p => p.gap === gap)) continue;
    const title = proposal.title.trim();
    const reason = proposal.reason.trim();
    const name = key(title);
    if (!name || !reason || names.has(name) || title.length > 64 || reason.length > 160 || /[\r\n]/.test(title)) continue;
    result.push({ gap, title, reason });
    names.add(name);
    if (result.length === 3) break;
  }
  // Starting at the current position keeps all remaining gap indices stable on insertion.
  return result.sort((a, b) => b.gap - a.gap);
}

export function decide(plan: Draft, accept: boolean): Draft {
  if (!plan.review?.pending.length || plan.finished) return plan;
  const [proposal, ...pending] = plan.review.pending;
  const { gap, title } = proposal;
  const steps = accept ? [...plan.steps.slice(0, gap), title, ...plan.steps.slice(gap)] : plan.steps;
  const feedback = '「' + title + '」を' + (accept ? '追加しました。' : '見送りました。');
  return { ...plan, steps, review: { ...plan.review, pending, feedback } };
}
