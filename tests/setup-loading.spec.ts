import { expect, test } from '@playwright/test';
import { addRoadmap, blankPlanner, personalKey } from '../src/tabs/personal';

test('初回の準備、工程の中止と再試行、細分化の待機中だけスケルトンを表示する', async ({ page }) => {
  test.setTimeout(60000);
  const input = '卒制でアプリを作る。今はコーディング中で、その次はテスト。';
  const action = 'ログイン画面の入力欄と送信ボタンをつなぐ';
  const target = '入力した値が送信処理に届くことを確認する';

  // Hold each model response until its loading state has been checked.
  await page.addInitScript(({ action, target }) => {
    const waitFor = (event: string) => new Promise<void>(resolve => {
      window.addEventListener(event, () => resolve(), { once: true });
    });
    const available = waitFor('model-ready');
    const steps = waitFor('steps-ready');
    const proposals = waitFor('proposals-ready');
    const suggestion = waitFor('suggestion-ready');
    const session = {
      destroy() {},
      async clone() { return session; },
      async prompt(_: string, { responseConstraint }: { responseConstraint: { required: string[] } }) {
        const keys = responseConstraint.required;
        if (keys.includes('steps')) {
          await steps;
          return JSON.stringify({ goal: '卒制', steps: ['コーディング', 'テスト'], current: 'コーディング' });
        }
        if (keys.includes('proposals')) {
          await proposals;
          return JSON.stringify({ proposals: [] });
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
  await button('メモから取り込む').click();
  await field('目標と今の状況').fill(input);
  await expect(skeletons).toHaveCount(0);

  await button('ロードマップを作る').click();
  await loading('roadmap');
  await button('中止する').click();
  await expect(field('目標と今の状況')).toHaveValue(input);
  await expect(field('目標と今の状況')).toBeEditable();
  await expect(skeletons).toHaveCount(0);

  await button('ロードマップを作る').click();
  await release('steps-ready');
  await loading('roadmap');
  await expect(field('工程1')).toHaveCount(0);
  await release('proposals-ready');
  await expect(field('工程1')).toHaveValue('コーディング');
  await expect(skeletons).toHaveCount(0);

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
