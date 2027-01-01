import { expect, test, type Page } from '@playwright/test';
import { addRoadmap, blankPlanner, openPlanner, personalKey, type Personal } from '../src/tabs/personal';

const day = '2027-01-05';
const settings = (page: Page) => page.getByRole('dialog', { name: '設定', exact: true });
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const read = (page: Page) => page.evaluate(key => JSON.parse(localStorage.getItem(key)!) as Personal, personalKey);
const open = async (page: Page, preferences?: Personal['preferences']) => {
  const data = addRoadmap(blankPlanner(day), day, {
    goal: '卒制', purpose: '', steps: ['設計', '実装'], current: 1,
    action: 'ログイン画面', target: '', period: 'morning', closeEarlier: false,
  });
  if (preferences) data.preferences = preferences;
  data.tasks.find(t => t.active)!.reports = [{
    day: '2027-01-04', time: '17:45', text: '入力欄を実装した', title: 'ログイン画面',
  }];
  let value = '';
  openPlanner({ getItem: () => null, setItem: (_, raw) => { value = raw; } }).save(data);
  await page.clock.setFixedTime(new Date(day + 'T09:00:00+09:00'));
  const seed = await page.addInitScript(({ key, value }) => localStorage.setItem(key, value),
    { key: personalKey, value });
  await page.goto('/');
  await seed.dispose();
};
test.use({ timezoneId: 'Asia/Tokyo', reducedMotion: 'reduce' });

test('ホームの設定をその場で保存し、進捗確認の間隔を検証する', async ({ page }) => {
  await open(page);
  await button(page, '設定').click();
  const report = settings(page).getByRole('checkbox', { name: '前回の報告を表示' });
  const enabled = settings(page).getByRole('checkbox', { name: '進捗確認' });
  const minutes = settings(page).getByRole('spinbutton', { name: '確認間隔（分）' });
  await expect(settings(page).getByRole('radio', { name: '今日の予定' })).toBeChecked();
  await expect(report).toBeChecked();
  await expect(enabled).not.toBeChecked();
  await expect(minutes).toBeHidden();
  await report.uncheck();
  await enabled.check();
  await expect(minutes).toHaveValue('30');
  await minutes.fill('12');
  await minutes.press('Enter');
  expect((await read(page)).preferences).toEqual({ startPage: 'day', checkInMinutes: 12, showLastReport: false });
  for (const value of ['0', '241', '1.5', '']) {
    await minutes.fill(value);
    await minutes.press('Tab');
    await expect(settings(page).getByRole('alert')).toContainText('1〜240分');
    await expect(minutes).toHaveValue('12');
  }
  await page.reload();
  await button(page, '設定').click();
  await expect(report).not.toBeChecked();
  await expect(minutes).toHaveValue('12');
  await enabled.uncheck();
  await expect(minutes).toBeHidden();
  expect((await read(page)).preferences?.checkInMinutes).toBe(0);
});

test('起動時の画面を記憶し、設定を閉じるだけでは今の画面を変えない', async ({ page }) => {
  await open(page, { startPage: 'home', checkInMinutes: 0, showLastReport: true });
  const home = page.getByRole('region', { name: 'ホーム', exact: true });
  await expect(home).toBeVisible();
  await expect(home).toContainText('入力欄を実装した');
  await button(page, '設定').click();
  await settings(page).getByRole('checkbox', { name: '前回の報告を表示' }).uncheck();
  await expect(settings(page).getByRole('radio', { name: 'ホーム' })).toBeChecked();
  await settings(page).getByRole('radio', { name: '今日の予定' }).check();
  await page.keyboard.press('Escape');
  await expect(home).toBeVisible();
  await expect(home).not.toContainText('入力欄を実装した');
  await expect(home.locator('#home-last .report-count')).toHaveCount(0);
  await page.reload();
  await expect(button(page, '今日の予定')).toHaveAttribute('aria-current', 'page');
  await button(page, '設定').click();
  await settings(page).getByRole('radio', { name: 'ホーム' }).check();
  await page.reload();
  await expect(home).toBeVisible();
});

test('設定から重みを編集し、キャンセルと保存を区別する', async ({ page }) => {
  await open(page);
  const before = await read(page);
  await button(page, '設定').click();
  await button(page, '重みの設定').click();
  await settings(page).getByLabel('1番目の名称').fill('下書き');
  await page.keyboard.press('Escape');
  await expect(button(page, '重みの設定')).toBeFocused();
  expect((await read(page)).levels).toEqual(before.levels);
  await button(page, '重みの設定').click();
  await expect(settings(page).getByLabel('1番目の名称')).toHaveValue('簡単');
  await settings(page).getByLabel('2番目の名称').fill('通常');
  await button(page, '設定を保存').click();
  await expect(button(page, '重みの設定')).toBeFocused();
  const after = await read(page);
  expect(after.levels[1].label).toBe('通常');
  expect(after.tasks).toEqual(before.tasks);
  await page.reload();
  await button(page, 'ノード').click();
  await page.getByRole('button', { name: /^実装、/ }).click();
  await expect(page.getByRole('group', { name: '重み', exact: true })).toContainText('通常');
});

test('別タブで更新された場合は設定を戻して変更を上書きしない', async ({ page }) => {
  await open(page);
  await button(page, '設定').click();
  const other = await read(page);
  other.preferences = { startPage: 'home', showLastReport: false, checkInMinutes: 5 };
  await page.evaluate(({ key, other }) => localStorage.setItem(key, JSON.stringify(other)), { key: personalKey, other });
  const enabled = settings(page).getByRole('checkbox', { name: '進捗確認' });
  await enabled.click();
  await expect(settings(page).getByRole('alert')).toContainText('別のタブ');
  await expect(enabled).not.toBeChecked();
  expect(await read(page)).toEqual(other);
});
