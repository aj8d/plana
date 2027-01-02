import { afterEach, expect, test } from 'bun:test';
import { NanoReplyError } from '../roadmap/nano';
import { NanoStartError, planRoadmap, suggestPrevious, suggestStep } from './setupNano';

const host = globalThis as { LanguageModel?: unknown };
const original = Object.getOwnPropertyDescriptor(host, 'LanguageModel');
afterEach(() => {
  if (original) Object.defineProperty(host, 'LanguageModel', original);
  else delete host.LanguageModel;
});

function respond(...replies: (object | (() => object))[]) {
  const calls: { text: string; fields: string[] }[] = [];
  let open = 0;
  async function session() {
    open++;
    return {
      clone: session,
      destroy() { open--; },
      async prompt(text: string, { responseConstraint }: { responseConstraint: { required: string[] } }) {
        calls.push({ text, fields: responseConstraint.required });
        const reply = replies.shift();
        return JSON.stringify(typeof reply === 'function' ? reply() : reply);
      },
    };
  }
  host.LanguageModel = { create: session };
  return { calls, open: () => open };
}

const input = '卒制でアプリを作りたい。設計書は大体完成してるけどコーディングはあまり進んでない。';
const reading = { goal: 'アプリを完成させる', steps: ['設計書完成', 'コーディング'], current: 'コーディング' };
const signal = new AbortController().signal;

test('逆算の候補は目標、次からは最後の回答の直前だけを問い合わせる', async () => {
  const goal = 'Planaを発表する';
  const steps = ['発表準備', 'テスト'];
  const { calls, open } = respond(
    { suggestions: ['発表準備'] },
    { suggestions: ['ＰＬＡＮＡを発表する。', '発表 準備', 'ﾃｽﾄ', ' 実装 ', '実装。', '試作品を用意する'] },
  );
  expect(await suggestPrevious({ goal, steps: [] }, signal)).toEqual(['発表準備']);
  expect(await suggestPrevious({ goal, steps }, signal)).toEqual(['実装', '試作品を用意する']);
  expect(calls.map(c => c.fields)).toEqual([['suggestions'], ['suggestions']]);
  expect(calls.map(c => JSON.parse(c.text.split('\n').at(-1)!))).toEqual([
    { goal, steps: [], target: goal }, { goal, steps: ['発表準備', 'テスト'], target: 'テスト' },
  ]);
  expect(steps).toEqual(['発表準備', 'テスト']);
  expect(open()).toBe(0);
});

test('目標の完成を言い換えた候補を省き、別の成果物や実際の確認作業は残す', async () => {
  const context = { goal: '卒業制作でアプリを作る', steps: [] };
  const { open } = respond(
    { suggestions: ['完成。', '完了する', '目標達成'] },
    { suggestions: ['アプリの完成', '設計書を完成させる', 'ログイン画面の動作を確認する'] },
    { suggestions: ['アプリを完成させる', 'アプリが完成している', '達成'] },
    { suggestions: ['アプリの完成'] },
  );
  await expect(suggestPrevious(context, signal)).rejects.toThrow(NanoReplyError);
  expect(await suggestPrevious(context, signal)).toEqual(['設計書を完成させる', 'ログイン画面の動作を確認する']);
  await expect(suggestPrevious({ goal: 'タスク管理アプリを開発したい', steps: [] }, signal)).rejects.toThrow(NanoReplyError);
  expect(await suggestPrevious({ goal: 'アプリを発表する', steps: [] }, signal)).toEqual(['アプリの完成']);
  expect(open()).toBe(0);
});

test('不正な候補や工程の列は除いて最大3件。残らなければ失敗を返す', async () => {
  const context = { goal: '発表', steps: [] };
  const { open } = respond(
    { suggestions: [null, ' ', '。', '一\n二', '一→二', '長'.repeat(161), 'A', 'B', 'C', 'D'] },
    { suggestions: ['発表', '', 42] },
    { suggestions: '発表準備' },
  );
  expect(await suggestPrevious(context, signal)).toEqual(['A', 'B', 'C']);
  await expect(suggestPrevious(context, signal)).rejects.toThrow(NanoReplyError);
  await expect(suggestPrevious(context, signal)).rejects.toThrow(NanoReplyError);
  expect(open()).toBe(0);
});

