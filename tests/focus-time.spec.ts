import { expect, test } from '@playwright/test';
import { openFocus } from './focus-model';

// openFocus fixes the browser clock at 10:00 UTC.
test.use({ timezoneId: 'UTC' });

test('タスクや休憩の時刻を設定・変更・解除でき、再読込しても予定が残る', async ({ page }) => {
  const login = 'ログイン画面の見た目を整える';
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const afternoon = page.getByRole('region', { name: '午後', exact: true });
  const field = page.getByLabel('開始時刻', { exact: true });
  await openFocus(page);
  await button('今日の予定').click();
  await button(login + 'を午前に追加').click();
  await button(login + 'の開始時刻').press('Enter');
  await field.fill('13:30');
  await button('保存する').press('Enter');
  await expect(afternoon).toContainText(login);
  await button('夜に自由時間を追加').click();
  await button('自由時間の開始時刻').click();
  await field.fill('13:00');
  await button('保存する').click();
  await expect(afternoon.getByRole('listitem').first()).toContainText('自由時間');
  await button('自由時間の開始時刻').click();
  await field.fill('14:00');
  await button('保存する').click();
  await page.reload();
  const upcoming = page.getByRole('list', { name: 'このあとの予定' });
  await expect(upcoming.getByRole('button', { name: /14:00.*自由時間/ })).toBeVisible();
  await expect(upcoming).not.toContainText(login);
  await expect(page.locator('[aria-current="step"]')).toContainText('13:30');
  await button('カレンダー').click();
  const agenda = page.getByRole('region', { name: '選んだ日のタスク' });
  await expect(agenda).toContainText('13:30');
  await expect(agenda).toContainText('14:00');
  await button('ホーム').click();
  await upcoming.getByRole('button', { name: /14:00.*自由時間/ }).click();
  await expect(afternoon.locator('time')).toHaveText(['13:30', '14:00']);
  await button(login + 'の開始時刻').click();
  await expect(field).toHaveValue('13:30');
  await field.fill('19:00');
  await button('キャンセル').click();
  await expect(afternoon).toContainText('13:30');
  await button(login + 'の開始時刻').click();
  await button('時刻を外す').press('Enter');
  await expect(afternoon.getByLabel(login + 'の時間帯')).toBeVisible();
  await expect(afternoon.locator('time')).toHaveText(['14:00']);
});
