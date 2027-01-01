import { expect, test } from '@playwright/test';

test.use({ timezoneId: 'Asia/Tokyo' });

import { personalKey } from '../src/tabs/personal';
const oldData = {
  'plana.focus.v1.personal': JSON.stringify({ goals: [], tasks: [], reports: [], activeGoalId: null, currentId: null }),
  'plana.tabs.todo.1': JSON.stringify({
    tasks: [{ key: 'g0-root', title: 'Planaを完成させる' }, { key: 'g1-root', title: '写真展を開く' }],
    levels: [{}, {}, {}], serial: 1,
  }),
  'plana.tabs.day.1': JSON.stringify([
    { id: 'am', name: '旧版の午前', sky: 'rise', start: '09:00', end: '12:00', ids: ['send'] },
  ]),
  'plana.tabs.days.1': JSON.stringify({ day: '2027-01-05', entries: { '2027-01-05': [] } }),
};

test('卒制を登録し、今日の予定・ノード・カレンダーから同じ作業と報告を開く', async ({ page }) => {
  test.setTimeout(60000);
  const backgrounds: string[] = [];
  page.on('request', request => {
    if (request.resourceType() === 'image' && request.url().includes('lakeside')) backgrounds.push(request.url());
  });
  const input = '卒制でPlanaを作る。設計書、コーディング、発表準備の順で、今はコーディング中。';
  const goal = '卒業制作でPlanaを実演する';
  const action = '入力欄と送信ボタンをつなぐ';
  const target = '入力した値を送信処理で確認する';
  const report = '送信ボタンで値を取得できた。次は空欄を試す。';
  const seed = await page.addInitScript(data => {
    for (const [key, value] of Object.entries(data)) localStorage.setItem(key, value);
  }, oldData);
  // Keep the browser model deterministic. Use the real setup, storage and board.
  await page.addInitScript(input => {
    const session = {
      destroy() {},
      async clone() { return session; },
      async prompt(raw: string, { responseConstraint }: { responseConstraint: { required: string[] } }) {
        const keys = responseConstraint.required;
        if (keys.includes('steps') && raw.includes(input)) return JSON.stringify({
          goal: 'Planaを作る', steps: ['設計書', 'コーディング', '発表準備'], current: 'コーディング',
        });
        if (keys.includes('proposals')) return JSON.stringify({
          proposals: [{ gap: 1, title: 'テスト', reason: '発表前に動作を確かめるため。' }],
        });
        throw new Error('Unexpected prompt');
      },
    };
    Object.defineProperty(window, 'LanguageModel', { value: {
      availability: async () => 'available', create: async () => session,
    } });
  }, input);
  await page.clock.setFixedTime(new Date('2027-01-05T10:00:00+09:00'));
  await page.goto('/');
  await seed.dispose();

  const field = (name: string) => page.getByRole('textbox', { name, exact: true });
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await field('目標と今の状況').fill(input);
  await button('ロードマップを作る').click();
  await field('目標名').fill(goal);
  await expect(page.getByRole('radio', { name: 'コーディングを現在地にする' })).toBeChecked();
  const overview = page.getByRole('region', { name: 'ロードマップ' });
  await expect(overview).toBeVisible();
  const left = (await field('目標名').boundingBox())!;
  const right = (await overview.boundingBox())!;
  expect(right.x).toBeGreaterThan(left.x + left.width);
  await button('テストを追加').click();
  await button('今日の作業を決める').click();
  await expect(field('今日の作業')).toHaveValue('コーディング');
  await field('今日の作業').fill(action);
  await field('今日の到達点').fill(target);
  await page.getByRole('radio', { name: '午後' }).check();
  expect(await page.evaluate(key => localStorage.getItem(key), personalKey)).toBeNull();
  await button('この予定で始める').click();

  const nav = page.getByRole('navigation', { name: 'メイン' });
  const tab = (name: string) => nav.getByRole('button', { name, exact: true });
  await expect(tab('ホーム')).toHaveAttribute('aria-current', 'page');
  expect(backgrounds).toEqual([]);
  await expect(page).toHaveURL('/');
  await expect(nav.getByRole('button')).toHaveCount(5);
  await expect(tab('報告履歴')).toHaveCount(0);
  await expect(tab('ホーム')).toBeEnabled();
  await expect(tab('設定')).toHaveAttribute('aria-haspopup', 'dialog');
  await tab('ホーム').press('Enter');
  await expect(tab('ホーム')).toHaveAttribute('aria-current', 'page');
  await expect(page.getByRole('region', { name: 'ホーム' })).toContainText(action);
  await tab('今日の予定').click();
  await expect(tab('今日の予定')).toHaveAttribute('aria-current', 'page');
  const candidates = page.getByRole('group', { name: '予定候補' });
  const afternoon = page.getByRole('region', { name: '午後' });
  const scheduledAction = candidates.getByRole('button', { name: action + '、' + goal + '、午後', exact: true });
  await expect(scheduledAction).toBeVisible();
  await expect(afternoon).toContainText(action);
  await expect(page.locator('body')).not.toContainText(/旧版の午前|写真展|送信処理をつなぐ/);

  const detail = page.getByRole('dialog', { name: 'タスクの詳細' });
  await tab('ノード').click();
  const tree = page.getByRole('region', { name: 'ノード' });
  await expect(tree).toContainText(goal);
  await expect(tree.getByRole('button', { name: /^設計書、未着手/ })).toBeVisible();
  await expect(tree.getByRole('button', { name: /^テスト、未着手/ })).toBeVisible();
  await expect(tree.getByRole('button', { name: /^発表準備、未着手/ })).toBeVisible();
  await tree.getByRole('button', { name: action + '、進行中' }).click();
  await expect(detail.getByRole('button', { name: 'コーディング', exact: true })).toBeVisible();
  await expect(field('メモ')).toHaveValue(target);
  const reports = page.getByRole('dialog', { name: '作業報告', exact: true });
  await button('作業報告（0件）').click();
  await field('作業報告の本文').fill(report);
  await button('作業報告を送信').click();
  await expect(reports.getByRole('listitem').first()).toContainText(report);
  await button('作業報告を閉じる').click();
  await detail.getByRole('button', { name: '閉じる' }).click();

  await page.reload();
  await tab('今日の予定').click();
  await expect(afternoon).toContainText(action);
  await scheduledAction.press('F2');
  await button('作業報告（1件）').click();
  await expect(reports.getByRole('list', { name: 'このタスクの報告' })).toContainText(report);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');

  await tab('カレンダー').click();
  const slider = page.getByRole('slider', { name: '進捗を確認する日' });
  await slider.press('ArrowLeft');
  await expect(slider).toHaveAttribute('aria-valuetext', /1月4日/);
  await page.getByRole('button', { name: /2027年1月5日/ }).click();
  const agenda = page.getByRole('button').filter({ hasText: action });
  await expect(agenda.filter({ hasText: '午後' })).toBeVisible();
  await agenda.filter({ hasText: '作業記録' }).click();
  await expect(detail).toContainText(report);
  await button('タスク詳細').click();
  await button('作業報告（1件）').click();
  await expect(reports).toContainText(report);

  await page.clock.setFixedTime(new Date('2027-01-06T09:30:00+09:00'));
  await page.reload();
  await tab('今日の予定').click();
  await expect(afternoon).not.toContainText(action);
  await expect(candidates).toContainText(action);
  await button('引継ぎメモ').click();
  await expect(page.getByRole('region', { name: '引継ぎメモ' })).toContainText(/送信ボタンで値を取得できた。\s*次は空欄を試す。/);
  await tab('カレンダー').click();
  await page.getByRole('button', { name: /2027年1月5日/ }).click();
  await expect(agenda.filter({ hasText: '午後' })).toBeVisible();
  expect(await page.evaluate(keys => Object.fromEntries(keys.map(k => [k, localStorage.getItem(k)])),
    Object.keys(oldData))).toEqual(oldData);
});

