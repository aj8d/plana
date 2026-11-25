import { expect, test, type Page } from '@playwright/test';
import { addChild, createInitialWorkspace, findTask, type Workspace } from '../src/model';

const WORKSPACE_KEY = 'plana.workspace.v1';
const INTERACTION_KEY = 'plana.interaction.v1';
const tree = (page: Page) => page.getByRole('tree', { name: '目標と作業', exact: true });
const item = (page: Page, title: string) => tree(page).getByRole('treeitem', { name: title, exact: true });
const selectTreeItem = async (page: Page, title: string) => item(page, title).getByText(title, { exact: true }).click();
const graphNode = (page: Page, title: string) => page.getByRole('button', { name: `${title}を動かす`, exact: true });

async function openWorkspaceWithTree(page: Page) {
  await page.goto('/interaction');
  await page.getByRole('button', { name: '目標と作業を開く', exact: true }).click();
  await expect(tree(page)).toBeVisible();
}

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
  await expect(graphNode(page, title)).toHaveAttribute('aria-pressed', 'true');
  return (await graphNode(page, title).getAttribute('data-node-id'))!;
}

async function openToday(page: Page) {
  const region = page.getByRole('region', { name: '今日の時間', exact: true });
  if (!(await region.isVisible())) await page.getByRole('button', { name: '今日の時間', exact: true }).click();
  await expect(region).toBeVisible();
  return region;
}

async function assignHour(page: Page, hour: number) {
  await openToday(page);
  await page.getByRole('button', { name: `${String(hour).padStart(2, '0')}:00に割り当てる`, exact: true }).click();
}

test('目標を分けて名前を整え、明示的に今日の時刻を選び、再表示できる', async ({ page }, testInfo) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await openWorkspaceWithTree(page);
  const todayToggle = page.getByRole('button', { name: '今日の時間', exact: true });
  const today = page.getByRole('region', { name: '今日の時間', exact: true });
  await expect(today).toBeHidden();
  await todayToggle.click();
  await expect(today).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(today).toBeHidden();
  await todayToggle.click();
  await expect(page.getByRole('textbox', { name: 'メモ', exact: true })).toBeHidden();
  await selectTreeItem(page, 'WBSの修正');
  await expect(today).toBeVisible();
  await today.getByRole('button', { name: '今日の時間を閉じる', exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'メモ', exact: true })).toBeVisible();
  const childId = await addUnder(page, 'WBSの修正', 'テストの期待結果を書く');
  const title = page.getByRole('textbox', { name: '作業名', exact: true });
  await expect(title).toHaveValue('テストの期待結果を書く');
  await title.fill('保存後の表示を確認する');
  await title.press('Enter');
  await expect(item(page, '保存後の表示を確認する')).toHaveAttribute('aria-selected', 'true');
  await expect(graphNode(page, '保存後の表示を確認する')).toHaveAttribute('aria-pressed', 'true');
  await assignHour(page, 18);
  const assignedRow = today.locator('[data-schedule-hour="18"]');
  await expect(assignedRow).toContainText('保存後の表示を確認する');
  await page.reload();
  await expect(item(page, '保存後の表示を確認する')).toBeVisible();
  await expect(graphNode(page, '保存後の表示を確認する')).toBeVisible();
  await expect(today).toBeHidden();
  await openToday(page);
  await expect(assignedRow).toContainText('保存後の表示を確認する');
  const saved = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)!), WORKSPACE_KEY);
  expect(saved.root.children.find((child: { id: string }) => child.id === 'wbs').children.some((child: { id: string; title: string }) => child.id === childId && child.title === '保存後の表示を確認する')).toBe(true);
  await page.screenshot({ path: testInfo.outputPath('plana-mvp.png'), fullPage: true });
  expect(errors).toEqual([]);
});

test('ツリーの選択がグラフへ連動し、グラフから選ぶと閉じた枝も開いて現在地が分かる', async ({ page }) => {
  await openWorkspaceWithTree(page);
  await selectTreeItem(page, '画面遷移図の修正');
  await expect(item(page, '画面遷移図の修正')).toHaveAttribute('aria-selected', 'true');
  await expect(graphNode(page, '画面遷移図の修正')).toHaveAttribute('aria-pressed', 'true');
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
  await expect(graphNode(page, 'テスト内容を具体化する')).toHaveAttribute('aria-pressed', 'true');
  await expect(item(page, 'WBSの修正')).toHaveAttribute('aria-expanded', 'true');
});

