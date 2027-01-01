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
  await expect(options.locator('span')).toHaveText(['簡単', '普通', '集中', '難しい']);
  const rows = await options.evaluateAll(nodes => nodes.map(n => n.getBoundingClientRect().toJSON()));
  for (let i = 1; i < rows.length; ++i) {
    expect(rows[i].left).toBe(rows[0].left);
    expect(rows[i].top).toBeGreaterThanOrEqual(rows[i - 1].bottom);
  }
  await custom(page).click();
  await expect(custom(page)).toHaveAttribute('aria-pressed', 'true');
  await expect(custom(page)).toBeFocused();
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
  await expect(page.getByLabel('3番目の名称')).toHaveValue('集中');
  await button(page, '3番目の重みを削除').click();
  await button(page, '設定を保存').click();
  await expect(options).toHaveCount(3);
  await page.reload();
  await button(page, 'ノード').click();
  await implementation(page).click();
  await expect(page.locator('.weight-readout')).toContainText('集中 75%');
  await expect(page.locator('.task-editor .todo-done')).toHaveCSS('color', 'rgb(209, 108, 131)');
  await expect(page.locator('.parent-meter')).toContainText('40.0%');
});

test('保存時に割合の昇順に並べ、同率の順番・標準の重み・削除可否を保つ', async ({ page }) => {
  const labels = levels(page).getByRole('button').locator('span');
  const normal = levels(page).getByRole('button', { name: /普通.*50%/ });
  const name = (n: number) => page.getByLabel(n + '番目の名称');
  const weight = (n: number) => page.getByLabel(n + '番目の重み', { exact: true });
  await button(page, '重みの設定').click();
  await button(page, '重みを追加').click();
  await name(4).fill('短時間');
  await weight(4).fill('10');
  await expect(weight(4)).toBeFocused();
  await expect(name(4)).toHaveValue('短時間');
  await button(page, '重みを追加').click();
  await name(5).fill('確認');
  await weight(5).fill('50');
  await button(page, '設定を保存').click();
  await expect(labels).toHaveText(['短時間', '簡単', '普通', '確認', '難しい']);
  await expect(normal).toHaveAttribute('aria-pressed', 'true');

  await page.reload();
  await button(page, 'ノード').click();
  await button(page, '実装に子タスクを追加').click();
  await expect(normal).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Escape');
  await implementation(page).click();
  await expect(normal).toHaveAttribute('aria-pressed', 'true');
  await button(page, '重みの設定').click();
  await expect(name(1)).toHaveValue('短時間');
  await expect(name(3)).toHaveValue('普通');
  await expect(name(4)).toHaveValue('確認');
  await expect(name(5)).toHaveValue('難しい');
  await expect(button(page, '5番目の重みを削除')).toHaveCount(0);
  await weight(5).fill('40');
  await button(page, '1番目の重みを削除').click();
  await button(page, '設定を保存').click();
  await expect(labels).toHaveText(['簡単', '難しい', '普通', '確認']);
  await expect(normal).toHaveAttribute('aria-pressed', 'true');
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

test('重みだけを変えてもノード・今日の両列・カレンダーのタスク色が揃う', async ({ page }) => {
  await page.keyboard.press('Escape');
  const login = page.getByRole('button', { name: /^ログイン画面、進行中/ });
  const ring = login.locator('.tick-task');
  const purple = 'rgb(151, 112, 194)';
  await expect(ring).toHaveCSS('color', 'rgb(82, 120, 180)');
  const blueName = await login.locator('.leaf-text').evaluate(el => getComputedStyle(el).color);
  await login.click();
  await levels(page).getByRole('button', { name: /難しい.*100%/ }).click();
  await expect(page.locator('.task-editor .todo-done')).toHaveCSS('color', purple);
  await page.keyboard.press('Escape');
  await expect(ring).toHaveCSS('color', purple);
  await expect(login.locator('.leaf-text')).not.toHaveCSS('color', blueName);
  await expect(login).toHaveAccessibleDescription(/難しい 100%/);
  await expect(button(page, 'ログイン画面を今日の予定候補から外す')).toHaveCSS('color', 'rgb(79, 109, 159)');
  await implementation(page).click();
  await expect(page.locator('.child-done')).toHaveCSS('color', purple);
  await page.keyboard.press('Escape');
  await button(page, '今日の予定').click();
  await expect(page.locator('.source .task-icon')).toHaveCSS('color', purple);
  await expect(page.locator('.assigned > svg')).toHaveCSS('color', purple);
  await page.reload();
  await button(page, 'カレンダー').click();
  const event = page.locator('.time-block[title*="ログイン画面"]');
  await expect(event).toHaveCSS('--tone', '#9770c2');
});
