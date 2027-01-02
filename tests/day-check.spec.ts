import { expect, test, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { personalKey } from '../src/tabs/personal';

async function openCheck(page: Page) {
  await page.goto('/prototype/ai-day/evaluate');
  // The development server can still be transforming the lazy route on a cold start.
  await expect(page.getByRole('heading', { name: '今日の予定を測定' })).toBeVisible({ timeout: 15000 });
}

test('非対応でも7例の条件を読める。回答や測定結果は作らない', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(window, 'LanguageModel', { value: undefined }));
  await openCheck(page);
  await expect(page.getByRole('button', { name: '7例を測定' })).toBeDisabled();
  await expect(page.locator('summary')).toHaveCount(7);
  await page.locator('summary').first().click();
  await expect(page.locator('details').first()).toContainText('14');
  await expect(page.getByRole('button', { name: '結果を保存' })).not.toBeVisible();
});

test('個人の予定を読まず、壊れた回答の後も最後の休養日まで測って結果を保存する', async ({ page }) => {
  const prompts: string[] = [];
  await page.exposeFunction('recordPrompt', (raw: string) => { prompts.push(raw); });
  await page.addInitScript(key => {
    localStorage.setItem(key, '個人の予定');
    const get = Storage.prototype.getItem;
    Storage.prototype.getItem = function (name) {
      if (name === key) document.documentElement.dataset.readPersonal = 'yes';
      return get.call(this, name);
    };
    const { recordPrompt } = window as typeof window & { recordPrompt(raw: string): Promise<void> };
    let created = 0, closed = 0, count = 0;
    Object.defineProperty(window, 'LanguageModel', { value: {
      availability: async () => 'available',
      async create() {
        document.body.dataset.created = String(++created);
        return {
          destroy() { document.body.dataset.closed = String(++closed); },
          async prompt(raw: string) {
            await recordPrompt(raw);
            count++;
            if (count === 2) return '{';
            if (count !== 1) return JSON.stringify({ slots: [], items: [] });
            const { items } = JSON.parse(raw);
            return JSON.stringify({
              slots: [{ name: '外出前の集中', start: '10:00', end: '12:00' }],
              items: items.map(({ key }: { key: string }) => ({
                key, slot: '外出前の集中', minutes: 45, step: '前回のメモを開く',
              })),
            });
          },
        };
      },
    } });
  }, personalKey);
  await openCheck(page);
  const start = page.getByRole('button', { name: '7例を測定' });
  await expect(start).toBeEnabled();
  expect(await page.locator('body').getAttribute('data-created')).toBeNull();
  await start.press('Enter');
  await expect(page.getByRole('status')).toContainText('測定が終わりました');
  await expect(page.locator('body')).toHaveAttribute('data-created', '7');
  await expect(page.locator('body')).toHaveAttribute('data-closed', '7');
  expect(prompts).toHaveLength(7);
  for (const raw of prompts) {
    expect(Object.keys(JSON.parse(raw)).sort()).toEqual(['fixed', 'groups', 'items', 'note', 'now']);
    expect(raw).not.toContain('個人の予定');
  }
  const first = JSON.parse(prompts[0]);
  expect(first.now).toBe('09:00');
  expect(first.fixed).toEqual([{ start: '14:00', end: '17:00' }]);
  expect(first.items).toHaveLength(2);
  expect(JSON.parse(prompts[6]).note).toContain('休');
  await page.locator('summary').first().click();
  await expect(page.locator('details').first()).toContainText('外出前の集中');

  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: '結果を保存' }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe('Plana-Day-Nano.txt');
  const text = await readFile(await file.path(), 'utf8');
  expect(text).toMatch(/Nano\s*の?回答/);
  expect(text).toMatch(/Plana\s*の?表示/);
  expect(text).toContain('外出前の集中');
  expect(text).toMatch(/エラー|読み取れ|失敗/);
  expect(text).toContain(JSON.parse(prompts[6]).note);
  expect(text).not.toContain('個人の予定');
  expect(await page.locator('html').getAttribute('data-read-personal')).toBeNull();
  expect(await page.evaluate(key => localStorage.getItem(key), personalKey)).toBe('個人の予定');
});

test('明示操作までダウンロードせず、中止した測定の遅い回答を反映しない', async ({ page }) => {
  await page.addInitScript(() => {
    let ready = false, count = 0;
    Object.defineProperty(window, 'LanguageModel', { value: {
      availability: async () => ready ? 'available' : 'downloadable',
      async create() {
        ready = true;
        document.body.dataset.created = 'yes';
        return {
          destroy() {},
          async prompt(_: string, { signal }: { signal: AbortSignal }) {
            document.body.dataset.count = String(++count);
            await new Promise<void>(resolve => window.addEventListener('release', () => resolve(), { once: true }));
            document.body.dataset.aborted = String(signal.aborted);
            return JSON.stringify({ slots: [], items: [] });
          },
        };
      },
    } });
  });
  await openCheck(page);
  const start = page.getByRole('button', { name: 'ダウンロードして測定' });
  await expect(start).toBeEnabled();
  expect(await page.locator('body').getAttribute('data-created')).toBeNull();
  await start.click();
  await expect(page.locator('body')).toHaveAttribute('data-count', '1');
  await page.getByRole('button', { name: '中止する' }).click();
  await page.evaluate(() => window.dispatchEvent(new Event('release')));
  await expect(page.locator('body')).toHaveAttribute('data-aborted', 'true');
  await expect(page.getByRole('status')).toContainText('測定を中止しました');
  await expect(page.locator('body')).toHaveAttribute('data-count', '1');
  await expect(page.getByRole('button', { name: '結果を保存' })).not.toBeVisible();
});

test('各3回の分母を21件に保ち、形式エラーの理由と任意評価を試行別に書き出す', async ({ page }) => {
  await page.addInitScript(() => {
    let trial = 0;
    Object.defineProperty(window, 'LanguageModel', { value: {
      availability: async () => 'available',
      async create() {
        return {
          destroy() {},
          async prompt() {
            trial++;
            if (trial === 1) return JSON.stringify({
              slots: [{ name: '午前', start: '10:00', end: '11:00' }],
              items: [{ key: 'u1', slot: '別の名前', minutes: 30, step: 'ファイルを開く' }],
            });
            return JSON.stringify({ slots: [], items: [] });
          },
        };
      },
    } });
  });
  await openCheck(page);
  await page.getByRole('combobox').selectOption('3');
  await page.getByRole('button', { name: '7例を測定' }).click();
  await expect(page.getByRole('status')).toContainText('測定が終わりました');
  await page.locator('summary').first().click();
  await expect(page.locator('details').first()).toContainText('時間帯名が一致しません');
  await page.locator('summary').last().click();
  await page.getByRole('button', { name: 'そのまま使える' }).last().click();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: '結果を保存' }).click();
  const file = await download;
  const text = await readFile(await file.path(), 'utf8');
  expect(text).toContain('Nanoの条件一致　3 / 21');
  expect(text).toContain('Planaの条件一致　3 / 21');
  expect(text).toContain('取得・形式エラー　1件');
  expect(text.match(/Nanoの原文/g)).toHaveLength(21);
  expect(text.match(/使いやすさ　そのまま使える/g)).toHaveLength(1);
});
