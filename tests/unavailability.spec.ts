import { expect, test, type Page } from '@playwright/test';
import { createInitialWorkspace } from '../src/model';

const RULES_KEY = 'plana.unavailability.v1';
const INTERACTION_KEY = 'plana.interaction.v1';
const weekdays = ['日曜日', '月曜日', '火曜日', '水曜日', '木曜日', '金曜日', '土曜日'];
const settings = (page: Page) => page.getByRole('dialog', { name: '使えない時間', exact: true });
const manualTime = (page: Page) => page.getByRole('combobox', { name: '割り当てる時刻', exact: true });
const today = (page: Page) => page.getByRole('region', { name: '今日の時間', exact: true });
const node = (page: Page) => page.locator('svg [data-node-id="wbs"]');

type Rule = { id: string; label: string; days: number[]; startHour: number; endHour: number; enabled: boolean };
type NewRule = Omit<Rule, 'id' | 'enabled'> & { preset?: '毎日' | '平日（月〜金）' | '土日' };

async function fixedDate(page: Page, day: number) {
  // Construct the timestamp in the browser's local timezone, as the app does.
  const timestamp = await page.evaluate((date) => new Date(2026, 10, date, 12).getTime(), day);
  await page.clock.setFixedTime(timestamp);
}

async function seed(page: Page, rules: Rule[] = [], hours: Record<string, number> = {}) {
  await page.addInitScript(({ rulesKey, interactionKey, workspace, data, assigned }) => {
    if (!localStorage.getItem('plana.workspace.v1')) localStorage.setItem('plana.workspace.v1', JSON.stringify(workspace));
    if (!localStorage.getItem(rulesKey)) localStorage.setItem(rulesKey, JSON.stringify({ version: 1, rules: data }));
    if (!localStorage.getItem(interactionKey)) localStorage.setItem(interactionKey, JSON.stringify({ version: 1, positions: { wbs: { x: 0, y: 0 } }, hours: assigned }));
  }, { rulesKey: RULES_KEY, interactionKey: INTERACTION_KEY, workspace: createInitialWorkspace(), data: rules, assigned: hours });
}

async function storedRules(page: Page): Promise<Rule[]> {
  return page.evaluate((key) => JSON.parse(localStorage.getItem(key) || '{"rules":[]}').rules, RULES_KEY);
}

async function savedInteraction(page: Page) {
  return page.evaluate((key) => JSON.parse(localStorage.getItem(key) || '{}'), INTERACTION_KEY);
}

async function openSettings(page: Page) {
  if (await settings(page).isVisible()) return;
  await expect(page.getByLabel('ノードを動かすグラフ', { exact: true })).toBeVisible();
  const opener = page.getByRole('button', { name: '使えない時間を設定', exact: true });
  if (!(await opener.isVisible())) await page.getByRole('button', { name: '目標と作業を開く', exact: true }).click();
  await opener.click();
  await expect(settings(page)).toBeVisible();
}

async function fillRule(page: Page, rule: NewRule) {
  const dialog = settings(page);
  await dialog.getByRole('textbox', { name: '名前', exact: true }).fill(rule.label);
  await dialog.getByRole('button', { name: rule.preset || '毎日', exact: true }).click();
  if (!rule.preset) {
    for (let day = 0; day < weekdays.length; day++) {
      await dialog.getByRole('checkbox', { name: weekdays[day], exact: true }).setChecked(rule.days.includes(day));
    }
  }
  await dialog.getByRole('combobox', { name: '開始時刻', exact: true }).selectOption(String(rule.startHour));
  await dialog.getByRole('combobox', { name: '終了時刻', exact: true }).selectOption(String(rule.endHour));
}

async function addRule(page: Page, rule: NewRule) {
  await openSettings(page);
  await fillRule(page, rule);
  await settings(page).getByRole('button', { name: '追加する', exact: true }).click();
  await expect.poll(async () => (await storedRules(page)).some((saved) => saved.label === rule.label)).toBe(true);
}

async function closeSettings(page: Page) {
  if (await settings(page).isVisible()) await settings(page).getByRole('button', { name: '閉じる', exact: true }).click();
}

