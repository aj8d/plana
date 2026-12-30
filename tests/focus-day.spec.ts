import { expect, test, type Page } from '@playwright/test';
import { openFocus } from './focus-model';

const login = 'ログイン画面の見た目を整える';
const connect = '入力欄と送信ボタンをつなぐ';
const verify = 'ログインの動作を確認する';
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const region = (page: Page, name: string) => page.getByRole('region', { name, exact: true });
test.use({ timezoneId: 'Asia/Tokyo' });

test('ドラッグで候補を配置し、別の時間帯へ移しても二重に登録されない', async ({ page }) => {
  await openFocus(page);
  await button(page, '今日の予定').click();
  const candidates = region(page, '未配置の候補');
  const morning = region(page, '午前');
  const afternoon = region(page, '午後');
  const grip = { sourcePosition: { x: 10, y: 12 } };
  await candidates.getByRole('listitem').filter({ hasText: login }).dragTo(morning, grip);
  await expect(candidates).not.toContainText(login);
  await morning.getByRole('listitem').filter({ hasText: login }).dragTo(afternoon, grip);
  await expect(afternoon).toContainText(login);
  await expect(morning).not.toContainText(login);
  await expect(button(page, login + 'を候補に戻す')).toHaveCount(1);
});

test('タスクの順序や時間帯を変えても、固定予定と休憩は保存される', async ({ page }) => {
  await openFocus(page);
  await button(page, '今日の予定').click();
  const candidates = region(page, '未配置の候補');
  const morning = region(page, '午前');
  const afternoon = region(page, '午後');
  const evening = region(page, '夜');
  await expect(candidates).toContainText(login);
  await expect(candidates).not.toContainText('画面レイアウトを決める');

  await button(page, '固定予定を追加').click();
  await page.getByLabel('固定する時刻').fill('14:00');
  await page.getByLabel('固定予定の名前').fill('卒制レビュー');
  await button(page, '固定する').click();
  await expect(afternoon).toContainText('卒制レビュー');

  await button(page, login + 'を午前に追加').click();
  await expect(candidates).not.toContainText(login);
  await button(page, '午前に休憩を追加').click();
  const rows = morning.getByRole('button', { name: /を下へ$/ });
  await expect(rows.first()).toHaveAccessibleName(login + 'を下へ');
  await button(page, login + 'を下へ').press('Enter');
  await expect(rows.first()).toHaveAccessibleName('休憩を下へ');
  await page.getByRole('combobox', { name: login + 'の時間帯' }).selectOption('evening');
  await expect(morning).not.toContainText(login);
  await expect(evening).toContainText(login);

  await page.reload();
  await button(page, '今日の予定').click();
  await expect(morning.getByRole('button', { name: '休憩を外す' })).toBeVisible();
  await expect(afternoon).toContainText('14:00');
  await expect(afternoon).toContainText('卒制レビュー');
  await expect(evening).toContainText(login);
  await expect(button(page, login + 'を候補に戻す')).toHaveCount(1);
  await button(page, login + 'を候補に戻す').click();
  await expect(candidates).toContainText(login);
  await expect(evening).not.toContainText(login);
});

test('提案は採用したときだけ追加され、自分で置いた作業を残したまま次の作業を始められる', async ({ page }) => {
  await page.addInitScript(({ connect, verify }) => {
    Object.defineProperty(window, 'LanguageModel', { value: {
      availability: async () => 'available',
      create: async () => ({
        destroy() {},
        async prompt(input: string, { responseConstraint }: { responseConstraint: { required: string[] } }) {
          performance.mark('day-proposal');
          if (!responseConstraint.required.includes('placements')) throw new Error('Missing placement schema');
          const { candidates } = JSON.parse(input);
          const number = (name: string) => candidates.find((c: { title: string }) => c.title === name).taskNumber;
          return JSON.stringify({ placements: [
            { taskNumber: number(connect), period: 'afternoon' },
            { taskNumber: number(verify), period: 'evening' },
          ] });
        },
      }),
    } });
  }, { connect, verify });

  // Reopen the same sample a few days later so both next steps have become eligible.
  await page.clock.setFixedTime(new Date('2024-02-29T08:00:00+09:00'));
  await page.goto('/prototype/focus-home');
  await expect(page.locator('[aria-current="step"]')).toContainText(login);
  await expect.poll(() => page.evaluate(() => localStorage.getItem('plana.focus.v1.sample'))).not.toBeNull();
  await page.clock.setFixedTime(new Date('2024-03-03T08:00:00+09:00'));
  await page.reload();
  await button(page, '今日の予定').click();
  await button(page, login + 'を午前に追加').click();
  await expect(region(page, '午前')).toContainText(login);
  const before = await page.evaluate(() => localStorage.getItem('plana.focus.v1.sample'));
  expect(await page.evaluate(() => performance.getEntriesByName('day-proposal').length)).toBe(0);
  await button(page, '並べ方を提案').click();
  await expect(button(page, 'まとめて追加')).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('plana.focus.v1.sample'))).toBe(before);
  await expect(region(page, '午後')).not.toContainText(connect);
  await expect(region(page, '夜')).not.toContainText(verify);
  await button(page, 'まとめて追加').click();
  await expect(region(page, '午前')).toContainText(login);
  await expect(region(page, '午後')).toContainText(connect);
  await expect(region(page, '夜')).toContainText(verify);
  await button(page, connect + 'を始める').click();
  await expect(page.locator('[aria-current="step"]')).toContainText(connect);
});
