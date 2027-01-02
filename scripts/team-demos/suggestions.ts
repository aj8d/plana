// Replaces only the model adapter in the offline setup bundle.
export class NanoReplyError extends Error {}
export class NanoStartError extends Error {}
export const nanoAvailability = async () => 'unavailable';
export const NanoSetup = () => null;
// The offline example has no actual computation. Give reviewers a chance
// to see the loading states and try cancellation without delaying real work.
const example = <T,>(value: T) => new Promise<T>(resolve => setTimeout(() => resolve(value), 1400));
// The final item on screen is the next question's subject. No answer
// modifies the sample until the reviewer chooses and submits an option.
export async function suggestPrevious({ goal, steps }: { goal: string; steps: string[] }, signal: AbortSignal) {
  signal.throwIfAborted();
  const target = steps.at(-1) ?? goal;
  const options = /コーディング|実装/.test(target) ? ['設計書を仕上げる', '開発環境を整える']
    : /テスト|動作確認/.test(target) ? ['コーディング', 'テスト項目を整理する']
    : /発表|実演/.test(target) ? ['テスト', '実演する操作を決める']
    : /Plana|卒業制作|アプリ/.test(target) ? ['発表の準備', 'テスト']
    : ['必要なものをそろえる', '進め方を決める', '条件を確認する'];
  const choices = await example(options.filter(s => s !== goal && !steps.includes(s)));
  signal.throwIfAborted();
  return choices;
}
export const planRoadmap = () => example({
  goal: '卒業制作でPlanaを完成させる',
  steps: ['設計書', 'コーディング'],
  current: 'コーディング',
  proposals: [{ title: 'テスト', reason: '入力した値が正しく送信されるか、完成前に確かめるため。', gap: 0 }],
  reviewFailed: false,
});
export const suggestStep = () => example({
  action: '入力欄と送信ボタンをつなぐ',
  target: '送信ボタンを押したときに、入力したメールアドレスを取得できる。',
});
