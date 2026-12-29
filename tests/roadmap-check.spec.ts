import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';

const route = '/prototype/ai-roadmap-setup/evaluate';

test('非対応端末ではデモの結果を出さず、例文だけを読める', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(window, 'LanguageModel', { value: undefined }));
  await page.goto(route);
  await expect(page.getByRole('status')).toContainText('利用できません');
  await expect(page.getByRole('button', { name: '5例を測定' })).toBeDisabled();
  await page.getByText('台湾旅行', { exact: true }).click();
  await expect(page.getByText(/今は航空券の予約中/)).toBeVisible();
  await expect(page.getByText('結果を保存')).toHaveCount(0);
});

test('明示的な開始後に5例を順に測り、途中の失敗・補正・提案の位置を保存する', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.addInitScript(() => {
    let n = 0;
    const responses = [
      { goal: 'タスク管理アプリ作成', steps: ['テスト', 'コーディング'], current: 'コーディング' },
      null,
      { goal: '簿記3級合格', steps: ['参考書', '過去問'], current: '過去問' },
      { goal: '写真展', steps: ['撮影', '作品を選んでいる', '印刷'], current: '作品を選んでいる' },
      { goal: 'タスク管理アプリ完成', steps: ['設計書', 'コーディング', 'テスト', '発表準備'], current: 'コーディング' },
    ];
    Object.defineProperty(window, 'LanguageModel', { value: {
      availability: async () => 'available',
      create: async () => ({
        destroy() { document.body.dataset.closed = 'yes'; },
        clone: async () => ({
          destroy() {},
          async prompt(text: string) {
            const data = JSON.parse(text.split('\n').at(-1)!);
            if (data.input) {
              document.body.dataset.count = String(++n);
              if (Object.keys(data).sort().join(',') !== 'goal,input,steps') throw new Error('unexpected hint');
              if (!responses[n - 1]) throw new Error('unavailable');
              return JSON.stringify(responses[n - 1]);
            }
            return JSON.stringify({ proposals: n === 1
              ? [{ gap: 0, title: '要件定義', reason: '開発に必要です。' }]
              : n === 3 ? [{ gap: 0, title: '模擬試験', reason: '時間を計ります。' }] : [] });
          },
        }),
      }),
    } });
  });
  await page.goto(route);
  const start = page.getByRole('button', { name: '5例を測定' });
  await expect(start).toBeEnabled();
  await expect(page.locator('body')).not.toHaveAttribute('data-count', '1');
  await start.press('Enter');
  await expect(page.getByRole('status')).toContainText('測定が終わりました');
  await expect(page.locator('body')).toHaveAttribute('data-count', '5');
  await expect(page.locator('body')).toHaveAttribute('data-closed', 'yes');
  await page.locator('summary').first().click();
  await expect(page.getByText('除外した提案')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: '結果を保存' }).click();
  const text = await readFile(await (await download).path(), 'utf8');
  expect(text).toContain('Nanoの一致　3 / 4');
  expect(text).toContain('補正後の一致　4 / 4');
  expect(text).toContain('エラー　1件');
  expect(text).toContain('除外した提案　コーディング → 要件定義 → タスク管理アプリ作成');
  expect(text).toContain('提案候補　過去問 → 模擬試験 → 簿記3級合格');
});
