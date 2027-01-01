import { expect, test, type Locator, type Page } from '@playwright/test';
import { addRoadmap, blankPlanner, draftTask, personalKey, taskRecord } from '../src/tabs/personal';

const day = '2027-01-05';
const parent = '単体テスト';
const child = '必要な項目を洗い出す';
const sibling = 'テストを実行する';
const grandchild = '実行結果を確認する';
const button = (scope: Page | Locator, name: string) => scope.getByRole('button', { name, exact: true });
const editors = (page: Page) => page.locator('.task-editor:visible');
const editor = (page: Page, title: string) => page.getByRole('region', { name: title, exact: true });
const openChild = (page: Page, title: string) => editor(page, parent).locator('.child-open', { hasText: title });
const memo = (panel: Locator) => panel.getByRole('textbox', { name: 'メモ', exact: true });

test.use({ timezoneId: 'Asia/Tokyo', reducedMotion: 'reduce', viewport: { width: 1280, height: 800 } });
test.beforeEach(async ({ page }) => {
  const data = addRoadmap(blankPlanner(day), day, {
    goal: 'アプリ作成', purpose: '', steps: ['コーディング', parent], current: 1,
    action: child, target: '', period: 'morning', closeEarlier: false,
  });
  data.journal.entries[day] = [];
  const phase = data.tasks.find(t => t.title === parent)!;
  const next = taskRecord(data, draftTask(data, sibling, phase, day));
  data.tasks.push(next, taskRecord(data, draftTask(data, grandchild, next, day)));
  await page.clock.setFixedTime(new Date(day + 'T09:00:00+09:00'));
  const script = await page.addInitScript(({ key, data }) => localStorage.setItem(key, JSON.stringify(data)),
    { key: personalKey, data });
  await page.goto('/');
  await script.dispose();
  await openParent(page);
});

async function openParent(page: Page) {
  await button(page, 'ノード').click();
  await page.getByRole('button', { name: /^単体テスト、/ }).click();
  await expect(editor(page, parent)).toBeVisible();
}

async function expectSideBySide(left: Locator, right: Locator) {
  await expect(left).toBeInViewport({ ratio: 0.99 });
  await expect(right).toBeInViewport({ ratio: 0.99 });
  const a = (await left.boundingBox())!;
  const b = (await right.boundingBox())!;
  expect(a.x + a.width).toBeLessThan(b.x);
}

test('親を残して隣の子を切り替え、子だけを閉じても各メモを保持する', async ({ page }) => {
  const phase = editor(page, parent);
  await memo(phase).fill('親のメモ');
  await openChild(page, child).press('Enter');
  await expect(editors(page)).toHaveCount(2);
  await memo(editor(page, child)).fill('子のメモ');
  await openChild(page, sibling).click();
  await expect(editors(page)).toHaveCount(2);
  await expect(editor(page, child)).toBeHidden();
  await expect(openChild(page, sibling)).toHaveAttribute('aria-expanded', 'true');
  await expect(openChild(page, child)).toHaveAttribute('aria-expanded', 'false');
  await expect(memo(editor(page, sibling))).toBeEmpty();
  await expect(memo(phase)).toHaveValue('親のメモ');
  await button(editor(page, sibling), '閉じる').click();
  await expect(editors(page)).toHaveCount(1);
  await expect(phase).toBeVisible();
  await expect(openChild(page, sibling)).toBeFocused();

  await page.reload();
  await openParent(page);
  await openChild(page, child).click();
  await expect(memo(phase)).toHaveValue('親のメモ');
  await expect(memo(editor(page, child))).toHaveValue('子のメモ');
});

for (const [role, target] of [['親', parent], ['子', child]]) {
  test(`${role}の期限を押すと反対側だけがカレンダーに替わり、${role}の期限だけが変わる`, async ({ page }) => {
    await openChild(page, child).click();
    await expect(editors(page)).toHaveCount(2);
    const owner = editor(page, target);
    const other = editor(page, target === parent ? child : parent);
    const before = (await owner.boundingBox())!;
    const left = before.x < (await other.boundingBox())!.x;
    await expectSideBySide(left ? owner : other, left ? other : owner);
    await button(owner, '期限').click();
    const calendar = page.getByRole('dialog', { name: '期限を選択' });
    await expect(editors(page)).toHaveCount(1);
    await expect(other).toBeHidden();
    expect((await owner.boundingBox())!.x).toBeCloseTo(before.x);
    await expectSideBySide(left ? owner : calendar, left ? calendar : owner);
    await calendar.getByRole('button', { name: /^2027年1月6日 / }).click();
    await button(calendar, 'カレンダーを閉じる').click();
    await expect(editors(page)).toHaveCount(1);
    await expect(owner.getByRole('button', { name: /^期限\s+2027\/1\/6$/ })).toBeVisible();

    await page.reload();
    await openParent(page);
    await openChild(page, child).click();
    await expect(owner.getByRole('button', { name: /^期限\s+2027\/1\/6$/ })).toBeVisible();
    await expect(button(other, '期限')).toBeVisible();
  });
}

