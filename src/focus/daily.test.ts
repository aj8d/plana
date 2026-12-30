import { expect, test } from 'bun:test';
import {
  addPlacements, candidates, getPlan, moveItem, periodAt, periodRows, removeItem, savePlan,
  setItemTime, setTarget, validPlans, type DayPlan,
} from './daily';
import { latestReview } from './handoff';
import { putTask, record, removeItem as removeFromWorkspace, sample } from './workspace';

const today = '2026-12-31';
const tomorrow = '2027-01-01';
const data = sample(today);
const task = data.tasks[3];
const later = data.tasks[5];
const fixed = { id: 'review', title: '卒制レビュー', time: '14:00' };
const plan: DayPlan = {
  fixed: [fixed], items: [{ id: 'rest', kind: 'break', period: 'evening', title: '自由時間' }], targets: {},
};
const planned = addPlacements(plan, [
  { taskId: later.id, period: 'afternoon' }, { taskId: task.id, period: 'morning' },
  { taskId: task.id, period: 'evening' },
]);
const workspace = savePlan(data, today, planned);

test('開始時刻でタスクと休憩を時間帯に振り分け、固定予定を挟んで時刻順に並べる', () => {
  const first = setItemTime(planned, task.id, '15:45');
  const second = setItemTime(first, later.id, '12:00');
  const third = setItemTime(second, 'rest', '13:30');
  expect(periodRows(third, 'afternoon').map(i => i.id)).toEqual([later.id, 'rest', fixed.id, task.id]);
  expect(periodRows(third, 'morning')).toEqual([]);
  expect(periodRows(third, 'evening')).toEqual([]);
  const early = setItemTime(third, task.id, '12:05');
  expect(early.items.map(i => i.id)).toEqual([later.id, task.id, 'rest']);
  expect(moveItem(early, early.items[0]).items).toEqual(early.items);
  const cleared = setItemTime(early, task.id);
  expect(cleared.items[1]).toMatchObject({ id: task.id, period: 'afternoon' });
  expect(cleared.items[1].time).toBeUndefined();
  expect(cleared.fixed).toEqual([fixed]);
  expect(planned.items[0].time).toBeUndefined();
});

test('時刻のない既存データを読み込み、時刻の書式や時間帯が不正なら弾く', () => {
  const ids = new Map(data.tasks.map(t => [t.id, t.goalId]));
  expect(validPlans(workspace.plans, ids)).toBe(true);
  const midnight = setItemTime(plan, 'rest', '00:00');
  expect(validPlans({ [today]: midnight }, ids)).toBe(true);
  for (const time of ['09:30', '24:00', '19:60', '19:3', '19:00:00', '']) {
    const items = [{ ...plan.items[0], time }];
    expect(validPlans({ [today]: { ...plan, items } }, ids)).toBe(false);
    if (time !== '09:30') expect(setItemTime(plan, 'rest', time)).toBe(plan);
  }
});

test('直接操作と提案は同じ日程を使い、重複や固定枠・休憩の消失を防ぐ', () => {
  expect(planned.items.map(i => i.id)).toEqual([task.id, later.id, 'rest']);
  const changed = moveItem(planned, { ...planned.items[1], period: 'morning' }, task.id);
  expect(changed.items.map(i => i.id)).toEqual([later.id, task.id, 'rest']);
  const result = removeItem(changed, task.id);
  expect(result.items.map(i => i.id)).toEqual([later.id, 'rest']);
  expect(result.fixed).toEqual([fixed]);
  expect(plan.items).toHaveLength(1);
  expect(['11:59', '12:00', '17:59', '18:00'].map(periodAt)).toEqual(['morning', 'afternoon', 'afternoon', 'evening']);
});

test('翌日の予定は空で、前日の配置は残り、未完了の作業は候補に戻る', () => {
  expect(workspace.tasks).toEqual(data.tasks);
  expect(candidates(workspace, today)).not.toContain(later);
  expect(candidates(workspace, tomorrow)).toContain(later);
  expect(candidates(workspace, tomorrow)).not.toContain(data.tasks[0]);
  expect(getPlan(workspace, tomorrow).items).toEqual([]);
  expect(getPlan(workspace, today)).toEqual(planned);
});

test('今日の到達を記録してもタスクは完了しない。到達点は報告時点のまま残る', () => {
  const start = setTarget(workspace, today, task.id, '2案を比較');
  const handoff = { result: '2案を比較した', paused: 'B案を選択', next: '余白を直す' };
  const saved = record(start, 'B案に決めた', [
    { kind: 'progress', taskId: task.id, title: '比較', handoff, met: true },
  ], today);
  const changed = setTarget(saved, today, task.id, '余白を直す');
  expect(changed.currentId).toBe(task.id);
  expect(changed.tasks[3].doneOn).toBeNull();
  expect(getPlan(changed, tomorrow).targets).toEqual({});
  expect(changed.reports[0].reviews?.[0]).toMatchObject({ ...handoff, taskId: task.id, target: '2案を比較', met: true });
  expect(latestReview(changed, changed.tasks[3])?.review.next).toBe('余白を直す');
  expect(latestReview(changed, later)).toBeUndefined();
  const updated = putTask(changed, { ...changed.tasks[3], note: '手で更新' });
  expect(latestReview(updated, updated.tasks[3])).toBeUndefined();
});

test('報告履歴だけに残した編集内容は作業のメモを上書きしない', () => {
  const handoff = { result: '余白を調整した', paused: '右端は未調整', next: '入力欄と揃える' };
  const saved = record(workspace, '調整中', [{ kind: 'progress', title: '調整', handoff }], today);
  expect(saved.tasks).toEqual(workspace.tasks);
  expect(saved.reports[0].reviews).toBeUndefined();
  for (const detail of Object.values(handoff)) expect(saved.reports[0].summary[0]).toContain(detail);
});

test('完了後は今日選んだ順で次の作業を示し、ロードマップは並べ替えない', () => {
  const after = record(workspace, '完了', [{ kind: 'complete', taskId: task.id, title: task.title }], today);
  expect(after.currentId).toBe(later.id);
  expect(after.tasks.map(t => t.id)).toEqual(data.tasks.map(t => t.id));
  expect(getPlan(after, today)).toEqual(planned);
});

test('削除後に存在しないタスクの配置を残さず、壊れた予定は復元しない', () => {
  const after = removeFromWorkspace(setTarget(workspace, today, task.id, '比較'), 'task', task.id);
  const ids = new Map(after.tasks.map(t => [t.id, t.goalId]));
  expect(getPlan(after, today).targets).toEqual({});
  expect(validPlans(after.plans, ids)).toBe(true);
  expect(validPlans(workspace.plans, ids)).toBe(false);
  expect(validPlans({ [today]: { ...plan, fixed: [{ ...fixed, time: '26:12' }] } }, ids)).toBe(false);
  expect(validPlans(undefined, ids)).toBe(true);
});
