import { expect, test } from '@playwright/test';

test.use({ timezoneId: 'Asia/Tokyo' });

test('全体図で追加した作業報告を、再読み込み後に今日の予定とカレンダーから読める', async ({ page }) => {
  const personal = JSON.stringify({ goals: [{ id: 'grad', title: '保存済みの卒業制作' }] });
  const seed = await page.addInitScript(value => localStorage.setItem('plana.focus.v1.personal', value), personal);
  await page.clock.setFixedTime(new Date('2027-01-05T10:00:00+09:00'));
  await page.goto('/');
  await seed.dispose();

  const nav = page.getByRole('navigation', { name: 'メイン' });
  const tab = (name: string) => nav.getByRole('button', { name, exact: true });
  await expect(nav.getByRole('button')).toHaveCount(5);
  await expect(tab('報告履歴')).toHaveCount(0);
  await expect(tab('ホーム')).toBeDisabled();
  await expect(tab('設定')).toBeDisabled();
  await tab('ホーム').press('Enter');
  await expect(tab('今日の予定')).toHaveAttribute('aria-current', 'page');

  const report = '送信ボタンで値を取得できた。次は空欄を試す。';
  const detail = page.getByRole('dialog', { name: 'タスクの詳細' });
  await tab('全体図').click();
  await page.getByRole('button', { name: /^送信処理をつなぐ、/ }).click();
  await detail.getByRole('button', { name: '作業報告を追加' }).click();
  await detail.getByRole('textbox', { name: '作業報告の本文' }).fill(report);
  await detail.getByRole('button', { name: '報告を保存' }).click();
  await expect(detail.getByRole('listitem').first()).toContainText(report);
  await detail.getByRole('button', { name: '閉じる' }).click();

  await page.reload();
  const candidates = page.getByRole('group', { name: '予定候補' });
  await candidates.getByRole('button', { name: /^送信処理をつなぐ、/ }).press('F2');
  await detail.getByRole('button', { name: '過去の報告を開く' }).click();
  await expect(detail.getByRole('list', { name: 'このタスクの報告' })).toContainText(report);
  await page.keyboard.press('Escape');

  await tab('カレンダー').click();
  const slider = page.getByRole('slider', { name: '進捗を確認する日' });
  await slider.press('ArrowLeft');
  await expect(slider).toHaveAttribute('aria-valuetext', /1月4日/);
  await page.getByRole('button', { name: /2027年1月5日/ }).click();
  await page.getByRole('button', { name: /送信処理をつなぐ\s*作業記録/ }).click();
  await expect(detail).toContainText(report);
  expect(await page.evaluate(() => localStorage.getItem('plana.focus.v1.personal'))).toBe(personal);
});
