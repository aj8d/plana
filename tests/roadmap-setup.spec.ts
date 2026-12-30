import { expect, test, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';

const route = '/prototype/ai-roadmap-setup';
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const roadmap = (page: Page) => page.getByRole('list').locator('strong');

async function answer(page: Page, text: string) {
  const field = page.getByRole('textbox');
  await field.fill(text);
  await field.press('Enter');
}

test('ゴールからさかのぼり、今の進捗を確かめてから完成・保存する', async ({ page }) => {
  await page.goto(route);
  await page.evaluate(() => localStorage.setItem('plana.goal-workspace.v1', '別のデータ'));
  await expect(button(page, '送信')).toBeDisabled();
  await button(page, '卒業制作').click();
  await page.getByRole('textbox', { name: '目標' }).press('Enter');
  const goal = '卒業制作でアプリを完成させたい';
  await expect(roadmap(page)).toHaveText([goal]);
  await expect(page.getByText(/何を終えておきたい/)).toBeVisible();
  await answer(page, '設計書、コーディング、テスト、発表準備かな');
  const rows = [goal, '発表準備', 'テスト', 'コーディング', '設計書'];
  await expect(roadmap(page)).toHaveText(rows);
  await answer(page, '今は設計書の途中');
  await expect(roadmap(page)).toHaveText(rows);
  await expect(page.getByText('現在地', { exact: true })).toBeVisible();
  await button(page, 'もう少しさかのぼる').click();
  await answer(page, '画面構成');
  await button(page, 'ここから始める').click();
  await button(page, 'ここを現在地にして完成').click();
  await expect(page.getByRole('status')).toHaveText('セットアップ完了');
  const file = page.waitForEvent('download');
  await button(page, 'テキストで保存').click();
  const download = await file;
  expect(download.suggestedFilename()).toBe('Plana-roadmap.txt');
  const data = await readFile(await download.path(), 'utf8');
  expect(data).toContain('画面構成　← 現在地');
  expect(data).toContain(goal);
  await button(page, '確認に戻る').click();
  await button(page, '最初からやり直す').click();
  await page.keyboard.press('Escape');
  await expect(roadmap(page)).toHaveCount(6);
  await button(page, '最初からやり直す').click();
  await button(page, 'やり直す').click();
  await expect(page.getByRole('textbox', { name: '目標' })).toBeEmpty();
  await expect(page.getByRole('list')).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem('plana.goal-workspace.v1'))).toBe('別のデータ');
});

test('候補は選んだだけでは追加されず、入力後も取り消せる', async ({ page }) => {
  await page.goto(route + '/');
  await answer(page, '資格試験に合格したい');
  await answer(page, 'わからない');
  await button(page, '過去問を解く').click();
  const field = page.getByRole('textbox');
  await expect(field).toHaveValue('過去問を解く');
  await expect(roadmap(page)).toHaveCount(1);
  await field.press('Enter');
  await button(page, '候補を見る').click();
  await button(page, '教材を選ぶ').click();
  await button(page, '送信').click();
  await expect(roadmap(page)).toHaveText(['資格試験に合格したい', '過去問を解く', '教材を選ぶ']);
  await button(page, '一つ戻す').click();
  await answer(page, '過去問を解く');
  await expect(page.getByRole('alert')).toContainText('新しい工程');
  await expect(roadmap(page)).toHaveCount(2);
  await page.reload();
  await expect(page.getByRole('textbox', { name: '目標' })).toBeEmpty();
});

test('日本語の変換確定と改行で誤送信せず、1回の発言から進捗も読み取る', async ({ page }) => {
  await page.goto(route);
  const field = page.getByRole('textbox');
  await field.fill('卒業制作');
  await field.dispatchEvent('keydown', { key: 'Enter', isComposing: true });
  await expect(page.getByRole('list')).toHaveCount(0);
  await field.press('Shift+Enter');
  await page.keyboard.insertText('今は設計中');
  await field.press('Enter');
  await expect(roadmap(page)).toHaveText(['卒業制作', '設計']);
  await expect(button(page, 'ここを現在地にして完成')).toBeVisible();
});

for (const width of [320, 390, 768]) {
  test(width + 'pxで工程の追加・移動・削除と現在地の変更ができる', async ({ page }) => {
    await page.setViewportSize({ width, height: 740 });
    await page.goto(route);
    const fits = async () => expect(await page.evaluate(() =>
      Array.from(document.querySelectorAll('html, main, section, header, dialog')).every(el =>
        el.scrollWidth <= el.clientWidth + 1))).toBe(true);
    await expect(button(page, '送信')).toBeVisible();
    await fits();
    await answer(page, 'アプリを作る');
    await answer(page, '設計、開発、テスト');
    await fits();
    await button(page, '開発を編集').click();
    await expect(page.getByRole('textbox', { name: '工程2' })).toBeFocused();
    await page.getByRole('textbox', { name: '工程2' }).fill('実装');
    await button(page, '工程を追加').click();
    const added = page.getByRole('textbox', { name: '工程4' });
    await added.fill('設計');
    await expect(button(page, '変更を反映')).toBeDisabled();
    await added.fill('レビュー');
    await button(page, 'レビューを上へ').click();
    await button(page, 'テストを削除').click();
    await button(page, 'レビューを現在地にする').click();
    await fits();
    await button(page, '変更を反映').click();
    await expect(roadmap(page)).toHaveText(['アプリを作る', '実装', 'レビュー', '設計']);
    await expect(page.getByRole('listitem').filter({ hasText: '現在地' })).toContainText('レビュー');
    await fits();
    await button(page, '一つ戻す').click();
    await expect(roadmap(page)).toHaveText(['アプリを作る', 'テスト', '開発', '設計']);
    await expect(page.getByRole('textbox')).toBeFocused();
  });
}

test('未着手なら候補を出し、入力途中の下書きに追記する', async ({ page }) => {
  await page.goto(route);
  const field = page.getByRole('textbox');
  await field.fill('アプリを公開したい');
  await expect(button(page, '卒業制作')).toBeDisabled();
  await field.press('Enter');
  await answer(page, '今はまだ何もしていない');
  await expect(roadmap(page)).toHaveText(['アプリを公開したい']);
  await field.fill('設計');
  await button(page, 'テスト').click();
  await expect(field).toHaveValue('設計、テスト');
  await expect(button(page, 'ここから始める')).toBeDisabled();
  await field.press('Enter');
  await expect(roadmap(page)).toHaveText(['アプリを公開したい', 'テスト', '設計']);
});

test('長い道のりでもゴールと現在地の両方が見える', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 780 });
  await page.goto(route);
  await answer(page, '卒業制作');
  await answer(page, 'テーマ決め、調査、要件定義、設計、開発、テスト、発表準備、提出');
  await button(page, 'ここから始める').click();
  await expect(roadmap(page).first()).toBeInViewport({ ratio: 1 });
  await expect(roadmap(page).last()).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole('listitem').filter({ hasText: '現在地' })).toContainText('テーマ決め');
});
