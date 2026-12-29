import { afterEach, expect, test } from 'bun:test';
import { interpretLocal, interpretNano } from './interpret';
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
const run = (input: string) => interpretLocal(ctx, input).changes;

test('作業の完了・既存タスクの日程・新しい目標を分ける', () => {
  expect(run('ログイン画面の見た目はできた。明日は入力欄と送信ボタンをつなぐ。金曜にはチームにログインのデモを見せたい。')).toEqual([
    { kind: 'complete', taskId: 'a', title: current.title },
    { kind: 'schedule', taskId: 'b', title: next.title, day: '2027-01-01' },
    { kind: 'goal', title: '金曜にはチームにログインのデモを見せたい' },
  ]);
  expect(run('今のタスクが終わった。')[0].kind).toBe('complete');
  expect(run('まだ途中。入力欄までできた。')).toEqual([{ kind: 'progress', taskId: 'a', title: 'まだ途中。入力欄までできた' }]);
  expect(run('ほぼ完成した')[0].kind).toBe('progress');
  expect(run('提出が終わった')[0].taskId).toBeUndefined();
});

test('新規目標、タスク、既存の予定変更を重複なく提案する', () => {
  expect(run('今月中に簿記3級に合格したい。明日は過去問を解く。')).toEqual([
    { kind: 'goal', title: '今月中に簿記3級に合格したい' },
    { kind: 'task', title: '過去問を解く', day: '2027-01-01' },
  ]);
  expect(run('明日は企画書を作る。明日は企画書を作る。')).toEqual([{ kind: 'task', title: '企画書を作る', day: '2027-01-01' }]);
  expect(run('来週の月曜に買い物をする')[0].day).toBe('2027-01-04');
  expect(run('1月3日に買い物をする')[0].day).toBe('2027-01-03');
  expect(run('今のタスクを明日に変更して')).toEqual([{ kind: 'schedule', taskId: 'a', title: current.title, day: '2027-01-01' }]);
  expect(run('今日に変更して')).toHaveLength(0);
});

test('直近の作業を質問してもタスクが変わらない', () => {
  const result = interpretLocal(ctx, '昨日どこまでやったっけ？');
  expect(result.question).toBe(true);
  expect(result.reply).toContain('前回は配置まで');
  expect(result.reply).toContain(current.title);
  expect(result.changes).toHaveLength(0);
});

const host = globalThis as { LanguageModel?: unknown };
const original = Object.getOwnPropertyDescriptor(host, 'LanguageModel');
afterEach(() => {
  if (original) Object.defineProperty(host, 'LanguageModel', original);
  else delete host.LanguageModel;
});

function simulate(number: number) {
  let destroyed = false;
  host.LanguageModel = {
    create: async () => ({
      destroy: () => { destroyed = true; },
      prompt: async (text: string) => {
        const data = JSON.parse(text);
        expect(data.tasks[0].title).toBe(current.title);
        expect(data.tasks.length).toBeLessThanOrEqual(40);
        return JSON.stringify({
          question: false, reply: '確認しましょう。',
          changes: [{ kind: 'complete', taskNumber: number, day: '', title: '言い換え' }],
        });
      },
    }),
  };
  return () => destroyed;
}

test('内蔵AIは番号でタスクを照合し、質問や途中経過の誤った完了を防ぐ', async () => {
  const destroyed = simulate(1);
  const analyze = (text: string) => interpretNano(ctx, text, new AbortController().signal, () => {});
  expect((await analyze('終わった')).changes[0]).toMatchObject({ kind: 'complete', taskId: current.id, title: current.title });
  expect(destroyed()).toBe(true);
  expect((await analyze('まだ途中。入力欄までできた。')).changes[0].kind).toBe('progress');
  expect((await analyze('昨日どこまでやったっけ？')).changes).toHaveLength(0);
});

test('未送信のタスク番号では変更できず、失敗時にもセッションを解放する', async () => {
  const destroyed = simulate(41);
  const tasks = [current, ...Array.from({ length: 48 }, (_, i) => ({ ...next, id: String(i) }))];
  await expect(interpretNano({ ...ctx, tasks }, '完了', new AbortController().signal, () => {})).rejects.toThrow();
  expect(destroyed()).toBe(true);
});
