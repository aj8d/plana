import { planIntent } from '../intentPlan';
import { cases } from './cases';
import { differences, exact, measureIntent, type IntentReading } from './intent';
import { assessPlana, type PlanResult } from './measure';

export type HybridReading = IntentReading & PlanResult & { deferred?: string[] };

export function evaluateIntent(reading: IntentReading): HybridReading {
  // Invalid replies and failed requests are not empty plans, even on a rest day.
  if (reading.error || !reading.intent) return reading;
  const sample = cases[reading.index];
  try {
    const { proposal, deferred } = planIntent(sample.data, sample.now, reading.intent);
    return { ...reading, deferred, ...assessPlana(sample, proposal) };
  } catch (error) {
    return { ...reading, rejection: error instanceof Error ? error.message : '予定を組めませんでした。' };
  }
}

export async function measureHybrid(index: number, round: number, signal: AbortSignal) {
  const reading = await measureIntent(index, round, signal);
  signal.throwIfAborted();
  return evaluateIntent(reading);
}

export const planned = (r: HybridReading) => r.plana?.issues.length === 0;
export const ratio = (rows: HybridReading[], matches: (r: HybridReading) => boolean) =>
  rows.filter(matches).length + '/' + rows.length;

export function hybridScores(rows: HybridReading[]) {
  return [
    ['希望の一致', ratio(rows, exact)],
    ['予定の一致', ratio(rows, planned)],
    ['取得・形式エラー', rows.filter(r => r.error).length + '件'],
    ['予定の作成エラー', rows.filter(r => r.rejection).length + '件'],
  ];
}

// Count a label at most once per trial, and never copy model text or task names.
function reasons(rows: HybridReading[], labels: (r: HybridReading) => string[]) {
  const counts = new Map<string, number>();
  for (const r of rows) {
    for (const key of new Set(labels(r))) counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  if (!counts.size) return '';
  const top = [...counts].sort((a, b) => b[1] - a[1]).slice(0, 3);
  const text = top.map(([key, n]) => key + (rows.length > 1 ? '×' + n : '')).join('・');
  return '(' + text + (counts.size > top.length ? 'ほか' : '') + ')';
}

export function hybridBrief(rows: HybridReading[]) {
  const count = (error: IntentReading['error']) => rows.filter(r => r.error === error).length;
  const lines = [
    'Nano希望 ' + ratio(rows, exact) + ' Plana予定 ' + ratio(rows, planned)
    + ' 取得失敗' + (count('取得') + count('時間切れ')) + ' 形式' + count('形式')
    + ' 作成失敗' + rows.filter(r => r.rejection).length,
  ];
  cases.forEach((_, index) => {
    const runs = rows.filter(r => r.index === index);
    if (!runs.length) return;
    const read = reasons(runs, r => r.error ? [r.error] : differences(r).map(d => d.name));
    const plan = reasons(runs, r => r.plana?.tags ?? [r.error ? '未実施' : '作成失敗']);
    lines.push((index + 1) + ' 希望' + ratio(runs, exact) + read + ' 予定' + ratio(runs, planned) + plan);
  });
  return lines.join('\n');
}
