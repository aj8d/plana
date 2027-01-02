import { expect, test, type Page } from '@playwright/test';
import { personalKey } from '../src/tabs/personal';

const goal = (page: Page) => page.getByRole('textbox', { name: '目標', exact: true });

test('日本語のモデルが利用できない間は初回登録を始めず、利用可能になると再確認で開始できる', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'LanguageModel', { configurable: true, value: undefined });
  });
  await page.goto('/');
  await expect(page.getByRole('alert')).toContainText('日本語');
  await expect(goal(page)).toHaveCount(0);
  expect(await page.evaluate(key => localStorage.getItem(key), personalKey)).toBeNull();
  await page.evaluate(() => {
    Object.defineProperty(window, 'LanguageModel', { value: {
      async availability(options: { expectedOutputs: { languages: string[] }[] }) {
        return options.expectedOutputs[0].languages.includes('ja') ? 'available' : 'unavailable';
      },
      create: () => { throw new Error('Already available'); },
    } });
  });
  await page.getByRole('button', { name: 'もう一度確認する' }).click();
  await expect(goal(page)).toBeVisible();
});

test('未導入ならクリックして準備し、完了まで目標の入力を待ち、初回セッションを解放する', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'LanguageModel', { value: {
      availability: async () => 'downloadable',
      async create(options: { monitor: (event: EventTarget) => void; initialPrompts: object[]; expectedInputs: { languages: string[] }[] }) {
        if (!navigator.userActivation.isActive || options.expectedInputs[0].languages[0] !== 'ja') throw new Error();
        const events = new EventTarget();
        if (options.initialPrompts.length) throw new Error('Unexpected prompt during setup');
        options.monitor(events);
        events.dispatchEvent(new ProgressEvent('downloadprogress', { loaded: .42 }));
        await new Promise(resolve => window.addEventListener('test-download-complete', resolve, { once: true }));
        return { destroy() { document.body.dataset.destroyed = 'yes'; } };
      },
    } });
  });
  await page.goto('/');
  const start = page.getByRole('button', { name: 'ダウンロードして始める' });
  await expect(start).toBeVisible();
  await start.click();
  await expect(page.getByRole('status')).toContainText('42%');
  await expect(goal(page)).toHaveCount(0);
  await page.evaluate(() => window.dispatchEvent(new Event('test-download-complete')));
  await expect(goal(page)).toBeVisible();
  await expect(page.locator('body')).toHaveAttribute('data-destroyed', 'yes');
});

test('準備に失敗しても再試行でき、中止したリクエストが遅れて完了しても開始しない', async ({ page }) => {
  await page.addInitScript(() => {
    let attempts = 0;
    Object.defineProperty(window, 'LanguageModel', { value: {
      availability: async () => 'downloadable',
      async create() {
        attempts++;
        if (attempts === 1) throw new Error('offline');
        if (attempts === 2) await new Promise(resolve => window.addEventListener('late', resolve, { once: true }));
        return { destroy() {} };
      },
    } });
  });
  await page.goto('/');
  const start = page.getByRole('button', { name: 'ダウンロードして始める' });
  await start.click();
  await expect(page.getByRole('alert')).toContainText('もう一度');
  await page.getByRole('button', { name: 'もう一度試す' }).click();
  await page.getByRole('button', { name: '中止する' }).click();
  await page.evaluate(() => window.dispatchEvent(new Event('late')));
  await expect(start).toBeVisible();
  await expect(goal(page)).toHaveCount(0);
  await start.click();
  await expect(goal(page)).toBeVisible();
});

test('Chrome 側で既に準備中なら終了を待って初回登録を開く', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'LanguageModel', { value: {
      availability: async () => document.body.dataset.ready ? 'available' : 'downloading',
      create: () => { throw new Error('Unexpected download'); },
    } });
  });
  await page.goto('/');
  await expect(page.getByRole('status')).toContainText('ダウンロード中');
  await expect(goal(page)).toHaveCount(0);
  await page.evaluate(() => { document.body.dataset.ready = 'ready'; });
  await expect(goal(page)).toBeVisible({ timeout: 9000 });
});
