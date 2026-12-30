import { afterEach, expect, test } from 'bun:test';
import { interpretNano } from './interpret';
import type { ReportContext, Task } from './types';

const goal = { id: 'g', title: '卒業制作', doneOn: null };
const current: Task = {
  id: 'a', goalId: goal.id, title: 'ログイン画面の見た目を整える', day: '2026-12-31',
  doneOn: null, parentId: null, note: '前回は配置まで',
};
const next = { ...current, id: 'b', title: '入力欄と送信ボタンをつなぐ', day: null };
const ctx: ReportContext = {
  today: '2026-12-31', goal, current, tasks: [next, current],
  recent: [{ day: '2026-12-30', goalId: goal.id, id: '1', summary: [], text: '前回は配置まで' }],
};
const tomorrow = '2027-01-01';
const complete = { kind: 'complete', taskNumber: 1, title: '見た目の調整', day: '' };
const host = globalThis as { LanguageModel?: unknown };
const original = Object.getOwnPropertyDescriptor(host, 'LanguageModel');
afterEach(() => {
  if (original) Object.defineProperty(host, 'LanguageModel', original);
  else delete host.LanguageModel;
});

function simulate(changes: object[], question = false, reply = '確認しましょう。') {
  let destroyed = false;
  host.LanguageModel = {
    availability: async () => 'available',
    create: async () => ({
      destroy: () => { destroyed = true; },
      prompt: async (text: string) => {
        const data = JSON.parse(text);
        expect(data.tasks[0].title).toBe(current.title);
        expect(data.tasks.length).toBeLessThanOrEqual(40);
        expect(data.tomorrow).toBe(tomorrow);
        expect(data.recent[0].text).toBe(ctx.recent[0].text);
        return JSON.stringify({ question, reply, changes });
      },
    }),
  };
  return () => destroyed;
}

const analyze = (text: string, context = ctx) => interpretNano(context, text, new AbortController().signal, () => {});

test('内蔵AIのタスク番号を照合し、完了・予定変更・新しい目標を分ける', async () => {
  const title = '金曜にはチームにログインのデモを見せたい';
  const destroyed = simulate([
    complete,
    { kind: 'schedule', taskNumber: 2, title: '入力欄の接続', day: tomorrow },
    { kind: 'goal', taskNumber: 0, title, day: '' },
  ]);
  const result = await analyze('ログイン画面の見た目はできた。明日は入力欄と送信ボタンをつなぐ。' + title + '。');
  expect(result.changes).toEqual([
    { kind: 'complete', taskId: 'a', title: current.title },
    { kind: 'schedule', taskId: 'b', title: next.title, day: tomorrow },
    { kind: 'goal', title },
  ]);
  expect(destroyed()).toBe(true);
});

test('新しい目標と予定を重複なく提案し、同名の既存タスクは予定日だけ変更する', async () => {
  const task = { kind: 'task', taskNumber: 0, title: '過去問を解く', day: tomorrow };
  const title = '今月中に簿記3級に合格したい';
  simulate([{ kind: 'goal', taskNumber: 0, title, day: '' }, task, { ...task, title: '過去問を 解く。' }]);
  expect((await analyze(title + '。明日は過去問を解く。')).changes).toEqual([
    { kind: 'goal', title },
    { kind: 'task', title: task.title, day: tomorrow },
  ]);
  simulate([{ ...task, title: current.title }]);
  expect((await analyze('今のタスクを明日に変更して')).changes).toEqual([
    { kind: 'schedule', taskId: 'a', title: current.title, day: tomorrow },
  ]);
});

test('途中経過を完了にせず、実際の完了は残す', async () => {
  simulate([complete]);
  const text = 'まだ途中。入力欄までできた。';
  expect((await analyze(text)).changes).toEqual([{ kind: 'progress', taskId: 'a', title: text }]);
  expect((await analyze('ほぼ完成した')).changes[0].kind).toBe('progress');
  expect((await analyze('今のタスクが終わった。')).changes[0].kind).toBe('complete');
});

test('質問は発言か内蔵AIのどちらで判定されても、回答だけを返す', async () => {
  const reply = '前回は配置まで進みました。';
  simulate([complete], false, reply);
  expect(await analyze('昨日どこまでやったっけ？')).toEqual({ question: true, reply, changes: [] });
  simulate([complete], true, reply);
  expect(await analyze('昨日の進捗を確認したい')).toEqual({ question: true, reply, changes: [] });
});

test('変更のない報告とすでに同じ日に予定された報告も保存できる', async () => {
  const reply = 'お疲れさまです。';
  simulate([], false, reply);
  expect(await analyze('今日はここまで')).toEqual({ question: false, reply, changes: [] });
  simulate([{ ...complete, kind: 'schedule', day: ctx.today }], false, reply);
  expect(await analyze('今日に変更して')).toEqual({ question: false, reply, changes: [] });
});

test('未送信のタスク番号では変更できず、失敗時にもセッションを解放する', async () => {
  const destroyed = simulate([{ ...complete, taskNumber: 41 }]);
  const tasks = [current, ...Array.from({ length: 48 }, (_, i) => ({ ...next, id: String(i) }))];
  await expect(analyze('完了', { ...ctx, tasks })).rejects.toThrow();
  expect(destroyed()).toBe(true);
});

test('内蔵AIが使えない場合も不正な回答の場合も変更を生成しない', async () => {
  delete host.LanguageModel;
  await expect(analyze('今のタスクが終わった。')).rejects.toThrow();
  simulate([{ ...complete, kind: 'schedule', day: '2027-02-29' }]);
  await expect(analyze('今のタスクを明日に変更して')).rejects.toThrow();
});
