import { unassignedCandidates } from '../../tabs/dayProposal';
import { planIntent, type Intent } from './intentPlan';
import { applyHints } from './intentHints';
import { cases, type Sample } from './cases';
import { differences, exact, expected, measureIntent, type IntentReading } from './intent';
import { assessPlana, type PlanResult } from './measure';

export type HybridReading = IntentReading & PlanResult & {
  deferred?: string[];
  corrections?: string[];
  beforeHints?: boolean;
};

function scheduleIntent(sample: Sample, intent: Intent): PlanResult & { deferred?: string[] } {
  try {
    const { proposal, deferred } = planIntent(sample.data, sample.now, intent);
    return { deferred, ...assessPlana(sample, proposal) };
  } catch (error) {
    return { rejection: error instanceof Error ? error.message : '予定を組めませんでした。' };
  }
}

export function evaluateIntent(reading: IntentReading, sample = cases[reading.index]): HybridReading {
  if (reading.error || !reading.intent) return reading;
  // Decide before running either schedule. Scores never select the better answer.
  const { intent, corrections } = applyHints(sample.note, unassignedCandidates(sample.data), reading.intent);
  const original = scheduleIntent(sample, reading.intent);
  const result = corrections.length ? scheduleIntent(sample, intent) : original;
  return {
    ...reading, corrections, beforeHints: original.plana?.issues.length === 0,
    plana: result.plana, rejection: result.rejection, deferred: result.deferred,
  };
}

export async function measureHybrid(index: number, round: number, signal: AbortSignal, samples = cases) {
  const sample = samples[index];
  const reading = await measureIntent(index, round, signal, sample);
  signal.throwIfAborted();
  return evaluateIntent(reading, sample);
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

const readIssues = (r: HybridReading) => r.error ? [r.error] : differences(r).map(d => d.name);
const planIssues = (r: HybridReading) => r.plana?.tags ?? [r.error ? '未実施' : '作成失敗'];

function changes(rows: HybridReading[]) {
  const n = (test: (r: HybridReading) => boolean) => rows.filter(test).length;
  return '補正前予定' + ratio(rows, r => !!r.beforeHints)
    + ' 改善' + n(r => !r.beforeHints && planned(r)) + ' 悪化' + n(r => !!r.beforeHints && !planned(r))
    + ' 順序補正' + n(r => !!r.corrections?.includes('順序')) + ' 優先補正' + n(r => !!r.corrections?.includes('最優先'));
}

// At most eight short lines, including partial runs. The denominators are
// actual attempts. Do not mark unmeasured cases as failures or successes.
function compact(rows: HybridReading[], samples: Sample[], header: string) {
  const violations = (...tags: string[]) => rows.filter(r => r.plana?.tags.some(t => tags.includes(t))).length;
  function group(field: 'order' | 'priority') {
    const selected = rows.filter(row => {
      const wish = expected(samples[row.index]);
      return field === 'order' ? wish.ordered : !!wish.priority;
    });
    if (!selected.length) return '未測定';
    return '読取' + ratio(selected, r => !!r.fields[field]?.ok) + ' 予定' + ratio(selected, planned);
  }
  const lines = [
    '新規' + samples.length + '例 ' + header,
    changes(rows),
    '順序指定 ' + group('order') + '　優先指定 ' + group('priority'),
    '重複・既存変更' + violations('重複', '既存変更') + ' 禁止・休養違反' + violations('禁止', '休養'),
    '希望差' + (reasons(rows, readIssues) || 'なし') + ' 予定差' + (reasons(rows, planIssues) || 'なし'),
  ];
  const results = samples.map((_, index) => {
    const runs = rows.filter(r => r.index === index);
    return runs.length ? runs.filter(exact).length + '/' + runs.filter(planned).length + '/' + runs.length : '–';
  });
  lines.push('各例の希望一致/予定一致/試行');
  for (let i = 0; i < results.length; i += 10) {
    lines.push((i + 1) + '〜' + Math.min(i + 10, results.length) + ' ' + results.slice(i, i + 10).join(' '));
  }
  return lines.join('\n');
}

export function hybridBrief(rows: HybridReading[], samples = cases) {
  const count = (error: IntentReading['error']) => rows.filter(r => r.error === error).length;
  const lines = [
    'Nano希望 ' + ratio(rows, exact) + ' Plana予定 ' + ratio(rows, planned)
    + ' 取得失敗' + (count('取得') + count('時間切れ')) + ' 形式' + count('形式')
    + ' 作成失敗' + rows.filter(r => r.rejection).length,
  ];
  if (samples.length > 7) return compact(rows, samples, lines[0]);
  if (rows.some(r => r.corrections?.length)) lines[0] += ' ' + changes(rows);
  samples.forEach((_, index) => {
    const runs = rows.filter(r => r.index === index);
    if (!runs.length) return;
    const read = reasons(runs, readIssues);
    const plan = reasons(runs, planIssues);
    lines.push((index + 1) + ' 希望' + ratio(runs, exact) + read + ' 予定' + ratio(runs, planned) + plan);
  });
  return lines.join('\n');
}
