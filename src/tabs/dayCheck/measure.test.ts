import { expect, test } from 'bun:test';
import { cases } from './cases';
import { compare, report, scores, type Reading } from './measure';

const slot = { name: '集中', start: '10:00', end: '11:00' };
const work = (key: string, minutes = 30) => ({ key, slot: slot.name, minutes, step: '作業を再開する' });

test('枠内の順番から推定したNanoの所要時間とPlanaの配置時刻を区別して記録する', () => {
  const result = compare(cases[0], { slots: [slot], items: [work('u1'), work('u2')] });
  expect(result.nano.issues).toEqual([]);
  expect(result.plana?.issues).toEqual([]);
  expect(result.plana?.rows.map(r => r.start)).toEqual([600, 630]);
  const text = report([{ index: 0, round: 1, result, ms: 1000, rating: '少し直す' }]);
  expect(text).toContain('集中　内部設計書を直す');
  expect(text).toContain('10:30–11:00　内部設計書を直す');
  expect(text).toContain('少し直す');
});

test('枠の容量を超えた回答を見逃さず、Planaが余分な作業を外した結果を別に判定する', () => {
  const result = compare(cases[5], {
    slots: [{ ...slot, start: '15:30', end: '16:15' }], items: [work('u2'), work('u1')],
  });
  expect(result.nano.issues.join('')).toContain('収まりません');
  expect(result.plana?.issues).toEqual([]);
  expect(result.plana?.omitted).toEqual(['u1']);
  const text = report([{ index: 5, round: 1, result, ms: 1000 }]);
  expect(text).toContain('配置できず除外　写真を整理する');
  expect(text).toContain('Nanoの条件一致　0 / 1');
  expect(text).toContain('Planaの条件一致　1 / 1');
});

test('固定の外出・既存の配置・別の時間帯と重なる案は正解にせず、Planaの拒否理由も残す', () => {
  const fixture = cases[2], original = structuredClone(fixture.data);
  for (const slots of [
    [slot], [{ ...slot, start: '12:00', end: '13:00' }],
    [{ ...slot, start: '09:00', end: '10:00' }, { name: '予備', start: '09:30', end: '10:00' }],
  ]) {
    const result = compare(fixture, { slots, items: [work('u2', 45), work('u3', 45)] });
    expect(result.nano.issues.join('')).toContain('重なり');
    expect(result.plana).toBeUndefined();
    expect(result.rejection).toContain('重なっ');
  }
  expect(fixture.data).toEqual(original);
});

test('休む日だけ空案を認める。取得・形式エラーも分母に含めて経過時間と分ける', () => {
  const empty = { slots: [], items: [] };
  const readings: Reading[] = [
    { index: 6, round: 1, ms: 3400, raw: '{}', result: compare(cases[6], empty) },
    { index: 0, round: 1, ms: 1000, raw: '{}', result: compare(cases[0], empty) },
    { index: 1, round: 1, ms: 60000, error: '取得失敗' },
  ];
  expect(scores(readings).map(pair => pair[1])).toEqual(['1 / 3', '1 / 3', '1件', '2.20秒']);
  readings.push({ index: 2, round: 1, ms: 500, raw: '{', error: '形式エラー' });
  expect(scores(readings).map(pair => pair[1])).toEqual(['1 / 4', '1 / 4', '2件', '1.00秒']);
  expect(report(readings)).toContain('Nanoの原文　{');
});
