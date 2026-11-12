import { expect, test, type Page } from '@playwright/test';
import { createInitialWorkspace } from '../src/model';

const selectView = async (page: Page, name: string) => {
  await page.getByRole('group', { name: '表示方法' }).getByRole('button', { name, exact: true }).click();
};

async function addUnder(page: Page, parent: string, title: string) {
  await page.getByRole('button', { name: `${parent}の下に追加`, exact: true }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(parent);
  await page.getByRole('textbox', { name: '追加する作業', exact: true }).fill(title);
  await page.getByRole('textbox', { name: '追加する作業', exact: true }).press('Enter');
}

test('ボードに複数の枝と孫を残し、同じ内容をマップ・一段表示で編集する', async ({ page }, testInfo) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/');
  const board = page.getByRole('region', { name: '枝を見渡すボード' });
  await expect(board.getByRole('region', { name: '画面遷移図の修正の枝' })).toBeVisible();
  await addUnder(page, 'テスト内容を具体化する', '確認する操作を書き出す');
  await addUnder(page, '確認する操作を書き出す', '保存後に開き直す');
  await expect(board.getByRole('button', { name: '保存後に開き直すを選ぶ', exact: true })).toBeVisible();
  await expect(board.getByRole('region', { name: '画面遷移図の修正の枝' })).toBeVisible();
  await board.getByRole('button', { name: 'テスト内容を具体化するの下を折りたたむ', exact: true }).click();
  await expect(board.getByRole('button', { name: '保存後に開き直すを選ぶ', exact: true })).toHaveCount(0);
  await board.getByRole('button', { name: 'テスト内容を具体化するの下を展開', exact: true }).click();
  await page.screenshot({ path: testInfo.outputPath('plana-board.png'), fullPage: true });

  await selectView(page, 'マップ');
  await expect(page.getByRole('button', { name: '保存後に開き直すに注目', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: '画面遷移図の修正に注目', exact: true })).toBeVisible();
  await page.getByRole('button', { name: '確認する操作を書き出すに注目', exact: true }).click();
  await page.getByRole('textbox', { name: 'この作業のメモ' }).fill('保存・復元の操作から確認する。');
  await page.getByRole('checkbox', { name: '保存後に開き直すを完了にする', exact: true }).click();
  await page.screenshot({ path: testInfo.outputPath('plana-map.png'), fullPage: true });
  await selectView(page, '一段ずつ');
  await expect(page.getByRole('checkbox', { name: '保存後に開き直すを未完了に戻す', exact: true })).toBeChecked();
  await expect(page.getByRole('textbox', { name: 'この作業のメモ' })).toHaveValue('保存・復元の操作から確認する。');
  await selectView(page, 'ボード');
  await expect(board.getByRole('checkbox', { name: '保存後に開き直すを未完了に戻す', exact: true })).toBeChecked();
  expect(errors).toEqual([]);
});

test('マップは省略された続きを選ぶと表示し、次の一歩と選択を再表示できる', async ({ page }) => {
  await page.goto('/');
  await addUnder(page, 'テスト内容を具体化する', '操作ごとに確認を作る');
  await addUnder(page, '操作ごとに確認を作る', '未入力の場合を確認');
  await page.getByRole('button', { name: '目標の先頭へ', exact: true }).click();
  await selectView(page, 'マップ');
  await expect(page.getByRole('button', { name: '操作ごとに確認を作るに注目', exact: true })).toHaveCount(0);
  await expect(page.locator('.map-task').filter({ has: page.getByRole('button', { name: 'テスト内容を具体化するに注目', exact: true }) })).toContainText('続き 2件');
  await page.getByRole('button', { name: 'テスト内容を具体化するに注目', exact: true }).click();
  await expect(page.getByRole('button', { name: '未入力の場合を確認に注目', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: '画面遷移図の修正に注目', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'この作業を次にやる', exact: true }).click();
  await page.reload();
  await expect(page.getByRole('group', { name: '表示方法' }).getByRole('button', { name: 'マップ', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('テスト内容を具体化する');
  await expect(page.getByRole('button', { name: '次にやるに設定済み', exact: true })).toHaveAttribute('aria-pressed', 'true');
});

test('以前の保存データを上書きせず、表示方法を切り替えて使える', async ({ page }) => {
  const saved = createInitialWorkspace();
  saved.root.title = '自分の卒業制作';
  saved.root.children[0]!.note = '残しておいたレビューのメモ';
  saved.root.children[0]!.children[0]!.completed = true;
  await page.addInitScript(({ workspace }) => {
    if (!localStorage.getItem('plana.workspace.v1')) {
      localStorage.setItem('plana.workspace.v1', JSON.stringify(workspace));
      localStorage.setItem('plana.view.v1', JSON.stringify({ selectedId: 'wbs', nextId: 'wbs-documents' }));
    }
  }, { workspace: saved });
  await page.goto('/');
  await expect(page.getByRole('textbox', { name: 'この作業のメモ' })).toHaveValue('残しておいたレビューのメモ');
  await expect(page.getByRole('region', { name: '枝を見渡すボード' }).getByRole('checkbox', { name: '担当者ごとに色を付けるを未完了に戻す', exact: true })).toBeChecked();
  await expect(page.getByRole('complementary', { name: '次にやる作業' })).toContainText('必要なドキュメントを洗い出す');
  await selectView(page, 'マップ');
  await page.reload();
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('plana.workspace.v1')!));
  expect(stored).toEqual(saved);
});

test('狭い幅と長い作業名でもページがはみ出さず、ボード・マップを切り替えられる', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  const title = 'LongTask'.repeat(20);
  await addUnder(page, 'テスト内容を具体化する', title);
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await selectView(page, 'マップ');
  await expect(page.getByRole('region', { name: '焦点と周辺のマップ表示' })).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
