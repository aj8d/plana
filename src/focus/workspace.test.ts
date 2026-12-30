import { expect, test } from 'bun:test';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { useWorkspace } from './storage';
import type { Workspace } from './types';
import { context, empty, focus, moveTask, putGoal, putTask, record, removeItem, sample } from './workspace';

const today = '2026-12-31';
const tomorrow = '2027-01-01';

test('サンプルの報告から完了と翌日の予定変更を反映し、次の作業に進む', () => {
  const before = sample(today);
  const text = 'ログイン画面の見た目はできた。明日は入力欄と送信ボタンをつなぐ。';
  const after = record(before, text, [
    { kind: 'complete', taskId: before.tasks[3].id, title: before.tasks[3].title },
    { kind: 'schedule', taskId: before.tasks[4].id, title: before.tasks[4].title, day: tomorrow },
  ], today);
  expect(after.tasks).toHaveLength(before.tasks.length);
  expect(after.tasks[3].doneOn).toBe(today);
  expect(context(after, today).current).toEqual({ ...before.tasks[4], day: tomorrow });
  expect(after.reports[0]).toMatchObject({ text, day: today, goalId: before.activeGoalId });
  expect(after.reports[0].summary).toHaveLength(2);
  expect(after.reports.slice(1)).toEqual(before.reports);
  expect(before).toEqual(sample(today));
});

test('途中経過は引継ぎメモに残し、報告だけの保存では作業を変更しない', () => {
  const before = sample(today);
  const note = 'まだ途中。入力欄の余白を調整した';
  const saved = record(before, note, [{ kind: 'progress', taskId: before.currentId!, title: note }], today);
  const after = record(saved, '今日はここまで', [], today);
  expect(after.tasks).toEqual(saved.tasks);
  expect(context(after, today).current).toEqual({ ...before.tasks[3], note });
  expect(after.reports[0]).toMatchObject({ text: '今日はここまで', summary: [] });
  expect(after.reports[1].text).toBe(note);
});

test('目標とタスクを作成し、表記ゆれを含む再報告でも重複しない', () => {
  const text = '今月中に簿記3級に合格したい。明日は過去問を解く。';
  const created = record(empty, text, [
    { kind: 'goal', title: '今月中に簿記3級に合格したい' },
    { kind: 'task', title: '過去問を解く', day: tomorrow },
  ], today);
  const after = record(created, text, [
    { kind: 'goal', title: '今月中に簿記３級に合格したい' },
    { kind: 'task', title: '過去問を 解く。' },
  ], today);
  expect(after.goals).toHaveLength(1);
  expect(after.tasks).toHaveLength(1);
  expect(after.activeGoalId).toBe(after.goals[0].id);
  expect(context(after, today).current).toMatchObject({ title: '過去問を解く', day: tomorrow, goalId: after.activeGoalId });
});

test('別の目標や削除済みのタスクを誤って完了せず、報告も目標ごとに分ける', () => {
  const before = sample(today);
  const other = putGoal(before, { id: '', title: '旅行', doneOn: null });
  const after = record(other, '旅支度', [
    { kind: 'complete', taskId: before.currentId!, title: '別の目標の作業' },
    { kind: 'complete', taskId: 'missing', title: '削除済み' },
  ], today);
  expect(after.tasks).toEqual(before.tasks);
  expect(after.reports[0].summary).toEqual([]);
  expect(context(focus(after, before.activeGoalId), today).recent).toEqual(before.reports);
  const planned = record(after, '荷造り', [{ kind: 'task', title: '荷造り' }], today);
  expect(planned.tasks).toHaveLength(before.tasks.length + 1);
  expect(removeItem(planned, 'goal', other.activeGoalId!)).toEqual({ ...before, reports: planned.reports });
});

test('子孫をまとめて並べ替え、親の削除時は直属の子だけを一段上げる', () => {
  const start = sample(today);
  function child(data: Workspace, title: string, parentId: string) {
    return putTask(data, { id: '', goalId: start.activeGoalId!, parentId, title, note: '', day: null, doneOn: null });
  }
  const branch = child(start, '子A', start.currentId!);
  const nested = child(branch, '孫', branch.currentId!);
  const tree = child(nested, '子B', start.currentId!);
  const moved = moveTask(tree, branch.currentId!, 1);
  expect(moved.tasks.slice(4, 7).map(t => t.title)).toEqual(['子B', '子A', '孫']);
  expect(moveTask(moved, branch.currentId!, 1)).toEqual(moved);
  expect(moveTask(moved, branch.currentId!, -1)).toEqual(tree);
  const after = removeItem(moved, 'task', branch.currentId!);
  expect(context(after, today).current).toMatchObject({ title: '孫', parentId: start.currentId });
  expect(after.tasks).toHaveLength(start.tasks.length + 2);
});

test('個人用の報告と編集を復元し、現在の作業の参照先がない場合は保存をブロックする', () => {
  const created = record(empty, '資料を作る', [{ kind: 'task', title: '資料を作る' }], today);
  const edited = putTask(created, { ...created.tasks[0], note: '表紙まで作成', day: tomorrow });
  const saved = putGoal(edited, { ...edited.goals[0], doneOn: today });
  expect(context(saved, today).current?.doneOn).toBeNull();
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  function read(data: Workspace) {
    const value = { getItem: () => JSON.stringify(data) };
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, value });
    let result!: ReturnType<typeof useWorkspace>;
    function Probe() {
      result = useWorkspace('personal', tomorrow);
      return null;
    }
    renderToString(createElement(Probe));
    return result;
  }
  try {
    expect(read(saved)).toMatchObject({ data: saved, blocked: false });
    expect(read({ ...saved, tasks: [] }).blocked).toBe(true);
  } finally {
    if (original) Object.defineProperty(globalThis, 'localStorage', original);
    else Reflect.deleteProperty(globalThis, 'localStorage');
  }
});

test('目標を切り替えても選んでいた現在地に戻れる', () => {
  const before = sample(today);
  const chosen = focus(before, before.activeGoalId, before.tasks[6].id);
  const other = putGoal(chosen, { id: '', title: '買い物', doneOn: null });
  expect(focus(other, before.activeGoalId).currentId).toBe(chosen.currentId);
});

test('既存の作業の報告と新しい目標を一緒に保存しても両方の目標から確認できる', () => {
  const before = sample(today);
  const text = '今のタスクが終わった。旅行に行きたい。';
  const after = record(before, text, [
    { kind: 'complete', taskId: before.tasks[3].id, title: before.tasks[3].title },
    { kind: 'goal', title: '旅行に行きたい' },
  ], today);
  expect(after.goals).toHaveLength(2);
  expect(after.currentId).toBe(before.tasks[4].id);
  expect(context(after, today).recent[0].text).toBe(text);
  expect(context(focus(after, after.goals[1].id), today).recent[0].text).toBe(text);
});
