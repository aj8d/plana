import { expect, test, type Page } from '@playwright/test';
import { personalKey, type Personal } from '../src/tabs/personal';

const goal = '卒業制作でアプリを作る';
const field = (page: Page, name: string) => page.getByRole('textbox', { name, exact: true });
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

async function begin(page: Page) {
  await page.goto('/');
  await expect(button(page, '候補を見る')).toHaveCount(0);
  const input = field(page, '目標');
  await input.fill(goal);
  await input.press('Enter');
  await expect(page.locator('h1')).toContainText(goal);
  return field(page, 'その前に必要なこと');
}

test('最後の回答の直前だけを尋ね、候補を直して現在地にした工程を先頭に保存する', async ({ page }) => {
  const prompts: unknown[] = [];
  await page.exposeFunction('recordQuestion', (data: unknown) => prompts.push(data));
  await page.addInitScript(() => {
    const session = {
      async clone() { return session; },
      destroy() {},
      async prompt(text: string) {
        const log = (window as Window & { recordQuestion: (data: unknown) => Promise<void> }).recordQuestion;
        await log(JSON.parse(text.split('\n').at(-1)!));
        return JSON.stringify({ suggestions: ['完成', 'アプリの完成', '実装'] });
      },
    };
    Object.defineProperty(window, 'LanguageModel', { value: {
      availability: async () => 'available', create: async () => session,
    } });
  });
  const answer = await begin(page);
  for (const step of ['発表の準備', 'テスト']) {
    await answer.fill(step);
    await answer.press('Enter');
    await expect(page.locator('h1')).toContainText(step);
    await expect(answer).toHaveValue('');
  }
  const map = page.getByRole('region', { name: 'ロードマップ' });
  await expect(map.getByRole('listitem')).toHaveText([goal, '発表の準備', /テスト/, 'その前に必要なこと']);
  expect(prompts).toEqual([]);
  await button(page, '候補を見る').click();
  const hints = page.getByRole('group', { name: '前の工程の候補' });
  await expect(hints.getByRole('button')).toHaveCount(1);
  await expect(map).not.toContainText('実装');
  await button(page, '実装').click();
  await expect(answer).toHaveValue('実装');
  await expect(answer).toBeFocused();
  await expect(page.locator('h1')).toContainText('テスト');
  await answer.fill('ログイン画面の実装');
  await button(page, 'ここから始める').click();
  await expect(page.getByRole('radio', { name: 'ログイン画面の実装を現在地にする' })).toBeChecked();
  await button(page, '今日の作業を決める').click();
  await expect(field(page, '今日の作業')).toHaveValue('ログイン画面の実装');
  expect(await page.evaluate(key => localStorage.getItem(key), personalKey)).toBeNull();
  await button(page, 'この予定で始める').click();
  await expect(page.getByRole('region', { name: 'ホーム' })).toContainText('ログイン画面の実装');
  const data: Personal = await page.evaluate(key => JSON.parse(localStorage.getItem(key)!), personalKey);
  expect(data.tasks.map(t => t.title)).toEqual([goal, 'ログイン画面の実装', 'テスト', '発表の準備']);
  expect(data.tasks.every(t => !t.done)).toBe(true);
  expect(prompts).toEqual([{ goal, steps: ['発表の準備', 'テスト'], target: 'テスト' }]);
});

test('候補を待たずに手で回答でき、遅い返答や失敗が次の問いと書きかけを壊さない', async ({ page }) => {
  await page.addInitScript(() => {
    let count = 0;
    const session = {
      async clone() { return session; }, destroy() {},
      async prompt() {
        if (count++) throw new Error('private model error');
        const event = new Promise<void>(resolve => {
          window.addEventListener('release-last', () => resolve(), { once: true });
        });
        document.body.dataset.waiting = 'yes';
        await event;
        return JSON.stringify({ suggestions: ['遅れた候補'] });
      },
    };
    Object.defineProperty(window, 'LanguageModel', { value: {
      availability: async () => 'available', create: async () => session,
    } });
  });
  const answer = await begin(page);
  await button(page, '候補を見る').click();
  await expect(page.locator('body')).toHaveAttribute('data-waiting', 'yes');
  await answer.fill('動作確認');
  await answer.press('Enter');
  await expect(page.locator('h1')).toContainText('動作確認');
  await answer.fill('手書きの工程');
  await page.evaluate(() => window.dispatchEvent(new Event('release-last')));
  await button(page, '候補を見る').click();
  await expect(page.getByRole('alert')).toContainText('手入力');
  await expect(page.locator('body')).not.toContainText(/遅れた候補|private model error/);
  await expect(answer).toHaveValue('手書きの工程');
  await answer.press('Enter');
  await expect(page.locator('h1')).toContainText('手書きの工程');
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('一つ戻って修正し、現在地の確認からも同じ道筋を続けられる', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(window, 'LanguageModel', {
    value: { availability: async () => 'available' },
  }));
  const answer = await begin(page);
  await answer.fill('テスト');
  await answer.dispatchEvent('keydown', { key: 'Enter', isComposing: true });
  await expect(answer).toHaveValue('テスト');
  await answer.press('Enter');
  await answer.fill('ﾃｽﾄ。');
  await expect(button(page, '追加')).toBeDisabled();
  await answer.fill('実装');
  await button(page, '一つ戻す').click();
  await expect(answer).toHaveValue('テスト');
  await answer.fill('実機で確認');
  await answer.press('Enter');
  await expect(answer).toHaveValue('実装');
  await answer.press('Enter');
  await button(page, 'ここから始める').click();
  await field(page, '工程1').fill('ログインの実装');
  await button(page, '逆算に戻る').click();
  await expect(page.locator('h1')).toContainText('ログインの実装');
  await answer.fill('設計書を直す');
  await answer.press('Enter');
  await button(page, 'ここから始める').click();
  await expect(field(page, '工程1')).toHaveValue('設計書を直す');
  await expect(field(page, '工程2')).toHaveValue('ログインの実装');
  await expect(field(page, '工程3')).toHaveValue('実機で確認');
  await expect(field(page, '工程4')).toHaveCount(0);
});

test('工程が増えても目標と直近の回答は見え、工程を勝手に完了にしない', async ({ page }) => {
  await page.setViewportSize({ width: 1157, height: 700 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(() => Object.defineProperty(window, 'LanguageModel', {
    value: { availability: async () => 'available' },
  }));
  const answer = await begin(page);
  for (let n = 10; n >= 1; n--) {
    await answer.fill('手順' + n);
    await answer.press('Enter');
  }
  const list = page.getByRole('region', { name: 'ロードマップ' });
  await expect(list.getByText(goal, { exact: true })).toBeInViewport({ ratio: 1 });
  await expect(list.getByText('手順1', { exact: true })).toBeInViewport({ ratio: 1 });
  await expect(button(page, 'ここから始める')).toBeInViewport({ ratio: 1 });
  await button(page, 'ここから始める').click();
  await expect(field(page, '工程10')).toHaveValue('手順10');
  await expect(page.getByRole('radio', { name: '手順1を現在地にする' })).toBeChecked();
  await expect(page.getByRole('checkbox', { name: /完了/ })).toHaveCount(0);
});
