import { expect, test, type Page } from '@playwright/test';
import { openFocus } from './focus-model';

const current = 'ログイン画面の見た目を整える';
const next = '入力欄と送信ボタンをつなぐ';
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const saved = (page: Page) => page.evaluate(() => localStorage.getItem('plana.focus.v1.sample'));
test.use({ timezoneId: 'Asia/Tokyo' });

async function sendExample(page: Page, text: string) {
  await button(page, '作業を記録する').click();
  await expect(page.getByRole('dialog', { name: '作業を記録する' })).toBeVisible();
  await button(page, text).click();
  await button(page, '送信').click();
}

test('報告の確認、完了と予定日の変更、取り消し、再読み込み、記録を変えない質問', async ({ page }) => {
  await openFocus(page);
  const step = page.locator('[aria-current="step"]');
  const example = 'ログイン画面の見た目はできた。明日は入力欄と送信ボタンをつなぐ。';
  const before = await saved(page);
  await sendExample(page, example);
  await expect(page.getByRole('checkbox', { name: /完了にする.*ログイン画面/ })).toBeChecked();
  await expect(page.getByRole('checkbox', { name: /予定日を設定.*3月1日.*入力欄/ })).toBeChecked();
  expect(await saved(page)).toBe(before);
  await button(page, '反映する').click();
  await expect(step).toContainText(next);
  await expect(step).toContainText('明日');
  await button(page, '元に戻す').click();
  await expect(step).toContainText(current);
  expect(await saved(page)).toBe(before);

  await sendExample(page, example);
  await button(page, '反映する').click();
  await expect(step).toContainText(next);
  await page.reload();
  await expect(step).toContainText(next);
  await expect(step).toContainText('明日');
  const after = await saved(page);
  await sendExample(page, '昨日どこまでやったっけ？');
  await expect(page.getByRole('dialog')).toContainText('入力欄の配置まで決めた');
  await expect(button(page, '反映する')).toHaveCount(0);
  await button(page, '閉じる').click();
  expect(await saved(page)).toBe(after);
});

test('自分用の目標と予定を一緒に作成し、サンプルと分けて保存する', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await openFocus(page);
  const before = await saved(page);
  await button(page, '自分のデータで始める').click();
  await button(page, '自分用に切り替える').click();
  await expect(page.getByRole('heading', { name: '最初の目標' })).toBeVisible();
  await sendExample(page, '今月中に簿記3級に合格したい。明日は過去問を解く。');
  await expect(page.getByRole('checkbox', { name: /新しい目標.*簿記3級/ })).toBeChecked();
  await expect(page.getByRole('checkbox', { name: /タスクを追加.*過去問を解く/ })).toBeChecked();
  expect(await page.getByRole('dialog').evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  await button(page, '反映する').click();
  await expect(page.locator('[aria-current="step"]')).toContainText('過去問を解く');
  await page.reload();
  await expect(page.getByRole('region', { name: '目標と現在地' })).toContainText('簿記3級');
  await expect(page.locator('[aria-current="step"]')).toContainText('過去問を解く');
  await expect(page.locator('[aria-current="step"]')).toContainText('明日');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(1280);
  expect(await saved(page)).toBe(before);
});

test('内蔵AIの候補は既存タスク名で表示し、本人が確認した項目のみ保存する', async ({ page }) => {
  await openFocus(page);
  await button(page, '作業を記録する').click();
  await expect(page.getByRole('dialog', { name: '作業を記録する' })).toBeVisible();
  const before = await saved(page);
  await page.getByRole('textbox', { name: '作業メモ' }).fill('終わった。明日はリハーサル。');
  await button(page, '送信').click();
  await expect(page.getByRole('dialog')).toContainText('次の予定も確認しましょう。');
  await expect(page.getByRole('checkbox', { name: current })).toBeChecked();
  await page.getByRole('checkbox', { name: 'リハーサルをする' }).uncheck();
  expect(await saved(page)).toBe(before);
  await button(page, '反映する').click();
  await expect(page.locator('[aria-current="step"]')).toContainText(next);
  await expect(page.getByRole('button', { name: 'リハーサルをする' })).toHaveCount(0);
});

test('現在地の上が前の作業、下が次の作業。スクロールでは移動せずキーボードで切り替えられる', async ({ page }) => {
  await openFocus(page);
  const rail = page.getByRole('region', { name: /タスクの流れ/ });
  const step = rail.locator('[aria-current="step"]');
  const far = rail.getByRole('button', { name: /動作を確認/ });
  const near = rail.getByRole('button', { name: new RegExp(next) });
  const previous = rail.getByRole('button', { name: /画面レイアウトを決める/ });
  const three = previous.or(step).or(near);
  await expect(three).toContainText(['画面レイアウトを決める', current, next]);
  const [above, here, below] = await three.evaluateAll(rows => rows.map(el => el.getBoundingClientRect().top));
  expect(above).toBeLessThan(here);
  expect(here).toBeLessThan(below);
  await expect.poll(() => far.evaluate(el => Number(getComputedStyle(el).opacity))).toBeLessThan(0.5);
  await expect(previous).toHaveCSS('opacity', '1');
  await expect(near).toHaveCSS('opacity', '1');
  const top = await rail.evaluate(el => el.scrollTop);
  await rail.hover();
  await expect(far).toHaveCSS('opacity', '1');
  await page.mouse.wheel(0, 200);
  await expect(button(page, '現在地に戻る')).toBeVisible();
  await expect(step).toContainText(current);
  await page.mouse.move(15, 15);
  await expect.poll(() => rail.evaluate(el => el.scrollTop)).toBe(top);
  await rail.press('ArrowDown');
  await expect(near).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(step).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await button(page, '現在地にする').click();
  await expect(step).toContainText(next);
  await page.reload();
  await expect(step).toContainText(next);
});

test('内蔵AIの処理が失敗しても入力と予定は残り、同じ内容を再送できる', async ({ page }) => {
  await openFocus(page, true);
  const before = await saved(page);
  const text = 'まだ途中。入力欄の余白を調整した。';
  await sendExample(page, text);
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('記録を整理できませんでした');
  await expect(dialog).not.toContainText('簡易解析');
  await expect(dialog.getByRole('textbox', { name: '作業メモ' })).toHaveValue(text);
  expect(await saved(page)).toBe(before);
  await button(page, '送信').click();
  await expect(page.getByRole('checkbox', { name: /入力欄の余白を調整した/ })).toBeChecked();
  await button(page, '反映する').click();
  await expect(page.locator('[aria-current="step"]')).toContainText(current);
  await page.getByRole('button', { name: /引継ぎメモ/ }).click();
  await expect(page.getByRole('dialog')).toContainText('入力欄の余白を調整した');
});
