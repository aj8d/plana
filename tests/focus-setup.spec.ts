import { expect, test } from '@playwright/test';

const route = '/prototype/focus-home';

test('日本語のモデルが利用できない間は保存データを開かず、利用可能になると再確認で開始できる', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('plana.focus.v1.interpreter', 'local');
    Object.defineProperty(window, 'LanguageModel', { configurable: true, value: undefined });
  });
  await page.goto(route);
  await expect(page.getByRole('alert')).toContainText('日本語');
  await expect(page.getByRole('navigation')).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem('plana.focus.v1.sample'))).toBeNull();
  await page.evaluate(() => {
    Object.defineProperty(window, 'LanguageModel', { value: {
      async availability(options: { expectedOutputs: { languages: string[] }[] }) {
        return options.expectedOutputs[0].languages.includes('ja') ? 'available' : 'unavailable';
      },
      create: () => { throw new Error('Already available'); },
    } });
  });
  await page.getByRole('button', { name: 'もう一度確認する' }).click();
  await expect(page.getByRole('heading', { name: 'ログイン画面の見た目を整える' })).toBeVisible();
  await expect(page.getByText('Gemini Nano', { exact: false })).toHaveCount(0);
  await page.getByRole('button', { name: '設定' }).click();
  await expect(page.getByRole('dialog')).toContainText('Gemini Nano');
  await expect(page.getByRole('checkbox')).toHaveCount(0);
});

test('未導入ならクリックして準備し、完了までホームを開かず、初回セッションを解放する', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'LanguageModel', { value: {
      availability: async () => 'downloadable',
      async create(options: { monitor: (event: EventTarget) => void; expectedInputs: { languages: string[] }[] }) {
        if (!navigator.userActivation.isActive || options.expectedInputs[0].languages[0] !== 'ja') throw new Error();
        const events = new EventTarget();
        options.monitor(events);
        events.dispatchEvent(new ProgressEvent('downloadprogress', { loaded: .42 }));
        await new Promise(resolve => window.addEventListener('test-download-complete', resolve, { once: true }));
        return { destroy() { document.body.dataset.destroyed = 'yes'; } };
      },
    } });
  });
  await page.goto(route);
  const start = page.getByRole('button', { name: 'ダウンロードして始める' });
  await expect(start).toBeVisible();
  await start.click();
  await expect(page.getByRole('status')).toContainText('42%');
  await expect(page.getByRole('navigation')).toHaveCount(0);
  await page.evaluate(() => window.dispatchEvent(new Event('test-download-complete')));
  await expect(page.getByRole('button', { name: '作業を記録する' })).toBeVisible();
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
  await page.goto(route);
  const start = page.getByRole('button', { name: 'ダウンロードして始める' });
  await start.click();
  await expect(page.getByRole('alert')).toContainText('もう一度');
  await page.getByRole('button', { name: 'もう一度試す' }).click();
  await page.getByRole('button', { name: '中止する' }).click();
  await page.evaluate(() => window.dispatchEvent(new Event('late')));
  await expect(start).toBeVisible();
  await expect(page.getByRole('navigation')).toHaveCount(0);
  await start.click();
  await expect(page.getByRole('navigation')).toBeVisible();
});

test('Chrome 側で既に準備中なら終了を待ってホームを開く', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'LanguageModel', { value: {
      availability: async () => document.body.dataset.ready ? 'available' : 'downloading',
      create: () => { throw new Error('Unexpected download'); },
    } });
  });
  await page.goto(route);
  await expect(page.getByRole('status')).toContainText('ダウンロード中');
  await expect(page.getByRole('navigation')).toHaveCount(0);
  await page.evaluate(() => { document.body.dataset.ready = 'ready'; });
  await expect(page.getByRole('navigation')).toBeVisible({ timeout: 9000 });
});
