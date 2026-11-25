import { expect, test, type Locator, type Page } from '@playwright/test';
import { createInitialWorkspace } from '../src/model';

const WORKSPACE_KEY = 'plana.workspace.v1';
const INTERACTION_KEY = 'plana.interaction.v1';
const tree = (page: Page) => page.getByRole('tree', { name: '目標と作業', exact: true });
const treePane = (page: Page) => page.locator('#mvp-sidebar');
const memoPane = (page: Page) => page.getByRole('complementary', { name: '選択中のノード', exact: true });
const memo = (page: Page) => page.getByRole('textbox', { name: 'メモ', exact: true });
const graph = (page: Page) => page.getByLabel('ノードを動かすグラフ', { exact: true });
const positions = {
  graduation: { x: 0, y: -170 },
  wbs: { x: -80, y: 0 },
  'screen-flow': { x: 230, y: -60 },
  'wbs-assignees': { x: -280, y: 170 },
  'wbs-tests': { x: -120, y: 210 },
  'wbs-documents': { x: 40, y: 170 },
  'wbs-dates': { x: 180, y: 110 },
};

async function seed(page: Page) {
  await page.addInitScript(({ workspaceKey, interactionKey, workspace, coordinates }) => {
    if (!localStorage.getItem(workspaceKey)) localStorage.setItem(workspaceKey, JSON.stringify(workspace));
    if (!localStorage.getItem(interactionKey)) localStorage.setItem(interactionKey, JSON.stringify({ version: 1, positions: coordinates, hours: { wbs: 9 } }));
  }, { workspaceKey: WORKSPACE_KEY, interactionKey: INTERACTION_KEY, workspace: createInitialWorkspace(), coordinates: positions });
}

async function paneWidth(pane: Locator) {
  return (await pane.boundingBox())!.width;
}

async function dragSeparator(page: Page, separator: Locator, dx: number) {
  const bounds = (await separator.boundingBox())!;
  const start = { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 };
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(start.x + dx, start.y, { steps: 10 });
  await page.mouse.up();
}

test('ツリーとメモを独立して開閉し、再表示後もメモ・子タスク・予定を保つ', async ({ page }) => {
  await seed(page);
  await page.goto('/interaction');
  await expect(tree(page)).toBeHidden();
  await expect(memo(page)).toBeVisible();
  expect(await paneWidth(memoPane(page))).toBeGreaterThanOrEqual(430);
  expect(await paneWidth(graph(page))).toBeGreaterThan(940);
  await page.setViewportSize({ width: 1080, height: 800 });
  await expect.poll(() => paneWidth(memoPane(page))).toBeCloseTo(360, 0);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.getByRole('button', { name: '目標と作業を開く', exact: true }).click();
  await expect(tree(page)).toBeVisible();
  await memo(page).fill('次は担当者の色を確認する');
  const childInput = page.getByRole('textbox', { name: '子タスク名', exact: true });
  await childInput.fill('色の凡例を確認する');
  await childInput.press('Enter');
  await expect(tree(page).getByRole('treeitem', { name: '色の凡例を確認する', exact: true })).toBeVisible();
  const workspace = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)!), WORKSPACE_KEY);
  const initialGraphWidth = await paneWidth(graph(page));

  await page.getByRole('button', { name: '目標と作業を閉じる', exact: true }).click();
  await expect(tree(page)).toBeHidden();
  await expect(memo(page)).toBeVisible();
  await expect.poll(() => paneWidth(graph(page))).toBeGreaterThan(initialGraphWidth);
  const withoutTreeWidth = await paneWidth(graph(page));
  await page.getByRole('button', { name: 'メモを閉じる', exact: true }).click();
  await expect(memo(page)).toBeHidden();
  await expect(tree(page)).toBeHidden();
  await expect.poll(() => paneWidth(graph(page))).toBeGreaterThan(withoutTreeWidth);
  await page.reload();
  await expect(graph(page)).toBeVisible();
  await expect(tree(page)).toBeHidden();
  await expect(memo(page)).toBeHidden();

  await page.getByRole('button', { name: '目標と作業を開く', exact: true }).click();
  await expect(tree(page)).toBeVisible();
  await expect(memo(page)).toBeHidden();
  // Explicitly adding from the tree opens the memo's editor, unlike selection.
  await page.getByRole('button', { name: 'WBSの修正を分ける', exact: true }).click();
  await expect(page.getByRole('textbox', { name: '新しい作業名', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'キャンセル', exact: true }).click();
  await expect(memo(page)).toHaveValue('次は担当者の色を確認する');
  await expect(page.getByRole('checkbox', { name: '色の凡例を確認するを完了', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'メモを閉じる', exact: true }).click();
  await page.reload();
  await expect(tree(page)).toBeVisible();
  await expect(memo(page)).toBeHidden();
  await page.getByRole('button', { name: 'メモを開く', exact: true }).click();
  await expect(memo(page)).toHaveValue('次は担当者の色を確認する');
  expect(await page.evaluate((key) => JSON.parse(localStorage.getItem(key)!), WORKSPACE_KEY)).toEqual(workspace);
  expect((await page.evaluate((key) => JSON.parse(localStorage.getItem(key)!), INTERACTION_KEY)).hours).toEqual({ wbs: 9 });
});