test('日本語のモデルが使えないときはサンプルを作成せず、初回の準備で待つ', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(window, 'LanguageModel', {
    value: { availability: async () => 'unavailable' },
  }));
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'この環境では開始できません' })).toBeVisible();
  await expect(page.getByRole('group', { name: '予定候補' })).toHaveCount(0);
  expect(await page.evaluate(key => localStorage.getItem(key), personalKey)).toBeNull();
});

test('時間帯名を変えた後もノードから別の目標を登録し、前の予定と一緒に使える', async ({ page }) => {
  await page.addInitScript(() => {
    const session = {
      destroy() {},
      async clone() { return session; },
      async prompt(raw: string, { responseConstraint }: { responseConstraint: { required: string[] } }) {
        if (responseConstraint.required.includes('proposals')) return JSON.stringify({ proposals: [] });
        const goal = raw.includes('発表会') ? '発表会を開く' : '卒制を提出する';
        const current = goal === '発表会を開く' ? '会場を予約する' : '実装する';
        return JSON.stringify({ goal, steps: [current], current });
      },
    };
    Object.defineProperty(window, 'LanguageModel', { value: {
      availability: async () => 'available', create: async () => session,
    } });
  });
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const field = (name: string) => page.getByRole('textbox', { name, exact: true });
  async function register(text: string, group: string) {
    await field('目標と今の状況').fill(text);
    await button('ロードマップを作る').click();
    await button('今日の作業を決める').click();
    await page.getByRole('radio', { name: group }).check();
    await button('この予定で始める').click();
    await expect(button('ノード')).toBeVisible();
    await button('今日の予定').click();
  }
  await page.goto('/');
  await expect(field('目標と今の状況')).toBeEmpty();
  await expect(button('卒制の例を使う')).toHaveCount(0);
  await register('卒制を提出する。今は実装するところ。', '午前');
  await button('午前を編集').click();
  await field('時間帯の名前').fill('授業前');
  await button('保存').click();
  await button('ノード').click();
  await button('卒制を提出する').click();
  await page.getByRole('option', { name: '目標を追加' }).click();
  await register('発表会を開く。今は会場を予約するところ。', '授業前');
  const group = page.getByRole('region', { name: '授業前' });
  await expect(group).toContainText('実装する');
  await expect(group).toContainText('会場を予約する');
  await button('ノード').click();
  await button('発表会を開く').click();
  await page.getByRole('option', { name: '卒制を提出する' }).click();
  await expect(page.getByRole('region', { name: 'ノード' })).toContainText('実装する');
});

test('保存内容を読み取れない場合はセットアップで上書きしない', async ({ page }) => {
  await page.addInitScript(key => localStorage.setItem(key, '{'), personalKey);
  await page.goto('/');
  await expect(page.getByRole('alert')).toContainText('上書きを停止');
  expect(await page.evaluate(key => localStorage.getItem(key), personalKey)).toBe('{');
});
