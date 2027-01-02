import { expect, test } from 'bun:test';
import { cases } from './cases';
import { brief, differences, exact, expected, grade, intentScores, type IntentReading } from './intent';

function row(index: number, changes: object = {}): IntentReading {
  const { ordered, ...intent } = expected(cases[index]);
  return { index, round: 1, ms: 400, ...grade(cases[index], JSON.stringify({ ...intent, ...changes })) };
}

test('希望した作業の組み合わせと指定順を分け、順序の指定がない場合は逆でも正解', () => {
  expect(exact(row(0, { tasks: ['u2', 'u1'] }))).toBe(true);
  expect(exact(row(2, { tasks: ['u3', 'u2'] }))).toBe(true);
  const wrong = row(3, { tasks: ['u1','u2','u3'] });
  expect(wrong.fields.tasks?.ok).toBe(true);
  expect(differences(wrong).map(d => d.name)).toEqual(['順序']);
  expect(brief([wrong])).toContain('順序=u1>u2>u3');
  expect(exact(row(0, { tasks: ['u1','u1'] }))).toBe(false);
});

test('前回の続きだけ、最優先だけ、休む日を、全候補を選択する回答と区別する', () => {
  const rows = cases.map((_, i) => row(i));
  expect(rows.every(exact)).toBe(true);
  rows[1] = row(1, { tasks: ['u2', 'u1'] });
  rows[5] = row(5, { tasks: ['u2', 'u1','u3'] });
  rows[6] = row(6, { tasks: ['u1','u2'], rest: false });
  expect(intentScores(rows).map(([,score])=>score)).toEqual(['4/7','7/7','4/7','0件']);
  expect(rows[5].fields.priority?.ok).toBe(true);
  expect(brief(rows)).toContain('7 × 作業=u1>u2 終日休養=なし');
  expect(exact(row(5, { priority: '' }))).toBe(false);
  expect(exact(row(6, { start: '09:00', end: '17:00' }))).toBe(false);
});

test('指定のない見積もりを補わない。作業の長さ、休憩と作業可能な範囲は別々に照合する', () => {
  expect(exact(row(0, { minutes: 120 }))).toBe(false);
  expect(exact(row(4, { breakMinutes: 20 }))).toBe(false);
  expect(exact(row(4, { minutes: 90 }))).toBe(false);
  expect(exact(row(1, { end: '19:30' }))).toBe(false);
  const bad = row(2, { minutes: '45' });
  expect(bad.error).toBe('形式');
  expect(intentScores([bad]).map(([,score])=>score)).toEqual(['0/1','1/1','1/1','1件']);
  expect(grade(cases[0], '[]').error).toBe('形式');
  expect(grade(cases[0], '{').error).toBe('形式');
  expect(row(0, { start:'24:00' }).error).toBe('形式');
});

test('1回も3回も要約は8行以内。エラーでも分母を保ち、長い原文や候補名は含めない', () => {
  const noisy = { tasks: ['無関係な出力'.repeat(50)], start: '02:30', end: '23:55',
    breakMinutes: 999, minutes: 999, rest: true, priority: '無関係な出力'.repeat(100) };
  const rows = cases.map((_, i) => row(i, noisy));
  rows[1] = { index: 1, round: 1, ms: 1000, error: '取得', fields: {} };
  const repeated = [1,2,3].flatMap(round => rows.map(r => ({ ...r, round })));
  for (const text of [brief(rows), brief(repeated)]) {
    expect(text.length).toBeLessThan(420);
    expect(text.split('\n')).toHaveLength(8);
    expect(text).not.toContain('ログイン画面');
    expect(text).not.toContain('無関係');
  }
  expect(brief(repeated)).toContain('Nano希望 0/21');
  expect(brief(repeated)).toContain('取得失敗3');
});