test('逆算の中止後は候補を渡さず、モデルの起動失敗と区別する', async () => {
  const context = { goal: '発表', steps: [] };
  const controller = new AbortController();
  const { calls, open } = respond(() => {
    controller.abort();
    return { suggestions: ['遅れた候補'] };
  });
  await expect(suggestPrevious(context, controller.signal)).rejects.toMatchObject({ name: 'AbortError' });
  await expect(suggestPrevious(context, controller.signal)).rejects.toMatchObject({ name: 'AbortError' });
  expect(calls).toHaveLength(1);
  expect(open()).toBe(0);
  delete host.LanguageModel;
  await expect(suggestPrevious(context, signal)).rejects.toThrow(NanoStartError);
});

test('原文にない言い換えも確認用に残す。工程は時系列順、追加候補はゴールからの区間番号で返す', async () => {
  const valid = { gap: 1, title: 'テスト', reason: '実演の前に動作を確認する。' };
  const { calls, open } = respond(
    { ...reading, steps: [...reading.steps, '', '　', ' コーディング ', '発表の準備', reading.goal] },
    { proposals: [{ ...valid, title: '要件定義' }, valid, { ...valid, gap: 0, title: '発表の準備' }] },
  );
  expect(await planRoadmap(input + '最後は発表の準備をする。', signal)).toEqual({
    ...reading, steps: [...reading.steps, '発表の準備'], proposals: [valid], reviewFailed: false,
  });
  expect(JSON.parse(calls[1].text.split('\n').at(-1)!)).toEqual({
    goal: reading.goal, current: reading.current, past: ['設計書完成'],
    gaps: [
      { gap: 1, from: reading.current, to: '発表の準備' },
      { gap: 0, from: '発表の準備', to: reading.goal },
    ],
  });
  expect(open()).toBe(0);
});

test('現在地が分からない場合は推定も提案もせず、本人に選択を任せる', async () => {
  for (const current of ['', '　', reading.goal]) {
    const { calls, open } = respond({ goal: reading.goal, current, steps: [] });
    expect(await planRoadmap(reading.goal, signal)).toEqual({
      goal: reading.goal, current: null, steps: [], proposals: [], reviewFailed: false,
    });
    expect(calls).toHaveLength(1);
    expect(open()).toBe(0);
  }
});

test('提案だけが失敗しても読み取った現在地を残し、抽出失敗はサンプルで補わない', async () => {
  const session = respond({ ...reading, steps: ['設計書完成'] }, { proposals: {} });
  expect(await planRoadmap(input, signal)).toEqual({ ...reading, proposals: [], reviewFailed: true });
  expect(session.open()).toBe(0);
  const invalid = respond({ ...reading, goal: '' });
  await expect(planRoadmap(input, signal)).rejects.toThrow();
  expect(invalid.open()).toBe(0);
});

const context = { goal: reading.goal, purpose: '卒制の続きを思い出せる', current: '引継ぎの実装', input };
const choice = { action: '報告を保存してホームを開き直す', target: '保存した文章が同じ作業に表示される' };

test('細分化では編集後の目標と作業だけを入力文に添え、到達点と最初の操作を一緒に返す', async () => {
  const { calls, open } = respond(choice);
  expect(await suggestStep(context, signal)).toEqual(choice);
  expect(calls[0].fields).toEqual(['action', 'target']);
  expect(JSON.parse(calls[0].text)).toEqual(context);
  expect(open()).toBe(0);
  for (const reply of [{ ...choice, target: ' ' }, { ...choice, action: 42 }, { ...choice, target: '例'.repeat(241) }]) {
    const session = respond(reply);
    await expect(suggestStep(context, signal)).rejects.toThrow();
    expect(session.open()).toBe(0);
  }
});

test('提案の中止は失敗扱いの下書きに変えず、細分化も中止後に届いた結果を破棄する', async () => {
  const review = new AbortController();
  const first = respond(reading, () => { review.abort(); return { proposals: [] }; });
  await expect(planRoadmap(input, review.signal)).rejects.toThrow();
  expect(first.open()).toBe(0);
  const step = new AbortController();
  const second = respond(() => { step.abort(); return choice; });
  await expect(suggestStep(context, step.signal)).rejects.toThrow();
  expect(second.open()).toBe(0);
});
