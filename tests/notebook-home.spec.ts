import { expect, test, type Page } from '@playwright/test';

const today = new Date('2026-12-04T12:00:00+09:00');
const quote = '先生にテストの完成例を聞く';
const sample = 'ログイン失敗時の入力例を1件書く';
const saved = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('plana.notebook.v1')!));

test.use({ timezoneId: 'Asia/Tokyo' });

test.beforeEach(async ({ page }) => {
  await page.clock.install({ time: today });
  await page.goto('/notebook');
});

test('過去のメモから今日へ差し込み、再読み込み後も元の一節へ戻れる', async ({ page }) => {
  const flow = page.getByRole('complementary', { name: '今日の流れ' });
  const editor = page.getByRole('textbox', { name: '日別メモ本文' });
  await page.getByRole('navigation', { name: '週間履歴' }).getByRole('button', { name: /12月3日/ }).click();
  await expect(flow.getByText('12/04')).toBeVisible();
  await editor.press('Control+End');
  await editor.press('ArrowLeft');
  for (const _character of quote) await editor.press('Shift+ArrowLeft');
  expect(await editor.evaluate((field: HTMLTextAreaElement) => field.value.slice(field.selectionStart, field.selectionEnd))).toBe(quote);
  const grip = page.getByRole('button', { name: '今日の流れに追加' });
  await expect(grip).toBeEnabled();
  await grip.dragTo(flow.getByRole('listitem').first(), { targetPosition: { x: 40, y: 4 } });
  await expect(flow.getByRole('listitem').first()).toContainText(quote);
  await page.reload();
  await flow.getByRole('button', { name: quote, exact: true }).click();
  await expect(page.getByRole('heading', { name: /12月3日/ })).toBeVisible();
  expect(await editor.evaluate((field: HTMLTextAreaElement) => field.value.slice(field.selectionStart, field.selectionEnd))).toBe(quote);
  await editor.fill('前置きを追加\n' + await editor.inputValue());
  await flow.getByRole('button', { name: quote, exact: true }).click();
  expect(await editor.evaluate((field: HTMLTextAreaElement) => field.value.slice(field.selectionStart, field.selectionEnd))).toBe(quote);
});

test('字下げした一行をキーボードで今日へ送り、目標にも関連付けられる', async ({ page }) => {
  const editor = page.getByRole('textbox', { name: '日別メモ本文' });
  await editor.fill('見直すこと\n例を一つ探す');
  await editor.press('End');
  await editor.press('Tab');
  await expect(editor).toHaveValue('見直すこと\n  例を一つ探す');
  await editor.press('Control+Enter');
  await expect(page.getByRole('complementary', { name: '今日の流れ' })).toContainText('例を一つ探す');
  await page.getByRole('button', { name: '目標につなぐ', exact: true }).click();
  await page.getByRole('button', { name: '目標ロードマップ', exact: true }).click();
  await expect(page.getByRole('heading', { name: '卒業制作' })).toBeVisible();
  await page.getByRole('button', { name: /12\/04.*例を一つ探す/ }).click();
  await expect(editor).toBeFocused();
});

test('残りを明日に送り、週間履歴のチェックと移動を取り消せる', async ({ page }) => {
  const flow = page.getByRole('complementary', { name: '今日の流れ' });
  const week = page.getByRole('navigation', { name: '週間履歴' });
  await flow.getByRole('button', { name: '残りを明日へ送り、締める' }).click();
  await expect(week.getByRole('button', { name: /12月4日.*締め済み/ })).toBeVisible();
  expect((await saved(page)).flow['2026-12-05'][0].source.text).toBe(sample);
  await week.getByRole('button', { name: /12月5日/ }).click();
  await expect(flow.getByText('12/04')).toBeVisible();
  await flow.getByRole('button', { name: '元に戻す' }).click();
  await expect(week.getByRole('button', { name: /12月4日.*締め済み/ })).toHaveCount(0);
  await expect(flow.getByRole('button', { name: sample, exact: true })).toBeVisible();
  expect((await saved(page)).flow['2026-12-05']).toBeUndefined();
});

test('カレンダーで日を選べて、集中タイマーを一時停止できる', async ({ page }) => {
  await page.getByRole('button', { name: 'カレンダー', exact: true }).click();
  await expect(page.getByRole('heading', { name: '2026年12月' })).toBeVisible();
  await page.getByRole('button', { name: /12月2日/ }).first().click();
  await expect(page.getByRole('heading', { name: /12月2日/ })).toBeVisible();
  await page.getByRole('button', { name: '集中タイマー', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: '集中タイマー' });
  await expect(dialog).toContainText(sample);
  await dialog.getByRole('combobox').selectOption('5');
  await expect(dialog.getByRole('timer')).toHaveText('05:00');
  await dialog.getByRole('button', { name: '開始', exact: true }).click();
  await page.clock.runFor(1000);
  await expect(dialog.getByRole('timer')).toHaveText('04:59');
  await dialog.getByRole('button', { name: '一時停止', exact: true }).click();
  await expect(dialog.getByRole('button', { name: '再開', exact: true })).toBeVisible();
});
