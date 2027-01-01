import { expect, test, type Locator, type Page } from '@playwright/test';
import { addRoadmap, blankPlanner, openPlanner, personalKey } from '../src/tabs/personal';

const day = '2027-01-05';
const parent = '実装';
const child = 'ログイン画面';
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const badge = (page: Page, count: number) => button(page, '作業報告（' + count + '件）');
const panel = (page: Page) => page.getByRole('dialog', { name: '作業報告', exact: true });
const body = (page: Page) => panel(page).getByRole('textbox', { name: '作業報告の本文' });
const task = (page: Page, title: string) => page.getByRole('button', { name: new RegExp('^' + title + '、進行中') });

async function expectCount(row: Locator, count: number) {
  const mark = row.locator('.report-count');
  await expect(row).toBeVisible();
  if (!count) return expect(mark).toHaveCount(0);
  await expect(mark).toBeVisible();
  await expect(mark).toHaveText(String(count));
}

test.use({ timezoneId: 'Asia/Tokyo', reducedMotion: 'reduce', viewport: { width: 1280, height: 800 } });
test.beforeEach(async ({ page }) => {
  const data = addRoadmap(blankPlanner(day), day, {
    goal: '卒制', purpose: '', steps: ['設計', parent], current: 1,
    action: child, target: '入力まで確認する', period: 'morning', closeEarlier: true,
  });
  data.tasks.find(t => t.title === parent)!.reports = [
    { day: '2027-01-04', time: '17:30', title: parent, text: '設計書を確認した' },
    { day, time: '09:00', title: parent, text: 'フォームを置いた' },
  ];
  let seed = '';
  openPlanner({ getItem: () => null, setItem: (_, value) => { seed = value; } }).save(data);
  await page.clock.setFixedTime(new Date(day + 'T09:00:00+09:00'));
  const setup = await page.addInitScript(({ key, seed }) => localStorage.setItem(key, seed), { key: personalKey, seed });
  await page.goto('/');
  await setup.dispose();
  await button(page, 'ノード').click();
});

test('変換確定と改行では送信せず、同じ分の報告も送信順と件数を保つ', async ({ page }) => {
  await task(page, parent).click();
  await expect(badge(page, 2)).toContainText('2');
  await badge(page, 2).press('Enter');
  const field = body(page);
  const send = button(page, '作業報告を送信');
  await expect(field).toBeFocused();
  await field.fill('　 ');
  await expect(send).toBeDisabled();
  await field.fill('入力欄を接続した');
  await field.dispatchEvent('keydown', { key: 'Enter', isComposing: true });
  await expect(field).toHaveValue('入力欄を接続した');
  await field.press('Shift+Enter');
  await page.keyboard.insertText('次はボタン');
  await expect(field).toHaveValue('入力欄を接続した\n次はボタン');
  await field.press('Enter');
  await expect(field).toBeEmpty();
  await expect(field).toBeFocused();
  await field.fill('送信処理を確認した');
  await send.click();
  await expect(field).toBeEmpty();
  await button(page, '作業報告を閉じる').click();
  await expect(badge(page, 4)).toContainText('4');
  await page.keyboard.press('Escape');
  await expectCount(task(page, parent), 4);

  await page.reload();
  await button(page, 'ノード').click();
  await task(page, parent).click();
  await badge(page, 4).click();
  await expect(panel(page)).toContainText(/設計書を確認した.*フォームを置いた.*入力欄を接続した\s*次はボタン.*送信処理を確認した/s);
  await expect(body(page)).toBeEmpty();
});

