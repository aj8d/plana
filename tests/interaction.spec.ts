import { expect, test, type Page } from '@playwright/test';
import { addChild, createInitialWorkspace, STORAGE_KEY as WORKSPACE_KEY } from '../src/model';

const STORAGE_KEY = 'plana.interaction.v1';
const taskNode = (page: Page, id = 'wbs') => page.locator(`svg [data-node-id="${id}"]`);
const clock = (page: Page) => page.getByRole('group', { name: '時刻を割り当てる時計', exact: true });

async function openPrototype(page: Page, hours: Record<string, number> = {}, positions: Record<string, { x: number; y: number }> = { wbs: { x: 0, y: 0 } }) {
  await page.addInitScript(({ key, assignedHours, pinnedPositions }) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify({
      version: 1, positions: pinnedPositions, hours: assignedHours,
    }));
  }, { key: STORAGE_KEY, assignedHours: hours, pinnedPositions: positions });
  await page.goto('/interaction');
  await expect(page.getByLabel('ノードを動かすグラフ', { exact: true })).toBeVisible();
  await expect(taskNode(page)).toBeVisible();
}

async function worldPosition(page: Page, id = 'wbs') {
  return taskNode(page, id).evaluate((element) => {
    const matrix = (element as SVGGraphicsElement).transform.baseVal.consolidate()!.matrix;
    return { x: matrix.e, y: matrix.f };
  });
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

async function revealClock(page: Page) {
  const size = page.viewportSize()!;
  await page.mouse.move(size.width / 2, size.height - 25, { steps: 16 });
  await expect(clock(page)).toBeVisible();
  // Wait for the dock's reveal animation before computing real hit coordinates.
  await page.waitForTimeout(220);
  const bounds = (await page.locator('.drop-clock').boundingBox())!;
  return { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2, radius: bounds.width / 2, bounds };
}

async function clockPoint(page: Page, hour: number) {
  const dial = await revealClock(page);
  const angle = hour / 24 * Math.PI * 2 - Math.PI / 2;
  return { ...dial, dropX: dial.x + Math.cos(angle) * dial.radius * .72, dropY: dial.y + Math.sin(angle) * dial.radius * .72 };
}

test('通常のドラッグは位置を固定し、周囲の調整や再表示後も戻らない', async ({ page }) => {
  await openPrototype(page, {}, {});
  await expect(taskNode(page)).toHaveAttribute('data-pinned', 'false');
  await expect(clock(page)).toBeHidden();
  // Background panning and hovering near the lower edge must not open the clock.
  const viewport = page.viewportSize()!;
  await page.mouse.move(35, 180);
  await page.mouse.down();
  await page.mouse.move(95, 220, { steps: 6 });
  await page.mouse.up();
  await page.mouse.move(viewport.width / 2, viewport.height - 25);
  await expect(clock(page)).toBeHidden();
  const start = await startDrag(page);
  await page.mouse.move(start.x + 165, start.y - 90, { steps: 12 });
  await page.mouse.up();
  await expect.poll(async () => (await savedState(page)).positions.wbs.x).not.toBe(0);
  const saved = (await savedState(page)).positions.wbs;
  await expect(taskNode(page)).toHaveAttribute('data-pinned', 'true');
  const position = await worldPosition(page);
  expect(position.x).toBeCloseTo(saved.x, 2);
  expect(position.y).toBeCloseTo(saved.y, 2);
  await page.waitForTimeout(650);
  expect(await worldPosition(page)).toEqual(position);
  await expect(clock(page)).toBeHidden();
  expect((await savedState(page)).hours).toEqual({});
  await page.reload();
  await expect(taskNode(page)).toBeVisible();
  const restored = await worldPosition(page);
  expect(restored.x).toBeCloseTo(saved.x, 2);
  expect(restored.y).toBeCloseTo(saved.y, 2);
});

test('下端で時計を出し、06時へ落とすと時刻だけを割り当ててグラフ位置を保つ', async ({ page }, testInfo) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await openPrototype(page, {}, {});
  const layer = page.locator('.interaction-viewport');
  const initialTransform = await layer.getAttribute('transform');
  await page.mouse.move(page.viewportSize()!.width * .65, 350);
  await page.mouse.wheel(0, -180);
  await expect.poll(() => layer.getAttribute('transform')).not.toBe(initialTransform);
  const before = await worldPosition(page);
  await expect(clock(page)).toBeHidden();
  await startDrag(page);
  const dial = await clockPoint(page, 6);
  await page.mouse.move(dial.dropX, dial.dropY, { steps: 7 });
  await page.screenshot({ path: testInfo.outputPath('drag-over-clock.png'), fullPage: true });
  await page.mouse.up();
  await expect.poll(async () => (await savedState(page)).hours.wbs).toBe(6);
  await expect(clock(page)).toBeHidden();
  expect(await worldPosition(page)).toEqual(before);
  expect((await savedState(page)).positions.wbs).toBeUndefined();
  await expect(taskNode(page)).toHaveAttribute('data-pinned', 'false');
  await expect(taskNode(page)).toBeVisible();
  await expect(page.locator('body')).toContainText('06:00');
  await page.reload();
  await expect(taskNode(page)).toBeVisible();
  expect((await savedState(page)).hours.wbs).toBe(6);
  expect(await worldPosition(page)).toEqual(before);
  await page.screenshot({ path: testInfo.outputPath('assigned-time.png'), fullPage: true });
  expect(errors).toEqual([]);
});