test('メモのタイトルは直接編集でき、日本語変換・空欄・作業切り替えで既存の名前を失わない', async ({ page }) => {
  await openWorkspaceWithTree(page);
  const title = page.getByRole('textbox', { name: '作業名', exact: true });
  const memo = page.getByRole('textbox', { name: 'メモ', exact: true });
  await expect(title).toHaveValue('WBSの修正');
  const cdp = await page.context().newCDPSession(page);
  await title.fill('');
  const composed = '修正範囲の確認';
  await cdp.send('Input.imeSetComposition', { text: composed, selectionStart: composed.length, selectionEnd: composed.length });
  await title.press('Enter');
  await expect(title).toBeFocused();
  await expect(title).toHaveValue(composed);
  await expect(item(page, 'WBSの修正')).toHaveAttribute('aria-selected', 'true');
  await cdp.send('Input.insertText', { text: composed });
  await title.press('Enter');
  await expect(memo).toBeFocused();
  await expect(graphNode(page, '修正範囲の確認')).toHaveAttribute('aria-pressed', 'true');
  await title.fill('   ');
  await memo.click();
  await expect(title).toHaveValue('修正範囲の確認');
  await title.fill('WBSの最終確認');
  await selectTreeItem(page, '画面遷移図の修正');
  await expect(title).toHaveValue('画面遷移図の修正');
  await expect(item(page, 'WBSの最終確認')).toBeVisible();
  await title.fill('画面のつながりを見直す');
  await page.reload();
  await expect(graphNode(page, 'WBSの最終確認')).toBeVisible();
  await selectTreeItem(page, '画面のつながりを見直す');
  await expect(title).toHaveValue('画面のつながりを見直す');
});

test('深い階層の枝をキーボードで開き、親子の作業をたどれる', async ({ page }) => {
  const workspace = createInitialWorkspace();
  workspace.root = addChild(workspace.root, 'wbs-tests', 'APIレビュー', 'api-review');
  workspace.root = addChild(workspace.root, 'api-review', '戻り先を確認する', 'return-target');
  await seed(page, workspace);
  await openWorkspaceWithTree(page);
  await expect(page.getByRole('searchbox')).toHaveCount(0);
  const parent = item(page, 'テスト内容を具体化する');
  await parent.focus();
  await parent.press('ArrowLeft');
  await expect(parent).toHaveAttribute('aria-expanded', 'false');
  await expect(item(page, 'APIレビュー')).toHaveCount(0);
  await parent.press('ArrowRight');
  await expect(parent).toHaveAttribute('aria-expanded', 'true');
  await parent.press('ArrowRight');
  await expect(item(page, 'APIレビュー')).toBeFocused();
  await expect(graphNode(page, 'APIレビュー')).toHaveAttribute('aria-pressed', 'true');
  await item(page, 'APIレビュー').press('ArrowRight');
  await expect(item(page, '戻り先を確認する')).toHaveAttribute('aria-selected', 'true');
  await expect(graphNode(page, '戻り先を確認する')).toHaveAttribute('aria-pressed', 'true');
  await item(page, '戻り先を確認する').press('ArrowLeft');
  await expect(item(page, 'APIレビュー')).toHaveAttribute('aria-selected', 'true');
  await expect(item(page, 'APIレビュー')).toBeFocused();
  await page.keyboard.press('Tab');
  const add = page.getByRole('button', { name: 'APIレビューを分ける', exact: true });
  await expect(add).toBeFocused();
  await add.press('Enter');
  await expect(page.getByRole('textbox', { name: '新しい作業名', exact: true })).toBeFocused();
});

test('枝の削除を確認でき、子と予定を片付けながら無関係な作業は保持する', async ({ page }) => {
  await seed(page, createInitialWorkspace(), { 'wbs-tests': { x: 100, y: 60 }, 'screen-flow': { x: 200, y: 70 } }, { 'wbs-tests': 6, 'screen-flow': 9 });
  await openWorkspaceWithTree(page);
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
  await expect(await openToday(page)).toContainText('画面遷移図の修正');
});

test('狭い画面でもツリーで見つけてグラフへ戻れ、ページがはみ出さない', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openWorkspaceWithTree(page);
  await selectTreeItem(page, 'テスト内容を具体化する');
  const close = page.getByRole('button', { name: '目標と作業を閉じる', exact: true });
  if (await close.isVisible()) await close.click();
  await expect(page.getByLabel('ノードを動かすグラフ', { exact: true })).toBeVisible();
  await expect(graphNode(page, 'テスト内容を具体化する')).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath('plana-mvp-mobile.png'), fullPage: true });
});

