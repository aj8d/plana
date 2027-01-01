import { expect, test, type Page } from '@playwright/test';
import { addRoadmap, blankPlanner, personalKey } from '../src/tabs/personal';

const day = '2027-01-05';
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const levels = (page: Page) => page.getByRole('group', { name: '重み', exact: true });
const implementation = (page: Page) => page.getByRole('button', { name: /^実装、進行中/ });
const custom = (page: Page) => levels(page).getByRole('button', { name: /集中.*75%/ });

test.use({ timezoneId: 'Asia/Tokyo', reducedMotion: 'reduce' });
test.beforeEach(async ({ page }) => {
  const data = addRoadmap(blankPlanner(day), day, {
    goal: '卒制', purpose: '自分で使って検証する', steps: ['設計', '実装'], current: 1,
    action: 'ログイン画面', target: '入力まで確認する', period: 'morning', closeEarlier: true,
  });
  data.journal.entries[day] = [];
  await page.clock.setFixedTime(new Date(day + 'T09:00:00+09:00'));
  const seed = await page.addInitScript(({ key, data }) => localStorage.setItem(key, JSON.stringify(data)),
    { key: personalKey, data });
  await page.goto('/');
  await seed.dispose();
  await button(page, 'ノード').click();
  await implementation(page).click();
});

test('重みは縦に並び、追加した設定を既存の工程にも新しい子にも使える', async ({ page }) => {
  await button(page, '重みの設定').click();
  await button(page, '重みを追加').click();
  const name = page.getByLabel('4番目の名称');
  await expect(name).toBeFocused();
  await name.fill('集中');
  await page.getByLabel('4番目の重み', { exact: true }).fill('75');
  await button(page, '4番目の色を変更').click();
  await button(page, '設定を保存').click();
  const options = levels(page).getByRole('button');
  await expect(options).toHaveCount(4);
  const rows = await options.evaluateAll(nodes => nodes.map(n => n.getBoundingClientRect().toJSON()));
  for (let i = 1; i < rows.length; ++i) {
    expect(rows[i].left).toBe(rows[0].left);
    expect(rows[i].top).toBeGreaterThanOrEqual(rows[i - 1].bottom);
  }
  await custom(page).click();
  await expect(custom(page)).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.parent-meter')).toContainText('40.0%');
  await page.reload();
  await button(page, 'ノード').click();
  await implementation(page).click();
  await expect(custom(page)).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Escape');

  await button(page, '実装に子タスクを追加').click();
  await custom(page).click();
  const title = page.getByLabel('新しいタスク名');
  await title.fill('端末で確認');
  await title.press('Enter');
  await page.getByRole('button', { name: /^端末で確認、/ }).click();
  await expect(custom(page)).toHaveAttribute('aria-pressed', 'true');
  await button(page, '重みの設定').click();
  await button(page, '4番目の重みを削除').click();
  await button(page, '設定を保存').click();
  await expect(options).toHaveCount(3);
  await page.reload();
  await button(page, 'ノード').click();
  await implementation(page).click();
  await expect(page.locator('.weight-readout')).toContainText('集中 75%');
  await expect(page.locator('.parent-meter')).toContainText('40.0%');
});

test('名前のない重みや負の重みは保存せず、閉じた場合も元の設定が残る', async ({ page }) => {
  await button(page, '重みの設定').click();
  await button(page, '重みを追加').click();
  const name = page.getByLabel('4番目の名称');
  const weight = page.getByLabel('4番目の重み', { exact: true });
  await name.fill('  ');
  await button(page, '設定を保存').click();
  await expect(name).toBeFocused();
  await name.fill('予備');
  await weight.fill('-1');
  await button(page, '設定を保存').click();
  await expect(weight).toBeFocused();
  await weight.fill('0');
  await page.keyboard.press('Escape');
  await expect(levels(page).getByRole('button')).toHaveCount(3);
  await expect(levels(page).getByRole('button', { name: /普通/ })).toHaveAttribute('aria-pressed', 'true');
});

test('候補が増えても開き直した時に選択中の重みが見える', async ({ page }) => {
  await button(page, '重みの設定').click();
  for (let i = 4; i <= 9; i++) {
    await button(page, '重みを追加').click();
    await page.getByLabel(i + '番目の名称').fill('段階' + i);
  }
  await button(page, '設定を保存').click();
  const last = levels(page).getByRole('button', { name: /段階9/ });
  await last.click();
  await page.keyboard.press('Escape');
  await implementation(page).click();
  await expect(last).toHaveAttribute('aria-pressed', 'true');
  await expect(last).toBeInViewport({ ratio: 0.95 });
});
