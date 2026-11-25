import { expect, test, type Page } from '@playwright/test';
import { createInitialWorkspace } from '../src/model';

const RULES_KEY = 'plana.unavailability.v1';
const INTERACTION_KEY = 'plana.interaction.v1';
const weekdays = ['日曜日', '月曜日', '火曜日', '水曜日', '木曜日', '金曜日', '土曜日'];
const settings = (page: Page) => page.getByRole('dialog', { name: '使えない時間', exact: true });
const today = (page: Page) => page.getByRole('region', { name: '今日の時間', exact: true });

const hourSlot = (page: Page, hour: number) => today(page).getByRole('button', { name: `${String(hour).padStart(2, '0')}:00に割り当てる`, exact: true });
const hourRow = (page: Page, hour: number) => today(page).locator(`[data-schedule-hour="${hour}"]`);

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

async function openToday(page: Page) {
  if (!(await today(page).isVisible())) await page.getByRole('button', { name: '今日の時間', exact: true }).click();
  await expect(today(page)).toBeVisible();
}

async function openSettings(page: Page) {
  if (await settings(page).isVisible()) return;
  await expect(page.getByLabel('ノードを動かすグラフ', { exact: true })).toBeVisible();
  await openToday(page);
  await page.getByRole('button', { name: '使えない時間を設定', exact: true }).click();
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

async function expectHours(page: Page, blocked: number[], available: number[]) {
  await openToday(page);
  for (const hour of blocked) await expect(hourSlot(page, hour)).toBeDisabled();
  for (const hour of available) await expect(hourSlot(page, hour)).toBeEnabled();
}

test('使えない時間を追加・変更・無効化・削除でき、既存の予定は警告付きで保持する', async ({ page }, testInfo) => {
  await fixedDate(page, 16); // Monday.
  await seed(page, [], { wbs: 10 });
  await page.goto('/interaction');
  await addRule(page, { label: '授業', days: [1, 2, 3, 4, 5], startHour: 9, endHour: 16, preset: '平日（月〜金）' });
  expect((await storedRules(page))[0]).toMatchObject({ label: '授業', days: [1, 2, 3, 4, 5], startHour: 9, endHour: 16, enabled: true });
  await page.screenshot({ path: testInfo.outputPath('unavailable-settings-desktop.png'), fullPage: true });
  await closeSettings(page);
  await expect(hourRow(page, 10)).toContainText('WBSの修正');
  await expect(hourRow(page, 10)).toContainText('使えない時間と重なっています');
  await expect(page.getByRole('complementary', { name: '選択中のノード', exact: true }).getByText('使えない時間と重なっています', { exact: true })).toHaveCount(0);
  expect((await savedInteraction(page)).hours.wbs).toBe(10);
  await page.reload();
  await expect(today(page)).toBeHidden();
  await openToday(page);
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
  await page.goto('/interaction');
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

test('時刻行をキーボードで選び、使えない時間を飛ばして割り当てる', async ({ page }) => {
  await fixedDate(page, 16);
  await seed(page, [{ id: 'school', label: '授業', days: [1, 2, 3, 4, 5], startHour: 9, endHour: 17, enabled: true }]);
  await page.goto('/interaction');
  await expectHours(page, [9, 10, 16], [8, 17]);
  await hourSlot(page, 8).focus();
  await page.keyboard.press('Tab');
  await expect(hourSlot(page, 17)).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(hourRow(page, 17)).toContainText('WBSの修正');
  expect((await savedInteraction(page)).hours.wbs).toBe(17);
});

test('終日使えない日は各時刻を無効にし、既存予定とメモは保ったまま編集できる', async ({ page }) => {
  await fixedDate(page, 16);
  await seed(page, [{ id: 'day-off', label: '終日の用事', days: [1], startHour: 0, endHour: 24, enabled: true }], { wbs: 8 });
  await page.goto('/interaction');
  await openToday(page);
  await expect(today(page).getByRole('button', { name: /に割り当てる$/, disabled: true })).toHaveCount(24);
  await expect(today(page)).toContainText('今日は選べる時刻がありません。');
  await expect(hourRow(page, 8)).toContainText('使えない時間と重なっています');
  await page.keyboard.press('Escape');
  await expect(today(page)).toBeHidden();
  await page.getByRole('textbox', { name: 'メモ', exact: true }).fill('翌日に再開するための手がかり');
  await openToday(page);
  expect((await savedInteraction(page)).hours.wbs).toBe(8);
  const coordinates = (await savedInteraction(page)).positions;
  await openSettings(page);
  await settings(page).getByRole('checkbox', { name: '終日の用事を有効にする', exact: true }).uncheck();
  await closeSettings(page);
  await expect(hourSlot(page, 18)).toBeEnabled();
  await hourSlot(page, 18).click();
  await expect.poll(async () => (await savedInteraction(page)).hours.wbs).toBe(18);
  expect((await savedInteraction(page)).positions).toEqual(coordinates);
  await page.reload();
  await expect(page.getByRole('textbox', { name: 'メモ', exact: true })).toHaveValue('翌日に再開するための手がかり');
  await openToday(page);
  await expect(hourRow(page, 18)).toContainText('WBSの修正');
  await expect(today(page)).not.toContainText('使えない時間と重なっています');
});

test('予定表を開いて作業をドラッグすると開始時刻だけが変わり、対象外のドロップや取り消しでは何も変わらない', async ({ page }) => {
  await fixedDate(page, 16);
  await seed(page, [{ id: 'class', label: '授業', days: [1], startHour: 10, endHour: 11, enabled: true }], { wbs: 8 });
  await page.goto('/interaction');
  await openToday(page);
  const node = page.locator('[data-node-id="screen-flow"]');
  const graph = page.getByLabel('ノードを動かすグラフ', { exact: true });
  const before = await savedInteraction(page);
  const renderedPositions = () => graph.locator('[data-node-id]').evaluateAll(elements =>
    elements.map(element => [element.getAttribute('data-node-id'), element.getAttribute('transform')]));
  const layout = await renderedPositions();

  async function startDrag() {
    const start = await node.evaluate(element => {
      const point = new DOMPoint().matrixTransform((element as SVGGraphicsElement).getScreenCTM()!);
      return { x: point.x, y: point.y };
    });
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.mouse.move(start.x + 15, start.y + 15, { steps: 3 });
  }

  async function dragToHour(hour: number) {
    const row = hourRow(page, hour);
    await row.evaluate(element => element.scrollIntoView({ block: 'center' }));
    const bounds = (await row.boundingBox())!;
    await startDrag();
    await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2, { steps: 12 });
  }

  await dragToHour(8);
  await expect(hourRow(page, 8)).toHaveAttribute('data-over', 'true');
  expect(await renderedPositions()).toEqual(layout);
  await page.mouse.up();
  await expect(hourRow(page, 8)).toContainText('画面遷移図の修正');
  await expect(hourRow(page, 8)).toContainText('WBSの修正');
  const placed = { ...before, hours: { wbs: 8, 'screen-flow': 8 } };
  expect(await savedInteraction(page)).toEqual(placed);

  await dragToHour(10);
  await expect(hourRow(page, 10)).toHaveAttribute('data-blocked', 'true');
  await page.mouse.up();
  expect(await savedInteraction(page)).toEqual(placed);

  await startDrag();
  const canvas = (await graph.boundingBox())!;
  await page.mouse.move(canvas.x + 32, canvas.y + 32, { steps: 8 });
  await page.mouse.up();
  expect(await savedInteraction(page)).toEqual(placed);

  await dragToHour(9);
  await page.keyboard.press('Escape');
  await page.mouse.up();
  expect(await savedInteraction(page)).toEqual(placed);
  expect(await renderedPositions()).toEqual(layout);
});

test('予定表の作業を別の時刻へ移せて、解除や翌日の再開でも作業と配置を保てる', async ({ page }) => {
  await fixedDate(page, 16);
  await seed(page, [], { wbs: 8, 'screen-flow': 8 });
  await page.goto('/interaction');
  await openToday(page);
  const assigned = hourRow(page, 8).getByRole('button', { name: 'WBSの修正', exact: true });
  const coordinates = (await savedInteraction(page)).positions;
  await assigned.dragTo(hourRow(page, 9));
  await expect(hourRow(page, 9)).toContainText('WBSの修正');
  await expect(hourRow(page, 8)).toContainText('画面遷移図の修正');
  await expect(hourRow(page, 8)).not.toContainText('WBSの修正');
  await hourRow(page, 8).getByRole('button', { name: '画面遷移図の修正の時刻を解除', exact: true }).click();
  await expect.poll(async () => (await savedInteraction(page)).hours).toEqual({ wbs: 9 });
  await page.reload();
  await openToday(page);
  await expect(hourRow(page, 9)).toContainText('WBSの修正');
  await fixedDate(page, 17);
  await page.reload();
  await openToday(page);
  expect((await savedInteraction(page)).hours).toEqual({});
  expect((await savedInteraction(page)).positions).toEqual(coordinates);
  await expect(page.getByRole('button', { name: 'WBSの修正を動かす', exact: true })).toBeVisible();
});

test('390pxの画面でも設定の曜日と時刻を変更でき、ダイアログがはみ出さない', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await fixedDate(page, 16);
  await seed(page);
  await page.goto('/interaction');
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
  await page.goto('/interaction');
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
