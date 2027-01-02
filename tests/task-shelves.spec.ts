import { expect, test, type Page } from '@playwright/test';
import { addRoadmap, blankPlanner, openPlanner, personalKey, type Personal } from '../src/tabs/personal';

test.use({ timezoneId: 'Asia/Tokyo' });

const day = '2027-01-05';
const goal = '一覧テスト用の卒制';
const phase = '実装';
const action = '送信ボタンをつなぐ';
const report = '入力した値を確認できた。';
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const saved = (page: Page): Promise<Personal> => page.evaluate(key => JSON.parse(localStorage.getItem(key)!), personalKey);

test.beforeEach(async ({ page }) => {
  // Use a fresh context and the real planner serializer. Subsequent loads must use the edited save.
  const data = addRoadmap(blankPlanner(day), day, {
    goal, purpose: '', steps: ['設計', phase, '検証'], current: 1,
    action, target: '入力を確かめる', period: 'afternoon', closeEarlier: false,
  });
  data.tasks.find(t => t.title === action)!.reports = [{ day, time: '13:20', title: action, text: report }];
  let seed = '';
  openPlanner({ getItem: () => null, setItem: (_, value) => { seed = value; } }).save(data);
  await page.clock.setFixedTime(new Date(day + 'T14:00:00+09:00'));
  const script = await page.addInitScript(({ key, seed }) => localStorage.setItem(key, seed), { key: personalKey, seed });
  await page.goto('/');
  await script.dispose();
  await button(page, 'ノード').click();
});

test('完了タスク一覧から検索して詳細を開き、未完了に戻すと今日の配置も戻る', async ({ page }) => {
  await button(page, action + '、進行中').press('Space');
  await button(page, '完了タスク一覧').click();
  const shelf = page.getByRole('dialog', { name: /完了タスク/ });
  const search = shelf.getByRole('searchbox');
  await search.fill('未登録の名前');
  await expect(shelf).toContainText('一致するタスクがありません');
  await search.fill('送信');
  await shelf.getByRole('button', { name: new RegExp(action) }).click();
  const detail = page.getByRole('dialog', { name: 'タスクの詳細' });
  await expect(detail.getByRole('textbox', { name: 'タスク名', exact: true })).toHaveValue(action);
  await button(page, '作業報告（1件）').click();
  await expect(page.getByRole('dialog', { name: '作業報告' })).toContainText(report);
  await button(page, '作業報告を閉じる').click();
  await button(page, '閉じる').click();
  await button(page, '完了タスク一覧').click();
  await shelf.getByRole('button', { name: '未完了に戻す' }).click();
  await expect(shelf).toContainText('完了したタスクはありません');
  await page.reload();
  await expect(page.getByRole('region', { name: '午後' })).toContainText(action);
  expect((await saved(page)).tasks.find(t => t.title === action)?.done).toBe(false);
});

test('単独タスクのゴミ箱はEscと再クリックで閉じ、詳細と保存内容を保つ', async ({ page }) => {
  await button(page, action + '、進行中').click();
  const before = await saved(page);
  const bin = button(page, 'ゴミ箱へ移動');
  const confirm = button(page, '1件を移動');
  await bin.hover();
  const position = await bin.boundingBox();
  await bin.press('Enter');
  await expect(bin).toHaveAttribute('aria-expanded', 'true');
  await expect(button(page, 'キャンセル')).toBeFocused();
  await expect(confirm).toBeVisible();
  expect(await bin.boundingBox()).toEqual(position);
  expect(await saved(page)).toEqual(before);
  await page.keyboard.press('Escape');
  await expect(bin).toBeFocused();
  await expect(confirm).toBeHidden();
  await bin.click();
  await expect(confirm).toBeVisible();
  await bin.click();
  await expect(bin).toHaveAttribute('aria-expanded', 'false');
  await expect(bin).toBeFocused();
  await expect(confirm).toBeHidden();
  expect(await saved(page)).toEqual(before);
});

test('親タスクの移動をキャンセルすると子も残り、ゴミ箱ボタンに戻る', async ({ page }) => {
  await page.getByRole('button', { name: /^実装、進行中/ }).click();
  const before = await saved(page);
  const bin = button(page, 'ゴミ箱へ移動');
  await bin.click();
  await expect(button(page, '2件を移動')).toBeVisible();
  await button(page, 'キャンセル').click();
  await expect(bin).toBeFocused();
  await expect(bin).toHaveAttribute('aria-expanded', 'false');
  await expect(page.getByRole('dialog', { name: 'タスクの詳細' })).toContainText(action);
  expect(await saved(page)).toEqual(before);
});

async function trashPhase(page: Page) {
  await page.getByRole('button', { name: /^実装、進行中/ }).click();
  await button(page, 'ゴミ箱へ移動').click();
  const detail = page.getByRole('dialog', { name: 'タスクの詳細' });
  await expect(detail.locator('.trash-summary .multi-list > div')).toHaveText([phase, action]);
  await button(page, '2件を移動').click();
  await expect(detail).toBeHidden();
  await page.reload();
  await expect(page.getByRole('region', { name: '午後' })).not.toContainText(action);
  await button(page, 'ノード').click();
  await button(page, 'ゴミ箱').click();
  return page.getByRole('dialog', { name: /ゴミ箱/ });
}

test('ゴミ箱で子タスクを検索し、親子・前提・報告・時間帯を一緒に復元する', async ({ page }) => {
  const original = await saved(page);
  const shelf = await trashPhase(page);
  await shelf.getByRole('searchbox').fill('送信');
  await expect(shelf).toContainText(phase);
  await expect(shelf).toContainText(action);
  await button(page, '復元').click();
  await button(page, '2件を復元').click();
  await expect(shelf).not.toContainText(action);
  await page.reload();
  await expect(page.getByRole('region', { name: '午後' })).toContainText(action);
  const restored = await saved(page);
  expect(restored.tasks).toEqual(original.tasks);
  expect(restored.journal).toEqual(original.journal);
});

test('完全削除は確認をキャンセルでき、確定すると時間帯や後続工程の参照も外れる', async ({ page }) => {
  const shelf = await trashPhase(page);
  const before = await saved(page);
  const purge = button(page, '完全に削除');
  await purge.click();
  await expect(shelf).toContainText('この操作は取り消せません');
  await expect(button(page, 'キャンセル')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(purge).toBeFocused();
  await expect(purge).toHaveAttribute('aria-expanded', 'false');
  await expect(button(page, '2件を削除')).toBeHidden();
  await purge.click();
  await button(page, 'キャンセル').click();
  await expect(purge).toBeFocused();
  expect(await saved(page)).toEqual(before);
  await purge.click();
  await button(page, '2件を削除').click();
  await expect(shelf).toContainText('ゴミ箱は空です');
  await page.reload();
  await button(page, 'ノード').click();
  const after = await saved(page);
  expect(after.tasks.map(t => t.title)).toEqual([goal, '設計', '検証']);
  expect(after.tasks.find(t => t.title === '検証')?.before).toEqual([]);
  expect(after.groups.flatMap(g => g.ids)).toEqual([]);
});
