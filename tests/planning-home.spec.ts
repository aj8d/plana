import { expect, test, type Locator, type Page } from '@playwright/test';
import { ORDERED_PLAN_KEY, type OrderedPlan } from '../src/ordered-plan';

const node = (page: Page, id: string) => page.locator(`[data-map-id="${id}"]`);
const row = (page: Page, id: string) => page.locator(`[data-order-id="${id}"]`);
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const select = (page: Page, name: string) => page.getByRole('combobox', { name, exact: true });
const initialOrder = ['research', 'cue-dinner', 'works', 'design'];

function order(page: Page) {
  return page.locator('[data-order-id]').evaluateAll(rows => rows.map(row => row.getAttribute('data-order-id')));
}

function savedPlan(page: Page): Promise<OrderedPlan> {
  return page.evaluate(key => JSON.parse(localStorage.getItem(key)!), ORDERED_PLAN_KEY);
}

async function point(locator: Locator, vertical = 0.5) {
  await locator.scrollIntoViewIfNeeded();
  const bounds = await locator.boundingBox();
  if (!bounds) throw new Error('ドラッグ対象の表示位置を取得できません');
  return { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height * vertical };
}

async function dragBefore(page: Page, source: Locator, target: Locator) {
  const from = await point(source);
  const to = await point(target, 0.25);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 12 });
  await expect(page.locator('[data-insertion-index]')).toBeVisible();
}

test('ノードを行の間に挿入し、一覧内のドラッグとキャンセル後も順序を保つ', async ({ page }) => {
  await page.goto('/plan-map');
  await expect(page.getByRole('heading', { name: 'ポートフォリオを制作する', exact: true })).toBeVisible();
  await expect.poll(() => order(page)).toEqual(initialOrder);

  const before = await savedPlan(page);
  await dragBefore(page, node(page, 'outline'), row(page, 'works'));
  expect(await savedPlan(page)).toEqual(before);
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await expect(page.locator('[data-insertion-index]')).toHaveCount(0);
  expect(await savedPlan(page)).toEqual(before);

  await dragBefore(page, node(page, 'outline'), row(page, 'works'));
  await page.mouse.up();
  await expect.poll(() => order(page)).toEqual(['research', 'cue-dinner', 'outline', 'works', 'design']);

  await dragBefore(page, button(page, '作品を3つ選ぶをドラッグ'), row(page, 'research'));
  await page.mouse.up();
  const reordered = ['works', 'research', 'cue-dinner', 'outline', 'design'];
  await expect.poll(() => order(page)).toEqual(reordered);
  await page.reload();
  await expect.poll(() => order(page)).toEqual(reordered);
});

test('キーボードで細分化し、時刻を入力せずに追加、移動、取り外しと取り消しができる', async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 850 });
  await page.goto('/plan-map');
  await button(page, '目標の一覧を開く').press('Enter');
  await page.getByRole('treeitem', { name: 'READMEを書く', exact: true }).press('Enter');
  await button(page, '細分化').press('Enter');
  const name = '掲載順を決める';
  await page.getByLabel('作業名', { exact: true }).fill(name);
  await page.getByLabel('メモ', { exact: true }).fill('新しい作品を先にする');
  await button(page, '追加する').press('Enter');
  await expect(page.locator('.selection-note')).toHaveText('新しい作品を先にする');

  await button(page, '今日のプランに追加').press('Enter');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const entry = page.locator('[data-order-id]').filter({ hasText: name });
  await expect(entry).toBeVisible();
  const id = (await entry.getAttribute('data-order-id'))!;
  await expect.poll(() => order(page)).toEqual([...initialOrder, id]);

  await button(page, name + 'の詳細').press('Enter');
  await expect(page.getByLabel('開始時刻', { exact: true })).toHaveValue('');
  await button(page, '上へ移動').press('Enter');
  await expect.poll(() => order(page)).toEqual(['research', 'cue-dinner', 'works', id, 'design']);
  if (await page.getByRole('dialog').isVisible()) await page.keyboard.press('Escape');

  await button(page, name + 'の詳細').press('Enter');
  await page.getByLabel('開始時刻', { exact: true }).fill('19:10');
  await select(page, '取り組む負担').selectOption('heavy');
  await button(page, '変更を保存').press('Enter');
  await expect(entry).toContainText('19:10');
  await button(page, name + 'の詳細').press('Enter');
  await button(page, 'プランから外す').press('Enter');
  await expect(entry).toHaveCount(0);
  await expect(node(page, id)).toBeAttached();
  await button(page, '元に戻す').press('Enter');
  await expect(entry).toContainText('19:10');
  await page.reload();
  await button(page, name + 'の詳細').press('Enter');
  await expect(select(page, '取り組む負担')).toHaveValue('heavy');
});