test('両ペインをポインターとキーボードで伸縮し、幅を復元しながらグラフを操作できる', async ({ page }) => {
  await seed(page);
  // Layouts saved before the two-pane default keep their expanded tree and widths.
  await page.addInitScript(() => {
    if (!localStorage.getItem('plana.panes.v1')) localStorage.setItem('plana.panes.v1', JSON.stringify({
      treeOpen: true, memoOpen: true, treeWidth: 265, memoWidth: 375, lastResized: 'tree',
    }));
  });
  await page.goto('/interaction');
  await expect(memo(page)).toBeVisible();
  const treeResize = page.getByRole('separator', { name: 'ツリーの幅', exact: true });
  const memoResize = page.getByRole('separator', { name: 'メモの幅', exact: true });
  await expect(treeResize).toHaveAttribute('aria-orientation', 'vertical');
  await expect(memoResize).toHaveAttribute('aria-orientation', 'vertical');
  const originalTreeWidth = await paneWidth(treePane(page));
  const originalMemoWidth = await paneWidth(memoPane(page));
  expect(originalTreeWidth).toBe(265);
  expect(originalMemoWidth).toBe(375);
  await dragSeparator(page, treeResize, 45);
  await expect.poll(() => paneWidth(treePane(page))).toBeGreaterThan(originalTreeWidth + 20);
  await dragSeparator(page, memoResize, -55);
  await expect.poll(() => paneWidth(memoPane(page))).toBeGreaterThan(originalMemoWidth + 25);
  const pointerTreeWidth = await paneWidth(treePane(page));
  await treeResize.focus();
  await treeResize.press('ArrowRight');
  await expect.poll(() => paneWidth(treePane(page))).not.toBe(pointerTreeWidth);
  const pointerMemoWidth = await paneWidth(memoPane(page));
  await memoResize.focus();
  await memoResize.press('ArrowLeft');
  await expect.poll(() => paneWidth(memoPane(page))).not.toBe(pointerMemoWidth);
  const resizedTreeWidth = await paneWidth(treePane(page));
  const resizedMemoWidth = await paneWidth(memoPane(page));

  const viewport = page.locator('.interaction-viewport');
  const beforePan = await viewport.getAttribute('transform');
  const bounds = (await graph(page).boundingBox())!;
  expect(bounds.width).toBeGreaterThan(200);
  await page.mouse.move(bounds.x + bounds.width - 18, bounds.y + bounds.height - 75);
  await page.mouse.down();
  await page.mouse.move(bounds.x + bounds.width - 53, bounds.y + bounds.height - 95, { steps: 6 });
  await page.mouse.up();
  await expect(viewport).not.toHaveAttribute('transform', beforePan!);
  const beforeZoom = await viewport.getAttribute('transform');
  await page.getByRole('button', { name: '拡大', exact: true }).click();
  await expect(viewport).not.toHaveAttribute('transform', beforeZoom!);
  expect((await page.evaluate((key) => JSON.parse(localStorage.getItem(key)!), INTERACTION_KEY)).positions).toEqual(positions);
  await page.reload();
  await expect(treeResize).toBeVisible();
  expect(await paneWidth(treePane(page))).toBeCloseTo(resizedTreeWidth, 0);
  expect(await paneWidth(memoPane(page))).toBeCloseTo(resizedMemoWidth, 0);
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

  await page.getByRole('button', { name: '目標と作業を閉じる', exact: true }).click();
  await page.getByRole('button', { name: 'メモを広げる', exact: true }).click();
  await expect(graph(page)).toBeHidden();
  await expect(tree(page)).toBeHidden();
  await expect(memo(page)).toBeVisible();
  await page.getByRole('button', { name: '元の表示に戻す', exact: true }).click();
  await expect(graph(page)).toBeVisible();
  await expect(tree(page)).toBeHidden();
  expect(await paneWidth(memoPane(page))).toBeCloseTo(resizedMemoWidth, 0);
  await page.getByRole('button', { name: '目標と作業を開く', exact: true }).click();
  expect(await paneWidth(treePane(page))).toBeCloseTo(resizedTreeWidth, 0);
});