async function showManualTime(page: Page) {
  const summary = page.getByText('時刻を選んで割り当てる', { exact: true });
  if (!(await manualTime(page).isVisible())) await summary.click();
  await expect(manualTime(page)).toBeVisible();
}

async function expectHours(page: Page, blocked: number[], available: number[]) {
  await showManualTime(page);
  for (const hour of blocked) await expect(manualTime(page).locator(`option[value="${hour}"]`)).toBeDisabled();
  for (const hour of available) await expect(manualTime(page).locator(`option[value="${hour}"]`)).toBeEnabled();
}

async function worldPosition(page: Page) {
  return node(page).evaluate((element) => {
    const matrix = (element as SVGGraphicsElement).transform.baseVal.consolidate()!.matrix;
    return { x: matrix.e, y: matrix.f };
  });
}

async function startClockDrag(page: Page) {
  const point = await node(page).evaluate((element) => {
    const screen = new DOMPoint(0, 0).matrixTransform((element as SVGGraphicsElement).getScreenCTM()!);
    return { x: screen.x, y: screen.y };
  });
  await page.mouse.move(point.x, point.y);
  await page.mouse.down();
  const bounds = (await page.getByLabel('ノードを動かすグラフ', { exact: true }).boundingBox())!;
  await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height - 25, { steps: 15 });
  await expect(page.getByRole('group', { name: '時刻を割り当てる時計', exact: true })).toBeVisible();
  const dial = (await page.locator('.drop-clock').boundingBox())!;
  return { x: dial.x + dial.width / 2, y: dial.y + dial.height / 2, radius: dial.width / 2 };
}

async function moveToHour(page: Page, dial: { x: number; y: number; radius: number }, hour: number) {
  const angle = hour / 24 * Math.PI * 2 - Math.PI / 2;
  await page.mouse.move(dial.x + Math.cos(angle) * dial.radius * .72, dial.y + Math.sin(angle) * dial.radius * .72, { steps: 8 });
}

test('使えない時間を追加・変更・無効化・削除でき、既存の予定は警告付きで保持する', async ({ page }, testInfo) => {
  await fixedDate(page, 16); // Monday.
  await seed(page, [], { wbs: 10 });
  await page.goto('/');
  await addRule(page, { label: '授業', days: [1, 2, 3, 4, 5], startHour: 9, endHour: 16, preset: '平日（月〜金）' });
  expect((await storedRules(page))[0]).toMatchObject({ label: '授業', days: [1, 2, 3, 4, 5], startHour: 9, endHour: 16, enabled: true });
  await page.screenshot({ path: testInfo.outputPath('unavailable-settings-desktop.png'), fullPage: true });
  await closeSettings(page);
  await expect(today(page).locator('li').filter({ hasText: 'WBSの修正' })).toContainText('使えない時間と重なっています');
  expect((await savedInteraction(page)).hours.wbs).toBe(10);
  await page.reload();
  await expect(today(page)).toContainText('使えない時間と重なっています');
  await openSettings(page);
  await settings(page).getByRole('button', { name: '授業を編集', exact: true }).click();
  await fillRule(page, { label: '講義', days: [2, 5], startHour: 10, endHour: 17 });
  await settings(page).getByRole('button', { name: '変更する', exact: true }).click();
  await expect.poll(async () => (await storedRules(page))[0]?.label).toBe('講義');
  expect((await storedRules(page))[0]).toMatchObject({ days: [2, 5], startHour: 10, endHour: 17 });
  await fixedDate(page, 17); // Tuesday: the edited custom weekday applies.
  await page.reload();
  await openSettings(page);
  await settings(page).getByRole('checkbox', { name: '講義を有効にする', exact: true }).uncheck();
  await expect.poll(async () => (await storedRules(page))[0]?.enabled).toBe(false);
  await settings(page).getByRole('button', { name: '講義を編集', exact: true }).click();
  await fillRule(page, { label: '講義', days: [2, 5], startHour: 11, endHour: 17 });
  await settings(page).getByRole('button', { name: '変更する', exact: true }).click();
  expect((await storedRules(page))[0]).toMatchObject({ enabled: false, startHour: 11 });
  await closeSettings(page);
  await expectHours(page, [], [10, 16]);
  await openSettings(page);
  await settings(page).getByRole('checkbox', { name: '講義を有効にする', exact: true }).check();
  await closeSettings(page);
  await expectHours(page, [11, 16], [10, 17]);
  await openSettings(page);
  await settings(page).getByRole('button', { name: '講義を削除', exact: true }).click();
  await expect.poll(() => storedRules(page)).toEqual([]);
  await page.reload();
  await openSettings(page);
  await expect(settings(page).getByRole('button', { name: '講義を編集', exact: true })).toHaveCount(0);
});

