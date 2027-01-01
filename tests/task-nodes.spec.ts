import { expect, test, type Locator, type Page } from '@playwright/test';
import { addRoadmap, blankPlanner, draftTask, openPlanner, personalKey, taskRecord } from '../src/tabs/personal';

const day = '2027-01-05';
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const nodes = (page: Page) => page.getByRole('region', { name: 'ノード', exact: true });
const task = (page: Page, title: string) => nodes(page).getByRole('button', { name: new RegExp('^' + title + '、') });
const field = (page: Page) => page.getByRole('textbox', { name: '新しいタスク名', exact: true });

test.use({ timezoneId: 'Asia/Tokyo', reducedMotion: 'reduce' });
test.beforeEach(async ({ page }) => {
  const data = addRoadmap(blankPlanner(day), day, {
    goal: '卒制', purpose: '', steps: ['設計', '実装'], current: 1,
    action: 'ログイン画面', target: '', period: 'morning', closeEarlier: false,
  });
  const implementation = data.tasks.find(t => t.title === '実装')!;
  const login = data.tasks.find(t => t.title === 'ログイン画面')!;
  data.tasks.push(taskRecord(data, draftTask(data, '入力欄を置く', login, day)));
  data.tasks.push(taskRecord(data, draftTask(data, '登録画面', implementation, day)));
  let seed = '';
  openPlanner({ getItem: () => null, setItem: (_, value) => { seed = value; } }).save(data);
  await page.clock.setFixedTime(new Date(day + 'T09:00:00+09:00'));
  const script = await page.addInitScript(({ key, seed }) => localStorage.setItem(key, seed),
    { key: personalKey, seed });
  await page.goto('/');
  await script.dispose();
  await button(page, 'ノード').click();
});

async function expectFloatingPlus(row: Locator, add: Locator) {
  await expect(add).toHaveCount(1);
  await expect(add).toBeVisible();
  await expect(add).toHaveText('');
  const left = (await row.boundingBox())!;
  const plus = (await add.boundingBox())!;
  expect(plus.width).toBeLessThanOrEqual(44);
  expect(plus.x).toBeGreaterThan(left.x + left.width);
  expect(plus.x - left.x - left.width).toBeLessThan(60);
  expect(Math.abs(plus.y + plus.height / 2 - left.y - left.height / 2)).toBeLessThan(16);
}

test('空の工程の右には＋だけがあり、最初の子を確定すると一覧に変わる', async ({ page }) => {
  const phase = task(page, '設計');
  const group = nodes(page).locator('.group').filter({ has: page.getByRole('button', { name: /^設計、/ }) });
  const add = button(page, '設計に子タスクを追加');
  await expectFloatingPlus(phase, add);
  await expect(group.locator('.branch.window-frame')).toHaveCount(0);
  await add.click();
  await field(page).fill('取りやめる');
  await button(page, 'キャンセル').click();
  await expectFloatingPlus(phase, add);
  await expect(group.locator('.branch.window-frame')).toHaveCount(0);

  await add.press('Enter');
  await expect(field(page)).toBeFocused();
  await field(page).fill('画面遷移を整理する');
  await field(page).press('Enter');
  await expect(group.locator('.branch.window-frame')).toContainText('画面遷移を整理する');
  await expect(task(page, '画面遷移を整理する')).toBeVisible();
});

test('子のない行の右に＋を浮かべ、隣の行の子タスクを表示したまま追加できる', async ({ page }) => {
  await button(page, 'ログイン画面の子タスクを開く（1件）').click();
  await button(page, '登録画面の子タスクを開く（0件）').click();
  const add = button(page, '登録画面に子タスクを追加');
  const right = nodes(page).locator('.branch-right.window-frame');
  await expectFloatingPlus(task(page, '登録画面'), add);
  await expect(right).toHaveCount(1);
  await expect(right).toContainText('入力欄を置く');
  await add.click();
  await expect(field(page)).toBeFocused();
  await field(page).fill('登録処理をつなぐ');
  await button(page, '追加').click();
  await expect(right).toHaveCount(2);
  await expect(right.filter({ hasText: '登録画面' })).toContainText('登録処理をつなぐ');
  await expect(right.filter({ hasText: 'ログイン画面' })).toContainText('入力欄を置く');
});

async function expectCandidate(page: Page, title: string, listed: boolean) {
  await button(page, '今日の予定').click();
  const candidates = page.getByRole('group', { name: '予定候補' });
  await expect(candidates).toBeVisible();
  await expect(candidates.getByText(title, { exact: true })).toHaveCount(listed ? 1 : 0);
  await button(page, 'ノード').click();
}

for (const action of ['丸ボタン', 'Space']) {
  test(`ノードの＋で追加したタスクを${action}で未選択→候補→完了→未選択に切り替える`, async ({ page }) => {
    const title = '画面構成を描く';
    await button(page, '設計に子タスクを追加').click();
    await expect(button(page, '今日の予定候補に追加')).toHaveAttribute('aria-pressed', 'false');
    await field(page).fill(title);
    await field(page).press('Enter');
    await expectCandidate(page, title, false);

    const row = task(page, title);
    const toggle = () => action === 'Space' ? row.press('Space') : row.locator('.tick-task').click();
    await toggle();
    await expectCandidate(page, title, true);
    await toggle();
    await expect(row).toHaveAccessibleName(/、完了/);
    await expect(row.locator('.tick-task')).toHaveAttribute('title', '未選択に戻す');
    await expectCandidate(page, title, false);
    await toggle();
    await expect(row).toHaveAccessibleDescription(/今日の予定候補に追加/);
    await page.reload();
    await expectCandidate(page, title, false);
    await expect(row).not.toHaveAccessibleName(/、完了/);
    await toggle();
    await expectCandidate(page, title, true);
  });
}

test('親のタイトルから候補を外すと、丸の1回目で候補に戻り2回目で子の完了を確認する', async ({ page }) => {
  const title = 'ログイン画面';
  const parent = task(page, title);
  const detail = page.getByRole('dialog', { name: 'タスクの詳細' });
  await parent.locator('.leaf-text').click();
  await expect(detail.getByRole('textbox', { name: 'タスク名', exact: true })).toHaveValue(title);
  await button(page, '今日の予定候補から外す').click();
  await button(page, '閉じる').click();
  await expectCandidate(page, title, false);

  await parent.locator('.tick-task').click();
  await expect(detail).toBeHidden();
  await expectCandidate(page, title, true);
  await parent.locator('.tick-task').click();
  await expect(detail).toContainText('子タスクも同時に完了しますか？');
  await expect(detail.getByRole('checkbox', { name: '入力欄を置く' })).not.toBeChecked();
  await button(page, '完了').click();
  await button(page, '閉じる').click();
  await expect(parent).toHaveAccessibleName(/、完了/);
  await expectCandidate(page, title, false);
  await parent.locator('.tick-task').click();
  await expect(parent).toHaveAccessibleDescription(/今日の予定候補に追加/);
  await expectCandidate(page, title, false);
});

test('子を持つ行の完了ボタンでは対象の詳細で一括完了を確認できる', async ({ page }) => {
  await task(page, 'ログイン画面').locator('.tick-task').click();
  const detail = page.getByRole('dialog', { name: 'タスクの詳細' });
  await expect(detail).toContainText('子タスクも同時に完了しますか？');
  await expect(detail.getByRole('checkbox', { name: '入力欄を置く' })).not.toBeChecked();
  await button(page, 'キャンセル').click();
  await expect(button(page, '完了にする').first()).toBeVisible();
});