test('メモを閉じた状態でも予定を一時表示でき、グラフと保存済みの幅を保つ', async ({ page }) => {
  const savedLayout = { treeOpen: true, memoOpen: false, treeWidth: 400, memoWidth: 700, lastResized: 'memo' };
  await page.setViewportSize({ width: 1150, height: 800 });
  await page.addInitScript((settings) => localStorage.setItem('plana.panes.v1', JSON.stringify(settings)), savedLayout);
  await page.goto('/interaction');
  await expect(memo(page)).toBeHidden();
  const initial = await paneWidth(graph(page));
  const timer = page.getByRole('button', { name: '今日の時間', exact: true });
  await timer.click();
  await expect(page.getByRole('region', { name: '今日の時間', exact: true })).toBeVisible();
  await expect(memo(page)).toBeHidden();
  const withTimeline = await paneWidth(graph(page));
  expect(withTimeline).toBeGreaterThanOrEqual(260);
  expect(withTimeline).toBeLessThan(initial);
  await page.getByRole('button', { name: '今日の時間を閉じる', exact: true }).click();
  await expect(memo(page)).toBeHidden();
  expect(await paneWidth(graph(page))).toBeCloseTo(initial, 0);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('plana.panes.v1')!))).toEqual(savedLayout);
});

test('狭い画面ではツリーをドロワーで選び、閉じたメモを選択操作で勝手に開かない', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await seed(page);
  await page.goto('/interaction');
  await memo(page).fill('狭い画面でも続きから再開する');
  await expect(tree(page)).toBeHidden();
  await expect(page.getByRole('separator', { name: 'ツリーの幅', exact: true })).toBeHidden();
  await expect(page.getByRole('separator', { name: 'メモの幅', exact: true })).toBeHidden();
  const initialHeight = (await graph(page).boundingBox())!.height;
  await page.getByRole('button', { name: 'メモを閉じる', exact: true }).click();
  await expect(memo(page)).toBeHidden();
  await expect.poll(async () => (await graph(page).boundingBox())!.height).toBeGreaterThan(initialHeight);
  await page.reload();
  await expect(graph(page)).toBeVisible();
  await expect(memo(page)).toBeHidden();
  await page.getByRole('button', { name: '目標と作業を開く', exact: true }).click();
  await expect(tree(page)).toBeVisible();
  await tree(page).getByRole('treeitem', { name: '画面遷移図の修正', exact: true }).getByText('画面遷移図の修正', { exact: true }).click();
  await expect(tree(page)).toBeHidden();
  await expect(memo(page)).toBeHidden();
  await expect(page.getByRole('button', { name: '画面遷移図の修正を動かす', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'メモを開く', exact: true }).click();
  await expect(memo(page)).toHaveValue('先生のレビューに向けて、画面のつながりを見直す。');
  await page.getByRole('button', { name: '目標と作業を開く', exact: true }).click();
  await tree(page).getByRole('treeitem', { name: 'WBSの修正', exact: true }).getByText('WBSの修正', { exact: true }).click();
  await expect(memo(page)).toHaveValue('狭い画面でも続きから再開する');
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
