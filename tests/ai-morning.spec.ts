import { expect, test, type Page } from '@playwright/test';
import { addRoadmap, blankPlanner, openPlanner, personalKey, previousKey, type Personal } from '../src/tabs/personal';

const day = '2027-01-06';
const title = '入力欄をつなぐ';
const handoff = '送信ボタンの処理を開く';
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const read = (page: Page) => page.evaluate(key => JSON.parse(localStorage.getItem(key)!) as Personal, personalKey);
test.use({ timezoneId: 'Asia/Tokyo', reducedMotion: 'reduce' });

async function begin(page: Page, copy = false) {
  const data = addRoadmap(blankPlanner('2027-01-05'), '2027-01-05', {
    goal: '卒制', purpose: '', steps: ['実装'], current: 0, action: title, target: '', period: 'morning', closeEarlier: false,
  });
  data.preferences = { startPage: 'home', checkInMinutes: 0, showLastReport: true };
  const task = data.tasks.find(t => t.title === title)!;
  task.reports = [{ day: '2027-01-05', time: '17:00', title, text: 'ログイン画面を作った', next: handoff }];
  let raw = '';
  openPlanner({ getItem: () => null, setItem: (_, value) => { raw = value; } }).save(data);
  await page.clock.setFixedTime(new Date(day + 'T09:10:00+09:00'));
  const seed = await page.addInitScript(({ raw, key }) => localStorage.setItem(key, raw),
    { raw, key: copy ? previousKey : personalKey });
  await page.addInitScript(() => Object.defineProperty(window, 'LanguageModel', { value: {
    availability: async () => 'available',
    create: async () => ({ destroy() {}, prompt: async (s: string) => {
      const { note, items } = JSON.parse(s);
      return JSON.stringify({ items: [{ key: items[0].key, minutes: note ? 20 : 40, step: '値を確認する' }] });
    } }),
  } }));
  await page.goto('/');
  await seed.dispose();
  return { raw, id: task.key };
}

test('朝の案は承認するまで保存せず、希望と時間を直し、承認後も手で取り消せる', async ({ page }) => {
  const { id } = await begin(page);
  await expect(page.locator('#home-step')).toContainText(handoff);
  await expect(page.locator('.morning')).toContainText('09:10');
  expect((await read(page)).groups[0].ids).toEqual([]);
  await button(page, '予定を確認').click();
  await expect(button(page, title + 'の所要時間')).toContainText('40分');
  await page.getByLabel('今日の希望').fill('短めに');
  await button(page, '組み直す').click();
  await expect(button(page, title + 'の所要時間')).toContainText('20分');
  await button(page, title + 'の所要時間').click();
  await page.getByRole('spinbutton').fill('25');
  await button(page, '反映する').click();
  await button(page, title + 'を提案から外す').click();
  await expect(button(page, 'この予定で始める')).toHaveCount(0);
  await page.locator('#home summary').click();
  await button(page, title).click();
  expect((await read(page)).groups[0].ids).toEqual([]);
  await button(page, 'この予定で始める').click();
  const saved = await read(page);
  expect(saved.groups[0].ids).toEqual([id]);
  expect(saved.timing?.[id]).toMatchObject({ start: 550, minutes: 30 });
  await button(page, '予定を戻す').click();
  expect((await read(page)).groups[0].ids).toEqual([]);
  expect((await read(page)).journal.entries['2027-01-05']).toEqual(saved.journal.entries['2027-01-05']);
});

test('従来版は明示的にコピーし、次の一手を直して子タスクにできる', async ({ page }) => {
  const { raw, id } = await begin(page, true);
  await expect(button(page, 'コピーして始める')).toBeVisible();
  expect(await read(page)).toBeNull();
  await button(page, 'コピーして始める').click();
  await button(page, 'この予定で始める').click();
  await button(page, handoff).click();
  await page.getByRole('textbox', { name: '次の一手' }).fill('送信時にログを残す');
  await button(page, '反映する').click();
  await button(page, '次の一手を子タスクにする').click();
  const field = page.getByRole('textbox', { name: '新しいタスク名' });
  await expect(field).toHaveValue('送信時にログを残す');
  await field.press('Enter');
  await expect.poll(async () => (await read(page)).tasks.find(t => t.title === '送信時にログを残す')?.parent).toBe(id);
  expect(await page.evaluate(key => localStorage.getItem(key), previousKey)).toBe(raw);
});
