import { expect, test } from 'bun:test';
import { addRoadmap, blankPlanner, changeDay, openPlanner, personalKey } from './personal';

const day = '2027-01-05';
const input = {
  goal: '卒制', purpose: '展示会で実演する', steps: ['設計', '実装', 'テスト'], current: 1,
  action: '入力をつなぐ', target: '値を取得する', period: 'afternoon' as const, closeEarlier: false,
};
function memory() {
  const items = new Map<string, string>();
  return {
    removeItem(key: string) { items.delete(key); },
    getItem(key: string) { return items.get(key) ?? null; },
    setItem(key: string, value: string) { items.set(key, value); },
  };
}

test('登録時に今日の予定と工程順、子タスクの到達点をまとめて保存する', () => {
  const storage = memory();
  const data = addRoadmap(blankPlanner(day), day, input);
  openPlanner(storage).save(data);
  const saved = openPlanner(storage).data!;
  const [goal, design, code, action, check] = saved.tasks;
  expect(goal.memo).toBe(input.purpose);
  expect(saved.tasks.some(task => 'aim' in task)).toBe(false);
  expect(design.done).toBe(false);
  expect(code.before).toEqual([design.key]);
  expect(check.before).toEqual([code.key]);
  expect(action).toMatchObject({ parent: code.key, active: true, day: true, memo: input.target });
  expect(saved.groups.map(g => g.ids)).toEqual([[], [action.key], []]);
  expect(saved.journal.entries[day]).toMatchObject([{ key: action.key, slot: '午後', planned: true, done: false }]);
});

test('旧版の作業内容とメモを一度だけまとめ、編集するまで保存内容は変えない', () => {
  const storage = memory();
  const data = addRoadmap(blankPlanner(day), day, input);
  openPlanner(storage).save(data);
  const [goal, design, code, action, check] = data.tasks;
  Object.assign(goal, { aim: input.purpose, memo: '' });
  Object.assign(design, { aim: '設計を見直す', memo: '設計を見直す\n' });
  Object.assign(code, { aim: '', memo: '実装のメモ' });
  Object.assign(action, { aim: input.target, memo: '次に試すこと\nメールの入力' });
  Object.assign(check, { aim: 'あ'.repeat(1000), memo: 'い'.repeat(2000), bin: 12 });
  const legacy = JSON.stringify(data);
  storage.setItem(personalKey, legacy);

  const store = openPlanner(storage);
  const merged = store.data!;
  expect(storage.getItem(personalKey)).toBe(legacy);
  expect(merged.tasks.map(task => task.memo)).toEqual([
    input.purpose, '設計を見直す\n', '実装のメモ', input.target + '\n\n次に試すこと\nメールの入力',
    'あ'.repeat(1000) + '\n\n' + 'い'.repeat(2000),
  ]);
  expect(merged.tasks.some(task => 'aim' in task)).toBe(false);
  merged.tasks[0].memo = '';
  store.save(merged);
  expect(openPlanner(storage).data).toEqual(merged);
});

test('同じ工程名を繰り返さず、同意した場合だけ現在地より前を完了にする', () => {
  const plan = addRoadmap(blankPlanner(day), day, { ...input, action: '実装', closeEarlier: true });
  expect(plan.tasks.map(t => t.title)).toEqual(['卒制', '設計', '実装', 'テスト']);
  expect(plan.tasks[1].doneOn).toBe(day);
  expect(plan.tasks[2].active).toBe(true);
  expect(() => addRoadmap(plan, day, input)).toThrow('同じ目標');
});

test('同日に目標を追加しても、既存の作業報告と時間割を引き継ぎ、工程は新しい目標内でつなぐ', () => {
  const first = addRoadmap(blankPlanner(day), day, input);
  const action = first.tasks.find(t => t.active)!;
  action.reports = [{ day, time: '13:30', title: action.title, text: '入力を確認した' }];
  first.timing = { [action.key]: { start: 780, minutes: 30 } };
  first.fixed = [{ id: 'f1', title: '打ち合わせ', start: 900, end: 960 }];
  const original = structuredClone(first);
  const next = addRoadmap(first, day, { ...input, goal: '発表', steps: ['資料作成', '練習'], action: '練習' });
  expect(first).toEqual(original);
  const storage = memory();
  openPlanner(storage).save(next);
  const saved = openPlanner(storage).data!;
  expect(saved.tasks.slice(0, first.tasks.length)).toEqual(first.tasks);
  expect(saved.timing).toEqual(first.timing);
  expect(saved.fixed).toEqual(first.fixed);
  const [goal, draft, rehearsal] = saved.tasks.slice(first.tasks.length);
  expect(draft).toMatchObject({ parent: goal.key, before: [] });
  expect(rehearsal).toMatchObject({ parent: goal.key, before: [draft.key], active: true });
  expect(saved.groups[1].ids).toEqual([action.key, rehearsal.key]);
});