test('作業が増えてもツリーの末尾を選ぶとグラフで読める大きさに表示する', async ({ page }) => {
  const workspace = createInitialWorkspace();
  workspace.root.children = [];
  for (let branch = 0; branch < 6; branch++) {
    const id = `branch-${branch}`;
    workspace.root = addChild(workspace.root, workspace.root.id, `制作の段階 ${branch + 1}`, id);
    for (let leaf = 0; leaf < 6; leaf++) workspace.root = addChild(workspace.root, id, `確認する作業 ${branch + 1}-${leaf + 1}`, `${id}-${leaf}`);
  }
  await seed(page, workspace);
  await openWorkspaceWithTree(page);
  await page.getByRole('button', { name: '全体を見る', exact: true }).click();
  await expect(page.locator('[data-node-id]')).toHaveCount(43);
  const root = item(page, workspace.root.title);
  await root.focus();
  await root.press('End');
  await expect(item(page, '確認する作業 6-6')).toBeFocused();
  const node = graphNode(page, '確認する作業 6-6');
  await expect(node).toHaveAttribute('aria-pressed', 'true');
  const label = await node.locator('.interaction-node-label').evaluate((element) => ({
    opacity: getComputedStyle(element).opacity,
    pixels: parseFloat(getComputedStyle(element).fontSize) * (element as SVGGraphicsElement).getScreenCTM()!.a,
  }));
  expect(label.opacity).toBe('1');
  expect(label.pixels).toBeGreaterThanOrEqual(10);
});


test('既存のメモと親子関係を保ち、自由文はタスク化せず作業ごとに保存する', async ({ page }) => {
  const workspace = createInitialWorkspace();
  workspace.root = addChild(workspace.root, 'wbs-tests', '既存の確認手順', 'existing-step');
  const parent = findTask(workspace.root, 'wbs')!;
  parent.note = '既存メモ\n- この行もメモのまま\n資料へのリンク：https://example.com';
  findTask(workspace.root, 'existing-step')!.note = '子孫に書いた記録';
  await seed(page, workspace, { wbs: { x: 310, y: -120 } }, { wbs: 11 });
  await openWorkspaceWithTree(page);
  const memo = page.getByRole('textbox', { name: 'メモ', exact: true });
  await expect(memo).toHaveValue(parent.note);
  const count = await page.locator('svg [data-node-id]').count();
  await memo.fill(`${parent.note}\n今日：テストの期待値を考える`);
  await expect(page.locator('svg [data-node-id]')).toHaveCount(count);
  await selectTreeItem(page, '画面遷移図の修正');
  await expect(memo).toHaveValue('先生のレビューに向けて、画面のつながりを見直す。');
  await memo.fill('画面のメモだけを更新');
  await selectTreeItem(page, 'WBSの修正');
  await expect(memo).toHaveValue(`${parent.note}\n今日：テストの期待値を考える`);
  await page.reload();
  await expect(memo).toHaveValue(`${parent.note}\n今日：テストの期待値を考える`);
  const saved: Workspace = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)!), WORKSPACE_KEY);
  expect(findTask(saved.root, 'existing-step')!.note).toBe('子孫に書いた記録');
  expect(findTask(saved.root, 'wbs-tests')!.children[0]!.id).toBe('existing-step');
  expect(findTask(saved.root, 'screen-flow')!.note).toBe('画面のメモだけを更新');
  expect((await page.evaluate((key) => JSON.parse(localStorage.getItem(key)!), INTERACTION_KEY)).hours.wbs).toBe(11);
});

test('メモパネルから子タスクを続けて追加でき、ツリー・グラフ・完了状態へ反映する', async ({ page }) => {
  await openWorkspaceWithTree(page);
  const panel = page.getByRole('complementary', { name: '選択中のノード', exact: true });
  const input = page.getByRole('textbox', { name: '子タスク名', exact: true });
  await expect(input).toBeVisible();
  await expect(page.getByRole('checkbox', { name: '担当者ごとに色を付けるを完了', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: '子タスクを追加', exact: true })).toBeDisabled();
  await input.fill('参考を3つ開く');
  await input.press('Enter');
  await expect(item(page, '参考を3つ開く')).toBeVisible();
  await expect(graphNode(page, '参考を3つ開く')).toBeVisible();
  await expect(item(page, 'WBSの修正')).toHaveAttribute('aria-selected', 'true');
  await expect(input).toHaveValue('');
  await expect(input).toBeFocused();
  await input.fill('構成をメモする');
  await page.getByRole('button', { name: '子タスクを追加', exact: true }).click();
  await expect(graphNode(page, '構成をメモする')).toBeVisible();
  const done = page.getByRole('checkbox', { name: '参考を3つ開くを完了', exact: true });
  await done.check();
  const saved: Workspace = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)!), WORKSPACE_KEY);
  const parent = findTask(saved.root, 'wbs')!;
  expect(parent.completed).toBe(false);
  expect(parent.children.find((task) => task.title === '参考を3つ開く')!.completed).toBe(true);
  expect(parent.children.find((task) => task.title === '構成をメモする')!.completed).toBe(false);
  await expect(done).toBeChecked();
  await panel.getByRole('button', { name: '参考を3つ開く', exact: true }).click();
  await expect(item(page, '参考を3つ開く')).toHaveAttribute('aria-selected', 'true');
  await expect(input).toBeVisible();
  await page.getByRole('textbox', { name: 'メモ', exact: true }).fill('最初の参考は学校の資料');
  await selectTreeItem(page, 'WBSの修正');
  await expect(input).toBeVisible();
  await expect(done).toBeChecked();
  await done.uncheck();
  await page.reload();
  await expect(input).toBeVisible();
  await expect(done).not.toBeChecked();
  await expect(page.getByRole('checkbox', { name: '構成をメモするを完了', exact: true })).not.toBeChecked();
});

