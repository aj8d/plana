import { expect, test } from '@playwright/test';
import { addRoadmap, blankPlanner, personalKey } from '../src/tabs/personal';

for (const [path, label] of [
  ['/prototype/ai-day/evaluate?mode=hybrid', 'Planaで組んだ予定を測定'],
  ['/prototype/ai-day/evaluate?mode=intent', '希望の読み取りを測定'],
  ['/prototype/ai-day/evaluate', '今日の予定を測定'],
  ['/prototype/ai-roadmap-setup/evaluate', 'Gemini Nano の測定'],
  ['/notebook', '日別メモ本文'],
] as const) {
  test('全画面の再読み込み中は文字を出さずに枠だけを表示する ' + path, async ({ page }) => {
    const notebook = path === '/notebook';
    const ready = page.getByRole(notebook ? 'textbox' : 'heading', { name: label, exact: true });
    await page.goto(path);
    await expect(ready).toBeVisible({ timeout: 15000 });

    // Hold the route module on the second visit, in both Vite and the built app.
    let release!: () => void;
    const pending = new Promise<void>(resolve => { release = resolve; });
    const routeModule = /\/(?:DayCheck|NanoCheck|NotebookHome)(?:-[^/]+\.js|\.tsx)(?:\?.*)?$/;
    await page.route(routeModule, async route => {
      await pending;
      await route.continue();
    });
    await page.reload({ waitUntil: 'commit' });
    const status = page.getByRole('status');
    try {
      await expect(status).toBeVisible({ timeout: 15000 });
      await expect(page.locator('#root')).toHaveText('');
      await expect(status).toHaveAccessibleName(/読み込み中/);
      const skeleton = status.locator('[data-skeleton]');
      await expect(skeleton).toHaveAttribute('aria-hidden', 'true');
      await expect(skeleton.locator('i').first()).toBeVisible();
      await expect(skeleton.locator('button, input, a[href], [tabindex="0"]')).toHaveCount(0);
    } finally {
      release();
    }
    await expect(ready).toBeVisible({ timeout: 15000 });
    await expect(page.locator('[data-skeleton]')).toHaveCount(0);
  });
}

test('初回の準備、候補の中止と再試行、細分化の待機中だけスケルトンを表示する', async ({ page }) => {
  test.setTimeout(60000);
  const input = 'つくり始める';
  const action = 'ログイン画面の入力欄と送信ボタンをつなぐ';
  const target = '入力した値が送信処理に届くことを確認する';

  // Hold each model response until its loading state has been checked.
  await page.addInitScript(({ action, target }) => {
    const waitFor = (event: string) => new Promise<void>(resolve => {
      window.addEventListener(event, () => resolve(), { once: true });
    });
    const available = waitFor('model-ready');
    const previous = waitFor('previous-ready');
    const suggestion = waitFor('suggestion-ready');
    const session = {
      destroy() {},
      async clone() { return session; },
      async prompt(_: string, { responseConstraint }: { responseConstraint: { required: string[] } }) {
        const keys = responseConstraint.required;
        if (keys.includes('suggestions')) {
          await previous;
          return JSON.stringify({ suggestions: ['コーディング'] });
        }
        if (keys.includes('action')) {
          await suggestion;
          return JSON.stringify({ action, target });
        }
        throw new Error('Unexpected prompt');
      },
    };
    Object.defineProperty(window, 'LanguageModel', { value: {
      availability: async () => { await available; return 'available'; },
      create: async () => session,
    } });
  }, { action, target });

  const release = (event: string) => page.evaluate(name => { window.dispatchEvent(new Event(name)); }, event);
  const field = (name: string) => page.getByRole('textbox', { name, exact: true });
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const skeletons = page.locator('[data-skeleton]');
  async function loading(kind: string) {
    const skeleton = page.locator(`[data-skeleton="${kind}"]`);
    await expect(skeleton).toBeVisible();
    await expect(skeleton).toHaveAttribute('aria-hidden', 'true');
    await expect(skeleton.locator('input, textarea, button, a[href], [tabindex="0"]')).toHaveCount(0);
  }

  await page.goto('/');
  await loading('setup');
  await release('model-ready');
  await field('目標').fill('卒制でアプリを作る');
  await button('次へ').click();
  const answer = field('その前に必要なこと');
  await answer.fill(input);
  await expect(skeletons).toHaveCount(0);

  await button('候補を見る').click();
  await loading('previous');
  await expect(answer).toBeEditable();
  await button('中止する').click();
  await expect(answer).toHaveValue(input);
  await expect(skeletons).toHaveCount(0);

  await button('候補を見る').click();
  await loading('previous');
  await expect(button('コーディング')).toHaveCount(0);
  await release('previous-ready');
  await expect(button('コーディング')).toBeVisible();
  await expect(skeletons).toHaveCount(0);
  await expect(answer).toHaveValue(input);
  await button('コーディング').click();
  await expect(answer).toHaveValue('コーディング');
  await expect(answer).toBeEditable();
  await button('追加').click();
  await button('ここから始める').click();
  await expect(field('工程1')).toHaveValue('コーディング');

  await button('今日の作業を決める').click();
  await button('小さく分ける').click();
  await loading('suggestion');
  await expect(button('中止する')).toBeEnabled();
  await expect(button('この案を使う')).toHaveCount(0);
  await release('suggestion-ready');
  await expect(button('この案を使う')).toBeVisible();
  await expect(skeletons).toHaveCount(0);
  await button('この案を使う').click();
  await expect(field('今日の作業')).toHaveValue(action);
  await expect(field('今日の到達点')).toHaveValue(target);
  await expect(skeletons).toHaveCount(0);
});

for (const view of ['home', 'day'] as const) {
  test('保存済みの起動画面に合う枠を表示する ' + view, async ({ page }) => {
    const day = '2027-01-05';
    const data = addRoadmap(blankPlanner(day), day, {
      goal: '卒制', purpose: '', steps: ['設計', '実装'], current: 1,
      action: 'ログイン画面', target: '', period: 'morning', closeEarlier: false,
    });
    data.preferences = { startPage: view, showLastReport: true, checkInMinutes: 0 };
    data.journal.entries[day] = [];
    await page.clock.setFixedTime(new Date(day + 'T09:00:00'));
    await page.addInitScript(({ key, data }) => localStorage.setItem(key, JSON.stringify(data)), { key: personalKey, data });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    let release!: () => void;
    const pending = new Promise<void>(resolve => { release = resolve; });
    await page.route(/\/(?:assets\/tabs-[^/]+|src\/tabs\/index)\.js(?:\?.*)?$/, async route => {
      await pending;
      await route.continue();
    });
    await page.goto('/', { waitUntil: 'commit' });
    const placeholder = page.locator('[data-skeleton="' + view + '"]');
    try {
      await expect(placeholder).toBeVisible();
      await expect(placeholder).toHaveAttribute('aria-hidden', 'true');
      await expect(placeholder.locator('i').first()).toHaveCSS('animation-name', 'none');
      await expect(page.getByText('ログイン画面')).toHaveCount(0);
    } finally {
      release();
    }
    const region = page.getByRole('region', { name: view === 'home' ? 'ホーム' : '今日の予定', exact: true });
    await expect(region).toContainText('ログイン画面');
    await expect(placeholder).toHaveCount(0);
  });
}
