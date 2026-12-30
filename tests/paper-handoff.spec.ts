import { expect, test } from '@playwright/test';

const route = '/prototype/paper-handoff';
for (const width of [320, 1440]) {
  test('メモから再開地点を確認し予定を確定 ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto(route);
    const button = (name: string | RegExp) => page.getByRole('button', { name });
    await button('前回のメモを開く').press('Enter');
    await expect(page.getByText(/見た目までできた/)).toBeVisible();
    await expect(page.getByText(/コードを開いて/)).toBeVisible();
    await page.keyboard.press('Tab');
    await page.keyboard.press('Enter');
    await button(/メール.*を追加/).click();
    await expect(button(/メール.*追加済み/)).toBeDisabled();
    await button(/期限.*を追加/).click();
    await button('引継ぎメモ').click();
    await button('今日の予定を決める').click();
    await expect(button(/を外す/)).toHaveCount(2);
    await button(/期限.*を外す/).press('Space');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    await button('この予定で始める').click();
    await expect(page.getByRole('status')).toHaveText('1件の予定を確定しました。');
    await expect(page.getByText(/メール入力欄/)).toBeVisible();
  });
}
test('読み飛ばしとメモなし', async ({ page }) => {
  await page.goto(route);
  await page.getByText('今日の予定へ').click();
  await expect(page.getByText('引継ぎメモから')).toBeVisible();
  await page.goto(route + '/?memo=none');
  await expect(page.getByRole('heading', { name: '今日の予定' })).toBeVisible();
  await expect(page.getByText(/引継ぎメモ/)).toHaveCount(0);
});
