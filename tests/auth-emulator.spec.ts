import { expect, test, type Page } from '@playwright/test';
import { personalKey, previousKey } from '../src/tabs/personal';

const app = 'http://127.0.0.1:5174';
const emulator = 'http://127.0.0.1:9099';
test.skip(!process.env.PLANA_TEST_AUTH, 'bun run dev:auth を起動して PLANA_TEST_AUTH=1 を指定');
test.use({ baseURL: app, serviceWorkers: 'block' });
test.setTimeout(120000);

test.beforeEach(async ({ context }) => {
  // Even a misconfigured dev server cannot reach a real identity provider.
  await context.route('**/*', route =>
    [app, emulator].includes(new URL(route.request().url()).origin) ? route.continue() : route.abort());
  await context.addInitScript(() => {
    Object.defineProperty(window, 'LanguageModel', { value: { availability: async () => 'available' } });
  });
});

const confirmation = (page: Page) => page.getByRole('link', { name: 'テスト用の確認リンクを開く' });

async function sendEmail(page: Page, email: string, action: 'Login' | 'Create new account') {
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByRole('button', { name: action, exact: true }).click();
}

test('確認リンクから初回登録し、再ログインしても別の利用者と保存内容が混ざらない', async ({ page, context }) => {
  await page.goto('/');
  await expect(page).toHaveURL('/login', { timeout: 30000 });
  await page.evaluate(keys => keys.forEach(k => localStorage.setItem(k, '保存済み')), [personalKey, previousKey]);
  await page.getByRole('link', { name: '新規登録はこちら' }).click();
  const name = 'demo-' + Date.now();
  const email = name + '@example.test';
  await sendEmail(page, email, 'Create new account');
  await confirmation(page).click();
  const goal = page.getByRole('textbox', { name: '目標', exact: true });
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await goal.fill('卒業制作');
  await expect(page).toHaveURL('/');
  await goal.press('Enter');
  await page.getByRole('textbox', { name: 'その前に必要なこと' }).fill('画面を実装する');
  await button('ここから始める').click();
  await button('今日の作業を決める').click();
  await button('この予定で始める').click();
  await expect(button('設定')).toBeVisible({ timeout: 15000 });
  const other = await context.newPage();
  await other.goto('/');
  await expect(other.getByRole('button', { name: '設定', exact: true })).toBeVisible({ timeout: 15000 });
  await button('設定').click();
  await button('ログアウト').click();
  await expect(page).toHaveURL('/login');
  await expect(other).toHaveURL('/login');
  await other.close();

  await sendEmail(page, name + '-other@example.test', 'Login');
  await confirmation(page).click();
  await expect(goal).toHaveValue('', { timeout: 15000 });
  await button('ログアウト').click();
  await expect(page).toHaveURL('/login');

  await sendEmail(page, email, 'Login');
  await expect(confirmation(page)).toBeVisible();
  // Another browser does not have the locally remembered email address.
  await page.evaluate(() => localStorage.removeItem('plana.emailLink.demo-plana'));
  await confirmation(page).click();
  await expect(button('メールアドレスを確認')).toBeDisabled({ timeout: 15000 });
  await expect(page).toHaveURL('/login');
  await page.getByLabel('Email', { exact: true }).fill(email);
  await button('メールアドレスを確認').click();
  await expect(button('設定')).toBeVisible({ timeout: 15000 });
  await expect(page.locator('#home')).toContainText('画面を実装する');
  expect(await page.evaluate(keys => keys.map(k => localStorage.getItem(k)), [personalKey, previousKey]))
    .toEqual(['保存済み', '保存済み']);
});

test('Google（テスト）は外部通信なしで認証し、セットアップからログアウトできる', async ({ page }) => {
  await page.goto('/login');
  const google = page.getByRole('button', { name: /Continue with Google\s*（テスト）/ });
  const [response] = await Promise.all([
    page.waitForResponse(res => res.url().startsWith(emulator + '/') && res.url().includes('accounts:signInWithIdp')
      && res.request().method() === 'POST', { timeout: 20000 }),
    google.click(),
  ]);
  expect(response.ok()).toBe(true);
  await expect(page.getByRole('textbox', { name: '目標', exact: true })).toBeVisible({ timeout: 15000 });
  await expect(page).toHaveURL('/');
  await page.getByRole('button', { name: 'ログアウト' }).click();
  await expect(page).toHaveURL('/login');
});

test('確認リンクが取得できないときはターミナルを案内し、再送で画面から開ける', async ({ page }) => {
  await page.route(emulator + '/emulator/v1/projects/demo-plana/oobCodes', route => route.abort(), { times: 1 });
  await page.goto('/login');
  await sendEmail(page, 'retry-' + Date.now() + '@example.test', 'Login');
  await expect(page.getByText(/ターミナルに表示された確認リンク/)).toBeVisible();
  await expect(confirmation(page)).toHaveCount(0);
  await page.getByRole('button', { name: 'もう一度送信' }).click();
  await confirmation(page).click();
  await expect(page.getByRole('textbox', { name: '目標', exact: true })).toBeVisible({ timeout: 15000 });
  await expect(page).toHaveURL('/');
});
