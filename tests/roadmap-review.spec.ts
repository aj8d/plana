import { expect, test, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';

const route = '/prototype/ai-roadmap-setup';
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const steps = (page: Page) => page.getByRole('list').locator('strong');
const card = (page: Page) => page.getByRole('group', { name: /^工程の提案/ });

async function say(page: Page, text: string) {
  await page.getByRole('textbox').fill(text);
  await button(page, '送信').click();
}

async function save(page: Page) {
  const waiting = page.waitForEvent('download');
  await button(page, 'テキストで保存').click();
  return readFile(await (await waiting).path(), 'utf8');
}

test('卒業制作の例は現在地とゴールの間に点線で提案し、採用・見送りを取り消せる', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto(route);
  await say(page, '卒業制作でタスク管理アプリを作りたい。設計書は大体完成してるけど、コーディングはまだほとんど進んでない。');
  const goal = '卒業制作でタスク管理アプリを作りたい';
  await expect(steps(page)).toHaveText([goal, 'コーディング', '設計書']);
  await expect(card(page)).toContainText('提案例');
  await expect(page.getByRole('listitem').nth(1)).toContainText('テスト');
  await expect(card(page)).toHaveCSS('border-top-style', 'dashed');
  await expect(button(page, '追加する')).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  await button(page, '追加する').press('Enter');
  await expect(button(page, 'ここを現在地にして完成')).toBeFocused();
  await expect(steps(page)).toHaveText([goal, 'テスト', 'コーディング', '設計書']);
  await expect(page.getByRole('listitem').nth(2)).toContainText('現在地');
  await button(page, '一つ戻す').click();
  await button(page, '見送る').click();
  await expect(card(page)).toHaveCount(0);
  await expect(page.getByRole('status')).toContainText('見送りました');
  await button(page, 'ロードマップを編集').click();
  await button(page, '変更を反映').click();
  await expect(page.getByRole('status')).toContainText('見送りました');
  await button(page, 'ここを現在地にして完成').click();
  expect(await save(page)).not.toContain('テスト');
  await button(page, '確認に戻る').click();
  await expect(card(page)).toHaveCount(0);
  await button(page, '一つ戻す').click();
  await button(page, '追加する').click();
  await button(page, 'ここを現在地にして完成').click();
  expect(await save(page)).toMatch(/テスト\s+コーディング　← 現在地/);
});

test('「候補を見る」と見直しを分け、既に含む工程は提案しない', async ({ page }) => {
  await page.goto(route);
  await say(page, '海外旅行に行きたい');
  await say(page, '旅程を決める');
  await expect(card(page)).toHaveCount(0);
  await button(page, 'ここから始める').click();
  await expect(card(page)).toContainText('交通手段と宿を予約する');
  await button(page, '追加せずに完成').click();
  expect(await save(page)).not.toContain('予約');
  await button(page, '確認に戻る').click();
  await button(page, 'ロードマップを編集').click();
  await button(page, '工程を追加').click();
  await page.getByRole('textbox', { name: '工程2' }).fill('交通手段と宿を予約する');
  await button(page, '交通手段と宿を予約するを上へ').click();
  await button(page, '変更を反映').click();
  await expect(page.getByRole('status')).toHaveText('追加の提案はありません。');
  await expect(card(page)).toHaveCount(0);
});

// Simulate the optional Prompt API without downloading a model. The route and all
// application logic, including response parsing and session isolation, are real.
async function openNano(page: Page, scenario: 'several' | 'retry' | 'late' | 'screenshot') {
  await page.addInitScript(scenario => {
    const review = { gap: 1, title: '動作テスト', reason: '発表でログインできるか確かめます。' };
    const release = { gap: 0, title: 'リハーサル', reason: '本番と同じ制限時間で通します。' };
    let calls = 0;
    Object.defineProperty(window, 'LanguageModel', { value: {
      availability: async () => 'available',
      create: async () => ({
        destroy() {},
        clone: async () => ({
          destroy() {},
          async prompt(text: string, options: { responseConstraint: { required: string[] }; signal: AbortSignal }) {
            if (!options.responseConstraint.required.includes('proposals')) {
              if (scenario === 'screenshot') {
                return JSON.stringify({ goal: 'タスク管理アプリ作成', steps: ['テスト', 'コーディング'], current: 'コーディング' });
              }
              return JSON.stringify({ goal: '卒業制作の発表', steps: ['設計', '実装', '発表準備'], current: '実装' });
            }
            const data = JSON.parse(text.split('\n').at(-1)!);
            const body = document.body.dataset;
            body.calls = String(++calls);
            body.roadmap = JSON.stringify(data);
            if (scenario === 'screenshot') {
              return JSON.stringify({ proposals: [{ ...release, title: '要件定義' }] });
            }
            if (scenario === 'retry' && calls === 1) throw new Error('busy');
            if (scenario === 'late' && calls === 1) {
              options.signal.addEventListener('abort', () => { body.cancelled = 'yes'; });
              await new Promise(resolve => window.addEventListener('late-answer', resolve, { once: true }));
              body.replied = 'yes';
            } else if (scenario === 'late') return '{"proposals":[]}';
            return JSON.stringify({ proposals: [
              { ...release, gap: 2, title: '過去の工程' },
              { ...release, title: '設計' }, release, review,
            ] });
          },
        }),
      }),
    } });
  }, scenario);
  await page.goto(route);
  await button(page, 'デモモード').click();
  await button(page, '内蔵AIを使う').click();
  await say(page, scenario === 'screenshot'
    ? '卒業制作でタスク管理アプリを作りたい。設計書は大体完成してるけど、コーディングはまだほとんど進んでない。'
    : '卒業制作を発表したい。設計後の実装中で、発表準備も必要です。');
}