test('きっかけの隣に並べた作業には明示的に関連付けできる', async ({ page }) => {
  await page.goto('/plan-map');
  const cueTitle = '帰宅して机に座る';
  await button(page, 'きっかけを追加').click();
  await select(page, 'きっかけの種類').selectOption({ label: '生活習慣・出来事' });
  await page.getByLabel('出来事', { exact: true }).fill(cueTitle);
  await button(page, '追加する').click();
  const cue = page.locator('[data-order-kind="cue"]').filter({ hasText: cueTitle });
  await expect(cue).toBeVisible();
  const cueId = (await cue.getAttribute('data-order-id'))!;
  await expect(page.getByRole('treeitem', { name: cueTitle, exact: true })).toHaveCount(0);

  await node(page, 'readme').click();
  await button(page, '今日のプランに追加').click();
  await expect.poll(() => order(page)).toEqual([...initialOrder, cueId, 'readme']);
  await button(page, 'READMEを書くの詳細').click();
  const cueSelect = select(page, 'きっかけ');
  await expect(cueSelect).toHaveValue('');
  await cueSelect.selectOption(cueId);
  await button(page, '変更を保存').click();
  await page.reload();
  await button(page, 'READMEを書くの詳細').click();
  await expect(cueSelect).toHaveValue(cueId);
  await page.keyboard.press('Escape');

  await button(page, cueTitle + 'の詳細').click();
  await button(page, 'プランから外す').click();
  await button(page, 'READMEを書くの詳細').click();
  await expect(cueSelect).toHaveValue('');
});

test('順番にかかわらず完了でき、残りをまとめて明日に移して元に戻せる', async ({ page }) => {
  await page.goto('/plan-map');
  await expect(row(page, 'research')).toHaveAttribute('data-next', 'true');
  await page.getByRole('checkbox', { name: 'デザインを作成するを完了', exact: true }).check();
  await expect(row(page, 'research')).toHaveAttribute('data-next', 'true');
  const firstCheckbox = page.getByRole('checkbox', { name: '参考サイトを調べるを完了', exact: true });
  await firstCheckbox.check();
  await expect(row(page, 'works')).toHaveAttribute('data-next', 'true');

  await node(page, 'readme').click();
  await button(page, '今日のプランに追加').click();
  await button(page, '複数選択').click();
  await button(page, '未完了をすべて選択').click();
  await button(page, '明日へ移す').click();
  await expect(row(page, 'works')).toHaveCount(0);
  await expect(row(page, 'readme')).toHaveCount(0);
  await expect(firstCheckbox).toBeChecked();
  await button(page, '明日').click();
  await expect(row(page, 'works')).toBeVisible();
  await expect(row(page, 'readme')).toBeVisible();
  await expect(row(page, 'design')).toHaveCount(0);
  await button(page, '元に戻す').click();
  await expect(row(page, 'works')).toHaveCount(0);
  await button(page, '今日').click();
  await expect.poll(() => order(page)).toEqual([...initialOrder, 'readme']);
  await expect(firstCheckbox).toBeChecked();
});

