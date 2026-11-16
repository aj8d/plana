import { expect, test, type Page } from '@playwright/test';

// Keep the original focused-list workflow as a regression check.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (!localStorage.getItem('plana.view.v1')) localStorage.setItem('plana.view.v1', JSON.stringify({ mode: 'list' }));
  });
});

async function openTask(page: Page, title: string) {
  await page.getByRole('button', { name: `${title}を開く`, exact: true }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(title);
}

async function addTask(page: Page, title: string) {
  const input = page.getByRole('textbox', { name: '追加する作業', exact: true });
  await input.fill(title);
  await input.press('Enter');
  await expect(page.getByRole('button', { name: `${title}を開く`, exact: true })).toBeVisible();
  await expect(input).toHaveValue('');
}

test('具体化した作業を追加・編集し、メモと階層を再表示できる', async ({ page }, testInfo) => {
  await page.goto('/experiments');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('WBSの修正');
  await expect(page.getByRole('listitem')).toHaveCount(4);
  await page.screenshot({ path: testInfo.outputPath('plana-list.png'), fullPage: true });

  await openTask(page, 'テスト内容を具体化する');
  await addTask(page, 'テスト対象の操作を書き出す');
  await openTask(page, 'テスト対象の操作を書き出す');
  await page.getByRole('textbox', { name: 'この作業のメモ' }).fill('追加・完了・保存を、先生に説明できる形にする。');
  await page.getByLabel('作業の操作', { exact: true }).click();
  await page.getByRole('button', { name: '名前を変える', exact: true }).click();
  await page.getByRole('textbox', { name: '作業名', exact: true }).fill('テストする操作を3つ書く');
  await page.getByRole('button', { name: '変更する', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('テストする操作を3つ書く');

  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('テストする操作を3つ書く');
  await expect(page.getByRole('textbox', { name: 'この作業のメモ' })).toHaveValue('追加・完了・保存を、先生に説明できる形にする。');
  const breadcrumbs = page.getByRole('navigation', { name: '現在地' });
  await breadcrumbs.getByRole('button', { name: 'WBSの修正', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('WBSの修正');
  await openTask(page, 'テスト内容を具体化する');
  await expect(page.getByRole('button', { name: 'テストする操作を3つ書くを開く', exact: true })).toBeVisible();
});

test('次にやる一歩を残し、再訪時に見つけて開ける', async ({ page }) => {
  await page.goto('/experiments');
  const pin = page.getByRole('button', { name: '担当者ごとに色を付けるを次にやるに設定', exact: true });
  await pin.focus();
  await pin.press('Enter');
  const next = page.getByRole('complementary', { name: '次にやる作業' });
  await expect(next.getByRole('button', { name: '担当者ごとに色を付ける', exact: true })).toBeVisible();
  await page.getByRole('button', { name: '目標の先頭へ', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('卒業制作');
  await page.reload();
  await next.getByRole('button', { name: '担当者ごとに色を付ける', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('担当者ごとに色を付ける');
  await expect(page.getByRole('button', { name: '次にやるに設定済み', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'この作業を完了', exact: true }).click();
  await page.getByRole('navigation', { name: '現在地' }).getByRole('button', { name: 'WBSの修正', exact: true }).click();
  await expect(next).toHaveCount(0);
});

test('子をすべて完了しても親は本人が完了を決め、取り消せる', async ({ page }) => {
  await page.goto('/experiments');
  for (const title of ['担当者ごとに色を付ける', 'テスト内容を具体化する', '必要なドキュメントを洗い出す', '日時を見直す']) {
    await page.getByRole('checkbox', { name: `${title}を完了にする`, exact: true }).click();
  }
  await expect(page.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '4');
  await expect(page.getByRole('button', { name: 'この作業を完了', exact: true })).toHaveAttribute('aria-pressed', 'false');
  await page.getByRole('button', { name: 'この作業を完了', exact: true }).click();
  await page.reload();
  await expect(page.getByRole('button', { name: '完了済み · 元に戻す', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: '完了済み · 元に戻す', exact: true }).click();
  await expect(page.getByRole('checkbox', { checked: true })).toHaveCount(4);
  await page.getByRole('checkbox', { name: '日時を見直すを未完了に戻す', exact: true }).click();
  await expect(page.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '3');
  await page.getByRole('navigation', { name: '現在地' }).getByRole('button', { name: '卒業制作', exact: true }).click();
  await expect(page.getByRole('checkbox', { name: 'WBSの修正を完了にする', exact: true })).not.toBeChecked();
});

test('枝の削除は確認でき、配下の作業と次の一歩も残らない', async ({ page }) => {
  await page.goto('/experiments');
  await addTask(page, '提出内容の確認');
  await openTask(page, '提出内容の確認');
  await addTask(page, '提出先を確認する');
  const pin = page.getByRole('button', { name: '提出先を確認するを次にやるに設定', exact: true });
  await pin.focus();
  await pin.press('Enter');
  await page.getByLabel('作業の操作', { exact: true }).click();
  await page.getByRole('button', { name: 'この作業を削除', exact: true }).click();
  await expect(page.getByRole('dialog')).toContainText('すべての作業');
  await page.getByRole('button', { name: 'キャンセル', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('提出内容の確認');
  await page.getByLabel('作業の操作', { exact: true }).click();
  await page.getByRole('button', { name: 'この作業を削除', exact: true }).click();
  await page.getByRole('button', { name: '削除する', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('WBSの修正');
  await expect(page.getByRole('button', { name: '提出内容の確認を開く', exact: true })).toHaveCount(0);
  await expect(page.getByRole('complementary', { name: '次にやる作業' })).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('button', { name: '提出内容の確認を開く', exact: true })).toHaveCount(0);
});

test('狭いウィンドウでも追加・移動でき、使い方をキーボードで閉じられる', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/experiments');
  await page.screenshot({ path: testInfo.outputPath('plana-list-mobile.png'), fullPage: true });
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('WBSの修正');
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await addTask(page, '先生への質問をまとめる');
  await openTask(page, '先生への質問をまとめる');
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.getByRole('button', { name: '使い方', exact: true }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.getByRole('dialog').click({ position: { x: 5, y: 70 } });
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('button', { name: '使い方', exact: true })).toBeFocused();
});

test('日本語の変換確定では追加・名前変更を送信しない', async ({ page }) => {
  await page.goto('/experiments');
  const cdp = await page.context().newCDPSession(page);
  const input = page.getByRole('textbox', { name: '追加する作業', exact: true });
  await input.focus();
  await cdp.send('Input.imeSetComposition', { text: '先生への質問', selectionStart: 6, selectionEnd: 6 });
  await input.press('Enter');
  await expect(input).toHaveValue('先生への質問');
  await expect(page.getByRole('listitem')).toHaveCount(4);
  await cdp.send('Input.insertText', { text: '先生への質問' });
  await input.press('Enter');
  await openTask(page, '先生への質問');

  await page.getByLabel('作業の操作', { exact: true }).click();
  await page.getByRole('button', { name: '名前を変える', exact: true }).click();
  const edit = page.getByRole('textbox', { name: '作業名', exact: true });
  await edit.fill('');
  await cdp.send('Input.imeSetComposition', { text: '確認する操作を整理', selectionStart: 8, selectionEnd: 8 });
  await edit.press('Enter');
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('先生への質問');
  await cdp.send('Input.insertText', { text: '確認する操作を整理' });
  await edit.press('Enter');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('確認する操作を整理');
});
