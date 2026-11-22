import { expect, test, type Page } from '@playwright/test';
import { addChild, createInitialWorkspace, STORAGE_KEY as WORKSPACE_KEY } from '../src/model';

const STORAGE_KEY = 'plana.interaction.v1';
const taskNode = (page: Page, id = 'wbs') => page.locator(`svg [data-node-id="${id}"]`);
const clock = (page: Page) => page.getByRole('group', { name: '時刻を割り当てる時計', exact: true });
const notes = (page: Page) => page.getByRole('textbox', { name: 'メモ', exact: true });
const positions = {
  graduation: { x: 0, y: -170 },
  wbs: { x: -80, y: 0 },
  'screen-flow': { x: 230, y: -60 },
  'wbs-assignees': { x: -280, y: 170 },
  'wbs-tests': { x: -120, y: 210 },
  'wbs-documents': { x: 40, y: 170 },
  'wbs-dates': { x: 180, y: 110 },
};

async function openPrototype(page: Page, hours: Record<string, number> = {}, savedPositions: Record<string, { x: number; y: number }> = positions) {
  await page.addInitScript(({ key, assignedHours, coordinates }) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify({ version: 1, positions: coordinates, hours: assignedHours }));
  }, { key: STORAGE_KEY, assignedHours: hours, coordinates: savedPositions });
  await page.goto('/interaction');
  await expect(page.getByLabel('ノードを動かすグラフ', { exact: true })).toBeVisible();
  await expect(taskNode(page)).toBeVisible();
  await expect(notes(page)).toHaveValue('先生のレビューに向けて、作業の内容と進め方を具体的にする。');
}

async function worldPosition(page: Page, id = 'wbs') {
  return taskNode(page, id).evaluate((element) => {
    const matrix = (element as SVGGraphicsElement).transform.baseVal.consolidate()!.matrix;
    return { x: matrix.e, y: matrix.f };
  });
}

// The selected WBS branch has a single edge from the goal to WBS. Read the
// edge and both nodes in the same frame while the simulation is running.
async function expectStraightWbsEdge(page: Page) {
  const edge = page.locator('.interaction-links .on-path');
  await expect.poll(() => edge.evaluate((element) => {
    const link = element as SVGGeometryElement;
    const center = (id: string) => link.ownerSVGElement!.querySelector<SVGGElement>(`[data-node-id="${id}"]`)!.transform.baseVal.consolidate()!.matrix;
    const from = center('graduation'), to = center('wbs');
    const length = link.getTotalLength();
    const start = link.getPointAtLength(0), end = link.getPointAtLength(length);
    return Math.max(
      Math.hypot(start.x - from.e, start.y - from.f),
      Math.hypot(end.x - to.e, end.y - to.f),
      Math.abs(length - Math.hypot(to.e - from.e, to.f - from.f)),
    );
  })).toBeLessThan(0.01);
}

async function screenPosition(page: Page, id = 'wbs') {
  return taskNode(page, id).evaluate((element) => {
    const point = new DOMPoint(0, 0).matrixTransform((element as SVGGraphicsElement).getScreenCTM()!);
    return { x: point.x, y: point.y };
  });
}

async function savedState(page: Page) {
  return page.evaluate((key) => JSON.parse(localStorage.getItem(key) || '{}'), STORAGE_KEY);
}

async function startDrag(page: Page, id = 'wbs') {
  const point = await screenPosition(page, id);
  await page.mouse.move(point.x, point.y);
  await page.mouse.down();
  return point;
}

async function openFocusTree(page: Page) {
  await page.clock.install();
  await openPrototype(page);
  await page.getByRole('button', { name: '目標と作業を開く', exact: true }).click();
  await page.getByRole('button', { name: '拡大', exact: true }).click({ clickCount: 2 });
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 100));
}

function selectInTree(page: Page, title: string) {
  return page.getByRole('treeitem', { name: title, exact: true }).locator(':scope > .goal-tree-row').dispatchEvent('click');
}

function cameraAt(page: Page, id: string) {
  return taskNode(page, id).evaluate(element => {
    const node = element as SVGGElement;
    const matrix = node.getScreenCTM()!;
    const area = node.ownerSVGElement!.getBoundingClientRect();
    return {
      x: matrix.e, y: matrix.f, zoom: matrix.a,
      distance: Math.hypot(matrix.e - (area.left + area.width / 2), matrix.f - (area.top + area.height * .46)),
    };
  });
}

