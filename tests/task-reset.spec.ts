import { expect, test, type Page } from '@playwright/test';
import { addRoadmap, blankPlanner, openPlanner, personalKey } from '../src/tabs/personal';

const day = '2027-01-05';
const now = new Date(day + 'T09:00:00+09:00');
const legacyKey = 'plana.tabs.todo.1';
const legacyData = JSON.stringify({ tasks: [{ title: '旧版の予定' }] });
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const saved = (page: Page) => page.evaluate(key => localStorage.getItem(key), personalKey);
const confirm = (page: Page) => button(page, '削除して最初から始める');

test.use({ timezoneId: 'Asia/Tokyo', reducedMotion: 'reduce' });
test.beforeEach(async ({ page }) => {
  const data = addRoadmap(blankPlanner(day), day, {
    goal: '卒制', purpose: '', steps: ['設計', '実装'], current: 1,
    action: 'ログイン画面', target: '入力を確認する', period: 'morning', closeEarlier: false,
  });
  let seed = '';
  openPlanner({ getItem: () => null, setItem: (_, value) => { seed = value; } }).save(data);
  await page.clock.setFixedTime(now);
  await page.addInitScript(() => Object.defineProperty(window, 'LanguageModel', {
    value: { availability: async () => 'available' },
  }));
  const script = await page.addInitScript(values => {
    for (const [key, value] of Object.entries(values)) localStorage.setItem(key, value);
  }, { [personalKey]: seed, [legacyKey]: legacyData });
  await page.goto('/');
  await script.dispose();
  await expect(page.getByRole('group', { name: '予定候補' })).toContainText('ログイン画面');
});

async function requestReset(page: Page) {
  await button(page, '設定').click();
  const settings = page.getByRole('dialog', { name: '設定', exact: true });
  await settings.getByRole('button', { name: 'データをリセット', exact: true }).click();
  await expect(confirm(page)).toBeVisible();
}

test('設定をEscで閉じてもリセットをキャンセルしても、ノードと保存内容は変わらない', async ({ page }) => {
  const before = await saved(page);
  await button(page, 'ノード').click();
  await button(page, '設定').click();
  await expect(page.getByRole('dialog', { name: '設定' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(button(page, 'ノード')).toHaveAttribute('aria-current', 'page');
  await requestReset(page);
  await button(page, 'キャンセル').click();
  await expect(confirm(page)).toBeHidden();
  await expect(page.getByRole('dialog', { name: '設定' })).toBeHidden();
  await expect(button(page, '設定')).toBeFocused();
  await expect(button(page, 'ノード')).toHaveAttribute('aria-current', 'page');
  await expect(page.getByRole('region', { name: 'ノード' })).toContainText('ログイン画面');
  expect(await saved(page)).toBe(before);
});

test('確認時だけ今のデータを削除し、再読み込み後も空のセットアップを開く', async ({ page }) => {
  const before = await saved(page);
  await requestReset(page);
  expect(await saved(page)).toBe(before);
  await confirm(page).click();
  const goal = page.getByRole('textbox', { name: '目標と今の状況', exact: true });
  await expect(goal).toBeVisible();
  await expect(page).toHaveURL('/');
  expect(await saved(page)).toBeNull();
  await page.reload();
  await expect(goal).toHaveValue('');
  expect(await saved(page)).toBeNull();
  expect(await page.evaluate(key => localStorage.getItem(key), legacyKey)).toBe(legacyData);
});

test('確認中に別のタブで更新された予定を古い画面から削除しない', async ({ page, context }) => {
  const before = await saved(page);
  await requestReset(page);
  const other = await context.newPage();
  await other.clock.setFixedTime(now);
  await other.goto('/');
  await button(other, 'ノード').click();
  await button(other, '設計を今日の予定候補に追加').press('Enter');
  const latest = await saved(other);
  expect(latest).not.toBe(before);
  await other.close();
  await confirm(page).click();
  await expect(page.getByRole('alert')).toContainText('別のタブ');
  expect(await saved(page)).toBe(latest);
});