test('毎日・平日・土日・指定曜日と、開始曜日を基準とする日またぎを適用する', async ({ page }) => {
  await fixedDate(page, 16);
  await seed(page);
  await page.goto('/');
  await addRule(page, { label: '夕食', days: [0, 1, 2, 3, 4, 5, 6], startHour: 18, endHour: 19, preset: '毎日' });
  await addRule(page, { label: '授業', days: [1, 2, 3, 4, 5], startHour: 9, endHour: 16, preset: '平日（月〜金）' });
  await addRule(page, { label: '週末の用事', days: [0, 6], startHour: 10, endHour: 12, preset: '土日' });
  await addRule(page, { label: '水曜の勉強会', days: [3], startHour: 20, endHour: 22 });
  await addRule(page, { label: '金曜の夜勤', days: [5], startHour: 22, endHour: 2 });
  await addRule(page, { label: '土曜の片付け', days: [6], startHour: 23, endHour: 24 });
  await closeSettings(page);
  await expectHours(page, [9, 15, 18], [1, 8, 16, 19, 20, 22]);
  await fixedDate(page, 18); // Wednesday.
  await page.reload();
  await expectHours(page, [9, 18, 20, 21], [19, 22]);
  await fixedDate(page, 20); // Friday: early hours belong to Thursday, not Friday's night shift.
  await page.reload();
  await expectHours(page, [22, 23], [0, 1, 2, 20]);
  await fixedDate(page, 21); // Saturday: the Friday rule continues past midnight.
  await page.reload();
  await expectHours(page, [0, 1, 10, 11, 18, 23], [2, 9, 12, 19, 22]);
  await fixedDate(page, 22); // Sunday: no continuation from a Saturday start.
  await page.reload();
  await expectHours(page, [10, 11, 18], [0, 1, 2, 9, 12, 22]);
});

