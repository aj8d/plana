import { expect, test } from 'bun:test';
import { groundTurn } from './grounding';
import { addTurn, blank } from './plan';
import { checkProposals } from './review';

test('スクリーンショットの誤答から未言及のテストを外し、設計書と現在地を残す', () => {
  const goal = 'タスク管理アプリ作成';
  const current = 'コーディング';
  const answer = groundTurn(blank, '卒業制作でタスク管理アプリを作りたい。設計書は大体完成してるけど、コーディングはまだほとんど進んでない。',
    { goal, steps: [current, 'テスト'], current });
  const plan = addTurn(blank, answer);
  expect(plan.steps).toEqual([current, '設計書']);
  expect(checkProposals({ ...plan, current }, [
    { gap: 0, title: '要件定義', reason: '開発の基礎を築くため。' },
    { gap: 0, title: 'テスト', reason: '動作を調べるため。' },
  ]).map(p => p.title)).toEqual(['テスト']);
});

test('明示された順番を優先し、入力のない工程と現在地を勝手に追加しない', () => {
  const input = '作品を公開したい。撮影、編集、印刷の順で進める。今は編集中。';
  const result = groundTurn(blank, input, { goal: '作品公開', steps: ['撮影', '編集', '印刷', '展示'], current: '編集' });
  expect(result.steps).toEqual(['印刷', '編集', '撮影']);
  expect(groundTurn(blank, '作品を公開したい。撮影、編集、印刷', {
    goal: '作品公開', steps: ['撮影', '編集', '印刷'], current: null,
  }).steps).toEqual(['印刷', '編集', '撮影']);
  expect(groundTurn(blank, '海外旅行に行きたい', { goal: '海外旅行', steps: ['日程'], current: '予約' }).current).toBeNull();
  const route = { goal: '卒業', steps: ['筆記試験'] };
  expect(groundTurn(route, 'ここから始める', { ...route, current: '筆記試験' })).toEqual({ ...route, steps: [], current: '筆記試験' });
});

test('追加入力で完了を明示した既存工程より上に新しい現在地を配置する', () => {
  const plan = { ...blank, goal: '卒業制作', steps: ['発表', '設計', '調査'] };
  const turn = { goal: plan.goal, steps: ['実装'], current: '実装' };
  const next = addTurn(plan, groundTurn(plan, '設計は終わった、今は実装中', turn));
  expect(next.steps).toEqual(['発表', '実装', '設計', '調査']);
  expect(groundTurn(plan, '設計は終わっていない、今は実装中', turn).after).toBeUndefined();
  expect(groundTurn(blank, 'アプリを作りたい\n設計書は大体完成してるけど、今は実装中', turn).steps)
    .toEqual(['実装', '設計書']);
});