test('ツリーの選択は今の倍率から滑らかに移動し、途中で別の作業を選び直せる', async ({ page }) => {
  await openFocusTree(page);
  const saved = await savedState(page);
  const before = await cameraAt(page, 'screen-flow');
  expect(before.zoom).toBeGreaterThan(1.2);
  await selectInTree(page, '画面遷移図の修正');
  expect(await cameraAt(page, 'screen-flow')).toEqual(before);
  await page.clock.runFor(128);
  const mid = await cameraAt(page, 'screen-flow');
  expect(mid.distance).toBeGreaterThan(1);
  expect(mid.distance).toBeLessThan(before.distance - 1);
  const nextStart = await cameraAt(page, 'wbs-assignees');
  await selectInTree(page, '担当者ごとに色を付ける');
  expect(await cameraAt(page, 'wbs-assignees')).toEqual(nextStart);
  await page.clock.runFor(1000);
  const end = await cameraAt(page, 'wbs-assignees');
  expect(end.distance).toBeLessThan(1);
  expect(end.zoom).toBe(before.zoom);
  expect(await savedState(page)).toEqual(saved);
});

test('移動中にズームや余白のドラッグをしても選択中のノードへ引き戻されない', async ({ page }) => {
  await openFocusTree(page);
  await selectInTree(page, '画面遷移図の修正');
  await page.clock.runFor(112);
  const mid = await cameraAt(page, 'screen-flow');
  await page.locator('.interaction-svg').dispatchEvent('wheel', { deltaY: 150, clientX: mid.x, clientY: mid.y });
  const manual = await cameraAt(page, 'screen-flow');
  expect(manual.zoom).toBeLessThan(mid.zoom);
  expect(manual.distance).toBeGreaterThan(1);
  await page.clock.runFor(1000);
  expect(await cameraAt(page, 'screen-flow')).toEqual(manual);

  await selectInTree(page, '担当者ごとに色を付ける');
  await page.clock.runFor(96);
  const area = (await page.locator('.interaction-svg').boundingBox())!;
  const beforePan = await cameraAt(page, 'wbs-assignees');
  await page.mouse.move(area.x + 12, area.y + 12);
  await page.mouse.down();
  await page.mouse.move(area.x + 82, area.y + 52);
  await page.mouse.up();
  const panned = await cameraAt(page, 'wbs-assignees');
  expect(panned.x - beforePan.x).toBeCloseTo(70);
  expect(panned.y - beforePan.y).toBeCloseTo(40);
  await page.clock.runFor(1000);
  expect(await cameraAt(page, 'wbs-assignees')).toEqual(panned);
});

test('動きを減らす設定では選択したノードへ即時に移り、倍率を保つ', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openFocusTree(page);
  const before = await cameraAt(page, 'screen-flow');
  await selectInTree(page, '画面遷移図の修正');
  const end = await cameraAt(page, 'screen-flow');
  expect(end.distance).toBeLessThan(1);
  expect(end.zoom).toBe(before.zoom);
  await page.clock.runFor(1000);
  expect(await cameraAt(page, 'screen-flow')).toEqual(end);
});

test('作業名は移動や選択でノードの右側からずれず、狭い全体表示にも収まる', async ({ page }) => {
  await openPrototype(page);
  const node = taskNode(page, 'wbs');
  const offset = () => node.evaluate((element) => {
    const matrix = (element as SVGGraphicsElement).getScreenCTM()!;
    const rect = element.querySelector('text')!.getBoundingClientRect();
    return { x: (rect.left - matrix.e) / matrix.a, y: ((rect.top + rect.bottom) / 2 - matrix.f) / matrix.d };
  });
  const anchor = await offset();
  const expectSameOffset = async () => {
    const current = await offset();
    expect(Math.hypot(current.x - anchor.x, current.y - anchor.y)).toBeLessThan(0.5);
  };
  expect(anchor.x).toBeGreaterThan(16);
  expect(Math.abs(anchor.y)).toBeLessThan(2);
  const start = await startDrag(page);
  await page.mouse.move(start.x + 180, start.y, { steps: 10 });
  await expectSameOffset();
  await page.mouse.up();
  await taskNode(page, 'screen-flow').press('Enter');
  await expectSameOffset();

  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: '全体を見る', exact: true }).click();
  expect((await offset()).x).toBeCloseTo(anchor.x, 1);
  await expect.poll(() => page.locator('.interaction-svg').evaluate((element) => {
    const bounds = element.getBoundingClientRect();
    return [...element.querySelectorAll('text')].every(text => {
      const label = text.getBoundingClientRect();
      return label.left >= bounds.left && label.right <= bounds.right;
    });
  })).toBe(true);
});

