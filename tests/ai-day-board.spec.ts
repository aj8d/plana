import { expect, test, type Page } from '@playwright/test';
import { addRoadmap, blankPlanner, draftTask, openPlanner, personalKey, taskRecord, type Personal } from '../src/tabs/personal';

const day = '2027-01-06';
const first = '送信処理をつなぐ';
const second = 'テスト項目を整理する';
const note = '10時から集中したい。午後は14時から。';
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const slot = (page: Page, name: string) => page.getByRole('region', { name, exact: true });
const saved = (page: Page) => page.evaluate(key => JSON.parse(localStorage.getItem(key)!) as Personal, personalKey);

test.use({ timezoneId: 'Asia/Tokyo', reducedMotion: 'reduce' });

async function start(page: Page, delayed = false) {
  const data = addRoadmap(blankPlanner(day), day, {
    goal: '卒制', purpose: '', steps: [first], current: 0,
    action: first, target: '', period: 'morning', closeEarlier: false,
  });
  data.preferences = { startPage: 'day', checkInMinutes: 0, showLastReport: true };
  data.fixed = [{ id: 'out', title: '外出', start: 720, end: 840 }];
  const firstId = data.groups[0].ids.pop()!;
  const manual = taskRecord(data, draftTask(data, second, undefined, day));
  const evening = taskRecord(data, draftTask(data, 'チームに共有する', undefined, day));
  data.tasks.push(manual, evening);
  data.groups[2].ids.push(evening.key);
  let value = '';
  openPlanner({ getItem: () => null, setItem: (_, raw) => { value = raw; } }).save(data);
  await page.clock.setFixedTime(new Date(day + 'T09:10:00+09:00'));
  const seed = await page.addInitScript(({ key, value }) => localStorage.setItem(key, value), { key: personalKey, value });

  // Resolve even after cancellation to exercise navigation during an in-flight request.
  const events = new Set<string>();
  await page.exposeFunction('modelEvent', (event: string) => { events.add(event); });
  await page.addInitScript(({ delayed, first }) => {
    const notify = (window as typeof window & { modelEvent: (event: string) => void }).modelEvent;
    Object.defineProperty(window, 'LanguageModel', { value: {
      availability: async () => 'available',
      create: async () => ({
        async prompt(raw: string) {
          const { note, items } = JSON.parse(raw);
          const task = items.find((item: { title: string }) => item.title === first);
          if (delayed) await new Promise<void>(resolve => {
            window.addEventListener('release-plan', () => resolve(), { once: true });
            notify('pending');
          });
          notify(note);
          return JSON.stringify({
            slots: [{ name: '集中', start: '10:00', end: '11:30' }, { name: '仕上げ', start: '14:00', end: '15:30' }],
            items: [{ key: task.key, minutes: 30, step: '試す', slot: '集中' }],
          });
        },
        destroy() { notify('finished'); },
      }),
    } });
  }, { delayed, first });
  await page.goto('/');
  await seed.dispose();
  await expect(slot(page, '夜')).toContainText(evening.title);
  await button(page, '今日を組む').click();
  await page.getByRole('textbox', { name: '今日の都合' }).fill(note);
  await button(page, '提案する').click();
  return { data, firstId, secondId: manual.key, events };
}

test('時間帯と割り当てを確認し、線を足してから確定すると、手動の枠と固定予定も再読込後に残る', async ({ page }) => {
  const { data, firstId, secondId, events } = await start(page);
  await expect(slot(page, '集中')).toContainText(first);
  await expect(slot(page, '集中').locator('.assigned-time')).toHaveText('10:00 30分');
  await expect.poll(() => events.has(note)).toBe(true);
  await page.getByRole('button', { name: new RegExp('^' + second + '、') }).click();
  await slot(page, '仕上げ').locator('.slot-target').click();
  await expect(slot(page, '仕上げ')).toContainText(second);
  expect(await saved(page)).toEqual(data);
  await button(page, 'この案を使う').click();
  await expect(button(page, '予定を戻す')).toBeVisible();
  await page.reload();
  await expect(slot(page, '仕上げ')).toContainText(second);
  await expect(slot(page, '集中')).toContainText(first);
  const actual = await saved(page);
  expect(actual.groups).toEqual([
    expect.objectContaining({ name: '集中', start: '10:00', end: '11:30', ids: [firstId] }),
    expect.objectContaining({ name: '仕上げ', start: '14:00', end: '15:30', ids: [secondId] }),
    data.groups[2],
  ]);
  expect(actual.fixed).toEqual(data.fixed);
});

