import { expect, test, type Locator, type Page } from '@playwright/test';
import { addRoadmap, blankPlanner, openPlanner, personalKey } from '../src/tabs/personal';

const day = '2027-01-05';
const slider = (page: Page) => page.getByRole('slider', { name: '進捗を確認する日' });
const date = (page: Page, n: number) => page.locator(`#axis [data-day="2027-01-0${n}"]`);

test.use({ timezoneId: 'Asia/Tokyo', reducedMotion: 'reduce' });
test.beforeEach(async ({ page }) => {
  const data = addRoadmap(blankPlanner(day), day, {
    goal: '卒制', purpose: '', steps: ['設計', '実装'], current: 1,
    action: 'ログイン画面', target: '', period: 'morning', closeEarlier: true,
  });
  let seed = '';
  openPlanner({ getItem: () => null, setItem: (_, value) => { seed = value; } }).save(data);
  await page.clock.setFixedTime(new Date(day + 'T09:00:00+09:00'));
  const script = await page.addInitScript(({ key, seed }) => localStorage.setItem(key, seed),
    { key: personalKey, seed });
  await page.goto('/');
  await script.dispose();
  await page.getByRole('button', { name: 'カレンダー', exact: true }).click();
  await expect(date(page, 5)).toHaveAttribute('aria-pressed', 'true');
});

test('表の途中からドラッグすると日付とバーが連動し、離したところで日単位に揃う', async ({ page }) => {
  const plot = (await page.locator('#plot').boundingBox())!;
  const target = (await date(page, 4).boundingBox())!;
  const y = plot.y + plot.height / 2;
  const bar = slider(page);
  const today = Number(await bar.inputValue());
  await page.mouse.move(plot.x + plot.width / 3, y);
  await page.mouse.down();
  // A quarter-day past the centre must remain fractional until pointerup.
  await page.mouse.move(target.x + target.width * 0.75, y, { steps: 6 });
  await expect.poll(async () => Math.abs(Number(await bar.inputValue()) - (today - 0.75))).toBeLessThan(0.1);
  await expect(date(page, 4)).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#date')).toContainText('1月4日');
  await page.mouse.up();
  await expect(bar).toHaveValue(String(today - 1));
  await expect(page.locator('#cal-day')).toBeHidden();

  await bar.press('ArrowRight');
  await expect(date(page, 5)).toHaveAttribute('aria-pressed', 'true');
  await page.mouse.move(plot.x + plot.width / 2, y);
  await page.mouse.wheel(0, -100);
  await expect(date(page, 4)).toHaveAttribute('aria-pressed', 'true');
});

async function dragToEarlierDate(page: Page, from: Locator) {
  const start = (await from.boundingBox())!;
  const end = (await date(page, 2).boundingBox())!;
  const y = start.y + start.height / 2;
  await page.mouse.move(start.x + start.width / 2, y);
  await page.mouse.down();
  await page.mouse.move(end.x + end.width / 2, y, { steps: 5 });
  await page.mouse.up();
  await expect(date(page, 2)).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#cal-day')).toBeHidden();
  await expect(page.getByRole('dialog')).toHaveCount(0);
}

test('予定からドラッグしても詳細は開かず、次のクリックでそのタスクが開く', async ({ page }) => {
  const block = page.locator('#blocks').getByRole('button', { name: /^予定.*ログイン画面/ });
  await dragToEarlierDate(page, block);
  await block.click();
  const editor = page.getByRole('dialog', { name: 'タスクの詳細' });
  await expect(editor.getByRole('textbox', { name: 'タスク名', exact: true })).toHaveValue('ログイン画面');
});

test('日付行もドラッグでき、クリックで開いた日の詳細は移動先に追従する', async ({ page }) => {
  await dragToEarlierDate(page, date(page, 5));
  await date(page, 4).click();
  const heading = page.locator('#cal-date-label');
  await expect(heading).toBeVisible();
  await expect(heading).toContainText('1月4日');
  await slider(page).press('ArrowRight');
  await expect(heading).toContainText('1月5日');
  await expect(page.locator('.cal-lists')).toContainText('ログイン画面');
});

test('行名からも移動でき、表の外で離しても次のクリックに影響しない', async ({ page }) => {
  const lane = page.locator('.lane').last();
  const rect = (await lane.boundingBox())!;
  const column = (await date(page, 5).boundingBox())!;
  const x = rect.x + rect.width * 0.7;
  const y = rect.y + rect.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - column.width, y, { steps: 4 });
  await expect(date(page, 4)).toHaveAttribute('aria-pressed', 'true');
  await page.mouse.move(page.viewportSize()!.width - 2, y);
  await page.mouse.up();
  await expect(slider(page)).toHaveValue('23');
  await expect(lane).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('#cal-day')).toBeHidden();
  await lane.click();
  await expect(lane).toHaveAttribute('aria-pressed', 'true');
});