test('子タスク入力は日本語の変換確定で追加せず、切り替え先へ未入力の下書きを持ち込まない', async ({ page }) => {
  await openWorkspaceWithTree(page);
  const cdp = await page.context().newCDPSession(page);
  const input = page.getByRole('textbox', { name: '子タスク名', exact: true });
  await expect(input).toBeVisible();
  const originalCount = await page.locator('svg [data-node-id]').count();
  await input.focus();
  await cdp.send('Input.imeSetComposition', { text: '先生への質問', selectionStart: 6, selectionEnd: 6 });
  await input.press('Enter');
  await expect(input).toHaveValue('先生への質問');
  await expect(page.locator('svg [data-node-id]')).toHaveCount(originalCount);
  await cdp.send('Input.insertText', { text: '先生への質問' });
  await input.press('Enter');
  await expect(item(page, '先生への質問')).toBeVisible();
  await expect(page.locator('svg [data-node-id]')).toHaveCount(originalCount + 1);
  await input.fill('未確定の下書き');
  await selectTreeItem(page, '画面遷移図の修正');
  await expect(input).toBeVisible();
  await expect(input).toHaveValue('');
  await expect(page.getByRole('button', { name: '子タスクを追加', exact: true })).toBeDisabled();
});

test('メモの保存失敗は座標保存で隠さず、作業データを書き直せた時だけ警告を消す', async ({ page }) => {
  await page.goto('/interaction');
  const memo = page.getByRole('textbox', { name: 'メモ', exact: true });
  await memo.fill('保存済みのメモ');
  await page.evaluate((workspaceKey) => {
    const write = Storage.prototype.setItem;
    (window as unknown as { restorePlanaWrites: () => void }).restorePlanaWrites = () => { Storage.prototype.setItem = write; };
    Storage.prototype.setItem = function (key: string, value: string) {
      if (key === workspaceKey) throw new DOMException('No space for workspace data', 'QuotaExceededError');
      write.call(this, key, value);
    };
  }, WORKSPACE_KEY);
  await page.getByRole('button', { name: 'メモを広げる' }).click();
  await memo.fill('まだ保存できていない変更');
  const warning = page.getByRole('alert');
  await expect(warning).toBeVisible();
  await expect(warning).toContainText('このブラウザに保存できません');
  await page.getByRole('button', { name: '元の表示に戻す' }).click();
  // A graph click also writes layout data; that success must not hide a note failure.
  const point = await graphNode(page, '画面遷移図の修正').evaluate((element) => {
    const screen = new DOMPoint(0, 0).matrixTransform((element as SVGGraphicsElement).getScreenCTM()!);
    return { x: screen.x, y: screen.y };
  });
  await page.mouse.click(point.x, point.y);
  await expect(graphNode(page, '画面遷移図の修正')).toHaveAttribute('aria-pressed', 'true');
  await expect(warning).toContainText('このブラウザに保存できません');
  const old: Workspace = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)!), WORKSPACE_KEY);
  expect(findTask(old.root, 'wbs')!.note).toBe('保存済みのメモ');
  await page.evaluate(() => (window as unknown as { restorePlanaWrites: () => void }).restorePlanaWrites());
  await memo.fill('保存を再開する');
  await expect(warning).toHaveCount(0);
  const saved: Workspace = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)!), WORKSPACE_KEY);
  expect(findTask(saved.root, 'wbs')!.note).toBe('まだ保存できていない変更');
  expect(findTask(saved.root, 'screen-flow')!.note).toBe('保存を再開する');
});
