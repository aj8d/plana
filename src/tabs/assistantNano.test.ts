import { afterEach, expect, test } from 'bun:test';
import { explicitEstimate, readReport, suggestPlan } from './assistantNano';

const report = { title: '送信処理', memo: '当初の予定はあと60分', text: '入力値は取れた。あと30分かかりそう' };
const idea = { minutes: 30, evidence: 'あと30分', next: '送信ボタンを押して値を確かめる', complete: false };
const items = ['u1', 'u2'].map(key => ({ key, title: '確認', memo: '', last: '', due: '' }));
const plan = { note: '午後は外出', items };
const signal = () => new AbortController().signal;
const original = Object.getOwnPropertyDescriptor(globalThis, 'LanguageModel');
afterEach(() => {
  if (original) Object.defineProperty(globalThis, 'LanguageModel', original);
  else Reflect.deleteProperty(globalThis, 'LanguageModel');
});

function nano(answer: () => string, availability = 'available') {
  const calls = { created: 0, destroyed: 0, payload: '', required: [] as string[] };
  Object.defineProperty(globalThis, 'LanguageModel', { configurable: true, value: {
    availability: async () => availability,
    async create(options: { expectedInputs: object[]; expectedOutputs: object[] }) {
      calls.created++;
      const ja = [{ type: 'text', languages: ['ja'] }];
      expect(options.expectedInputs).toEqual(ja);
      expect(options.expectedOutputs).toEqual(ja);
      return {
        async prompt(text: string, { responseConstraint, signal }: {
          responseConstraint: { required: string[] }; signal: AbortSignal;
        }) {
          expect(signal.aborted).toBe(false);
          calls.payload = text;
          calls.required = responseConstraint.required;
          return answer();
        },
        destroy() { calls.destroyed++; },
      };
    },
  } });
  return calls;
}

test('残り時間の根拠は報告の原文を保ち、経過時間を足さない', () => {
  expect(explicitEstimate(report.text)).toEqual({ minutes: 30, evidence: 'あと30分' });
  expect(explicitEstimate('20分作業した。残りは約１時間半です。')).toEqual({ minutes: 90, evidence: '残りは約１時間半' });
  expect(explicitEstimate('あと 1 時間 ２０ 分で終わりそう')).toEqual({ minutes: 80, evidence: 'あと 1 時間 ２０ 分' });
  expect(explicitEstimate('もう15分必要です')).toEqual({ minutes: 15, evidence: 'もう15分' });
});

test('過去の所要時間や時刻、幅のある見積もりや否定は残り時間として使わない', () => {
  for (const text of [
    '30分かかった', 'あと30分かかった', 'もう30分経った', 'あと20分で終わった',
    'あと30分かかりそうだった', '昨日はあと15分必要だった', '13時30分に終える', 'あと30分前',
    '外出まであと30分', '会議まで あと30分です', 'あと30分？', 'あと30分もかからない', 'あと30分で休憩', 'あと30〜45分', 'あと15分から30分',
    'あと1時間か2時間', 'あと20分。いや、あと10分', 'あと30分。やっぱり終わった', 'あと0分', 'あと1時間80分', 'あと500分',
  ]) expect(explicitEstimate(text)).toBeNull();
});

test('報告の読み取りでは日本語の構造化応答を求め、残り時間があれば完了を提案しない', async () => {
  const calls = nano(() => JSON.stringify({ ...idea, complete: true }));
  expect(await readReport(report, signal())).toEqual(idea);
  expect(calls.required).toEqual(['minutes', 'evidence', 'next', 'complete']);
  expect(JSON.parse(calls.payload)).toEqual(report);
  expect(calls.destroyed).toBe(1);
});

test('メモ由来の時間や生成された時間では変更せず、根拠のある日本語の見積もりだけを扱う', async () => {
  const reply = { ...idea, minutes: 20, evidence: '仕上げに20分必要' };
  nano(() => JSON.stringify(reply));
  const input = { ...report, text: '仕上げに20分必要です' };
  expect(await readReport(input, signal())).toEqual(reply);
  reply.minutes = 90;
  expect((await readReport(input, signal())).minutes).toBeNull();
  for (const evidence of ['20分', 'あと60分', '13時20分']) {
    reply.evidence = evidence;
    reply.minutes = evidence === 'あと60分' ? 60 : 20;
    const result = await readReport({ ...report, text: '13時20分に開始して20分かかった' }, signal());
    expect(result).toEqual({ ...idea, minutes: null, evidence: '' });
  }
});

test('同名の候補をキーで識別し、提案順を保つ', async () => {
  const suggestions = [
    { key: 'u2', minutes: 15, step: '送信結果を確認する' },
    { key: 'u1', minutes: 25, step: 'ログを確認する' },
  ];
  const calls = nano(() => JSON.stringify({ items: suggestions }));
  expect(await suggestPlan(plan, signal())).toEqual(suggestions);
  expect(calls.required).toEqual(['items']);
  expect(JSON.parse(calls.payload)).toEqual(plan);
  expect(calls.destroyed).toBe(1);
});

test('存在しない候補、重複、無効な時間や作業案は予定にしない', async () => {
  const valid = { key: 'u1', minutes: 30, step: '送信する' };
  for (const row of [{ key: 'u1' }, { key: 'other' }, { minutes: 0 }, { minutes: 600 }, { minutes: 1.5 }, { step: ' ' }]) {
    const calls = nano(() => JSON.stringify({ items: [valid, { ...valid, key: 'u2', ...row }] }));
    await expect(suggestPlan(plan, signal())).rejects.toThrow();
    expect(calls.destroyed).toBe(1);
  }
});

test('利用不可・操作前のダウンロード・中止済みの場合にセッションを作らない', async () => {
  for (const state of ['unavailable', 'downloadable', 'downloading']) {
    const calls = nano(() => '', state);
    await expect(readReport(report, signal())).rejects.toThrow();
    expect(calls.created).toBe(0);
  }
  const calls = nano(() => '');
  await expect(suggestPlan(plan, AbortSignal.abort())).rejects.toThrow();
  expect(calls.created).toBe(0);
});

test('中止後の遅い回答や不正な応答でもセッションを解放する', async () => {
  const controller = new AbortController();
  const calls = nano(() => { controller.abort(); return JSON.stringify(idea); });
  await expect(readReport(report, controller.signal)).rejects.toThrow();
  expect(calls.destroyed).toBe(1);
  const broken = nano(() => '{');
  await expect(readReport(report, signal())).rejects.toThrow();
  expect(broken.destroyed).toBe(1);
});
