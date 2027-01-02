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

// The offline example offers two work windows before a 14:00 outing.
// When replayed on a board with assignments, use other free sample windows.
export const suggestDay: Adapter['suggestDay'] = async ({ note, now, items, groups, fixed }, signal) => {
  await pause(signal);
  if (/今日は休む|一日休み|終日休み/.test(note)) return { slots: [], items: [] };
  const locked = groups.filter(g => g.ids.length);
  const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
  const slots = [
    { name: '午前の集中', start: '10:00', end: '11:30' },
    { name: '外出前', start: '13:00', end: '14:00' },
    { name: '午後の集中', start: '14:30', end: '15:30' },
    { name: '夕方', start: '17:15', end: '18:00' },
    { name: '仕上げ', start: '18:15', end: '19:00' },
  ].filter(slot => {
    if (/午前だけ|午後は休/.test(note) && slot.start >= '12:00') return false;
    if (/午後から|午前は休/.test(note) && slot.start < '12:00') return false;
    if (/14時に外出|14時まで/.test(note) && slot.end > '14:00') return false;
    if (locked.some(g => g.name === slot.name || (g.start < slot.end && slot.start < g.end))) return false;
    const start = minutes(slot.start), end = minutes(slot.end);
    return start >= now && !fixed.some(f => f.start < end && start < f.end);
  }).slice(0, 2);
  const limit = slots.length < 2 || /少なめ|短め|忙しい/.test(note) ? 1 : 3;
  const picks = items.flatMap(({ key, title }) => {
    const sample = title === taskTitle
      ? { minutes: 30, step: '入力した値を送信ボタンの処理に渡す' } : examples.get(title);
    return sample ? [{ key, ...sample }] : [];
  }).slice(0, limit);
  return {
    slots,
    items: slots.length ? picks.map((pick, i) => ({ ...pick, slot: slots[i ? 1 : 0].name })) : [],
  };
};