test('単クリックでメモを切り替え、小さな手ぶれでは座標を変更しない', async ({ page }) => {
  await openPrototype(page);
  const before = await savedState(page);
  const start = await startDrag(page, 'screen-flow');
  await expect(taskNode(page)).toHaveAttribute('aria-pressed', 'true');
  await expect(notes(page)).toHaveValue('先生のレビューに向けて、作業の内容と進め方を具体的にする。');
  await page.mouse.move(start.x + 2, start.y + 1);
  await page.mouse.up();
  await expect(taskNode(page, 'screen-flow')).toHaveAttribute('aria-pressed', 'true');
  await expect(notes(page)).toHaveValue('先生のレビューに向けて、画面のつながりを見直す。');
  expect((await savedState(page)).positions).toEqual(before.positions);
});

test('別のノードをドラッグしてもメモを切り替えず、固定せずに座標と既存予定を保存する', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await openPrototype(page, { 'screen-flow': 9 });
  const before = await worldPosition(page, 'screen-flow');
  const start = await startDrag(page, 'screen-flow');
  await page.mouse.move(start.x - 110, start.y + 90, { steps: 12 });
  await expect(taskNode(page)).toHaveAttribute('aria-pressed', 'true');
  await expect(notes(page)).toHaveValue('先生のレビューに向けて、作業の内容と進め方を具体的にする。');
  await page.mouse.up();
  await expect.poll(async () => (await savedState(page)).positions['screen-flow']).not.toEqual(before);
  await expect(page.locator('.interaction-message.shown')).toHaveCount(0);
  await expect(taskNode(page)).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: '固定を解除', exact: true })).toHaveCount(0);
  expect((await savedState(page)).hours).toEqual({ 'screen-flow': 9 });
  // The final relaxed coordinates, rather than a permanent pin, survive reopening.
  await expect.poll(async () => {
    const rendered = await worldPosition(page, 'screen-flow');
    const saved = (await savedState(page)).positions['screen-flow'];
    return Math.hypot(rendered.x - saved.x, rendered.y - saved.y);
  }).toBeLessThan(1);
  const saved = await savedState(page);
  await page.reload();
  await expect(taskNode(page, 'screen-flow')).toBeVisible();
  const restored = await worldPosition(page, 'screen-flow');
  expect(restored.x).toBeCloseTo(saved.positions['screen-flow'].x, 0);
  expect(restored.y).toBeCloseTo(saved.positions['screen-flow'].y, 0);
  expect((await savedState(page)).hours).toEqual({ 'screen-flow': 9 });
  expect(errors).toEqual([]);
});

test('下端へドラッグしても時計を出さず、時刻の割り当てを変更しない', async ({ page }) => {
  await openPrototype(page, { wbs: 9 });
  await startDrag(page);
  const bounds = (await page.getByLabel('ノードを動かすグラフ', { exact: true }).boundingBox())!;
  await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height - 75, { steps: 16 });
  await expect(clock(page)).toHaveCount(0);
  await expect(page.locator('.clock-approach, .drop-clock, .drag-chip')).toHaveCount(0);
  await page.mouse.up();
  expect((await savedState(page)).hours).toEqual({ wbs: 9 });
  await expect.poll(async () => (await savedState(page)).positions.wbs).not.toEqual(positions.wbs);
});

test('Escでドラッグを取り消すと位置・メモの選択・既存予定が戻り、次の移動もできる', async ({ page }) => {
  await openPrototype(page, { 'screen-flow': 9 });
  const before = await worldPosition(page, 'screen-flow');
  const savedBefore = await savedState(page);
  const start = await startDrag(page, 'screen-flow');
  await page.mouse.move(start.x - 90, start.y + 60, { steps: 7 });
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await expect(page.locator('.interaction-message.shown')).toHaveCount(0);
  expect(await worldPosition(page, 'screen-flow')).toEqual(before);
  expect(await savedState(page)).toEqual(savedBefore);
  await expect(taskNode(page)).toHaveAttribute('aria-pressed', 'true');
  const next = await startDrag(page, 'screen-flow');
  await page.mouse.move(next.x - 80, next.y + 45, { steps: 7 });
  await page.mouse.up();
  await expect.poll(async () => (await savedState(page)).positions['screen-flow']).not.toEqual(before);
  expect((await savedState(page)).hours).toEqual({ 'screen-flow': 9 });
});

