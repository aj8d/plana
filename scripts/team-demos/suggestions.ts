// Replaces only the model adapter in the offline setup bundle.
export class NanoReplyError extends Error {}
export class NanoStartError extends Error {}
export const nanoAvailability = async () => 'unavailable';
export const NanoSetup = () => null;
export const planRoadmap = async () => ({
  goal: '卒業制作でPlanaを完成させる',
  steps: ['設計書', 'コーディング'],
  current: 'コーディング',
  proposals: [{ title: 'テスト', reason: '入力した値が正しく送信されるか、完成前に確かめるため。', gap: 0 }],
  reviewFailed: false,
});
export const suggestStep = async () => ({
  action: '入力欄と送信ボタンをつなぐ',
  target: '送信ボタンを押したときに、入力したメールアドレスを取得できる。',
});
