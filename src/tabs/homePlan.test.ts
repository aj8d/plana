import { expect, test } from 'bun:test';
import { addRoadmap, blankPlanner, changeDay } from './personal';
import { homePlan } from './homePlan';

const day = '2027-01-05';
function demo() {
  const data = addRoadmap(blankPlanner(day), day, {
    goal: '卒制', purpose: '', steps: ['実装', 'テスト', '発表'], current: 0,
    action: '実装', target: '', period: 'morning', closeEarlier: false,
  });
  const [, first, second, third] = data.tasks;
  first.day = second.day = third.day = true;
  data.groups[1].ids.push(first.key, second.key, third.key);
  return { data, first, second, third };
}

test('時間帯の表示順を保ち、別の時間帯に重ねたタスクや無効な項目を飛ばす', () => {
  const { data, first, second, third } = demo();
  data.groups[0].ids.unshift('deleted');
  expect(homePlan(data).queue.map(w => w.task)).toEqual([first, second, third]);
  first.done = true;
  second.bin = 10;
  expect(homePlan(data).current?.task).toBe(third);
  expect(homePlan(data).next).toBeUndefined();
  third.day = false;
  expect(homePlan(data).current).toBeUndefined();
});

test('本人の選択を優先し、最後の作業の次には飛ばした作業を表示する', () => {
  const { data, first, third } = demo();
  data.currentWork = { key: third.key, day };
  expect(homePlan(data).current?.task).toBe(third);
  expect(homePlan(data).next?.task).toBe(first);
  third.done = true;
  expect(homePlan(data).current?.task).toBe(first);
});

test('日付変更後は前回の未完了の作業を提案し、選択前に時間帯を確保しない', () => {
  const { data, first, second, third } = demo();
  data.currentWork = { key: first.key, day };
  for (const [i, task] of [first, second, third].entries()) {
    task.reports = [{ day, time: '15:0' + i, text: '途中まで', title: task.title }];
  }
  third.done = true;
  changeDay(data, '2027-01-10');
  expect(data.currentWork).toBeUndefined();
  expect(homePlan(data).resume).toBe(second);
  expect(data.groups.every(g => !g.ids.length)).toBe(true);
  data.groups[1].ids.push(first.key);
  expect(homePlan(data).resume).toBeUndefined();
});

test('同じ分に別々の作業を報告したら、後から保存した方を翌日の続きにする', () => {
  const { data, first, second } = demo();
  const report = { day, time: '16:04', text: '一旦終了' };
  first.reports = [{ ...report, title: first.title, savedAt: 1000 }];
  second.reports = [{ ...report, title: second.title, savedAt: 2000 }];
  changeDay(data, '2027-01-06');
  expect(homePlan(data).resume).toBe(second);
});