test('AIの見直しは一度だけ。理由と位置を表示して現在地から順に確認する', async ({ page }) => {
  await openNano(page, 'several');
  await expect(card(page)).toContainText('AIの提案');
  await expect(card(page)).toContainText('発表でログインできるか確かめます。');
  await expect(page.getByRole('listitem').nth(2)).toContainText('動作テスト');
  expect(await page.evaluate(() => JSON.parse(document.body.dataset.roadmap!))).toMatchObject({
    goal: '卒業制作の発表', current: '実装', past: ['設計'],
    gaps: [{ gap: 1, from: '実装', to: '発表準備' }, { gap: 0, from: '発表準備', to: '卒業制作の発表' }],
  });
  await button(page, '追加する').click();
  await expect(page.getByRole('listitem').nth(1)).toContainText('リハーサル');
  await button(page, '追加する').click();
  await expect(steps(page)).toHaveText(['卒業制作の発表', 'リハーサル', '発表準備', '動作テスト', '実装', '設計']);
  await expect(page.locator('body')).toHaveAttribute('data-calls', '1');
  await expect(card(page)).toHaveCount(0);
});

test('見直し失敗でも内蔵AIのまま再試行でき、モード変更後に古い提案を残さない', async ({ page }) => {
  await openNano(page, 'retry');
  await expect(page.getByRole('status')).toContainText('提案を取得できませんでした');
  await button(page, 'もう一度試す').click();
  await expect(card(page)).toContainText('動作テスト');
  await button(page, '内蔵AI').click();
  await button(page, 'デモモードに戻す').click();
  await expect(card(page)).toContainText('提案例');
  await expect(card(page)).not.toContainText('動作テスト');
  await expect(steps(page)).toHaveText(['卒業制作の発表', '発表準備', '実装', '設計']);
});

test('応答が遅くても工程と提案を一度に表示する', async ({ page }) => {
  await openNano(page, 'late');
  await expect(page.locator('body')).toHaveAttribute('data-calls', '1');
  await expect(page.getByText('考えています…')).toBeVisible();
  await expect(steps(page)).toHaveCount(0);
  await expect(page.getByRole('button', { name: /完成/ })).toHaveCount(0);
  await page.evaluate(() => window.dispatchEvent(new Event('late-answer')));
  await expect(steps(page)).toHaveText(['卒業制作の発表', '発表準備', '実装', '設計']);
  await expect(card(page)).toContainText('動作テスト');
  await expect(button(page, '追加せずに完成')).toBeEnabled();
});

test('見直しを省くと遅れて届いた応答が編集後に反映されない', async ({ page }) => {
  await openNano(page, 'late');
  await expect(page.locator('body')).toHaveAttribute('data-calls', '1');
  await button(page, '見直しを省く').press('Enter');
  await expect(page.locator('body')).toHaveAttribute('data-cancelled', 'yes');
  await button(page, '実装を編集').click();
  await page.getByRole('textbox', { name: '工程2' }).fill('ログイン処理');
  await button(page, '変更を反映').click();
  await expect(page.getByRole('status')).toHaveText('追加の提案はありません。');
  await page.evaluate(() => window.dispatchEvent(new Event('late-answer')));
  await expect(page.locator('body')).toHaveAttribute('data-replied', 'yes');
  await expect(card(page)).toHaveCount(0);
  await expect(page.getByRole('listitem').nth(2)).toHaveText(/ログイン処理.*現在地/);
});

test('卒業制作で未言及のテストや現在地より前の要件定義を混ぜない', async ({ page }) => {
  await openNano(page, 'screenshot');
  await expect(steps(page)).toHaveText(['タスク管理アプリ作成', 'コーディング', '設計書']);
  await expect(page.getByRole('listitem').nth(1)).toContainText('現在地');
  await expect(page.getByRole('status')).toHaveText('追加の提案はありません。');
  await expect(card(page)).toHaveCount(0);
});

test('資格取得でも現在地より上に提案を追加する', async ({ page }) => {
  await page.goto(route);
  await say(page, '簿記3級に合格したい');
  await say(page, '今は過去問の途中');
  await expect(card(page)).toContainText('模擬試験を受ける');
  await button(page, '追加する').click();
  await expect(steps(page)).toHaveText(['簿記3級に合格したい', '模擬試験を受ける', '過去問']);
  await expect(page.getByRole('listitem').nth(2)).toContainText('現在地');
});
