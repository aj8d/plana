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
