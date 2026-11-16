import { expect, test, type Page } from '@playwright/test';
import { addChild, createInitialWorkspace, type Workspace } from '../src/model';

const WORKSPACE_KEY = 'plana.workspace.v1';
const INTERACTION_KEY = 'plana.interaction.v1';
const tree = (page: Page) => page.getByRole('tree', { name: '目標と作業', exact: true });
const item = (page: Page, title: string) => tree(page).getByRole('treeitem', { name: title, exact: true });
const selectTreeItem = async (page: Page, title: string) => item(page, title).getByText(title, { exact: true }).click();
const graphNode = (page: Page, title: string) => page.getByRole('button', { name: `${title}を動かす`, exact: true });

async function seed(page: Page, workspace: Workspace, positions: Record<string, { x: number; y: number }> = {}, hours: Record<string, number> = {}) {
  await page.addInitScript(({ workspaceKey, interactionKey, data, pinned, assigned }) => {
    if (!localStorage.getItem(workspaceKey)) localStorage.setItem(workspaceKey, JSON.stringify(data));
    if (!localStorage.getItem(interactionKey)) localStorage.setItem(interactionKey, JSON.stringify({ version: 1, positions: pinned, hours: assigned }));
  }, { workspaceKey: WORKSPACE_KEY, interactionKey: INTERACTION_KEY, data: workspace, pinned: positions, assigned: hours });
}

async function addUnder(page: Page, parent: string, title: string) {
  await item(page, parent).hover();
  await page.getByRole('button', { name: `${parent}を分ける`, exact: true }).click();
  await page.getByRole('textbox', { name: '新しい作業名', exact: true }).fill(title);
  await page.getByRole('button', { name: '追加する', exact: true }).click();
  await expect(item(page, title)).toHaveAttribute('aria-selected', 'true');
  await expect(graphNode(page, title)).toHaveClass(/selected/);
  return (await graphNode(page, title).getAttribute('data-node-id'))!;
}

async function dropAtHour(page: Page, title: string, hour: number) {
  const center = await graphNode(page, title).evaluate((element) => {
    const point = new DOMPoint(0, 0).matrixTransform((element as SVGGraphicsElement).getScreenCTM()!);
    return { x: point.x, y: point.y };
  });
  await page.mouse.move(center.x, center.y);
  await page.mouse.down();
  const bounds = (await page.getByLabel('ノードを動かすグラフ', { exact: true }).boundingBox())!;
  await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height - 25, { steps: 15 });
  await expect(page.getByRole('group', { name: '時刻を割り当てる時計', exact: true })).toBeVisible();
  const dial = (await page.locator('.drop-clock').boundingBox())!;
  const angle = hour / 24 * Math.PI * 2 - Math.PI / 2;
  await page.mouse.move(dial.x + dial.width / 2 + Math.cos(angle) * dial.width * .36, dial.y + dial.height / 2 + Math.sin(angle) * dial.height * .36, { steps: 7 });
  await page.mouse.up();
}

test('目標を分けて名前を整え、グラフから今日の時刻へ落とし、再表示できる', async ({ page }, testInfo) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/');
  await expect(tree(page)).toBeVisible();
  const childId = await addUnder(page, 'WBSの修正', 'テストの期待結果を書く');
  await page.getByRole('button', { name: '名前を変える', exact: true }).click();
  await page.getByRole('textbox', { name: '作業名', exact: true }).fill('保存後の表示を確認する');
  await page.getByRole('button', { name: '変更する', exact: true }).click();
  await expect(item(page, '保存後の表示を確認する')).toHaveAttribute('aria-selected', 'true');
  await expect(graphNode(page, '保存後の表示を確認する')).toHaveClass(/selected/);
  await dropAtHour(page, '保存後の表示を確認する', 18);
  const today = page.getByRole('region', { name: '今日の時間', exact: true });
  await expect(today).toContainText('保存後の表示を確認する');
  await expect(today).toContainText('18:00');
  await page.reload();
  await expect(item(page, '保存後の表示を確認する')).toBeVisible();
  await expect(graphNode(page, '保存後の表示を確認する')).toBeVisible();
  await expect(today).toContainText('18:00');
  const saved = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)!), WORKSPACE_KEY);
  expect(saved.root.children.find((child: { id: string }) => child.id === 'wbs').children.some((child: { id: string; title: string }) => child.id === childId && child.title === '保存後の表示を確認する')).toBe(true);
  await page.screenshot({ path: testInfo.outputPath('plana-mvp.png'), fullPage: true });
  expect(errors).toEqual([]);
});

test('ツリーの選択がグラフへ連動し、グラフから選ぶと閉じた枝も開いて現在地が分かる', async ({ page }) => {
  await page.goto('/');
  await selectTreeItem(page, '画面遷移図の修正');
  await expect(item(page, '画面遷移図の修正')).toHaveAttribute('aria-selected', 'true');
  await expect(graphNode(page, '画面遷移図の修正')).toHaveClass(/selected/);
  const graphBounds = (await page.getByLabel('ノードを動かすグラフ', { exact: true }).boundingBox())!;
  const selectedBounds = (await graphNode(page, '画面遷移図の修正').boundingBox())!;
  expect(selectedBounds.x + selectedBounds.width / 2).toBeGreaterThan(graphBounds.x);
  expect(selectedBounds.x + selectedBounds.width / 2).toBeLessThan(graphBounds.x + graphBounds.width);
  await page.getByRole('button', { name: 'WBSの修正を折りたたむ', exact: true }).click();
  await expect(item(page, 'テスト内容を具体化する')).toHaveCount(0);
  await page.getByRole('button', { name: '全体を見る', exact: true }).click();
  const target = await graphNode(page, 'テスト内容を具体化する').evaluate((element) => {
    const point = new DOMPoint(0, 0).matrixTransform((element as SVGGraphicsElement).getScreenCTM()!);
    return { x: point.x, y: point.y };
  });
  await page.mouse.click(target.x, target.y);
  await expect(item(page, 'テスト内容を具体化する')).toHaveAttribute('aria-selected', 'true');
  await expect(graphNode(page, 'テスト内容を具体化する')).toHaveClass(/selected/);
  await expect(item(page, 'WBSの修正')).toHaveAttribute('aria-expanded', 'true');
});

