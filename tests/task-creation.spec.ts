import { expect, test, type Locator, type Page } from '@playwright/test';
import { addRoadmap, blankPlanner, personalKey, type Personal } from '../src/tabs/personal';

const day = '2027-01-05';
const button = (scope: Page | Locator, name: string) => scope.getByRole('button', { name, exact: true });
const nameField = (page: Page) => page.getByRole('textbox', { name: '新しいタスク名', exact: true });
const panes = (page: Page) => page.locator('.task-editor:visible');
const editor = (page: Page, name: string) => page.getByRole('region', { name, exact: true });
const draft = (page: Page) => panes(page).filter({ has: nameField(page) });
const memo = (pane: Locator) => pane.getByRole('textbox', { name: 'メモ', exact: true });
const tasks = (page: Page): Promise<Personal['tasks']> => page.evaluate(key =>
  JSON.parse(localStorage.getItem(key)!).tasks, personalKey);

test.use({ timezoneId: 'Asia/Tokyo', reducedMotion: 'reduce' });
test.beforeEach(async ({ page }) => {
  const data = addRoadmap(blankPlanner(day), day, {
    goal: '卒制', purpose: '自分で使って検証する', steps: ['設計', '実装'], current: 1,
    action: 'ログイン画面', target: '入力まで確認する', period: 'morning', closeEarlier: false,
  });
  data.journal.entries[day] = [];
  await page.clock.setFixedTime(new Date(day + 'T09:00:00+09:00'));
  const seed = await page.addInitScript(({ key, data }) => localStorage.setItem(key, JSON.stringify(data)),
    { key: personalKey, data });
  await page.goto('/');
  await seed.dispose();
  await button(page, 'ノード').click();
});

async function expectBlankChild(page: Page) {
  await expect(nameField(page)).toBeFocused();
  await expect(nameField(page)).toBeEmpty();
  await expect(page.getByRole('textbox', { name: /^(目標名|タスク名)$/ })).toHaveCount(0);
  await expect(page.getByRole('button', {
    name: /^(作業報告.*|完了にする|未完了に戻す|ゴミ箱へ移動)$/,
  })).toHaveCount(0);
}

test('上部の＋と工程の＋から、指定した階層に一件ずつ追加できる', async ({ page }) => {
  const before = await tasks(page);
  await button(page, 'タスクを追加').press('Enter');
  await expectBlankChild(page);
  await nameField(page).fill('検証');
  await nameField(page).press('Enter');
  await expect(nameField(page)).toBeHidden();

  await button(page, '検証に子タスクを追加').click();
  await expectBlankChild(page);
  await nameField(page).fill('再開を試す');
  await button(page, '追加').click();
  await expect(nameField(page)).toBeHidden();
  await page.reload();
  const saved = await tasks(page);
  expect(saved).toHaveLength(before.length + 2);
  const phase = saved.find(t => t.title === '検証')!;
  expect(phase.parent).toBe(before.find(t => t.id === 'root')!.key);
  expect(saved.find(t => t.title === '再開を試す')?.parent).toBe(phase.key);
});

test('詳細と右パネルの＋で同じ子タスクの下に追加し、元の内容は変わらない', async ({ page }) => {
  const parent = (await tasks(page)).find(t => t.title === 'ログイン画面')!;
  await page.getByRole('button', { name: /^ログイン画面、進行中/ }).click();
  await button(page, '子タスク').click();
  await expect(nameField(page)).toBeFocused();
  await expect(nameField(page)).toBeEmpty();
  await expect(panes(page)).toHaveCount(2);
  const owner = editor(page, parent.title);
  const a = (await owner.boundingBox())!;
  const b = (await draft(page).boundingBox())!;
  expect(a.x + a.width < b.x || b.x + b.width < a.x).toBe(true);
  await nameField(page).fill('入力欄を置く');
  await nameField(page).press('Enter');
  await expect(nameField(page)).toBeHidden();
  await expect(panes(page)).toHaveCount(2);
  await expect(owner.locator('.child-open')).toContainText('入力欄を置く');
  await expect(editor(page, '入力欄を置く')).toBeVisible();

  await page.reload();
  await button(page, 'ノード').click();
  await button(page, 'ログイン画面の子タスクを開く（1件）').click();
  await button(page, 'ログイン画面に子タスクを追加').click();
  await expectBlankChild(page);
  await nameField(page).fill('送信ボタンを置く');
  await button(page, '追加').click();
  await expect(nameField(page)).toBeHidden();
  const saved = await tasks(page);
  expect(saved.find(t => t.key === parent.key)).toEqual(parent);
  expect(saved.filter(t => t.parent === parent.key).map(t => t.title)).toEqual(['入力欄を置く', '送信ボタンを置く']);
});