test('時刻や前の作業をきっかけに選べ、順番や開始時刻に関係なく完了できる', async ({ page }) => {
  await page.goto('/plan-map');
  const cueSelect = select(page, 'きっかけ');
  await button(page, 'きっかけを追加').click();
  await select(page, 'きっかけの種類').selectOption('time');
  await page.getByLabel('時刻', { exact: true }).fill('18:20');
  await button(page, '追加する').click();
  const timeCue = page.locator('[data-order-kind="cue"]').filter({ hasText: '18:20' });
  await expect(timeCue).toBeVisible();

  await button(page, 'きっかけを追加').click();
  await select(page, 'きっかけの種類').selectOption('completion');
  await select(page, '完了するタスク').selectOption('research');
  await button(page, '追加する').click();
  const completionCue = page.locator('[data-order-kind="cue"]').filter({ hasText: '参考サイトを調べる' });
  const completionId = (await completionCue.getAttribute('data-order-id'))!;
  await button(page, '参考サイトを調べるの詳細').click();
  await expect(cueSelect.locator('option', { hasText: '参考サイトを調べる' })).toHaveCount(0);
  await page.keyboard.press('Escape');

  await button(page, 'デザインを作成するの詳細').click();
  await cueSelect.selectOption(completionId);
  await button(page, '変更を保存').click();
  await expect(row(page, 'design')).toContainText('参考サイトを調べる');
  await page.getByRole('checkbox', { name: 'デザインを作成するを完了', exact: true }).check();
  await expect(row(page, 'research')).toHaveAttribute('data-next', 'true');

  await button(page, '作品を3つ選ぶの詳細').click();
  await cueSelect.selectOption((await timeCue.getAttribute('data-order-id'))!);
  await expect(page.getByLabel('開始時刻')).toHaveValue('');
  await button(page, '変更を保存').click();
  await expect(row(page, 'works')).toContainText('18:20');
  await button(page, '作品を3つ選ぶの詳細').click();
  await expect(page.getByLabel('開始時刻')).toHaveValue('');
});

test('空の明日へノードをドロップして今日へ戻し、時刻を保ったまま並べ替えられる', async ({ page }) => {
  await page.goto('/plan-map');
  await button(page, '明日').click();
  const surface = page.locator('[data-order-list]');
  await expect(surface.locator('[data-order-id]')).toHaveCount(0);
  await dragBefore(page, node(page, 'readme'), surface);
  await page.mouse.up();
  await expect.poll(() => order(page)).toEqual(['readme']);

  await button(page, 'READMEを書くの詳細').click();
  await page.getByLabel('開始時刻').fill('19:10');
  await button(page, '変更を保存').click();
  await button(page, 'READMEを書くの詳細').click();
  await button(page, '今日へ戻す').click();
  await expect(row(page, 'readme')).toHaveCount(0);
  await button(page, '今日').click();
  await expect.poll(() => order(page)).toEqual([...initialOrder, 'readme']);
  await dragBefore(page, button(page, 'READMEを書くをドラッグ'), row(page, 'research'));
  await page.mouse.up();
  await expect.poll(() => order(page)).toEqual(['readme', ...initialOrder]);
  await expect(row(page, 'readme')).toContainText('19:10');
  await expect(row(page, 'readme')).toHaveAttribute('data-next', 'true');
});

test('保存済みの時間軸を時刻順に引き継ぎ、以前のワークスペースも開ける', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-04-02T12:00:00Z'));
  const makeTask = (id: string, title: string) => ({ id, title, completed: false, note: '', children: [] });
  const workspace = { version: 1, root: { ...makeTask('legacy', '卒業制作の記録'), note: '以前のワークスペースのメモ' } };
  const root = { ...makeTask('graduation', '引き継いだ制作目標'), children: [makeTask('draft', '下書き'), makeTask('fix', '修正')] };
  const v1 = {
    version: 1, root, estimates: { draft: 45, fix: 30 },
    slots: [
      { day: '2026-04-02', id: 'fix', start: 660, duration: 30, fixed: true },
      { day: '2026-04-02', id: 'draft', start: 540, duration: 45, fixed: false },
    ],
  };
  await page.addInitScript(({ v1, workspace }) => {
    if (!localStorage.getItem('plana.portfolio-plan.v1') && !localStorage.getItem('plana.portfolio-plan.v2')) {
      localStorage.setItem('plana.portfolio-plan.v1', JSON.stringify(v1));
      localStorage.setItem('plana.workspace.v1', JSON.stringify(workspace));
    }
  }, { v1, workspace });
  await page.goto('/plan-map');
  await expect(page.getByRole('heading', { name: root.title, exact: true }).first()).toBeVisible();
  await expect.poll(() => order(page)).toEqual(['draft', 'fix']);
  await expect(row(page, 'fix')).toContainText('11:00');
  await button(page, '修正の詳細').click();
  await button(page, '上へ移動').click();
  await page.reload();
  await expect.poll(() => order(page)).toEqual(['fix', 'draft']);
  expect((await savedPlan(page)).estimates).toEqual(v1.estimates);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('plana.portfolio-plan.v1')!))).toEqual(v1);
  await page.getByRole('link', { name: '以前のワークスペース' }).click();
  await expect(page).toHaveURL(/\/interaction$/);
  await expect(page.getByRole('textbox', { name: 'メモ', exact: true })).toHaveValue(workspace.root.note);
});