test('別ポインターのキャンセルは無視し、操作中のポインターのキャンセルだけを取り消す', async ({ page }) => {
  await openPrototype(page, { wbs: 9 });
  const before = await worldPosition(page, 'screen-flow');
  const savedBefore = await savedState(page);
  const start = await startDrag(page, 'screen-flow');
  await page.mouse.move(start.x - 90, start.y + 60, { steps: 7 });
  const graph = page.getByLabel('ノードを動かすグラフ', { exact: true });
  const pointerId = await graph.evaluate((element) => {
    for (let id = 1; id <= 10; id++) if (element.hasPointerCapture(id)) return id;
    return null;
  });
  expect(pointerId).not.toBeNull();
  await graph.dispatchEvent('pointercancel', { pointerId: pointerId! + 100, pointerType: 'mouse', isPrimary: false });
  expect(await graph.evaluate((element, id) => element.hasPointerCapture(id), pointerId!)).toBe(true);
  expect(await worldPosition(page, 'screen-flow')).not.toEqual(before);
  await graph.dispatchEvent('pointercancel', { pointerId: pointerId!, pointerType: 'mouse', isPrimary: true });
  expect(await worldPosition(page, 'screen-flow')).toEqual(before);
  expect(await savedState(page)).toEqual(savedBefore);
  await expect(taskNode(page)).toHaveAttribute('aria-pressed', 'true');
  await page.mouse.up();
});

test('狭い幅でもメモと子タスクを入力でき、明示的な時刻選択を利用できる', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openPrototype(page);
  await notes(page).fill('今日の確認事項を残す');
  await expect(page.getByRole('textbox', { name: '子タスク名', exact: true })).toBeVisible();
  await page.getByRole('textbox', { name: '子タスク名', exact: true }).fill('参考を1つ開く');
  await page.getByRole('button', { name: '子タスクを追加', exact: true }).click();
  await expect(page.getByRole('checkbox', { name: '参考を1つ開くを完了', exact: true })).toBeVisible();
  const today = page.getByRole('region', { name: '今日の時間', exact: true });
  await expect(today).toBeHidden();
  await page.getByRole('button', { name: '今日の時間', exact: true }).click();
  await expect(today).toBeVisible();
  await today.getByRole('button', { name: '18:00に割り当てる', exact: true }).click();
  expect((await savedState(page)).hours.wbs).toBe(18);
  const popupBounds = (await today.boundingBox())!;
  expect(popupBounds.x).toBeGreaterThanOrEqual(0);
  expect(popupBounds.x + popupBounds.width).toBeLessThanOrEqual(390);
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath('notes-mobile.png'), fullPage: true });
});

test('ドラッグ中も親子を直線で結び、接続された近所が追従して遠い枝は動かない', async ({ page }, testInfo) => {
  const workspace = createInitialWorkspace();
  workspace.root = addChild(workspace.root, 'wbs-tests', '離れたレビュー作業', 'distant-review');
  await page.addInitScript(({ key, data }) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(data));
  }, { key: WORKSPACE_KEY, data: workspace });
  await openPrototype(page, {}, { ...positions, 'distant-review': { x: 380, y: 250 } });
  await expectStraightWbsEdge(page);
  const beforeNear = await worldPosition(page, 'wbs');
  const beforeFar = await worldPosition(page, 'distant-review');
  const start = await startDrag(page, 'wbs-assignees');
  await page.mouse.move(start.x + 160, start.y - 90, { steps: 16 });
  await expect.poll(async () => {
    const near = await worldPosition(page, 'wbs');
    return Math.hypot(near.x - beforeNear.x, near.y - beforeNear.y);
  }).toBeGreaterThan(1);
  await expectStraightWbsEdge(page);
  expect(await worldPosition(page, 'distant-review')).toEqual(beforeFar);
  await expect(taskNode(page)).toHaveAttribute('aria-pressed', 'true');
  await page.mouse.up();
  await expect.poll(async () => (await savedState(page)).positions['wbs-assignees']).toBeDefined();
  await page.screenshot({ path: testInfo.outputPath('local-neighbors-adjust.png'), fullPage: true });
});

test('原点から離れた保存座標も初期表示で画面内に収め、座標そのものは移動しない', async ({ page }) => {
  const displaced = Object.fromEntries(Object.entries(positions).map(([id, point]) => [id, { x: point.x + 5000, y: point.y - 3000 }]));
  await openPrototype(page, {}, displaced);
  const graph = page.getByLabel('ノードを動かすグラフ', { exact: true });
  await expect.poll(async () => {
    const bounds = (await graph.boundingBox())!;
    const points = await Promise.all(Object.keys(displaced).map((id) => screenPosition(page, id)));
    return points.every((point) => point.x > bounds.x && point.x < bounds.x + bounds.width && point.y > bounds.y && point.y < bounds.y + bounds.height);
  }).toBe(true);
  expect((await savedState(page)).positions).toEqual(displaced);
  for (const [id, point] of Object.entries(displaced)) expect(await worldPosition(page, id)).toEqual(point);
});