test('翌日の追加は前の予定とカスタム時間帯を保持し、工程なしでも最初の作業を作る', () => {
  const first = addRoadmap(blankPlanner(day), day, input);
  first.groups[0].name = '授業前';
  const store = openPlanner(memory());
  store.save(first);
  const tomorrow = '2027-01-06';
  const next = addRoadmap(first, tomorrow, { ...input, goal: '展示', steps: [], current: -1 }, 'am');
  store.save(next);
  expect(next.journal.entries[day]).toEqual(first.journal.entries[day]);
  expect(next.journal.entries[tomorrow]).toMatchObject([{ pi: 1, slot: '授業前' }]);
  expect(next.tasks.at(-1)?.parent).toBe('g1-root');
  expect(next.groups[1].ids).toEqual([]);
  expect(changeDay(next, tomorrow)).toBe(false);
});

test('壊れた保存や別タブの編集を上書きしない', () => {
  const storage = memory();
  const store = openPlanner(storage);
  storage.setItem(personalKey, '{"tasks":[]}');
  expect(() => openPlanner(storage)).toThrow();
  expect(() => store.save(addRoadmap(blankPlanner(day), day, input))).toThrow('別のタブ');
  expect(storage.getItem(personalKey)).toBe('{"tasks":[]}');
});

test('初期化は現在の保存だけを消し、開いたままの画面から古い内容を復活させない', () => {
  const storage = memory();
  storage.setItem('other', 'keep');
  const data = addRoadmap(blankPlanner(day), day, input);
  const current = openPlanner(storage);
  current.save(data);
  const other = openPlanner(storage);
  current.reset();
  expect(openPlanner(storage).data).toBeNull();
  expect(storage.getItem('other')).toBe('keep');
  expect(() => current.save(data)).toThrow('別のタブ');
  expect(() => other.save(data)).toThrow('別のタブ');
  expect(storage.getItem(personalKey)).toBeNull();
});

test('削除できなかったときは同じ保存内容で初期化をやり直せる', () => {
  const storage = memory();
  const original = storage.removeItem;
  const current = openPlanner(storage);
  const data = addRoadmap(blankPlanner(day), day, input);
  current.save(data);
  storage.removeItem = () => { throw new Error('denied'); };
  expect(() => current.reset()).toThrow('denied');
  expect(openPlanner(storage).data).toEqual(data);
  storage.removeItem = original;
  current.reset();
  expect(openPlanner(storage).data).toBeNull();
});

test('時間の調整と固定予定は同日だけ復元し、翌日は候補と引継ぎを保つ', () => {
  const storage = memory();
  const data = addRoadmap(blankPlanner(day), day, input);
  const task = data.tasks.find(t => t.active)!;
  task.reports = [{ day, time: '10:45', title: task.title, text: '値を取得', next: '送信を試す' }];
  data.timing = { [task.key]: { start: 645, minutes: 30 } };
  data.fixed = [{ id: 'f1', title: '外出', start: 720, end: 840 }];
  openPlanner(storage).save(data);
  const copy = openPlanner(storage).data!;
  expect(copy.fixed).toEqual(data.fixed);
  expect(copy.timing).toEqual(data.timing);
  changeDay(copy, '2027-01-06');
  expect(copy.fixed).toBeUndefined();
  expect(copy.timing).toBeUndefined();
  expect(copy.tasks.find(t => t.key === task.key)?.reports?.[0].next).toBe('送信を試す');
});

test('別アカウントの保存とリセットは未ログイン時のデータや他のアカウントに影響しない', () => {
  const storage = memory();
  const data = addRoadmap(blankPlanner(day), day, input);
  openPlanner(storage).save(data);
  const original = storage.getItem(personalKey);
  const first = openPlanner(storage, 'account1');
  const second = openPlanner(storage, 'account2');
  expect(first.data).toBeNull();
  first.save(addRoadmap(blankPlanner(day), day, { ...input, goal: '最初の目標' }));
  second.save(data);
  first.reset();
  expect(openPlanner(storage, 'account1').data).toBeNull();
  expect(openPlanner(storage, 'account2').data?.tasks[0].title).toBe(input.goal);
  expect(storage.getItem(personalKey)).toEqual(original);
});
