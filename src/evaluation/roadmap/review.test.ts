import { expect, test } from 'bun:test';
import { planText } from './plan';
import { checkProposals, decide, type Draft } from './review';

const route = { goal: 'アプリ公開', steps: ['発表準備', '実装', '設計', '調査'], current: '設計' };
const testApp = { gap: 1, title: 'テスト', reason: '本番前に不具合を見つけます。' };
const manual = { gap: 0, title: '説明書の配布', reason: '最初の利用者に手順を伝えます。' };

test('現在地より前・不正な位置・重複・説明のない候補を除き、追加を強制しない', () => {
  const bad = [
    { ...testApp, gap: -1 }, { ...testApp, gap: 1.5 }, { ...testApp, gap: 3 },
    { ...testApp, title: '実 装する' }, { ...testApp, title: 'アプリ公開' },
    { ...testApp, title: '作業\n偽の次の工程' }, { ...testApp, reason: '  ' },
  ];
  expect(checkProposals(route, bad)).toEqual([]);
  expect(checkProposals(route, [testApp, { ...testApp, gap: 0, title: 'ﾃｽﾄを実施する' },
    { ...testApp, title: '他の作業' }, manual])).toEqual([testApp, manual]);
  expect(checkProposals({ ...route, current: route.goal }, [manual])).toEqual([]);
});

const proposal = (title: string, gap = 0) => ({ gap, title, reason: '提案の理由' });

test('コーディングからタスク管理アプリ作成へ進む区間で要件定義に逆戻りしない', () => {
  const app = { goal: 'タスク管理アプリ作成', steps: ['コーディング', 'テスト'], current: 'コーディング' };
  const backwards = [proposal('要件定義'), proposal('画面設計を行う')];
  expect(checkProposals(app, backwards)).toEqual([]);
  expect(checkProposals(app, [proposal('動作確認')])).toEqual([]);
  const codingOnly = { ...app, steps: [app.current] };
  expect(checkProposals(codingOnly, backwards)).toEqual([]);
  const preparing = { ...app, steps: ['発表準備', 'コーディング中'], current: 'コーディング中' };
  expect(checkProposals(preparing, backwards)).toEqual([]);
  const valid = proposal('動作確認');
  expect(checkProposals(codingOnly, [...backwards, valid])).toEqual([valid]);
  expect(checkProposals(codingOnly, [])).toEqual([]);
});

test('区間の両端を見て工程の逆転を防ぎ、実装前の設計や実装後の修正は残す', () => {
  const app = { goal: 'アプリ公開', current: '調査', steps: ['実装', '調査'] };
  const design = proposal('画面設計', 1);
  const revision = proposal('画面設計の見直し');
  expect(checkProposals(app, [
    proposal('要件を定義する'), proposal('本番リリース', 1), proposal('テスト', 1), design, revision,
  ])).toEqual([design, revision]);
  const testing = { ...app, steps: ['動作確認', '画面設計'], current: '画面設計' };
  const coding = proposal('コーディング', 1);
  expect(checkProposals(testing, [proposal('実装'), coding])).toEqual([coding]);
});

test('同じ工程を言い換えた候補を重ねず、用途が異なるテストは区別する', () => {
  const app = { goal: 'アプリ公開', current: '実装', steps: ['発表準備', '実装'] };
  const check = proposal('動作を確認する', 1);
  expect(checkProposals(app, [proposal('コーディング', 1), check, proposal('テスト')])).toEqual([check]);
  const integration = proposal('結合テスト');
  expect(checkProposals({ ...app, steps: ['単体テスト', '実装'] }, [integration])).toEqual([integration]);
});

test('分野が違う場合や工程の順序が曖昧な場合は決めつけない', () => {
  const candidate = proposal('動作確認');
  const exam = { goal: 'オンライン試験を受ける', steps: ['テスト'], current: 'テスト' };
  expect(checkProposals(exam, [candidate])).toEqual([candidate]);
  const app = { goal: 'アプリ公開', steps: ['要件定義'], current: '要件定義' };
  const design = proposal('画面設計');
  expect(checkProposals(app, [design])).toEqual([design]);
});

test('現在地から順に判断しても追加位置がずれず、保存には採用した工程だけが入る', () => {
  const pending = checkProposals(route, [manual, testApp]);
  const draft: Draft = { ...route, finished: false, review: { source: 'nano', pending } };
  expect(planText(draft)).not.toContain('テスト');
  const accepted = decide(draft, true);
  const both = decide(accepted, true);
  expect(both.steps).toEqual(['説明書の配布', '発表準備', 'テスト', '実装', '設計', '調査']);
  expect(both.current).toBe('設計');
  expect(decide(both, true)).toBe(both);
  const skipped = decide(accepted, false);
  expect(planText(skipped)).toContain('テスト');
  expect(planText(skipped)).not.toContain('説明書の配布');
  expect(draft.steps).toEqual(route.steps);
  expect(draft.review?.pending).toHaveLength(2);
});
