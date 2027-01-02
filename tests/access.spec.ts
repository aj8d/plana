import { expect, test } from '@playwright/test';
import { loadEnv } from 'vite';
import { personalKey, previousKey } from '../src/tabs/personal';

const configured = ['development', 'production'].some(mode =>
  Object.values(loadEnv(mode, process.cwd(), 'VITE_FIREBASE_')).some(Boolean));
test.skip(configured, '実際の Firebase にはメールを送信しない');
test.use({ viewport: { width: 1440, height: 1024 } });

test.beforeEach(async ({ context, baseURL, page }) => {
  const origin = new URL(baseURL!).origin;
  await context.route('**/*', route =>
    new URL(route.request().url()).origin === origin ? route.continue() : route.abort());

  await page.addInitScript(keys => {
    for (const key of keys) localStorage.setItem(key, '保存済み');
    const reads: string[] = [];
    Object.assign(window, { accessReads: reads });
    const getItem = Storage.prototype.getItem;
    Storage.prototype.getItem = function (key) {
      if (this === localStorage && keys.includes(key)) reads.push(key);
      return getItem.call(this, key);
    };
    Object.defineProperty(window, 'LanguageModel', { get() { reads.push('Nano'); } });
  }, [personalKey, previousKey]);
});

for (const [path, heading, action, switchLabel, target] of [
  ['/signup', 'Planaへ新規登録', 'Create new account', 'ログインはこちら', '/login'],
  ['/login', 'Planaへログイン', 'Login', '新規登録はこちら', '/signup'],
] as const) {
  test(heading + 'は左半分に収まり、キーボードで画面を切り替えられる', async ({ page }) => {
    await page.goto(path);
    const title = page.getByRole('heading', { name: heading });
    const google = page.getByRole('button', { name: 'Continue with Google' });
    const email = page.getByRole('textbox', { name: 'Email' });
    const submit = page.getByRole('button', { name: action, exact: true });
    const link = page.getByRole('link', { name: switchLabel });
    await expect(title).toBeVisible({ timeout: 15000 });
    await expect(email).toHaveAttribute('type', 'email');
    await expect(email).toHaveAttribute('placeholder', 'メールアドレスを入力');
    await expect(submit).toBeDisabled();
    await expect(link).toHaveAttribute('href', target);
    const typeface = await page.evaluate(() => getComputedStyle(document.body).fontFamily);
    for (const field of [title, google, email, submit, link]) {
      await expect(field).toHaveCSS('font-family', typeface);
      await expect(field).toHaveCSS('font-size', field === title || field === email ? '13px' : '12px');
    }
    await expect(title).toHaveCSS('font-weight', '600');
    for (const button of [google, submit]) {
      await expect(button).toHaveCSS('font-weight', '500');
      await expect(button).toHaveCSS('height', '32px');
      await expect(button).toHaveCSS('border-radius', '8px');
    }

    for (const width of [1440, 1280]) {
      await page.setViewportSize({ width, height: width === 1440 ? 1024 : 720 });
      const form = page.getByRole('form');
      await expect(form).toHaveCSS('background-color', 'rgb(255, 255, 255)');
      expect((await form.boundingBox())!.width).toBe(width / 2);
      expect(await page.evaluate(() =>
        getComputedStyle(document.elementFromPoint(innerWidth * 0.75, innerHeight / 2)!).backgroundColor
      )).toBe('rgb(217, 217, 217)');
      let bottom = 0;
      for (const control of [title, google, email, submit, link]) {
        await expect(control).toBeInViewport({ ratio: 1 });
        const box = (await control.boundingBox())!;
        expect(box.y).toBeGreaterThanOrEqual(bottom);
        expect(box.x + box.width).toBeLessThanOrEqual(width / 2);
        bottom = box.y + box.height;
        if (control === google || control === email || control === submit) {
          expect(Math.abs(box.x + box.width / 2 - width / 4)).toBeLessThan(8);
          expect(box.width).toBe(300);
        }
      }
    }

    const emailPosition = await email.boundingBox();
    await google.focus();
    await page.keyboard.press('Tab');
    await expect(email).toBeFocused();
    await email.fill('not-an-email');
    await expect(submit).toBeDisabled();
    await email.fill('plana@example.test');
    await expect(submit).toBeEnabled();
    await page.keyboard.press('Tab');
    await expect(submit).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(link).toBeFocused();
    expect(await page.evaluate(() => Reflect.get(window, 'accessReads'))).toEqual([]);
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(target);
    await expect(page.getByRole('heading', { name: target === '/login' ? 'Planaへログイン' : 'Planaへ新規登録' })).toBeVisible({ timeout: 15000 });
    expect(await email.boundingBox()).toEqual(emailPosition);
  });

  for (const method of ['Google', 'Email']) {
    test(heading + '・' + method + 'は Firebase 未設定時に同じ画面で知らせる', async ({ page }) => {
      await page.goto(path);
      await expect(page.getByRole('heading', { name: heading })).toBeVisible({ timeout: 15000 });
      await expect(page.getByRole('alert')).toHaveCount(0);
      if (method === 'Google') {
        await page.getByRole('button', { name: 'Continue with Google' }).click();
      } else {
        const email = page.getByRole('textbox', { name: 'Email' });
        await email.fill('plana@example.test');
        await email.press('Enter');
      }
      await expect(page.getByRole('alert')).toContainText('Firebase');
      await expect(page.getByRole('link', { name: 'テスト画面を開く' }))
        .toHaveAttribute('href', 'http://127.0.0.1:5174' + path);
      await expect(page).toHaveURL(path);
      expect(await page.evaluate(() => Reflect.get(window, 'accessReads'))).toEqual([]);
    });
  }
}