test('孫の詳細と作業報告はそれぞれ反対側に開き、Escで開いた行に戻る', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await openChild(page, sibling).click();
  const task = editor(page, sibling);
  await expect(task).toHaveCSS('animation-name', 'show-task-panel');
  const next = task.locator('.child-open', { hasText: grandchild });
  const original = (await task.boundingBox())!;
  await next.click();
  await expect(editors(page)).toHaveCount(2);
  await expect(editor(page, parent)).toBeHidden();
  await expect(editor(page, grandchild)).toBeVisible();
  await expect(next).toHaveAttribute('aria-expanded', 'true');
  await page.keyboard.press('Escape');
  await expect(next).toBeFocused();
  await expect(editors(page)).toHaveCount(1);

  await next.click();
  const owner = editor(page, grandchild);
  const left = (await owner.boundingBox())!.x < original.x;
  await button(owner, '作業報告（0件）').click();
  const reports = page.getByRole('dialog', { name: '作業報告', exact: true });
  await expectSideBySide(left ? owner : reports, left ? reports : owner);
  await expect(editors(page)).toHaveCount(1);
  await reports.getByRole('textbox').fill('結果を確認した');
  await reports.getByRole('textbox').press('Enter');
  await page.keyboard.press('Escape');
  await expect(button(owner, '作業報告（1件）')).toBeFocused();
});

test('開いた子の名前・重み・完了は親にも反映され、親を閉じても子は残る', async ({ page }) => {
  await openChild(page, child).click();
  const phase = editor(page, parent);
  const renamed = '検証項目の整理';
  await editor(page, child).getByRole('textbox', { name: 'タスク名' }).fill(renamed);
  const task = editor(page, renamed);
  await task.getByRole('button', { name: /簡単.*25%/ }).click();
  await expect(openChild(page, renamed)).toContainText('25%');
  await button(task, '完了にする').click();
  await expect(phase.locator('.child-tasks .live-progress')).toContainText('33.3%');
  await expect(task.locator('.parent-meter')).toContainText('33.3%');
  await button(phase, '閉じる').click();
  await expect(editors(page)).toHaveCount(1);
  await expect(button(task, '未完了に戻す')).toBeVisible();
});

test('追加途中に親の期限を開いても下書きは残り、子の期限は追加時だけ保存する', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const phase = editor(page, parent);
  const add = button(phase, '子タスク');
  const draft = editor(page, '新しいタスク');
  const title = draft.getByRole('textbox', { name: '新しいタスク名' });
  const snapshot = () => page.evaluate(key => localStorage.getItem(key), personalKey);
  const before = await snapshot();
  await add.click();
  await expect(draft).toHaveCSS('animation-name', 'show-task-panel');
  await title.fill('表示崩れを確認');
  await memo(draft).fill('表の右端を確認する');
  await button(phase, '期限').click();
  await expect(draft).toBeHidden();
  await button(page, 'カレンダーを閉じる').click();
  await add.click();
  await expect(title).toHaveValue('表示崩れを確認');
  await expect(memo(draft)).toHaveValue('表の右端を確認する');
  await button(draft, '期限').click();
  await expect(phase).toBeHidden();
  const calendar = page.getByRole('dialog', { name: '期限を選択' });
  const left = (await draft.boundingBox())!.x < (await calendar.boundingBox())!.x;
  await expectSideBySide(left ? draft : calendar, left ? calendar : draft);
  await page.getByRole('button', { name: /^2027年1月6日 / }).click();
  await button(page, 'カレンダーを閉じる').click();
  await expect(phase).toBeVisible();
  expect(await snapshot()).toBe(before);
  await title.press('Control+Enter');
  await expect(openChild(page, '表示崩れを確認')).toHaveAttribute('aria-expanded', 'true');
  await expect(editors(page)).toHaveCount(2);
  await page.reload();
  await openParent(page);
  await openChild(page, '表示崩れを確認').click();
  await expect(editor(page, '表示崩れを確認').getByRole('button', { name: /^期限\s+2027\/1\/6$/ })).toBeVisible();
  await expect(button(phase, '期限')).toBeVisible();
});

test('親の操作で子を確定せず、子の追加後は削除対象を再確認する', async ({ page }) => {
  const owner = editor(page, parent);
  await button(owner, '子タスク').click();
  const draft = editor(page, '新しいタスク');
  const title = draft.getByRole('textbox', { name: '新しいタスク名' });
  await title.fill('再確認');
  await memo(owner).press('Control+Enter');
  await expect(title).toBeFocused();
  await expect(openChild(page, '再確認')).toHaveCount(0);
  await button(owner, 'ゴミ箱へ移動').click();
  await expect(button(owner, '4件を移動')).toBeVisible();
  await button(draft, '追加').click();
  await expect(button(owner, '4件を移動')).toBeHidden();
  await button(owner, 'ゴミ箱へ移動').click();
  await expect(button(owner, '5件を移動')).toBeVisible();
  await expect(owner.locator('.multi-list')).toContainText('再確認');
});

test('親の設定を開いたまま子を閉じても、キーボードで設定から親子の詳細に戻れる', async ({ page }) => {
  await openChild(page, child).click();
  const phase = editor(page, parent);
  await button(phase, '重みの設定').click();
  await button(editor(page, child), '閉じる').click();
  await expect(phase.locator('.back-panel')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(button(phase, '重みの設定')).toBeFocused();
  await openChild(page, child).click();
  await button(editor(page, child), 'ゴミ箱へ移動').click();
  await button(editor(page, child), '1件を移動').click();
  await expect(editors(page)).toHaveCount(1);
  await expect(openChild(page, child)).toBeHidden();
  await expect(openChild(page, sibling)).toBeVisible();
  await expect(phase.locator('.child-tasks .live-progress')).toContainText('0 / 1');
});
