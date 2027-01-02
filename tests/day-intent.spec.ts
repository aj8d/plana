import { expect, test, type Page } from '@playwright/test';
import { cases } from '../src/evaluation/day/cases';
import { personalKey } from '../src/tabs/personal';

const route = '/prototype/ai-day/evaluate';
const defaults = { start: '', end: '', tasks: [] as string[], priority: '', minutes: 0, breakMinutes: 0, rest: false };
const answers = [
  { start: '10:00', end: '14:00', tasks: ['u1', 'u2'] },
  { start: '19:00', end: '20:00', tasks: ['u2'], minutes: 30 },
  { start: '09:00', end: '14:00', tasks: ['u2', 'u3'], minutes: 45 },
  { start: '13:15', end: '18:00', tasks: ['u3', 'u2', 'u1'] },
  { start: '09:00', end: '12:00', tasks: ['u1', 'u2'], minutes: 45, breakMinutes: 15 },
  { start: '15:30', end: '16:15', tasks: ['u2'], priority: 'u2', minutes: 30 },
  { rest: true },
].map(fields => ({ ...defaults, ...fields }));

async function mockNano(page: Page, replies: string[], denyCopy = false) {
  const prompts: string[] = [];
  const copied: string[] = [];
  await page.exposeFunction('respond', (raw: string) => {
    prompts.push(raw);
    return replies[prompts.length - 1];
  });
  await page.exposeFunction('saveCopy', (value: string) => { copied.push(value); });
  await page.addInitScript(({ key, denyCopy }) => {
    const api = window as typeof window & {
      respond(input: string): Promise<string>;
      saveCopy(value: string): Promise<void>;
    };
    localStorage.setItem(key, '個人の予定');
    const get = Storage.prototype.getItem;
    Storage.prototype.getItem = function (name) {
      if (key === name) document.documentElement.dataset.readPersonal = 'yes';
      return get.call(this, name);
    };
    Object.defineProperty(window, 'LanguageModel', { value: {
      availability: async () => 'available',
      create: async () => ({ destroy() {}, prompt: (raw: string) => api.respond(raw) }),
    } });
    Object.defineProperty(navigator, 'clipboard', { value: {
      async writeText(value: string) {
        if (denyCopy) throw new DOMException('Denied', 'NotAllowedError');
        await api.saveCopy(value);
      },
    } });
  }, { key: personalKey, denyCopy });
  return { prompts, copied };
}

async function expectOnlyIntentReads(page: Page, prompts: string[]) {
  expect(prompts).toHaveLength(7);
  for (const [i, raw] of prompts.entries()) {
    const input = JSON.parse(raw);
    expect(Object.keys(input).sort()).toEqual(['items', 'note', 'now']);
    expect(input.note).toBe(cases[i].note);
    expect(raw).not.toContain(cases[i].expected);
    expect(raw).not.toMatch(/"expected"|"slots"|"groups"|個人の予定/);
  }
  expect(prompts[1]).toContain('メール入力欄と送信ボタン');
  await expect(page.locator('html')).not.toHaveAttribute('data-read-personal', 'yes');
  expect(await page.evaluate(key => localStorage.getItem(key), personalKey)).toBe('個人の予定');
}