test('隣の下書きをEscかキャンセルで閉じると、保存せず親の＋に戻る', async ({ page }) => {
  const before = await tasks(page);
  await page.getByRole('button', { name: /^実装、進行中/ }).click();
  const add = button(editor(page, '実装'), '子タスク');
  for (const escape of [true, false]) {
    await add.press('Enter');
    await expect(nameField(page)).toBeFocused();
    await expect(nameField(page)).toBeEmpty();
    await nameField(page).fill('取りやめる作業');
    if (escape) await nameField(page).press('Escape');
    else await button(draft(page), 'キャンセル').click();
    await expect(panes(page)).toHaveCount(1);
    await expect(add).toBeFocused();
    expect(await tasks(page)).toEqual(before);
  }
});

test('子の詳細から孫を追加し、親の編集と孫の下書きを別々に保存する', async ({ page }) => {
  await page.getByRole('button', { name: /^実装、進行中/ }).click();
  const phase = editor(page, '実装');
  await phase.locator('.child-open', { hasText: 'ログイン画面' }).click();
  const login = editor(page, 'ログイン画面');
  await button(login, '子タスク').click();
  await expect(phase).toBeHidden();
  await expect(panes(page)).toHaveCount(2);
  await expect(nameField(page)).toBeFocused();
  await nameField(page).fill('メール入力欄');
  await memo(draft(page)).fill('入力形式を確認する');
  await draft(page).getByRole('button', { name: /簡単.*25%/ }).click();
  await memo(login).fill('画面全体を確認する');
  await login.getByRole('button', { name: /難しい.*100%/ }).click();
  const pending = await tasks(page);
  expect(pending.some(t => t.title === 'メール入力欄')).toBe(false);
  expect(pending.find(t => t.title === 'ログイン画面')).toMatchObject({ memo: '画面全体を確認する', weight: 100 });
  await button(draft(page), '追加').click();
  await expect(memo(login)).toHaveValue('画面全体を確認する');
  await expect(memo(editor(page, 'メール入力欄'))).toHaveValue('入力形式を確認する');
  await page.reload();
  const saved = await tasks(page);
  const owner = saved.find(t => t.title === 'ログイン画面')!;
  expect(saved.filter(t => t.parent === owner.key)).toMatchObject([
    { title: 'メール入力欄', memo: '入力形式を確認する', weight: 25 },
  ]);
});

test('空白、Escape、外側のクリックではタスクを作らない', async ({ page }) => {
  const before = await tasks(page);
  const add = button(page, '実装に子タスクを追加');
  await add.click();
  await expectBlankChild(page);
  await nameField(page).fill(' 　 ');
  await nameField(page).press('Enter');
  await expect(nameField(page)).toBeFocused();
  await nameField(page).fill('取りやめる作業');
  await nameField(page).press('Escape');
  await expect(nameField(page)).toBeHidden();
  await add.click();
  await expectBlankChild(page);
  await nameField(page).fill('もう一つの下書き');
  await page.mouse.click(5, 5);
  await expect(nameField(page)).toBeHidden();
  expect(await tasks(page)).toEqual(before);
});

test('入力中の期限・メモ・候補の設定は子タスクの確定時だけ保存する', async ({ page }) => {
  const snapshot = () => page.evaluate(key => localStorage.getItem(key), personalKey);
  const original = await snapshot();
  await button(page, '設計に子タスクを追加').click();
  await nameField(page).fill('手順を確認');
  await page.getByRole('textbox', { name: 'メモ' }).fill('提出時の形式を決める');
  await button(page, '今日の予定候補から外す').click();
  await button(page, '期限').click();
  await page.getByRole('button', { name: /^2027年1月6日 / }).click();
  await page.getByRole('button', { name: /^2027年1月8日 / }).click();
  await button(page, 'カレンダーを閉じる').click();
  expect(await snapshot()).toEqual(original);
  await button(page, '追加').click();
  await page.reload();
  const saved = (await tasks(page)).find(t => t.title === '手順を確認');
  expect(saved).toMatchObject({
    day: false, memo: '提出時の形式を決める', startDate: '2027-01-06', due: '2027-01-08',
  });
});

test('以前の作業内容とメモを一つの欄で編集し、再読み込みしても重複しない', async ({ page }) => {
  await page.evaluate(key => {
    const data = JSON.parse(localStorage.getItem(key)!);
    const task = data.tasks.find((t: { title: string }) => t.title === 'ログイン画面');
    task.aim = '外観を整える';
    task.memo = '次は入力欄をつなぐ';
    localStorage.setItem(key, JSON.stringify(data));
  }, personalKey);
  const openAction = async () => {
    await page.reload();
    await button(page, 'ノード').click();
    await page.getByRole('button', { name: /^ログイン画面、進行中/ }).click();
  };
  await openAction();
  await expect(page.getByRole('textbox', { name: '作業内容' })).toHaveCount(0);
  const memo = page.getByRole('textbox', { name: 'メモ', exact: true });
  await expect(memo).toHaveValue('外観を整える\n\n次は入力欄をつなぐ');
  await memo.fill('入力欄をつないだ。次は送信ボタン');
  await openAction();
  await expect(memo).toHaveValue('入力欄をつないだ。次は送信ボタン');
});
