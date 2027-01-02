import { expect, test } from '@playwright/test';

test('旧画面のブックマークは検索条件とハッシュを保ち現行の入口を開く', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'LanguageModel', { value: { availability: async () => 'available' } });
    localStorage.setItem('plana.focus.v1.personal', '以前の保存');
  });
  for (const path of ['/prototype/journey', '/prototype/focus-home', '/prototype/ai-roadmap-setup',
    '/experiments', '/prototype/goal-workspace', '/interaction', '/plan-map', '/notebook']) {
    await page.goto(path + '/?from=bookmark#setup');
    await expect(page).toHaveURL('/?from=bookmark#setup');
    await expect(page.getByRole('textbox', { name: '目標', exact: true })).toBeVisible();
    expect(await page.evaluate(() => localStorage.getItem('plana.focus.v1.personal'))).toBe('以前の保存');
  }
});
