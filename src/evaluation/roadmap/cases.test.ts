import { expect, test } from 'bun:test';
import { cases } from './cases';
import type { Turn } from '../../roadmap/types';

const results: Turn[] = [
  { goal: 'タスク管理アプリの制作', steps: ['実装', '内部設計書の作成'], current: 'コーディング' },
  { goal: '台湾旅行', steps: ['荷造り', '航空券を予約', '日程決定'], current: '航空券の予約' },
  { goal: '日商簿記３級合格', steps: ['過去問演習', '参考書を読む'], current: '過去問' },
  { goal: '写真展を開催', steps: ['プリント', '写真の選定', '撮影'], current: '作品選び' },
  { goal: 'タスク管理アプリ完成', steps: ['発表準備', 'テスト', 'コーディング', '設計書'], current: '実装' },
];

test('実測用の入力は卒業制作の原文を含む5件', () => {
  expect(cases).toHaveLength(5);
  expect(cases[0].input).toBe('卒業制作でタスク管理アプリを作りたい。設計書は大体完成してるけど、コーディングはまだほとんど進んでない。');
});

cases.forEach(({ name, matches }, i) => {
  test(name + ' は目標、現在地、明示された工程と順番を照合する', () => {
    const turn = results[i];
    const original = [...turn.steps];
    expect(matches(turn)).toBe(true);
    expect(turn.steps).toEqual(original);
    expect(matches({ ...turn, goal: '' })).toBe(false);
    expect(matches({ ...turn, goal: '別の目標' })).toBe(false);
    expect(matches({ ...turn, current: null })).toBe(false);
    expect(matches({ ...turn, current: '別の工程' })).toBe(false);
    expect(matches({ ...turn, steps: [...turn.steps].reverse() })).toBe(false);
    for (const omitted of turn.steps) {
      expect(matches({ ...turn, steps: turn.steps.filter(step => step !== omitted) })).toBe(false);
    }
  });
});

test('current が合っていても steps 内の現在地を補ったり並べ替えたりしない', () => {
  const { matches } = cases[4];
  const turn = results[4];
  expect(matches({ ...turn, steps: ['発表準備', '動作確認', '実装', '設計書'] })).toBe(true);
  expect(matches({ ...turn, steps: ['発表準備', '動作確認', '設計書'] })).toBe(false);
  expect(matches({ ...turn, steps: ['発表準備', '実装', 'テスト', '設計書'] })).toBe(false);
  expect(matches({ ...turn, steps: ['発表準備', 'テスト', '実装', '実装', '設計書'] })).toBe(false);
});
