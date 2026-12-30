import { expect, test } from 'bun:test';
import { getPlan, savePlan, type DayPlan } from './daily';
import { dateTag, upcoming } from './timeline';
import { sample } from './workspace';

const today = '2026-12-31';
const data = sample(today);
const plan: DayPlan = {
  targets: {},
  items: [
    { id: 'demo-7', kind: 'task', taskId: 'demo-7', period: 'morning' },
    { id: 'demo-3', kind: 'task', taskId: 'demo-3', period: 'morning', time: '09:00' },
    { id: 'rest', kind: 'break', title: '休憩', period: 'morning', time: '10:30' },
    { id: 'demo-2', kind: 'task', taskId: 'demo-2', period: 'afternoon' },
    { id: 'demo-5', kind: 'task', taskId: 'demo-5', period: 'afternoon' },
  ],
  fixed: [{ id: 'meeting', title: '外出', time: '11:30' }],
};

test('現在地、前の作業、完了済みを外し、時間帯だけの作業に開始時刻を作らない', () => {
  const day = savePlan(data, today, plan);
  const rows = upcoming(day, today, '10:00');
  expect(rows.map(r => r.id)).toEqual(['rest', 'meeting', 'demo-5']);
  expect(rows.map(r => r.when)).toEqual(['10:30', '11:30', '午後']);
  expect(upcoming(day, today, '10:30')[0].id).toBe('rest');
  expect(upcoming(day, today, '11:31').map(r => r.id)).toEqual(['demo-5', 'demo-4', 'demo-6']);
  expect(getPlan(day, today)).toEqual(plan);
  expect(day.currentId).toBe('demo-3');
});

test('翌日は前日の時刻を使わず、未配置の作業は目標の続きから表示する', () => {
  const day = savePlan(data, today, plan);
  expect(dateTag('2027-01-01', today)).toBe('明日');
  expect(upcoming(day, '2027-01-01', '10:00').map(r => r.when)).toEqual(['明日', '1月3日', '1月4日']);
  expect(upcoming({ ...data, currentId: 'demo-7' }, today, '09:00')).toEqual([]);
});

test('深夜に初めて開くサンプルが翌日の時刻を今日に繰り上げない', () => {
  const sampleDay = sample(today, new Date(today + 'T23:48:00'));
  expect(upcoming(sampleDay, today, '23:48').some(row => row.time)).toBe(false);
});
