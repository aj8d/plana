import type { Plan } from './plan';
import type { Proposal, ReviewContext } from '../../roadmap/types';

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

// Only compare explicit, high-level software milestones. A design revision, a
// test plan, or a task for a particular feature can legitimately happen later.
const order = { planning: 1, coding: 2, testing: 3, release: 4 };
function softwareStage(name: string): keyof typeof order | undefined {
  const task = name.replace(/^(?:アプリ|システム|webサイト)の?/, '').replace(/(?:の途中|作業中|中)$/, '');
  if (/^(?:要件を?(?:定義|整理)|(?:画面を?|ui|基本|詳細|内部|外部)?設計|設計書(?:[のを]?作成)?)$/.test(task)) return 'planning';
  if (/^(?:コーディング|実装|コードを書く)$/.test(task)) return 'coding';
  if (/^(?:テスト|動作テスト|動作を?確認|動作チェック)$/.test(task)) return 'testing';
  if (/^(?:本番公開|本番リリース|リリース)$/.test(task)) return 'release';
}

export function checkProposals(context: ReviewContext, proposals: Proposal[]): Proposal[] {
  const route = [context.goal, ...context.steps];
  const position = route.indexOf(context.current);
  const labels = route.map(key);
  const names = new Set(labels);
  const software = labels.some(label => /アプリ|ソフトウェア|webサイト|システム開発|コーディング|^実装$/.test(label));
  const stages = software ? labels.map(softwareStage) : [];
  const covered = new Set(stages);
  const result: Proposal[] = [];
  for (const proposal of proposals) {
    const { gap } = proposal;
    if (!Number.isInteger(gap) || gap < 0 || gap >= position || result.some(p => p.gap === gap)) continue;
    const title = proposal.title.trim();
    const reason = proposal.reason.trim();
    const name = key(title);
    if (!name || !reason || names.has(name) || title.length > 64 || reason.length > 160 || /[\r\n]/.test(title)) continue;
    const stage = software && softwareStage(name);
    if (stage) {
      // Keep the surrounding known milestones even if another step (e.g.
      // presentation prep) sits between the proposal and the current milestone.
      const from = stages.slice(gap + 1, position + 1).find(Boolean);
      const to = stages.slice(0, gap + 1).reverse().find(Boolean);
      if ((from && order[from] > order[stage]) || (to && order[to] < order[stage])) continue;
      if ((stage === 'coding' || stage === 'testing') && covered.has(stage)) continue;
      covered.add(stage);
    }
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
