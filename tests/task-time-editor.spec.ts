import { expect, test, type Page } from '@playwright/test';
import { addRoadmap, blankPlanner, draftTask, openPlanner, personalKey, taskRecord, type Personal } from '../src/tabs/personal';

const day = '2027-01-05';
const first = '送信処理をつなぐ';
const next = 'エラー表示を確認する';
const read = (page: Page) => page.evaluate(k => JSON.parse(localStorage.getItem(k)!) as Personal, personalKey);
const slot = (page: Page, name: string) => page.getByRole('region', { name, exact: true });
const times = (page: Page, name = '午前') => slot(page, name).locator('.assigned-time:visible');

test.use({ timezoneId: 'Asia/Tokyo', reducedMotion: 'reduce' });
test.beforeEach(async ({ page }) => {
  const data = addRoadmap(blankPlanner(day), day, {
    goal: '卒制', purpose: '', steps: ['設計', '実装'], current: 1,
    action: first, target: '', period: 'morning', closeEarlier: false,
  });
  const [am, pm] = data.groups;
  const added = taskRecord(data, draftTask(data, next, undefined, day));
  data.tasks.push(added);
  am.ids.push(added.key);
  pm.ids.push(am.ids[0]);
  data.timing = { [am.ids[0]]: { start: 555, minutes: 15, step: 'ボタンを押す' } };
  let value = '';
  openPlanner({ getItem: () => null, setItem: (_, raw) => { value = raw; } }).save(data);
  await page.clock.setFixedTime(new Date(day + 'T09:00:00+09:00'));
  const script = await page.addInitScript(({ key, value }) => localStorage.setItem(key, value), { key: personalKey, value });
  await page.goto('/');
  await script.dispose();
  await page.getByRole('button', { name: '今日の予定', exact: true }).click();
  await expect(times(page)).toHaveText(['09:15 15分', '09:30 30分']);
  await expect(times(page, '午後')).toHaveCount(0);
});

test('時刻・所要時間を直接変更し、後続にも反映する。重複配置では最初の時間帯のみを使う', async ({ page }) => {
  const key = (await read(page)).groups[0].ids[0];
  await times(page).first().press('Enter');
  await page.fill('#time-start', '25:30');
  await page.click('.time-save');
  await expect(page.locator('.time-error')).toContainText('開始希望');
  await page.fill('#time-start', '10:25');
  await page.fill('#time-minutes', '0');
  await page.click('.time-save');
  await expect(page.locator('.time-error')).toContainText('所要時間');
  await page.fill('#time-minutes', '45');
  await expect(page.locator('.time-preview')).toContainText('10:25 – 11:10');
  await page.click('.time-save');
  await expect(times(page)).toHaveText(['10:25 45分', '11:10 30分']);
  expect((await read(page)).timing![key]).toEqual({ minutes: 45, start: 625, step: 'ボタンを押す' });
  await page.reload();
  await expect(times(page)).toHaveText(['10:25 45分', '11:10 30分']);
  await slot(page, '午前').getByRole('button', { name: first + 'を午前から外す' }).click();
  await expect(times(page)).toHaveText('09:00 30分');
  await expect(times(page, '午後')).toHaveText('13:00 45分');
  expect((await read(page)).timing![key]).toEqual({ minutes: 45, step: 'ボタンを押す' });
});

test('固定予定の競合を防ぎ、追加・編集・削除と合わせて全行の時刻を更新する', async ({ page }) => {
  await page.click('#day-fixed');
  await page.fill('.fixed-title', '面談');
  await page.fill('.fixed-start', '09:20');
  await page.fill('.fixed-end', '09:05');
  await page.click('.time-save');
  await expect(page.locator('.time-error')).toContainText('終了');
  await page.fill('.fixed-end', '09:50');
  await page.click('.fixed-add');
  const second = page.locator('.fixed-line').nth(1);
  await second.locator('.fixed-title').fill('休憩');
  await second.locator('.fixed-start').fill('09:45');
  await second.locator('.fixed-end').fill('10:00');
  await page.click('.time-save');
  await expect(page.locator('.time-error')).toContainText('重なっています');
  await second.locator('.fixed-start').fill('09:50');
  await page.click('.time-save');
  await expect(times(page)).toHaveText(['10:00 15分', '10:15 30分']);
  await page.reload();
  await expect(page.locator('#day-fixed')).toContainText('面談');
  await page.click('#day-fixed');
  await second.locator('.fixed-end').fill('11:30');
  await page.click('.time-save');
  await expect(times(page)).toHaveText(['11:30 15分', '未定 30分']);
  await page.click('#day-fixed');
  await second.locator('button').click();
  await page.click('.time-save');
  await expect(times(page)).toHaveText(['09:50 15分', '10:05 30分']);
  await page.getByRole('button', { name: first + 'を下へ' }).click();
  await expect(times(page)).toHaveText(['09:50 30分', '10:20 15分']);
  const after = await read(page);
  expect(after.fixed).toEqual([{ id: expect.any(String), title: '面談', start: 560, end: 590 }]);
  expect(after.timing![after.groups[0].ids[1]].start).toBeUndefined();
});

test('保存失敗時に時刻・固定予定・配置を戻し、編集欄は残す', async ({ page }) => {
  const before = await read(page);
  await page.evaluate(() => {
    Storage.prototype.setItem = () => { throw new DOMException('保存できません', 'QuotaExceededError'); };
  });
  await times(page).first().click();
  await page.fill('#time-start', '10:00');
  await page.click('.time-save');
  await expect(page.locator('.time-error')).toContainText('保存できません');
  await expect(page.locator('#time-start')).toHaveValue('10:00');
  await page.keyboard.press('Escape');
  await times(page).first().click();
  await expect(page.locator('#time-start')).toHaveValue('09:15');
  await page.keyboard.press('Escape');
  await page.click('#day-fixed');
  await page.fill('.fixed-title', '面談');
  await page.fill('.fixed-start', '09:00');
  await page.fill('.fixed-end', '10:00');
  await page.click('.time-save');
  await expect(page.locator('.time-error')).toContainText('保存できません');
  await page.keyboard.press('Escape');
  await page.click('#day-fixed');
  await expect(page.locator('.fixed-title')).toHaveValue('');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: first + 'を下へ' }).click();
  await expect(slot(page, '午前').locator('.entry-name')).toHaveText([first, next]);
  await expect(times(page)).toHaveText(['09:15 15分', '09:30 30分']);
  expect(await read(page)).toEqual(before);
});

test('ホームで時刻と固定予定を直すと、同じ内容が今日の予定に表示される', async ({ page }) => {
  await page.locator('nav [aria-label="ホーム"]').click();
  const home = page.locator('#home');
  const time = home.getByRole('button', { name: next + 'の時間を編集' });
  await time.click();
  await expect(page.locator('#time-editor')).toBeInViewport();
  await page.fill('#time-start', '10:00');
  await page.fill('#time-minutes', '20');
  await page.click('.time-save');
  await expect(time).toHaveText('10:00');
  await home.getByRole('button', { name: '固定予定', exact: true }).click();
  await page.fill('.fixed-title', '面談');
  await page.fill('.fixed-start', '09:55');
  await page.fill('.fixed-end', '10:30');
  await page.click('.time-save');
  await expect(time).toHaveText('10:30');
  await page.locator('nav [aria-label="今日の予定"]').click();
  await expect(times(page)).toHaveText(['09:15 15分', '10:30 20分']);
  await expect(page.locator('#day-fixed')).toContainText('面談');
});
