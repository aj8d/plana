import { expect, test, type Page } from '@playwright/test';
import { addRoadmap, blankPlanner, draftTask, openPlanner, personalKey, taskRecord, type Personal } from '../src/tabs/personal';

const day = '2027-01-05';
const action = '入力欄と送信ボタンをつなぐ';
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const read = (page: Page) => page.evaluate(key => JSON.parse(localStorage.getItem(key)!) as Personal, personalKey);
const home = (page: Page) => page.getByRole('region', { name: 'ホーム', exact: true });

test.use({ timezoneId: 'Asia/Tokyo', reducedMotion: 'reduce' });
async function open(page: Page, minutes = 0) {
  const data = addRoadmap(blankPlanner(day), day, {
    goal: '卒業制作', purpose: '', steps: ['設計', '実装', 'テスト'], current: 1,
    action, target: 'メールアドレスが取得できる', period: 'morning', closeEarlier: true,
  });
  data.preferences = { startPage: 'home', showLastReport: true, checkInMinutes: minutes };
  const first = data.tasks.find(t => t.active)!;
  const next = data.tasks.find(t => t.title === 'テスト')!;
  next.day = true;
  for (const name of ['入力を確認する', 'エラーを確認する']) {
    data.tasks.push(taskRecord(data, draftTask(data, name, next, day)));
  }
  data.groups[1].ids.push(first.key, next.key);
  let value = '';
  openPlanner({ getItem: () => null, setItem: (_, raw) => { value = raw; } }).save(data);
  await page.clock.install({ time: new Date(day + 'T09:00:00+09:00') });
  const seed = await page.addInitScript(({ key, value }) => localStorage.setItem(key, value), { key: personalKey, value });
  await page.goto('/');
  await seed.dispose();
  await expect(home(page).getByRole('heading', { level: 1 })).toHaveText(action);
  return { first, next };
}

test('ホームの下書きと報告を詳細で共有し、中断後も前日の予定を変えずに再開する', async ({ page }) => {
  const { first } = await open(page);
  await expect(home(page)).toContainText('メールアドレスが取得できる');
  await button(page, '作業を報告').click();
  const field = home(page).getByRole('textbox');
  await field.fill('メール欄は完成');
  await field.press('Shift+Enter');
  await field.pressSequentially('Next');
  await field.press('Escape');
  await button(page, action).click();
  await button(page, '作業報告（0件）').click();
  await expect(page.locator('#report-text')).toHaveValue('メール欄は完成\nNext');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await button(page, '作業を報告').click();
  await field.fill('メール欄は完成。次は送信ボタン。');
  await field.press('Enter');
  await expect(home(page)).toContainText('報告を保存しました');
  await expect(home(page).locator('#home-last .report-count')).toHaveText('1');
  await button(page, action).click();
  await button(page, '作業報告（1件）').click();
  await expect(page.locator('#report-list')).toContainText('次は送信ボタン');
  await expect(page.locator('#report-text')).toBeEmpty();
  const saved = (await read(page)).journal.entries[day];

  await page.clock.setSystemTime(new Date('2027-01-08T10:00:00+09:00'));
  await page.reload();
  await expect(home(page)).toContainText('次は送信ボタン');
  await expect(home(page).locator('#home-last .report-count')).toHaveText('1');
  await button(page, '続きから始める').click();
  await button(page, '戻る').click();
  expect((await read(page)).groups.every(g => !g.ids.length)).toBe(true);
  await button(page, '続きから始める').click();
  await home(page).getByRole('button', { name: /^午後/ }).click();
  const data = await read(page);
  expect(data.groups[1].ids).toEqual([first.key]);
  expect(data.journal.entries[day]).toEqual(saved);
  await home(page).getByRole('button', { name: '予定を編集' }).click();
  await expect(page.locator('.assigned .entry-name')).toHaveText([action]);
  await page.reload();
  await expect(button(page, '作業を報告')).toBeVisible();
});

test('今日の予定から直接切り替え、選んだ子だけを完了し、取り消せる', async ({ page }) => {
  const { next } = await open(page);
  const before = await read(page);
  await home(page).locator('.home-next').click();
  await expect(home(page).locator('[data-pick]')).toHaveCount(2);
  await home(page).getByRole('button', { name: /テスト/ }).click();
  await page.reload();
  await expect(home(page).getByRole('heading')).toHaveText('テスト');
  await button(page, 'ノード').click();
  await expect(page.locator('#tree')).toContainText('現在地　テスト');
  await button(page, 'ホーム').click();
  await button(page, '完了').click();
  const chosen = page.getByRole('checkbox', { name: '入力を確認する' });
  await chosen.check();
  await button(page, '設定').click();
  await page.getByRole('checkbox', { name: '前回の報告を表示' }).uncheck();
  await page.keyboard.press('Escape');
  await expect(chosen).toBeChecked();
  await button(page, '完了').click();
  const after = await read(page);
  expect(after.groups).toEqual(before.groups);
  expect(after.tasks.filter(t => t.done).map(t => t.title)).toEqual(['設計', 'テスト', '入力を確認する']);
  expect(after.tasks.find(t => t.key === next.key)?.doneOn).toBe(day);
  await button(page, '取り消す').click();
  await expect(home(page).getByRole('heading')).toHaveText('テスト');
  const reverted = await read(page);
  expect(reverted.tasks.filter(t => t.done).map(t => t.title)).toEqual(['設計']);
  expect(reverted.tasks.find(t => t.key === next.key)?.doneOn).toBeFalsy();
  await button(page, '完了').click();
  await button(page, '完了').click();
  await button(page, '次の作業へ').click();
  await expect(home(page).getByRole('heading')).toHaveText(action);
  await button(page, '完了').click();
  await page.reload();
  await expect(home(page)).toContainText('今日の予定はすべて完了しました');
});

test('進捗確認は作業中のみ表示し、あとで・入力中・オフを尊重する', async ({ page }) => {
  await open(page, 1);
  const check = home(page).getByText('どこまで進みましたか？');
  await page.clock.fastForward(61_000);
  await expect(check).toBeVisible();
  await button(page, 'あとで').click();
  await expect(check).toBeHidden();
  await page.clock.fastForward(61_000);
  await expect(check).toBeVisible();
  await button(page, '作業を報告').click();
  await page.clock.fastForward(61_000);
  await expect(check).toBeHidden();
  await button(page, '戻る').click();
  await button(page, '設定').click();
  await page.getByRole('checkbox', { name: '進捗確認' }).uncheck();
  await page.keyboard.press('Escape');
  await page.clock.fastForward(120_000);
  await expect(check).toBeHidden();
});

test('別タブで更新されたら報告の下書きと完了前の状態を保つ', async ({ page }) => {
  await open(page);
  const other = await read(page);
  other.tasks[0].title = '別のタブで変更';
  await page.evaluate(({ key, other }) => localStorage.setItem(key, JSON.stringify(other)), { key: personalKey, other });
  await button(page, '作業を報告').click();
  const field = home(page).getByRole('textbox');
  await field.fill('消さないで');
  await field.press('Enter');
  await expect(home(page).getByRole('alert')).toBeVisible();
  await expect(field).toHaveValue('消さないで');
  await button(page, '戻る').click();
  await button(page, '完了').click();
  await expect(home(page).getByRole('alert')).toBeVisible();
  await expect(home(page).getByRole('heading')).toHaveText(action);
  await button(page, '作業を報告').click();
  await expect(field).toHaveValue('消さないで');
  expect(await read(page)).toEqual(other);
});