test('タスクごとの報告数をノード、子タスク欄、予定候補に表示し、完了と取り消しでも保つ', async ({ page }) => {
  const phase = task(page, parent);
  const row = button(page, child + '、進行中');
  const candidate = button(page, child + '、卒制、午前');
  await expectCount(phase, 2);
  await expectCount(row, 0);
  await button(page, '今日の予定').click();
  await expectCount(candidate, 0);
  await button(page, 'ノード').click();

  await row.click();
  await badge(page, 0).click();
  await body(page).fill('入力した値を確認した');
  await button(page, '作業報告を送信').click();
  await button(page, '作業報告を閉じる').click();
  await page.keyboard.press('Escape');
  await expectCount(row, 1);
  await expectCount(phase, 2);
  await phase.click();
  await expectCount(page.locator('.child-open', { hasText: child }), 1);
  await page.keyboard.press('Escape');
  await button(page, '今日の予定').click();
  await expectCount(candidate, 1);
  await button(page, 'ノード').click();

  await row.press('Space');
  const done = button(page, child + '、完了');
  await expectCount(done, 1);
  await done.press('Space');
  await expectCount(row, 1);
});

test('Esc と外側クリックで詳細に戻り、未送信の本文を親子で混ぜない', async ({ page }) => {
  await task(page, child).click();
  await expect(badge(page, 0)).toContainText('0');
  await badge(page, 0).click();
  await body(page).fill('子の下書き');
  await body(page).press('Escape');
  await expect(panel(page)).toBeHidden();
  await expect(badge(page, 0)).toBeFocused();
  await page.keyboard.press('Escape');

  await task(page, parent).click();
  await expectCount(page.locator('.child-open', { hasText: child }), 0);
  await badge(page, 2).click();
  await expect(body(page)).toBeEmpty();
  await body(page).fill('親の下書き');
  await page.mouse.click(3, 3);
  await expect(panel(page)).toBeHidden();
  await badge(page, 2).click();
  await expect(body(page)).toHaveValue('親の下書き');
  await button(page, '作業報告を閉じる').click();
  await page.keyboard.press('Escape');
  await expectCount(task(page, parent), 2);
  await expectCount(task(page, child), 0);

  await task(page, child).click();
  await badge(page, 0).click();
  await expect(body(page)).toHaveValue('子の下書き');
  await expect(panel(page)).not.toContainText('フォームを置いた');
  expect(await page.evaluate(key => localStorage.getItem(key), personalKey)).not.toContain('下書き');
});

test('左右の列から開いた作業報告がタスク詳細の反対側に収まる', async ({ page }) => {
  const detail = page.locator('#detail');
  const width = page.viewportSize()!.width;
  for (const [title, count] of [[parent, 2], [child, 0]] as const) {
    await task(page, title).click();
    const before = (await detail.boundingBox())!;
    const showRight = before.x + before.width / 2 < width / 2;
    await badge(page, count).click();
    await expect(panel(page)).toBeInViewport({ ratio: 0.99 });
    const editor = (await detail.boundingBox())!;
    const reports = (await panel(page).boundingBox())!;
    if (showRight) expect(reports.x).toBeGreaterThan(editor.x + editor.width);
    else expect(reports.x + reports.width).toBeLessThan(editor.x);
    await button(page, '作業報告を閉じる').click();
    await page.keyboard.press('Escape');
  }
});

test('他のタブが更新した場合は本文を残し、送信済みの件数を増やさない', async ({ page }) => {
  await task(page, child).click();
  await badge(page, 0).click();
  await body(page).fill('フォームから送信できた');
  await page.evaluate(key => {
    const updated = JSON.parse(localStorage.getItem(key)!);
    updated.tasks[0].memo = '別のタブで更新したメモ';
    localStorage.setItem(key, JSON.stringify(updated));
  }, personalKey);
  await button(page, '作業報告を送信').click();
  await expect(panel(page).getByRole('alert')).toContainText('保存できませんでした');
  await expect(body(page)).toHaveValue('フォームから送信できた');
  await button(page, '作業報告を閉じる').click();
  await expect(badge(page, 0)).toBeVisible();
  await page.keyboard.press('Escape');
  await expectCount(task(page, child), 0);
  expect(await page.evaluate(key => localStorage.getItem(key), personalKey)).toContain('別のタブで更新したメモ');
});
