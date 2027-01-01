// The shared parser needs no model. The build checks the final, tree-shaken
// HTML payload for storage and Prompt API references before writing any file.
import { explicitEstimate } from '../../src/tabs/assistantNano';
import { taskTitle } from './session';
export { explicitEstimate };

type Adapter = typeof import('../../src/tabs/assistantNano');

async function pause(signal: AbortSignal) {
  signal.throwIfAborted();
  await new Promise(resolve => setTimeout(resolve, 450));
  signal.throwIfAborted();
}

export const readReport: Adapter['readReport'] = async ({ title, text }, signal) => {
  await pause(signal);
  const remaining = explicitEstimate(text);
  const next = title === taskTitle && /入力値(?:は|が|を)(?:取れた|取得できた)/.test(text)
    ? '送信ボタンを押して、入力した値が送信処理に届くか確認する' : '';
  return {
    minutes: remaining?.minutes ?? null, evidence: remaining?.evidence ?? '', next,
    complete: !remaining && /^(?:全部終わった|完了しました|完了)[。！!]*$/.test(text.trim()),
  };
};

const examples = new Map([
  ['ノードの矢印を調整する', { minutes: 15, step: '子タスクを追加して矢印の間隔を確認する' }],
  ['ホームに前回の報告を表示する', { minutes: 30, step: 'ホームを開いて直近の報告を一件表示する' }],
  ['ログインのテスト項目を整理する', { minutes: 20, step: 'メール欄が空の場合の期待結果を書き出す' }],
]);

export const suggestPlan: Adapter['suggestPlan'] = async ({ note, items }, signal) => {
  await pause(signal);
  const picks = items.flatMap(({ key, title }) => {
    const sample = examples.get(title);
    return sample ? [{ key, ...sample }] : [];
  });
  // A reset or a custom goal can leave only the reviewer's own candidates.
  const available = picks.length ? picks : items.map(({ key }) => ({ key, minutes: 30, step: '' }));
  return available.slice(0, /少なめ|短め|忙しい|午前だけ/.test(note) ? 1 : 3);
};
