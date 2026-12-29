import { afterEach, expect, test } from 'bun:test';
import { createNano, nanoAvailability } from './nano';

const host = globalThis as { LanguageModel?: unknown };
const original = Object.getOwnPropertyDescriptor(host, 'LanguageModel');
afterEach(() => {
  if (original) Object.defineProperty(host, 'LanguageModel', original);
  else delete host.LanguageModel;
});

const initial = { goal: '', steps: [] };
const idle = new AbortController().signal;

test('非対応ブラウザや日本語の利用可否を確認できない場合、モデルを起動しない', async () => {
  delete host.LanguageModel;
  expect(await nanoAvailability()).toBe('unavailable');
  host.LanguageModel = { availability: async () => { throw new Error(); } };
  expect(await nanoAvailability()).toBe('unavailable');
});

test('日本語でモデルを起動し、編集後の入力ごとに独立したセッションを解放する', async () => {
  let initialized = false;
  let released = 0;
  let destroyed = false;
  const calls: string[] = [];
  const responses = [
    { goal: '卒業制作', steps: [], current: '' },
    { goal: '別の目標', steps: ['テスト', '設計'], current: '設計' },
    { suggestions: ['準備', '準備', '設計', '打合せ'] },
    { goal: '卒業制作', steps: [42], current: '' },
  ];
  const languages = { expectedInputs: [{ type: 'text', languages: ['ja'] }], expectedOutputs: [{ type: 'text', languages: ['ja'] }] };
  host.LanguageModel = {
    async availability(options: object) {
      expect(options).toMatchObject(languages);
      return 'downloadable';
    },
    async create(options: { monitor: (events: EventTarget) => void }) {
      initialized = true;
      expect(options).toMatchObject(languages);
      const events = new EventTarget();
      options.monitor(events);
      events.dispatchEvent(Object.assign(new Event('downloadprogress'), { loaded: 0.6 }));
      return {
        destroy() { destroyed = true; },
        async clone() {
          return {
            async prompt(text: string, options: { responseConstraint: { required: string[] } }) {
              const response = responses.shift()!;
              calls.push(text);
              expect(options.responseConstraint.required).toEqual(Object.keys(response));
              return JSON.stringify(response);
            },
            destroy() { released++; },
          };
        },
      };
    },
  };

  expect(await nanoAvailability()).toBe('downloadable');
  expect(initialized).toBe(false);
  const progress: number[] = [];
  const nano = await createNano(idle, n => progress.push(n));
  expect(progress).toEqual([0.6]);
  expect(await nano.turn(initial, '卒業制作', idle)).toEqual({ goal: '卒業制作', steps: [], current: null });
  const context = { goal: 'ゲームを公開', steps: ['審査'] };
  expect(await nano.turn(context, 'テストの前に設計、今は設計中', idle))
    .toEqual({ goal: context.goal, steps: ['テスト', '設計'], current: '設計' });
  expect(calls[1]).toContain('ゲームを公開');
  expect(calls[1]).not.toContain('卒業制作');
  expect(await nano.suggest({ ...context, steps: ['設計'] }, idle)).toEqual(['準備', '打合せ']);
  await expect(nano.turn(initial, '未解釈', idle)).rejects.toThrow();
  expect(released).toBe(4);
  nano.destroy();
  expect(destroyed).toBe(true);
  await expect(nano.suggest(context, idle)).rejects.toThrow();
});

test('中断後に届いた回答は採用せずにセッションを解放する', async () => {
  const stop = new AbortController();
  let released = false;
  host.LanguageModel = {
    create: async () => ({
      clone: async () => ({
        prompt: async () => {
          stop.abort();
          return '{"goal":"旧目標","steps":[],"current":""}';
        },
        destroy() { released = true; },
      }),
      destroy() {},
    }),
  };
  const nano = await createNano(idle, () => {});
  await expect(nano.turn(initial, '目標', stop.signal)).rejects.toThrow();
  expect(released).toBe(true);
  nano.destroy();
});

test('全工程を一度に渡し、現在地からゴールまでの区間だけを時系列で指定する', async () => {
  const context = { goal: 'ゲーム公開', steps: ['テスト', '設計', '調査'], current: '設計' };
  const valid = { gap: 1, title: '実装', reason: 'テストするゲームが必要です。' };
  const calls: string[] = [];
  const replies = [
    { proposals: [null, { ...valid, gap: '1' }, { ...valid, title: 42 }, { ...valid, reason: ' ' },
      { ...valid, title: ' 実装 ' }] },
    { proposals: [] },
    { proposals: valid },
    null,
  ];
  host.LanguageModel = {
    create: async () => ({
      clone: async () => ({
        async prompt(text: string, { responseConstraint }: { responseConstraint: object }) {
          calls.push(text);
          expect(responseConstraint).toMatchObject({
            required: ['proposals'],
            properties: { proposals: { maxItems: 3, items: { required: ['gap', 'title', 'reason'] } } },
          });
          return JSON.stringify(replies.shift());
        },
        destroy() {},
      }),
      destroy() {},
    }),
  };
  const nano = await createNano(idle, () => {});
  expect(await nano.review({ ...context, current: context.goal }, idle)).toEqual([]);
  expect(await nano.review(context, idle)).toEqual([valid]);
  expect(calls).toHaveLength(1);
  expect(JSON.parse(calls[0].split('\n').at(-1)!)).toEqual({
    ...context,
    gaps: [{ gap: 0, from: 'テスト', to: 'ゲーム公開' }, { gap: 1, from: '設計', to: 'テスト' }],
  });
  expect(await nano.review(context, idle)).toEqual([]);
  await expect(nano.review(context, idle)).rejects.toThrow();
  await expect(nano.review(context, idle)).rejects.toThrow();
  nano.destroy();
});
