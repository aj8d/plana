import { cases } from './cases';
import { groundTurn } from './grounding';
import type { Nano } from '../../roadmap/nano';
import { addTurn, blank } from './plan';
import { checkProposals } from './review';
import type { Proposal, Turn } from '../../roadmap/types';

export type Reading = {
  raw?: Turn;
  plan?: Turn;
  proposals?: Proposal[];
  kept: Proposal[];
  extraction: number;
  review?: number;
  error?: string;
};

// Benchmark the original extraction and review prompts on fixed inputs only.
export async function measure(model: Nano, input: string, signal: AbortSignal): Promise<Reading> {
  const result: Reading = { kept: [], extraction: 0 };
  const start = performance.now();
  const timeout = () => AbortSignal.any([signal, AbortSignal.timeout(45000)]);
  try {
    const raw = await model.turn(blank, input, timeout());
    result.raw = raw;
    result.plan = addTurn(blank, groundTurn(blank, input, raw));
  } catch {
    signal.throwIfAborted();
    result.error = '工程を読み取れませんでした。';
  }
  result.extraction = performance.now() - start;
  const plan = result.plan;
  if (!plan?.current || plan.current === plan.goal) return result;
  const ctx = { goal: plan.goal, steps: plan.steps, current: plan.current };
  const reviewStart = performance.now();
  try {
    result.proposals = await model.review(ctx, timeout());
    result.kept = checkProposals(ctx, result.proposals);
  } catch {
    signal.throwIfAborted();
    result.error = '提案を取得できませんでした。';
  }
  result.review = performance.now() - reviewStart;
  return result;
}

const seconds = (ms: number) => (ms / 1000).toFixed(2) + '秒';

export function details(index: number, result: Reading) {
  const { matches } = cases[index];
  const { raw, plan, proposals, kept, extraction, review, error } = result;
  function path(turn: Turn) {
    const steps = [...turn.steps].reverse().concat(turn.goal);
    return (matches(turn) ? '一致' : '要確認') + '　' + steps.join(' → ') + '　／ 現在地 ' + (turn.current || '不明');
  }
  const rows = [['所要時間', '読取 ' + seconds(extraction) + (review == null ? '' : '　提案 ' + seconds(review))]];
  if (raw && plan) {
    rows.push(['Nanoの回答', path(raw)], ['Planaの表示', path(plan)]);
    if (!proposals) rows.push(['提案', error ?? '現在地からゴールまでの区間がないため未実施']);
    else if (!proposals.length) rows.push(['提案', 'なし']);
    else for (const { gap, title, reason } of proposals) {
      const added = kept.some(p => p.gap === gap && p.title === title && p.reason === reason);
      const from = plan.steps[gap];
      const to = [plan.goal, ...plan.steps][gap];
      const where = from && to ? [from, title, to].join(' → ') : title + '（区間外）';
      rows.push([added ? '提案候補' : '除外した提案', where + '　' + reason]);
    }
  } else if (error) rows.push(['エラー', error]);
  return rows;
}

export function scores(readings: Reading[]) {
  const parsed = readings.filter(r => r.raw).length;
  const count = (key: 'raw' | 'plan') => readings.filter((r, i) => r[key] && cases[i].matches(r[key])).length;
  return [
    ['Nanoの一致', count('raw') + ' / ' + parsed],
    ['補正後の一致', count('plan') + ' / ' + parsed],
    ['エラー', readings.filter(r => r.error).length + '件'],
  ];
}

export function report(readings: Reading[]) {
  const lines = (rows: string[][]) => rows.map(row => row.join('　')).join('\n');
  return [
    'Plana　Gemini Nano の測定結果　' + readings.length + '件',
    '目標・現在地・工程順のキーワード判定（読取成功分のみ）。提案の妥当性は採点対象外。',
    lines(scores(readings)),
    ...readings.map((r, i) => [cases[i].name, cases[i].input, '期待する順番　' + cases[i].expected, lines(details(i, r))].join('\n')),
  ].join('\n\n');
}