test('手動の時刻選択は使えない時間を飛ばし、送信を直接発生させても割り当てを防ぐ', async ({ page }) => {
  await fixedDate(page, 16);
  await seed(page, [{ id: 'school', label: '授業', days: [1, 2, 3, 4, 5], startHour: 9, endHour: 17, enabled: true }]);
  await page.goto('/');
  await expectHours(page, [9, 10, 16], [8, 17]);
  await manualTime(page).selectOption('8');
  await manualTime(page).focus();
  await manualTime(page).press('ArrowDown');
  await expect(manualTime(page)).toHaveValue('17');
  await page.getByRole('button', { name: '割り当てる', exact: true }).click();
  await expect.poll(async () => (await savedInteraction(page)).hours.wbs).toBe(17);
  await manualTime(page).evaluate((element) => {
    const select = element as HTMLSelectElement;
    select.value = '10';
    select.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await expect(page.getByRole('button', { name: '割り当てる', exact: true })).toBeDisabled();
  await manualTime(page).evaluate((element) => (element as HTMLSelectElement).form!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
  expect((await savedInteraction(page)).hours.wbs).toBe(17);
  await expect(today(page)).toContainText('17:00');
});

test('時計の使えない帯では位置と以前の時刻を復元し、空いている時刻へは続けて落とせる', async ({ page }, testInfo) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await fixedDate(page, 16);
  await seed(page, [{ id: 'school', label: '授業', days: [1, 2, 3, 4, 5], startHour: 9, endHour: 17, enabled: true }], { wbs: 8 });
  await page.goto('/');
  const before = await worldPosition(page);
  const firstDial = await startClockDrag(page);
  await expect(page.locator('.clock-unavailable-sector[data-hour="10"]')).toBeVisible();
  await expect(page.locator('.drop-clock .unavailable[data-hour="10"]')).toBeVisible();
  await moveToHour(page, firstDial, 10);
  await expect(page.locator('.clock-readout')).toContainText('10:00');
  await expect(page.locator('.clock-readout')).toContainText('選べません');
  await expect(page.locator('.clock-readout')).toContainText('授業');
  await page.screenshot({ path: testInfo.outputPath('unavailable-clock.png'), fullPage: true });
  await page.mouse.up();
  await expect(page.getByRole('group', { name: '時刻を割り当てる時計', exact: true })).toBeHidden();
  expect(await worldPosition(page)).toEqual(before);
  expect((await savedInteraction(page)).positions.wbs).toEqual({ x: 0, y: 0 });
  expect((await savedInteraction(page)).hours.wbs).toBe(8);
  const nextDial = await startClockDrag(page);
  await moveToHour(page, nextDial, 10);
  await expect(page.locator('.clock-readout')).toContainText('選べません');
  await moveToHour(page, nextDial, 18);
  await expect(page.locator('.clock-readout')).not.toContainText('選べません');
  await page.mouse.up();
  await expect.poll(async () => (await savedInteraction(page)).hours.wbs).toBe(18);
  expect(await worldPosition(page)).toEqual(before);
  expect((await savedInteraction(page)).positions.wbs).toEqual({ x: 0, y: 0 });
  expect(errors).toEqual([]);
});

test('390pxの画面でも設定の曜日と時刻を変更でき、ダイアログがはみ出さない', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await fixedDate(page, 16);
  await seed(page);
  await page.goto('/');
  await addRule(page, { label: '睡眠', days: [0, 1, 2, 3, 4, 5, 6], startHour: 23, endHour: 7, preset: '毎日' });
  await openSettings(page);
  await settings(page).getByRole('button', { name: '睡眠を編集', exact: true }).click();
  await expect(settings(page).getByRole('combobox', { name: '開始時刻', exact: true })).toHaveValue('23');
  await expect(settings(page).getByRole('combobox', { name: '終了時刻', exact: true })).toHaveValue('7');
  const bounds = (await settings(page).boundingBox())!;
  expect(bounds.x).toBeGreaterThanOrEqual(0);
  expect(bounds.x + bounds.width).toBeLessThanOrEqual(390);
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath('unavailable-settings-mobile.png'), fullPage: true });
  await settings(page).getByRole('button', { name: '閉じる', exact: true }).click();
  await expect(settings(page)).toBeHidden();
});

test('曜日なしや同じ開始・終了時刻を保存せず、Escapeで閉じると設定ボタンへ戻る', async ({ page }) => {
  await fixedDate(page, 16);
  await seed(page);
  await page.goto('/');
  await openSettings(page);
  await fillRule(page, { label: '予定', days: [], startHour: 9, endHour: 17 });
  await settings(page).getByRole('button', { name: '追加する', exact: true }).click();
  await expect(settings(page).getByRole('alert')).toContainText('曜日を1つ以上');
  expect(await storedRules(page)).toEqual([]);
  await fillRule(page, { label: '予定', days: [1, 2, 3, 4, 5], startHour: 10, endHour: 10, preset: '平日（月〜金）' });
  await settings(page).getByRole('button', { name: '追加する', exact: true }).click();
  await expect(settings(page).getByRole('alert')).toContainText('開始時刻と終了時刻を変えて');
  expect(await storedRules(page)).toEqual([]);
  await page.keyboard.press('Escape');
  await expect(settings(page)).toBeHidden();
  await expect(page.getByRole('button', { name: '使えない時間を設定', exact: true })).toBeFocused();
  await openSettings(page);
  await expect(settings(page).getByRole('textbox', { name: '名前', exact: true })).toHaveValue('');
});
