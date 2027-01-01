import { expect, test, type Page } from '@playwright/test';
import { addRoadmap, blankPlanner, draftTask, openPlanner, personalKey, taskRecord } from '../src/tabs/personal';

const day = '2027-01-05';
const morning = ['項目を洗い出す', '画面を作る', '入力をつなぐ', '動作を確認する'];
const afternoon = [morning[1], morning[0]];
const slot = (page: Page, name: string) => page.getByRole('region', { name, exact: true });
const names = (page: Page, name: string) => slot(page, name).locator('.assigned .entry-name');

test.use({ timezoneId: 'Asia/Tokyo', reducedMotion: 'reduce' });
test.beforeEach(async ({ page }) => {
  const data = addRoadmap(blankPlanner(day), day, {
    goal: '卒制', purpose: '', steps: ['設計', '実装'], current: 1,
    action: morning[0], target: '', period: 'morning', closeEarlier: false,
  });
  const phase = data.tasks.find(t => t.title === '実装')!;
  const [am, pm] = data.groups;
  for (const title of morning.slice(1)) {
    const task = taskRecord(data, draftTask(data, title, phase, day));
    data.tasks.push(task);
    am.ids.push(task.key);
  }
  pm.ids.push(am.ids[1], am.ids[0]);
  let seed = '';
  openPlanner({ getItem: () => null, setItem: (_, value) => { seed = value; } }).save(data);
  await page.clock.setFixedTime(new Date(day + 'T09:00:00+09:00'));
  const script = await page.addInitScript(({ key, seed }) => localStorage.setItem(key, seed),
    { key: personalKey, seed });
  await page.goto('/');
  await script.dispose();
  await expect(names(page, '午前')).toHaveText(morning);
  await expect(names(page, '午後')).toHaveText(afternoon);
});

async function dragMorning(page: Page, from: number, to: number) {
  const tasks = names(page, '午前');
  const start = (await tasks.nth(from).boundingBox())!;
  const end = (await tasks.nth(to).boundingBox())!;
  const x = start.x + start.width / 2;
  await page.mouse.move(x, start.y + start.height / 2);
  await page.mouse.down();
  await page.mouse.move(x, end.y + end.height * (from < to ? 0.85 : 0.15), { steps: 10 });
}

test('複数行をまたいで上下に並べ替え、同じ予定がある午後の順番は変えずに保存する', async ({ page }) => {
  const [a, b, c, d] = morning;
  await dragMorning(page, 0, 3);
  await page.mouse.up();
  await expect(names(page, '午前')).toHaveText([b, c, d, a]);
  await expect(names(page, '午後')).toHaveText(afternoon);
  await dragMorning(page, 2, 0);
  await page.mouse.up();
  await expect(names(page, '午前')).toHaveText([d, b, c, a]);
  await page.reload();
  await expect(names(page, '午前')).toHaveText([d, b, c, a]);
  await expect(names(page, '午後')).toHaveText(afternoon);
});

test('Escで並べ替えを取り消し、その後も矢印と×を使える', async ({ page }) => {
  const [a, b, c, d] = morning;
  await dragMorning(page, 3, 0);
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await expect(names(page, '午前')).toHaveText(morning);
  await expect(slot(page, '午前').locator('.slot-target')).toHaveAttribute('aria-pressed', 'false');
  await page.reload();
  await expect(names(page, '午前')).toHaveText(morning);

  const am = slot(page, '午前');
  await am.getByRole('button', { name: b + 'を上へ', exact: true }).press('Enter');
  await expect(names(page, '午前')).toHaveText([b, a, c, d]);
  await am.getByRole('button', { name: a + 'を午前から外す', exact: true }).click();
  await expect(names(page, '午前')).toHaveText([b, c, d]);
  await expect(names(page, '午後')).toHaveText(afternoon);
});

test('別の時間帯の途中や空の時間帯に移し、同じ予定がすでにあるときは両方残す', async ({ page }) => {
  const [a, b, c, d] = morning;
  const first = names(page, '午前').first();
  const target = names(page, '午後').first();
  await first.dragTo(target);
  await expect(names(page, '午前')).toHaveText(morning);
  await expect(names(page, '午後')).toHaveText(afternoon);

  const rect = (await target.boundingBox())!;
  await names(page, '午前').nth(2).dragTo(target, {
    targetPosition: { x: 10, y: rect.height - 1 },
  });
  await expect(names(page, '午前')).toHaveText([a, b, d]);
  await expect(names(page, '午後')).toHaveText([b, c, a]);
  await names(page, '午前').last().dragTo(slot(page, '夜').locator('.slot-empty'));
  await expect(names(page, '夜')).toHaveText([d]);
  await page.reload();
  await expect(names(page, '午前')).toHaveText([a, b]);
  await expect(names(page, '午後')).toHaveText([b, c, a]);
  await expect(names(page, '夜')).toHaveText([d]);
  await expect(page.locator('.wire')).toHaveCount(6);
});