test('以前の測定ページから同じ7例の希望だけを読み取り、短い結果をコピーできる', async ({ page }) => {
  const { prompts, copied } = await mockNano(page, answers.map(answer => JSON.stringify(answer)));
  await page.goto(route);
  await page.getByRole('link', { name: '希望の読み取り' }).click();
  await expect(page.getByRole('heading', { name: '希望の読み取りを測定' })).toBeVisible({ timeout: 15000 });
  const start = page.getByRole('button', { name: '7例を測定' });
  await expect(start).toBeEnabled();
  expect(prompts).toHaveLength(0);
  await start.press('Enter');
  await expect(page.getByRole('status')).toContainText('測定が終わりました', { timeout: 15000 });
  await expectOnlyIntentReads(page, prompts);
  await page.getByRole('button', { name: '結果をコピー' }).click();
  await expect.poll(() => copied.length).toBe(1);
  expect(copied[0]).toMatch(/^Nano希望.*7\/7/);
  expect(copied[0].length).toBeLessThan(500);
  expect(copied[0]).not.toMatch(/個人の予定|メール入力欄|\{"start"/);
});

test('希望の測定からPlanaで組む画面へ移り、既存予定を避けた時刻と7例の結果を確認できる', async ({ page }) => {
  const { prompts, copied } = await mockNano(page, answers.map(answer => JSON.stringify(answer)));
  await page.goto(route + '?mode=intent');
  await page.getByRole('link', { name: 'Planaで組む' }).click();
  await expect(page.getByRole('heading', { name: 'Planaで組んだ予定を測定' })).toBeVisible({ timeout: 15000 });
  await expect(page).toHaveURL(route + '?mode=hybrid');
  expect(prompts).toHaveLength(0);
  await page.getByRole('button', { name: '7例を測定' }).click();
  await expect(page.getByRole('status')).toContainText('測定が終わりました', { timeout: 15000 });
  await expectOnlyIntentReads(page, prompts);

  const reserved = page.locator('details').filter({ hasText: '手で入れた予定' });
  await reserved.locator('summary').click();
  await expect(reserved).toContainText(/09:00\D+09:45/);
  await expect(reserved).toContainText(/11:00\D+11:45/);
  await page.getByRole('button', { name: '結果をコピー' }).click();
  await expect.poll(() => copied.length).toBe(1);
  expect(copied[0]).toMatch(/^Nano希望 7\/7 Plana予定 7\/7/);
  expect(copied[0].split('\n')).toHaveLength(8);
  expect(copied[0].length).toBeLessThan(500);
  expect(copied[0]).not.toMatch(/個人の予定|メール入力欄|画面をテストする|\{"start"/);
});

test('各3回の希望と予定を別々に採点し、誤答や無効な回答も含めた21件を8行にまとめる', async ({ page }) => {
  const replies = [...answers, ...answers, ...answers].map(answer => JSON.stringify(answer));
  // Three answers should fail both checks.
  replies[0] = '{';
  replies[1] = JSON.stringify({ ...answers[1], tasks: ['unknown-task-987'] });
  replies[7 + 3] = JSON.stringify({ ...answers[3], tasks: ['u1', 'u2', 'u3'] });
  // The selected task and the rest day still lead to valid schedules.
  replies[14 + 5] = JSON.stringify({ ...answers[5], priority: '' });
  replies[14 + 6] = JSON.stringify({ ...answers[6], start: '09:00', end: '21:00' });
  const { prompts } = await mockNano(page, replies, true);
  await page.goto(route + '?mode=hybrid');
  await page.getByRole('combobox', { name: '各例の測定回数' }).selectOption('3');
  await page.getByRole('button', { name: '7例を測定' }).click();
  await expect(page.getByRole('status')).toContainText('測定が終わりました', { timeout: 15000 });
  expect(prompts).toHaveLength(21);
  await page.getByRole('button', { name: '結果をコピー' }).click();
  const summary = page.getByRole('textbox', { name: '貼り付け用の結果' });
  await expect(summary).toBeFocused();
  const text = await summary.inputValue();
  expect(text).toMatch(/^Nano希望 16\/21 Plana予定 18\/21/);
  expect(text.split('\n')).toHaveLength(8);
  expect(text.length).toBeLessThan(500);
  expect(text).not.toMatch(/unknown-task-987|個人の予定|\{"start"/);
});

test('各3回で形式エラーと希望の読み違いを分母に含め、コピー拒否時にも要約を手で取り出せる', async ({ page }) => {
  const replies = [...answers, ...answers, ...answers].map(answer => JSON.stringify(answer));
  replies[0] = '{';
  replies[7 + 3] = JSON.stringify({ ...answers[3], tasks: ['u1', 'u2', 'u3'] });
  replies[14 + 6] = JSON.stringify({ ...answers[6], rest: false });
  const { prompts, copied } = await mockNano(page, replies, true);
  await page.goto(route + '?mode=intent');
  await page.getByRole('combobox', { name: '各例の測定回数' }).selectOption('3');
  await page.getByRole('button', { name: '7例を測定' }).click();
  await expect(page.getByRole('status')).toContainText('測定が終わりました', { timeout: 15000 });
  expect(prompts).toHaveLength(21);
  await page.getByRole('button', { name: '結果をコピー' }).click();
  const summary = page.getByRole('textbox', { name: '貼り付け用の結果' });
  await expect(summary).toBeVisible();
  await expect(summary).not.toBeEditable();
  await expect(summary).toHaveValue(/^Nano希望.*18\/21/);
  expect((await summary.inputValue()).length).toBeLessThan(500);
  expect(copied).toHaveLength(0);
});

test('中止後も済んだ例だけをコピーでき、次の測定には持ち越さない', async ({ page }) => {
  await page.addInitScript(answer => {
    let calls = 0;
    Object.defineProperty(window, 'LanguageModel', { value: {
      availability: async () => 'available',
      create: async () => ({
        destroy() {},
        async prompt(_body: string, { signal }: { signal: AbortSignal }) {
          if (++calls === 2) {
            document.body.dataset.waiting = 'yes';
            await new Promise(resolve => signal.addEventListener('abort', resolve, { once: true }));
          }
          return answer;
        },
      }),
    } });
  }, JSON.stringify(answers[0]));
  await page.goto(route + '?mode=intent');
  await page.getByRole('button', { name: '7例を測定' }).click();
  await expect(page.locator('body')).toHaveAttribute('data-waiting', 'yes');
  await page.getByRole('button', { name: '中止する' }).click();
  await expect(page.getByRole('status')).toContainText('測定を中止しました');
  const summary = page.getByRole('textbox', { name: '貼り付け用の結果' });
  await expect(summary).toHaveValue(/^Nano希望 1\/1/);
  await page.getByRole('button', { name: '7例を測定' }).click();
  await expect(page.getByRole('status')).toContainText('測定が終わりました');
  await expect(summary).toHaveValue(/^Nano希望 1\/7/);
});