test('案を取り消しても、確定直後に戻しても、元の時間帯と割り当てを保つ', async ({ page }) => {
  const { data } = await start(page);
  await expect(slot(page, '集中')).toContainText(first);
  await button(page, '取り消す').click();
  await expect(slot(page, '午前')).toBeVisible();
  await expect(slot(page, '集中')).toHaveCount(0);
  expect(await saved(page)).toEqual(data);
  await button(page, '今日を組む').click();
  await page.getByRole('textbox', { name: '今日の都合' }).fill(note);
  await button(page, '提案する').click();
  await button(page, 'この案を使う').click();
  await button(page, '予定を戻す').click();
  await expect(slot(page, '午前')).toBeVisible();
  expect(await saved(page)).toEqual(data);
});

test('提案の途中でノードへ移動すると、遅れて返った案は表示も保存もしない', async ({ page }) => {
  const { data, events } = await start(page, true);
  await expect.poll(() => events.has('pending')).toBe(true);
  await button(page, 'ノード').click();
  await page.evaluate(() => window.dispatchEvent(new Event('release-plan')));
  await expect.poll(() => events.has('finished')).toBe(true);
  await button(page, '今日の予定').click();
  await expect(slot(page, '午前')).toBeVisible();
  await expect(slot(page, '集中')).toHaveCount(0);
  await expect(button(page, 'この案を使う')).toHaveCount(0);
  expect(await saved(page)).toEqual(data);
});

test('ホームから案を作り、時間を直して確定する。翌日はいつもの枠に戻る', async ({ page }) => {
  const { data, firstId } = await start(page);
  await button(page, '取り消す').click();
  await button(page, 'ホーム').click();
  await button(page, '今日を組む').click();
  const field = page.getByRole('textbox', { name: '今日の都合' });
  await expect(field).toBeFocused();
  await field.fill(note);
  await field.press('Enter');
  await slot(page, '集中').locator('.assigned-time').click();
  await page.locator('#time-minutes').fill('45');
  await button(page, '案に反映').click();
  await expect(slot(page, '集中').locator('.assigned-time')).toHaveText('10:00 45分');
  expect(await saved(page)).toEqual(data);
  await button(page, 'この案を使う').click();
  expect((await saved(page)).timing?.[firstId].minutes).toBe(45);
  await page.clock.setFixedTime(new Date('2027-01-07T09:10:00+09:00'));
  await page.reload();
  await expect(slot(page, '午前')).toBeVisible();
  await expect(slot(page, '集中')).toHaveCount(0);
  const next = await saved(page);
  expect(next.groups).toEqual(data.groups.map(g => ({ ...g, ids: [] })));
  expect(next.journal.entries[day].find(row => row.key === firstId)?.slot).toBe('集中');
});

test('保存できないときは未確定の案を保ち、再試行と取り消しを行える', async ({ page }) => {
  const { data } = await start(page);
  await expect(slot(page, '集中')).toBeVisible();
  await page.evaluate(() => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function () {
      Storage.prototype.setItem = original;
      throw new DOMException('保存できません', 'QuotaExceededError');
    };
  });
  await button(page, 'この案を使う').click();
  await expect(page.locator('#board-plan-message')).toContainText('保存できませんでした');
  await expect(slot(page, '集中')).toContainText(first);
  expect(await saved(page)).toEqual(data);
  await button(page, 'この案を使う').click();
  await button(page, '予定を戻す').click();
  expect(await saved(page)).toEqual(data);
});

test('回答を待つ間に手で入れた予定を優先し、希望文をそのまま残す', async ({ page }) => {
  const { events, secondId } = await start(page, true);
  await expect.poll(() => events.has('pending')).toBe(true);
  await page.getByRole('button', { name: new RegExp('^' + second + '、') }).click();
  await slot(page, '午後').locator('.slot-target').click();
  await page.evaluate(() => window.dispatchEvent(new Event('release-plan')));
  await expect.poll(() => events.has('finished')).toBe(true);
  await expect(page.getByRole('textbox', { name: '今日の都合' })).toHaveValue(note);
  await expect(button(page, 'この案を使う')).toHaveCount(0);
  await expect(slot(page, '午後')).toContainText(second);
  expect((await saved(page)).groups[1].ids).toEqual([secondId]);
});