test('深い作業を名前で探し、階層をキーボードでたどれる', async ({ page }) => {
  const workspace = createInitialWorkspace();
  workspace.root = addChild(workspace.root, 'wbs-tests', 'APIレビュー', 'api-review');
  workspace.root = addChild(workspace.root, 'api-review', '戻り先を確認する', 'return-target');
  await seed(page, workspace);
  await page.goto('/');
  await page.getByRole('button', { name: 'WBSの修正を折りたたむ', exact: true }).click();
  await page.getByLabel('作業を探す', { exact: true }).fill('api');
  await expect(item(page, 'APIレビュー')).toBeVisible();
  await expect(item(page, 'WBSの修正')).toBeVisible();
  await expect(item(page, '画面遷移図の修正')).toHaveCount(0);
  await selectTreeItem(page, 'APIレビュー');
  await expect(graphNode(page, 'APIレビュー')).toHaveClass(/selected/);
  await page.getByLabel('作業を探す', { exact: true }).fill('');
  await expect(item(page, 'APIレビュー')).toBeVisible();
  await item(page, 'APIレビュー').focus();
  if (await item(page, 'APIレビュー').getAttribute('aria-expanded') === 'false') await item(page, 'APIレビュー').press('ArrowRight');
  await item(page, 'APIレビュー').press('ArrowRight');
  await expect(item(page, '戻り先を確認する')).toHaveAttribute('aria-selected', 'true');
  await expect(graphNode(page, '戻り先を確認する')).toHaveClass(/selected/);
  await item(page, '戻り先を確認する').press('ArrowLeft');
  await expect(item(page, 'APIレビュー')).toHaveAttribute('aria-selected', 'true');
});

test('枝の削除を確認でき、子と予定を片付けながら無関係な作業は保持する', async ({ page }) => {
  await seed(page, createInitialWorkspace(), { 'wbs-tests': { x: 100, y: 60 }, 'screen-flow': { x: 200, y: 70 } }, { 'wbs-tests': 6, 'screen-flow': 9 });
  await page.goto('/');
  await selectTreeItem(page, 'WBSの修正');
  await page.getByRole('button', { name: '削除する', exact: true }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: 'キャンセル', exact: true }).click();
  await expect(item(page, 'テスト内容を具体化する')).toBeVisible();
  await page.getByRole('button', { name: '削除する', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: '削除する', exact: true }).click();
  await expect(item(page, 'WBSの修正')).toHaveCount(0);
  await expect(page.locator('svg [data-node-id="wbs-tests"]')).toHaveCount(0);
  await expect(item(page, '卒業制作')).toHaveAttribute('aria-selected', 'true');
  const stored = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)!), INTERACTION_KEY);
  expect(stored.positions['wbs-tests']).toBeUndefined();
  expect(stored.hours['wbs-tests']).toBeUndefined();
  expect(stored.positions['screen-flow']).toEqual({ x: 200, y: 70 });
  expect(stored.hours['screen-flow']).toBe(9);
  await expect(page.getByRole('region', { name: '今日の時間', exact: true })).toContainText('画面遷移図の修正');
});

test('狭い画面でもツリーで見つけてグラフへ戻れ、ページがはみ出さない', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByRole('button', { name: '目標と作業を開く', exact: true }).click();
  await expect(tree(page)).toBeVisible();
  await selectTreeItem(page, 'テスト内容を具体化する');
  const close = page.getByRole('button', { name: '目標と作業を閉じる', exact: true });
  if (await close.isVisible()) await close.click();
  await expect(page.getByLabel('ノードを動かすグラフ', { exact: true })).toBeVisible();
  await expect(graphNode(page, 'テスト内容を具体化する')).toHaveClass(/selected/);
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath('plana-mvp-mobile.png'), fullPage: true });
});

test('作業が増えても名前で探し、選んだ作業を読める大きさで表示できる', async ({ page }) => {
  const workspace = createInitialWorkspace();
  workspace.root.children = [];
  for (let branch = 0; branch < 6; branch++) {
    const id = `branch-${branch}`;
    workspace.root = addChild(workspace.root, workspace.root.id, `制作の段階 ${branch + 1}`, id);
    for (let leaf = 0; leaf < 6; leaf++) workspace.root = addChild(workspace.root, id, `確認する作業 ${branch + 1}-${leaf + 1}`, `${id}-${leaf}`);
  }
  await seed(page, workspace);
  await page.goto('/');
  await page.getByRole('button', { name: '全体を見る', exact: true }).click();
  await expect(page.locator('[data-node-id]')).toHaveCount(43);
  await page.getByLabel('作業を探す', { exact: true }).fill('6-6');
  await selectTreeItem(page, '確認する作業 6-6');
  const node = graphNode(page, '確認する作業 6-6');
  await expect(node).toHaveClass(/selected/);
  const label = await node.locator('.interaction-node-label').evaluate((element) => ({
    opacity: getComputedStyle(element).opacity,
    pixels: parseFloat(getComputedStyle(element).fontSize) * (element as SVGGraphicsElement).getScreenCTM()!.a,
  }));
  expect(label.opacity).toBe('1');
  expect(label.pixels).toBeGreaterThanOrEqual(10);
});
