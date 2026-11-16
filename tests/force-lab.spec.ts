import { expect, test } from '@playwright/test';

test('2つの実エンジンが動き、停止・再開・設定変更・ドラッグを比較できる', async ({ page }, testInfo) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/experiments');
  await page.getByRole('group', { name: '表示方法' }).getByRole('button', { name: '動き比較', exact: true }).click();
  const svg = page.getByLabel('D3の動くグラフ', { exact: true });
  const canvasArea = page.getByLabel('React Force Graphの比較画面', { exact: true });
  const canvas = canvasArea.locator('canvas');
  await expect.poll(async () => Number(await svg.getAttribute('data-ticks'))).toBeGreaterThan(3);
  await expect.poll(async () => Number(await canvasArea.getAttribute('data-ticks'))).toBeGreaterThan(3);
  const node = svg.locator('.physics-node').filter({ hasText: 'WBSの修正' });
  const initialPosition = await node.getAttribute('transform');
  await expect.poll(() => node.getAttribute('transform')).not.toBe(initialPosition);

  await page.getByRole('button', { name: '一時停止', exact: true }).click();
  await page.waitForTimeout(80);
  const ticksA = await svg.getAttribute('data-ticks');
  const ticksB = await canvasArea.getAttribute('data-ticks');
  await page.waitForTimeout(180);
  expect(await svg.getAttribute('data-ticks')).toBe(ticksA);
  expect(await canvasArea.getAttribute('data-ticks')).toBe(ticksB);
  const circle = (await node.locator('circle').boundingBox())!;
  await node.locator('circle').scrollIntoViewIfNeeded();
  const adjusted = (await node.locator('circle').boundingBox())!;
  await page.mouse.move(adjusted.x + adjusted.width / 2, adjusted.y + adjusted.height / 2);
  await page.mouse.down();
  await page.mouse.move(adjusted.x + adjusted.width / 2 + 60, adjusted.y + adjusted.height / 2 - 35, { steps: 6 });
  await page.mouse.up();
  expect(await node.getAttribute('transform')).not.toBe(initialPosition);
  expect(circle.width).toBeGreaterThan(0);

  await page.getByRole('slider', { name: '減衰（高いほど止まりやすい）', exact: true }).fill('0.8');
  await page.getByRole('button', { name: '再開', exact: true }).click();
  await expect.poll(async () => Number(await canvasArea.getAttribute('data-ticks'))).toBeGreaterThan(Number(ticksB));
  await page.waitForTimeout(400);
  await canvas.scrollIntoViewIfNeeded();
  const point = await canvas.evaluate((element) => {
    const surface = element as HTMLCanvasElement;
    const pixels = surface.getContext('2d')!.getImageData(0, 0, surface.width, surface.height).data;
    let x = 0, y = 0, count = 0;
    for (let i = 0; i < pixels.length; i += 4) if (pixels[i] === 80 && pixels[i + 1] === 114 && pixels[i + 2] === 63) {
      x += (i / 4) % surface.width; y += Math.floor(i / 4 / surface.width); count++;
    }
    return { x: x / count / surface.width, y: y / count / surface.height, count };
  });
  expect(point.count).toBeGreaterThan(20);
  const bounds = (await canvas.boundingBox())!;
  await page.mouse.move(bounds.x + point.x * bounds.width, bounds.y + point.y * bounds.height);
  await page.waitForTimeout(80);
  await page.mouse.down();
  await page.mouse.move(bounds.x + point.x * bounds.width + 70, bounds.y + point.y * bounds.height + 20, { steps: 8 });
  await page.mouse.up();
  await expect(canvasArea).toHaveAttribute('data-last-dragged', 'wbs');
  await page.getByRole('slider', { name: '点同士の反発', exact: true }).fill('300');
  await expect(page.getByRole('slider', { name: '点同士の反発', exact: true })).toHaveValue('300');
  await page.getByRole('button', { name: 'もう一度動かす', exact: true }).click();
  await page.screenshot({ path: testInfo.outputPath('force-comparison.png'), fullPage: true });
  expect(errors).toEqual([]);
});

test('表示範囲と注目先を切り替えても保存データを変えず、狭い幅で比較できる', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/experiments');
  const saved = await page.evaluate(() => localStorage.getItem('plana.workspace.v1'));
  await page.getByRole('group', { name: '表示方法' }).getByRole('button', { name: '動き比較', exact: true }).click();
  await page.getByRole('combobox', { name: '動き比較の表示範囲', exact: true }).selectOption('all');
  await page.getByRole('combobox', { name: '動き比較の注目先', exact: true }).selectOption('wbs-tests');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('テスト内容を具体化する');
  await page.getByText('フォース配置以外には、どんな見せ方がある？', { exact: true }).click();
  await expect(page.getByRole('cell', { name: '放射状（ラジアル）', exact: true })).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(await page.evaluate(() => localStorage.getItem('plana.workspace.v1'))).toBe(saved);
  await page.reload();
  await expect(page.getByRole('region', { name: 'フォースレイアウトの比較', exact: true })).toBeVisible();
});
