import { expect, test } from 'bun:test';
import { demoSuggestions, demoTurn } from './demo';

const empty = { goal: '', steps: [] };
const app = { goal: '卒業制作でアプリを完成させたい', steps: [] };

test('最初は本人の目標だけを使う。進捗が同じ発言にあれば抽出する', () => {
  expect(demoTurn(empty, app.goal)).toEqual({ ...app, current: null });
  expect(demoTurn(empty, app.goal + '。今は設計中です。')).toEqual({
    goal: app.goal, steps: ['設計'], current: '設計',
  });
});

test('工程の列挙をゴールに近い順に並べる。改行、逆順、重複にも対応', () => {
  const expected = { goal: app.goal, steps: ['発表準備', 'テスト', 'コーディング', '設計書'], current: null };
  expect(demoTurn(app, '設計書、コーディング、テスト、発表準備かな')).toEqual(expected);
  expect(demoTurn(app, '設計書\nコーディング\nテスト\n発表準備')).toEqual(expected);
  expect(demoTurn(app, '発表準備、その前にテスト、その前にコーディング、その前に設計書')).toEqual(expected);
  expect(demoTurn(app, '発表準備←テストの前に設計書、コーディング')).toEqual(expected);
  expect(demoTurn({ ...app, steps: ['テスト'] }, '設計書→設計書→コーディング→テスト').steps)
    .toEqual(['コーディング', '設計書']);
});

test('現在地は進捗や着手の意思が明示された場合だけ返す', () => {
  const context = { ...app, steps: ['テスト', 'コーディング'] };
  expect(demoTurn(context, '内部設計書はもうほとんど終わってる')).toEqual({
    goal: app.goal, steps: ['内部設計書'], current: '内部設計書',
  });
  for (const input of ['今はコーディング中', 'コーディングはほぼ完成', 'ここから始められる', '今すぐ取りかかれます']) {
    expect(demoTurn(context, input)).toEqual({ ...app, current: 'コーディング' });
  }
  expect(demoTurn(context, '内部設計書の完成').current).toBeNull();
  expect(demoTurn(context, '作業に集中').current).toBeNull();
});

test('初期例に合う候補を出し、選択した工程の前に必要なものへ進む', () => {
  const goals = demoSuggestions(empty);
  expect(goals).toEqual([app.goal, '資格試験に合格したい', '海外旅行に行きたい']);
  for (const [i, goal] of goals.entries()) {
    const candidates = demoSuggestions({ goal, steps: [] });
    expect(new Set(candidates).size).toBe(3);
    expect(candidates.join()).toMatch([/テスト/, /過去問/, /宿/][i]);
    expect(demoSuggestions({ goal, steps: [candidates[1]] })).toContain(candidates[2]);
    expect(demoSuggestions({ goal, steps: candidates })).not.toContain(candidates[0]);
  }
});

test('英語の列挙と現在地', () => {
  expect(demoTurn(empty, 'Publish a website. Design, code and test. Currently design.')).toEqual({
    goal: 'Publish a website', steps: ['test', 'code', 'Design'], current: 'Design',
  });
});

test('未着手や迷いの表明を工程や現在地にしない', () => {
  for (const message of ['今はまだ何もしていない', 'まだ始めてない', '今はわからないです。', '未着手です']) {
    expect(demoTurn(app, message)).toEqual({ ...app, current: null });
    expect(demoTurn(empty, app.goal + '。' + message)).toEqual({ ...app, current: null });
  }
});
