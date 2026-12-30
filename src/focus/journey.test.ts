import { expect, test } from 'bun:test';
import { latestReview } from './handoff';
import { getPlan } from './daily';
import { acceptProposal, registerGoal, startToday, type FirstDay } from './journey';
import { empty, focus, record, sample } from './workspace';

const today = '2026-12-31';
const initial: FirstDay = {
  goal: '卒業制作', purpose: '一日空いても再開できる', steps: ['設計', '実装', '発表'], current: 1,
  action: 'メモを表示する', target: '開き直して読める', period: 'evening', closeEarlier: false,
};

test('時系列のどの順に提案を採用しても、元の区間にだけ入る', () => {
  const map = { goal: initial.goal, current: '実装', steps: initial.steps, reviewFailed: false,
    proposals: [{ title: 'テスト', gap: 1, reason: '動作の確認' }, { title: '提出', gap: 0, reason: '納品' }] };
  for (const first of [0, 1]) {
    const added = acceptProposal(map, first);
    expect(acceptProposal(added, added.proposals[0].gap).steps).toEqual(['設計', '実装', 'テスト', '発表', '提出']);
    expect(map.steps).toEqual(['設計', '実装', '発表']);
  }
});

test('別の目標を登録しても既存の予定、現在地、報告と過去の作業を保つ', () => {
  const before = sample(today, new Date(today + 'T10:00:00'));
  const after = registerGoal(before, today, initial);
  const [a, b] = [getPlan(before, today), getPlan(after, today)];
  expect(b.fixed).toEqual(a.fixed);
  expect(b.items.slice(0, -1)).toEqual(a.items);
  expect(after.tasks.slice(0, before.tasks.length)).toEqual(before.tasks);
  expect(after.reports).toEqual(before.reports);
  expect(focus(after, before.activeGoalId).currentId).toBe(before.currentId);
  expect(registerGoal(after, today, { ...initial, goal: ' 卒業 制作。' })).toBe(after);
});

test('工程がないときは今日の作業を単独で登録し、再開で重複せず前日の計画を保持する', () => {
  const a = registerGoal(empty, today, { ...initial, current: -1, steps: [] });
  expect(a.tasks).toMatchObject([{ title: initial.action, parentId: null, doneOn: null }]);
  const tomorrow = '2027-01-01';
  const b = startToday(a, tomorrow, a.currentId!, 'テスト', 'morning');
  const c = startToday(b, tomorrow, a.currentId!, 'テスト', 'morning');
  expect(c).toEqual(b);
  expect(getPlan(c, tomorrow).items).toHaveLength(1);
  expect(getPlan(c, today)).toEqual(getPlan(a, today));
});

test('過去の完了は明示的な操作があるときに限る。選んだ工程を直接使っても重複しない', () => {
  const a = registerGoal(empty, today, { ...initial, closeEarlier: true, action: '実装' });
  expect(a.tasks.map(t => t.doneOn)).toEqual([today, null, null]);
  expect(a.currentId).toBe(a.tasks[1].id);
  expect(a.goals[0].doneOn).toBeNull();
});

test('子タスクを完了したら未完了の親へ、その親を終えたら次の工程へ進む', () => {
  const a = registerGoal(empty, today, initial);
  const finish = (data: typeof a) => record(data, '完了した', [{
    kind: 'complete', taskId: data.currentId!, title: data.tasks.find(t => t.id === data.currentId)!.title,
  }], today);
  const b = finish(a);
  expect(b.currentId).toBe(a.tasks[1].id);
  expect(finish(b).currentId).toBe(a.tasks[3].id);
});

test('自由文で残した引継ぎも翌日読める。手書きで変更したメモを優先する', () => {
  const a = registerGoal(empty, today, initial);
  const title = '保存のところで止まった';
  const b = record(a, title, [{ kind: 'progress', taskId: a.currentId!, title }], today);
  const task = b.tasks.find(t => t.id === a.currentId)!;
  expect(latestReview(b, task)?.review.result).toEqual(title);
  expect(latestReview(b, { ...task, note: '別の内容' })).toBeUndefined();
});
