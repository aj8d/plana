// Replaces only the model adapter in the offline setup bundle.
export class NanoReplyError extends Error {}
export class NanoStartError extends Error {}
export const nanoAvailability = async () => 'unavailable';
export const NanoSetup = () => null;
// The offline example has no actual computation. Give reviewers a chance
// to see the loading states and try cancellation without delaying real work.
const example = <T,>(value: T) => new Promise<T>(resolve => setTimeout(() => resolve(value), 1400));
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
