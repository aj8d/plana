import { expect, test, type Page } from '@playwright/test';
import { personalKey, previousKey } from '../src/tabs/personal';

const app = 'http://127.0.0.1:5174';
const emulator = 'http://127.0.0.1:9099';
test.skip(!process.env.PLANA_TEST_AUTH, 'bun run dev:auth を起動して PLANA_TEST_AUTH=1 を指定');
test.use({ baseURL: app });
test.setTimeout(120000);

async function emailLink(page: Page, email: string) {
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Email', { exact: true }).press('Enter');
  await expect(page.getByText(/確認リンクを送信しました/)).toBeVisible();
  const res = await page.request.get(emulator + '/emulator/v1/projects/demo-plana/oobCodes');
  const { oobCodes } = await res.json();
  const entry = oobCodes.find((item: {email: string}) => item.email === email);
  const link = new URL(entry.oobLink);
  expect(link.origin).toBe(emulator);
  return link.href;
}

test('確認リンクから初回登録し、再ログインしても別の利用者と保存内容が混ざらない', async ({ page, context }) => {
  // Even a misconfigured dev server cannot reach a real identity provider.
  await context.route('**/*', route =>
    [app, emulator].includes(new URL(route.request().url()).origin) ? route.continue() : route.abort());
  await context.addInitScript(() => {
    Object.defineProperty(window, 'LanguageModel', { value: { availability: async () => 'available' } });
  });
  await page.goto('/');
  await expect(page).toHaveURL('/login', { timeout: 30000 });
  await page.evaluate(keys => keys.forEach(k => localStorage.setItem(k, '保存済み')), [personalKey, previousKey]);
  await page.getByRole('link', { name: '新規登録はこちら' }).click();
  const name = 'demo-' + Date.now();
  const email = name + '@example.test';
  const signupLink = await emailLink(page, email);
  await page.goto(signupLink);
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

  await page.goto(await emailLink(page, name + '-other@example.test'));
  await expect(goal).toHaveValue('', { timeout: 15000 });
  await button('ログアウト').click();
  await expect(page).toHaveURL('/login');

  const loginLink = await emailLink(page, email);
  // Another browser does not have the locally remembered email address.
  await page.evaluate(() => localStorage.removeItem('plana.emailLink.demo-plana'));
  await page.goto(loginLink);
  await expect(button('メールアドレスを確認')).toBeDisabled({ timeout: 15000 });
  await expect(page).toHaveURL('/login');
  await page.getByLabel('Email', { exact: true }).fill(email);
  await button('メールアドレスを確認').click();
  await expect(button('設定')).toBeVisible({ timeout: 15000 });
  await expect(page.locator('#home')).toContainText('画面を実装する');
  expect(await page.evaluate(keys => keys.map(k => localStorage.getItem(k)), [personalKey, previousKey]))
    .toEqual(['保存済み', '保存済み']);
});