test('時計からグラフへ戻れば通常移動になり、既存の時刻を変えない', async ({ page }) => {
  await openPrototype(page, { wbs: 9 });
  const start = await startDrag(page);
  const dial = await clockPoint(page, 18);
  await page.mouse.move(dial.dropX, dial.dropY, { steps: 7 });
  await page.mouse.move(start.x + 115, start.y - 75, { steps: 12 });
  await expect(clock(page)).toBeHidden();
  await page.mouse.up();
  await expect.poll(async () => (await savedState(page)).positions.wbs.x).not.toBe(0);
  expect((await savedState(page)).hours.wbs).toBe(9);
});

test('時計上でEscを押すと移動も時刻も取り消し、その後のドロップは正常にできる', async ({ page }) => {
  await openPrototype(page, { wbs: 9 });
  const before = await worldPosition(page);
  await startDrag(page);
  const firstDial = await clockPoint(page, 6);
  await page.mouse.move(firstDial.dropX, firstDial.dropY, { steps: 7 });
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await expect(clock(page)).toBeHidden();
  expect(await worldPosition(page)).toEqual(before);
  expect((await savedState(page)).hours.wbs).toBe(9);
  expect((await savedState(page)).positions.wbs).toEqual({ x: 0, y: 0 });

  await startDrag(page);
  const nextDial = await clockPoint(page, 18);
  await page.mouse.move(nextDial.dropX, nextDial.dropY, { steps: 7 });
  await page.mouse.up();
  await expect.poll(async () => (await savedState(page)).hours.wbs).toBe(18);
  expect(await worldPosition(page)).toEqual(before);
});

