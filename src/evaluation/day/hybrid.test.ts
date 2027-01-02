import { expect, test } from 'bun:test';
import { planIntent, type Intent } from './intentPlan';
import { cases } from './cases';
import { evaluateIntent, hybridBrief, hybridScores, planned } from './hybrid';
import { exact, expected, grade } from './intent';

function run(index: number, patch: Partial<Intent> = {}) {
  const sample = cases[index];
  const { ordered, ...answer } = expected(sample);
  const raw = JSON.stringify({ ...answer, ...patch });
  return evaluateIntent({ index, round: 1, ms: 123, raw, ...grade(sample, raw) });
}

test('同じ7例をボードに配置し、手動の枠と休憩を避ける。繰り返しても元データは変えない', () => {
  const inputs = cases.map(c => structuredClone(c.data));
  const rows = cases.map((_, i) => run(i));
  expect(rows.every(planned)).toBe(true);
  expect(rows.map(r => r.plana?.rows.map(t => [t.key, t.start, t.minutes]))).toEqual([
    [['u1', 600, 30], ['u2', 630, 30]],
    [['u2', 1140, 30]],
    [['u2', 540, 45], ['u3', 660, 45]],
    [['u3', 795, 30], ['u2', 825, 30], ['u1', 855, 30]],
    [['u1', 540, 45], ['u2', 600, 45]],
    [['u2', 930, 30]],
    [],
  ]);
  expect(rows[6].plana?.slots).toEqual([]);
  expect(rows[4].plana?.slots).toHaveLength(2);
  expect(cases.map((_, i) => run(i))).toEqual(rows);
  expect(cases.map(c => c.data)).toEqual(inputs);
});

test('順序の読み違いは希望の不一致として残し、予定にだけ希望文の指示を適用する', () => {
  const reversed = run(3, { tasks: ['u1', 'u2', 'u3'] });
  const priority = run(5, { priority: '' });
  const rest = run(6, { start: '09:00', end: '21:00' });
  const shortBreak = run(4, { breakMinutes: 10 });
  const rows = [reversed, priority, rest, shortBreak];
  expect(rows.map(exact)).toEqual([false, false, false, false]);
  expect(rows.map(planned)).toEqual([true, true, true, false]);
  expect(reversed.beforeHints).toBe(false);
  expect(reversed.corrections).toEqual(['順序']);
  expect(reversed.intent?.tasks).toEqual(['u1', 'u2', 'u3']);
  expect(reversed.plana?.rows.map(t => t.key)).toEqual(['u3', 'u2', 'u1']);
  expect(rest.plana?.rows).toEqual([]);
  expect(hybridBrief(rows)).toContain('4 希望0/1(順序) 予定1/1');
  expect(hybridBrief(rows)).toContain('5 希望0/1(休憩) 予定0/1(休憩)');
});

test('優先指定を守り、入らない作業を短縮せず見送る。固定予定の後に空きがあれば使う', () => {
  const limited = run(5, { tasks: ['u1', 'u2', 'u3'] });
  expect(limited.plana?.rows.map(r => r.key)).toEqual(['u2']);
  expect(limited.deferred).toEqual(['u1', 'u3']);
  expect(planned(limited)).toBe(true);
  const project = run(0, { start: '13:30', end: '19:00', minutes: 60 });
  expect(project.plana?.rows.map(r => r.start)).toEqual([1020, 1080]);
  expect(project.plana?.tags).toEqual(['時間外']);
  expect(planned(project)).toBe(false);
});

test('候補・時刻・固定枠が変わっても例の番号や期待値なしで組める', () => {
  const data = structuredClone(cases[2].data);
  data.groups[0].name = '作業1';
  data.fixed = [{ id: 'walk', title: '散歩', start: 672, end: 690 }];
  data.tasks.find(t => t.key === 'u2')!.key = 'other';
  const result = planIntent(data, 585, {
    start: '08:00', end: '13:00', tasks: ['other', 'u3'], priority: 'u3', rest: false,
    minutes: 15, breakMinutes: 2,
  });
  expect(result.proposal.items.map(i => i.key)).toEqual(['u3', 'other']);
  expect(result.proposal.slots).toEqual([
    { name: '作業2', start: '09:45', end: '10:00' },
    { name: '作業3', start: '11:30', end: '11:45' },
  ]);
});

test('取得・形式・未知ID・重複の失敗が空の成功にならず、全21件でもコピーは短い', () => {
  const failed = [
    evaluateIntent({ index: 6, round: 1, fields: {}, ms: 1, error: '時間切れ' }),
    evaluateIntent({ index: 6, round: 2, fields: {}, ms: 1, error: '形式' }),
    run(6, { tasks: ['無関係な出力'] }), run(6, { tasks: ['u1','u1'] }),
    run(0, { priority: 'u3' }), run(2, { tasks: ['u1'] }),
    run(0, { start: '16:00', end: '13:00' }),
  ];
  expect(failed.some(planned)).toBe(false);
  expect(hybridScores(failed).map(([, value]) => value)).toEqual(['0/7', '0/7', '2件', '5件']);
  const rows = [1, 2, 3].flatMap(round => cases.map((_, i) => ({
    ...run(i, { start: '02:45', end: '03:05', tasks: ['無関係な出力'.repeat(100)], minutes: 999, rest: true,
      priority: '無関係な出力', breakMinutes: 5 }), round,
  })));
  const text = hybridBrief(rows);
  expect(text).toContain('Nano希望 0/21 Plana予定 0/21');
  expect(text.split('\n')).toHaveLength(8);
  expect(text.length).toBeLessThan(500);
  expect(text).not.toMatch(/無関係|ログイン|02:45/);
});

test('最優先のIDが選択外でも、本文が明確なら予定だけを直す。採点結果を補正には使わない', () => {
  const corrected = run(5, { priority: 'u3' });
  expect(corrected.intent?.priority).toBe('u3');
  expect(exact(corrected)).toBe(false);
  expect(corrected.beforeHints).toBe(false);
  expect(corrected.corrections).toEqual(['最優先']);
  expect(corrected.plana?.rows.map(r => r.key)).toEqual(['u2']);
  expect(planned(corrected)).toBe(true);
  const other = evaluateIntent(corrected, { ...cases[5], note: '短時間だけ作業したい。' });
  expect(other.rejection).toContain('最優先');
  expect(planned(other)).toBe(false);
});

test('補正で悪化しても正解で選び直さず、集計に残す', () => {
  const sample = cases[3];
  const wrongOrder = ['u1', 'u2', 'u3'];
  const { ordered, ...answer } = expected(sample);
  const raw = JSON.stringify({ ...answer, tasks: wrongOrder });
  const reading = { index: 3, round: 1, ms: 1, raw, ...grade(sample, raw) };
  const result = evaluateIntent(reading, {
    ...sample, check: (_, rows) => rows[0]?.key === 'u1' ? [] : [{ tag: '順序', message: '判定を意図的に反転' }],
  });
  expect(result.beforeHints).toBe(true);
  expect(planned(result)).toBe(false);
  expect(result.plana?.rows.map(row => row.key)).toEqual(['u3', 'u2', 'u1']);
  expect(hybridBrief([result])).toContain('改善0 悪化1');
});
