import { describe, expect, test } from 'bun:test';
import { initialPlan, loadPlan, nextDay, placeSlot, type Slot } from './day-plan';

const day = '2026-11-30';
const slot = (id: string, start: number | null, duration = 30, fixed = false): Slot => ({ id, start, duration, fixed, day });
describe('時間軸の仮配置', () => {
  test('前に差し込み、重なる作業だけを順に動かし、空白と固定予定を保つ', () => {
    const slots = [slot('a', 600),slot('b',630),slot('c',720,30,true)];
    const result = placeSlot(slots, slot('new',600,45));
    expect(result).toMatchObject({ shifted:2, slots:[slot('a',645),slot('b',675),slots[2],slot('new',600,45)] });
    expect(slots[0]!.start).toBe(600);
  });
  test('固定予定にぶつかる連鎖と日付を越える連鎖は丸ごと取り消す', () => {
    const slots = [slot('a',600),slot('locked',630,30,true), slot('late',1410)];
    for (const candidate of [slot('x',600),slot('x',615),slot('x',1410),slot('locked',660,30,true)])
      expect(placeSlot(slots,candidate)).toHaveProperty('error');
    expect(slots.map(s => s.start)).toEqual([600,630,1410]);
  });
  test('同じ日の作業を重複させずに移動し、翌日の同名作業や元の日の別作業を消さない', () => {
    const a = slot('a',600), b = slot('b',630), later = {...a, day:nextDay(day)};
    expect(placeSlot([a,b],{...a,start:null})).toMatchObject({slots:[b,{...a,start:null}]});
    expect(placeSlot([a,b],later,day)).toMatchObject({slots:[b,later]});
    expect(placeSlot([a,b,later],later,day)).toHaveProperty('error');
    expect(later.day).toBe('2026-12-01');
  });
  test('保存を読み直しても日付を付け替えず、開始時刻と所要時間を復元する', () => {
    const plan = initialPlan(day);
    expect(loadPlan(JSON.stringify(plan),nextDay(day))).toEqual(plan);
    expect(loadPlan(null,day).slots.map(s => [s.start,s.duration])).toEqual([[540,30],[600,30],[780,60]]);
  });
});
