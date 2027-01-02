import { expect, test, type Locator, type Page } from '@playwright/test';
import { addRoadmap, blankPlanner, openPlanner, personalKey } from '../src/tabs/personal';

const day = '2027-01-05';
const slider = (page: Page) => page.getByRole('slider', { name: '進捗を確認する日' });
const date = (page: Page, n: number) => page.locator(`#axis [data-day="2027-01-${String(n).padStart(2, '0')}"]`);

test.use({ timezoneId: 'Asia/Tokyo', reducedMotion: 'reduce' });
test.beforeEach(async ({ page }) => {
  const data = addRoadmap(blankPlanner(day), day, {
    goal: '卒制', purpose: '', steps: ['設計', '実装', 'テスト'], current: 1,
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

async function expectMonth(page: Page, month: string, days: number, selected: number) {
  const [year, m] = month.split('-');
  await expect(page.locator('#period')).toHaveText(year + '年' + Number(m) + '月');
  const dates = page.locator('#axis button');
  await expect(dates).toHaveCount(days);
  await expect(dates.first()).toHaveAttribute('data-day', month + '-01');
  await expect(dates.last()).toHaveAttribute('data-day', month + '-' + days);
  await expect(dates.nth(selected - 1)).toHaveAttribute('aria-pressed', 'true');
  await expect(slider(page)).toHaveAttribute('max', String(days - 1));
  await expect(slider(page)).toHaveValue(String(selected - 1));
}

test('当月を1日から末日まで表示し、前月・翌月・今日で選択日と記録を合わせる', async ({ page }) => {
  await expect(page.locator('.history-view')).toHaveCSS('width', '1200px');
  await page.setViewportSize({ width: 1157, height: 880 });
  expect((await date(page, 5).boundingBox())!.width).toBeGreaterThan(26);
  await expectMonth(page, '2027-01', 31, 5);
  const centre = async (el: Locator) => {
    const rect = (await el.boundingBox())!;
    return rect.x + rect.width / 2;
  };
  const fifth = await centre(date(page, 5));
  expect(Math.abs(await centre(page.locator('#blocks .time-block').first()) - fifth)).toBeLessThan(1);
  expect(Math.abs(await centre(page.locator('#cursor')) - fifth)).toBeLessThan(1);
  const bar = (await slider(page).boundingBox())!;
  expect(Math.abs(bar.x + 6.5 - await centre(date(page, 1)))).toBeLessThan(1);
  expect(Math.abs(bar.x + bar.width - 6.5 - await centre(date(page, 31)))).toBeLessThan(1);

  const next = page.getByRole('button', { name: '翌月' });
  await page.getByRole('button', { name: '前月' }).click();
  await expectMonth(page, '2026-12', 31, 5);
  await expect(page.locator('#blocks .time-block')).toHaveCount(0);
  await next.click();
  await date(page, 31).click();
  await next.click();
  await expectMonth(page, '2027-02', 28, 28);
  await expect(page.locator('#cal-date-label')).toContainText('2月28日');
  await page.getByRole('button', { name: '日の詳細を閉じる' }).click();
  await expect(page.locator('.logline')).toContainText('作業記録なし');
  await expect(page.locator('#log-count')).toHaveText('作業記録 0件');
  await slider(page).press('ArrowRight');
  await expectMonth(page, '2027-03', 31, 1);
  await next.click();
  await expectMonth(page, '2027-04', 30, 1);
  await page.getByRole('button', { name: '今日', exact: true }).click();
  await expectMonth(page, '2027-01', 31, 5);
  await expect(page.locator('#blocks').getByRole('button', { name: /^予定.*ログイン画面/ })).toBeVisible();
});

test('前の工程が未完了でも、開始条件を表示せず後の工程に予定を入れられる', async ({ page }) => {
  const implementation = page.locator('.lane[title="実装"] small');
  await expect(implementation).toHaveText('進行中');
  await expect(page.locator('.lane[title="テスト"] small')).toHaveText('未着手');
  await expect(page.locator('#blocks')).not.toContainText('完了後に開始');
  await date(page, 6).click();
  await page.getByRole('button', { name: '選んだ日に予定を追加' }).click();
  const form = page.locator('#cal-compose');
  await form.getByRole('combobox', { name: '追加先' }).selectOption({ label: 'テスト' });
  await form.getByRole('textbox', { name: '予定の名前' }).fill('テストケースを用意する');
  await form.getByRole('button', { name: '追加', exact: true }).click();
  await expect(page.locator('#blocks [data-lane="3"]')).toHaveAccessibleName(/^予定.*テストケースを用意する.*1\/6$/);
  await expect(implementation).toHaveText('進行中');
});

test('日付指定でうるう年の2月に移り、月をまたぐホイールとキーの操作で詳細も更新する', async ({ page }) => {
  await page.getByRole('button', { name: '日付を選択' }).click();
  await page.keyboard.press('Shift+PageDown');
  await page.getByRole('button', { name: '次の月' }).click();
  await page.locator('[data-date="2028-02-29"]').click();
  await expectMonth(page, '2028-02', 29, 29);
  const plot = (await page.locator('#plot').boundingBox())!;
  await page.mouse.move(plot.x + plot.width / 2, plot.y + plot.height / 2);
  await page.mouse.wheel(0, 100);
  await expectMonth(page, '2028-03', 31, 1);
  await expect(page.locator('#cal-date-label')).toContainText('3月1日');
  await slider(page).press('ArrowLeft');
  await expectMonth(page, '2028-02', 29, 29);
  await expect(page.locator('#cal-date-label')).toContainText('2月29日');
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
  await expect(slider(page)).toHaveValue('30');
  await expect(lane).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('#cal-day')).toBeHidden();
  await lane.click();
  await expect(lane).toHaveAttribute('aria-pressed', 'true');
});