test('別ポインターのキャンセルは無視し、操作中のポインターのキャンセルだけを取り消す', async ({ page }) => {
  await openPrototype(page, { wbs: 9 });
  const before = await worldPosition(page);
  await startDrag(page);
  const dial = await clockPoint(page, 18);
  await page.mouse.move(dial.dropX, dial.dropY, { steps: 7 });
  const graph = page.getByLabel('ノードを動かすグラフ', { exact: true });
  const pointerId = await graph.evaluate((element) => {
    for (let id = 1; id <= 10; id++) if (element.hasPointerCapture(id)) return id;
    return null;
  });
  expect(pointerId).not.toBeNull();

  await graph.dispatchEvent('pointercancel', { pointerId: pointerId! + 100, pointerType: 'mouse', isPrimary: false });
  await expect(clock(page)).toBeVisible();
  expect(await graph.evaluate((element, id) => element.hasPointerCapture(id), pointerId!)).toBe(true);
  expect((await savedState(page)).hours.wbs).toBe(9);

  await graph.dispatchEvent('pointercancel', { pointerId: pointerId!, pointerType: 'mouse', isPrimary: true });
  await expect(clock(page)).toBeHidden();
  expect(await worldPosition(page)).toEqual(before);
  expect((await savedState(page)).positions.wbs).toEqual({ x: 0, y: 0 });
  expect((await savedState(page)).hours.wbs).toBe(9);
  await page.mouse.up();

  const start = await startDrag(page);
  await page.mouse.move(start.x + 90, start.y - 40, { steps: 7 });
  await page.mouse.up();
  await expect.poll(async () => (await savedState(page)).positions.wbs.x).not.toBe(0);
  expect((await savedState(page)).hours.wbs).toBe(9);
});

test('狭い幅でも時計が収まり、グラフから時刻割り当てへ連続して操作できる', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openPrototype(page);
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await startDrag(page);
  const dial = await clockPoint(page, 6);
  expect(dial.bounds.x).toBeGreaterThanOrEqual(0);
  expect(dial.bounds.y).toBeGreaterThanOrEqual(0);
  expect(dial.bounds.x + dial.bounds.width).toBeLessThanOrEqual(390);
  expect(dial.bounds.y + dial.bounds.height).toBeLessThanOrEqual(844);
  await page.mouse.move(dial.dropX, dial.dropY, { steps: 7 });
  const chip = (await page.locator('.drag-chip').boundingBox())!;
  expect(chip.x).toBeGreaterThanOrEqual(0);
  expect(chip.x + chip.width).toBeLessThanOrEqual(390);
  await page.screenshot({ path: testInfo.outputPath('clock-mobile.png'), fullPage: true });
  await page.mouse.up();
  await expect.poll(async () => (await savedState(page)).hours.wbs).toBe(6);
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('移動した葉の近所だけが調整され、遠い作業と既存の固定位置は動かない', async ({ page }, testInfo) => {
  const workspace = createInitialWorkspace();
  workspace.root = addChild(workspace.root, 'wbs-tests', '離れたレビュー作業', 'distant-review');
  await page.addInitScript(({ key, data }) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(data));
  }, { key: WORKSPACE_KEY, data: workspace });
  await openPrototype(page);
  const beforeNear = await worldPosition(page, 'wbs-dates');
  const beforeFar = await worldPosition(page, 'distant-review');
  await expect(taskNode(page, 'wbs-dates')).toHaveAttribute('data-pinned', 'false');
  await expect(taskNode(page, 'distant-review')).toHaveAttribute('data-pinned', 'false');
  expect(await worldPosition(page, 'wbs')).toEqual({ x: 0, y: 0 });

  const neighbor = await screenPosition(page, 'wbs-dates');
  await startDrag(page, 'wbs-assignees');
  await page.mouse.move(neighbor.x - 65, neighbor.y - 60, { steps: 16 });
  await page.mouse.up();
  await expect(taskNode(page, 'wbs-assignees')).toHaveAttribute('data-pinned', 'true');
  await expect(clock(page)).toBeHidden();
  await page.waitForTimeout(650);
  const afterNear = await worldPosition(page, 'wbs-dates');
  expect(Math.hypot(afterNear.x - beforeNear.x, afterNear.y - beforeNear.y)).toBeGreaterThan(1);
  expect(await worldPosition(page, 'distant-review')).toEqual(beforeFar);
  expect(await worldPosition(page, 'wbs')).toEqual({ x: 0, y: 0 });
  expect((await savedState(page)).positions['wbs-assignees']).toBeDefined();
  await page.screenshot({ path: testInfo.outputPath('local-neighbors-adjust.png'), fullPage: true });
});
