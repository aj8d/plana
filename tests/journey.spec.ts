import { expect, test, type Page } from '@playwright/test';
import type { Workspace } from '../src/focus/types';

test.use({ timezoneId: 'Asia/Tokyo' });

const input = '卒制でPlanaを作る。設計書、コーディング、発表準備の順で、今はコーディング中。';
const goal = '卒業制作でPlanaを実演する';
const purpose = '数日空いても、迷わず作業を再開できるようにする';
const action = 'ログイン画面の入力欄と送信ボタンをつなぐ';
const target = '入力した値が送信処理に届くか調べる';
const next = 'ログイン画面を開き、送信時の入力値を確認する';
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const field = (page: Page, name: string) => page.getByRole('textbox', { name, exact: true });
const saved = (page: Page): Promise<Workspace> => page.evaluate(() =>
  JSON.parse(localStorage.getItem('plana.focus.v1.personal')!));

// Only the browser model is simulated. The prompts and the workspace are the real ones.
async function open(page: Page, failOnce = false) {
  await page.clock.setFixedTime(new Date('2026-12-31T09:30:00+09:00'));
  await page.addInitScript(({ failOnce, input, goal, purpose, action, target }) => {
    const session = {
      destroy() {},
      async clone() { return session; },
      async prompt(raw: string, { responseConstraint }: { responseConstraint: { required: string[] } }) {
        const keys = responseConstraint.required;
        if (keys.includes('steps') && raw.includes(input)) {
          if (failOnce) { failOnce = false; throw new Error('Interrupted'); }
          return JSON.stringify({ goal: 'Planaを作る', steps: ['設計書', 'コーディング', '発表準備'], current: 'コーディング' });
        }
        if (keys.includes('proposals')) return JSON.stringify({
          proposals: [{ gap: 1, title: 'テスト', reason: '発表前に動作を確かめるため。' }],
        });
        if (keys.includes('action')) {
          const context = JSON.parse(raw);
          if (context.goal !== goal || context.purpose !== purpose) throw new Error('Missing edited goal');
          return JSON.stringify({ action, target });
        }
        if (keys.includes('changes')) {
          const { current, tasks } = JSON.parse(raw);
          const task = tasks.find((t: { taskNumber: number }) => t.taskNumber === current);
          if (task?.title !== action || task.target !== target) throw new Error('Wrong task or target');
          return JSON.stringify({ question: false, reply: '途中経過を確認してください。', changes: [
            { kind: 'progress', taskNumber: current, title: '送信の確認', day: '',
              result: '値が届くことを確認した', paused: '空欄の検証が残っている', next: '入力値を確認する' },
          ] });
        }
        throw new Error('Unexpected prompt');
      },
    };
    Object.defineProperty(window, 'LanguageModel', { value: {
      availability: async () => 'available', create: async () => session,
    } });
  }, { failOnce, input, goal, purpose, action, target });
  await page.goto('/prototype/focus-home?personal');
  await field(page, '目標と今の状況').fill(input);
  await button(page, 'ロードマップを作る').click();
}

test('卒制の計画を細分化して開始し、報告から年明けに同じ作業を再開する', async ({ page }) => {
  test.setTimeout(90000);
  await open(page);
  await field(page, '目標名').fill(goal);
  await field(page, '実現したいこと').fill(purpose);
  await button(page, 'テストを追加').click();
  await button(page, '今日の作業を決める').click();
  await expect(field(page, '今日の作業')).toHaveValue('コーディング');
  await button(page, '小さく分ける').click();
  await button(page, 'この案を使う').click();
  await expect(field(page, '今日の作業')).toHaveValue(action);
  await expect(field(page, '今日の到達点')).toHaveValue(target);
  await page.getByRole('radio', { name: '午後' }).check();
  expect((await saved(page))?.goals ?? []).toHaveLength(0);
  await button(page, 'この予定で始める').click();
  await expect(page.getByRole('heading', { name: action })).toBeVisible();
  await expect(page.getByRole('list', { name: 'このあとの予定' }).getByRole('listitem')).toHaveText([/テスト/, /発表準備/]);
  const first = await saved(page);
  expect(first.goals).toMatchObject([{ title: goal, purpose }]);
  expect(first.tasks.map(t => t.title)).toEqual(['設計書', 'コーディング', action, 'テスト', '発表準備']);
  expect(first.tasks.every(t => !t.doneOn)).toBe(true);
  expect(first.tasks[2].parentId).toBe(first.tasks[1].id);
  const id = first.tasks[2].id;
  expect(first.currentId).toBe(id);
  expect(first.plans?.['2026-12-31']).toMatchObject({
    items: [{ taskId: id, period: 'afternoon' }], targets: { [id]: target },
  });

  await button(page, '作業を記録する').click();
  await field(page, '作業メモ').fill('値が届くことを確認した。空欄の検証はまだ途中。次は入力値を確認する。');
  await button(page, '送信').click();
  await field(page, '次の一手').fill(next);
  await button(page, '到達した').click();
  await button(page, '反映する').click();
  await expect(page.getByRole('dialog')).toBeHidden();
  await page.clock.setFixedTime(new Date('2027-01-01T07:30:00+09:00'));
  await page.reload();
  await expect(page.getByRole('region', { name: '目標と現在地' })).toContainText(purpose);
  const resume = page.getByRole('region', { name: '前回の続き' });
  await expect(resume).toContainText('値が届くことを確認した');
  await expect(resume).toContainText('空欄の検証が残っている');
  await expect(field(page, '今日の到達点')).toHaveValue(next);
  expect((await saved(page)).plans?.['2027-01-01']?.items ?? []).toHaveLength(0);
  await page.getByRole('combobox', { name: '再開する時間帯' }).selectOption('morning');
  await button(page, '続きから始める').click();
  await expect(resume).toBeHidden();
  await page.reload();
  await expect(page.getByRole('heading', { name: action })).toBeVisible();
  await expect(page.getByRole('button', { name: /今日の到達点/ })).toContainText(next);
  const after = await saved(page);
  expect(after.tasks.find(t => t.id === id)?.doneOn).toBeNull();
  expect(after.reports[0]).toMatchObject({ day: '2026-12-31', reviews: [{ taskId: id, target, met: true, next }] });
  expect(after.plans?.['2026-12-31']).toEqual(first.plans?.['2026-12-31']);
  expect(after.plans?.['2027-01-01']).toMatchObject({
    items: [{ taskId: id, period: 'morning' }], targets: { [id]: next },
  });
});

test('目標を一番上に置き、並べ替え後も現在地と下の工程を作業順に登録する', async ({ page }) => {
  await open(page);
  const map = page.getByRole('region', { name: 'ロードマップ' });
  const rows = map.getByRole('listitem');
  await expect(rows.first()).toContainText('Planaを作る');
  await expect(rows.nth(1).getByRole('textbox')).toHaveValue('発表準備');
  await expect(rows.nth(2).getByRole('button', { name: 'テストを追加' })).toBeVisible();
  await expect(rows.nth(3).getByRole('radio', { name: 'コーディングを現在地にする' })).toBeChecked();
  await expect(rows.last().getByRole('textbox')).toHaveValue('設計書');
  await expect(button(page, '発表準備を上へ')).toBeDisabled();
  await expect(button(page, '設計書を下へ')).toBeDisabled();

  await button(page, 'テストを追加').click();
  await button(page, '発表準備を下へ').click();
  await expect(rows.nth(1).getByRole('textbox')).toHaveValue('テスト');
  await button(page, 'コーディングを上へ').click();
  await expect(rows.nth(2).getByRole('radio', { name: 'コーディングを現在地にする' })).toBeChecked();
  await button(page, '工程を追加').click();
  await field(page, '工程5').fill('発表');
  await expect(rows.nth(1).getByRole('textbox')).toHaveValue('発表');
  await page.getByRole('checkbox', { name: '現在地より下の2件を今日付で完了にする' }).check();
  await button(page, '今日の作業を決める').click();
  await expect(field(page, '今日の作業')).toHaveValue('コーディング');
  await button(page, 'この予定で始める').click();
  await expect(page.getByRole('heading', { name: 'コーディング' })).toBeVisible();
  const data = await saved(page);
  expect(data.tasks.map(t => t.title)).toEqual(['設計書', '発表準備', 'コーディング', 'テスト', '発表']);
  expect(data.tasks.map(t => t.doneOn)).toEqual(['2026-12-31', '2026-12-31', null, null, null]);
  expect(data.currentId).toBe(data.tasks[2].id);
});

test('読取に失敗しても入力を再送でき、採用しなかった提案や重複タスクを作らない', async ({ page }) => {
  await open(page, true);
  await expect(page.getByRole('alert')).toContainText('処理が中断');
  await expect(field(page, '目標と今の状況')).toHaveValue(input);
  await button(page, 'ロードマップを作る').click();
  await expect(button(page, 'テストを追加')).toBeVisible();
  await button(page, '今日の作業を決める').click();
  await button(page, 'この予定で始める').click();
  await expect(page.getByRole('heading', { name: 'コーディング' })).toBeVisible();
  const data = await saved(page);
  expect(data.tasks.map(t => t.title)).toEqual(['設計書', 'コーディング', '発表準備']);
  expect(data.plans?.['2026-12-31'].items).toMatchObject([{ taskId: data.tasks[1].id, period: 'morning' }]);
  expect(await page.evaluate(() => localStorage.getItem('plana.focus.v1.sample'))).toBeNull();
});

test('入力後にモデルが使えなくなっても、卒制の例文を失わず再準備して再送できる', async ({ page }) => {
  await page.addInitScript(() => {
    let status = 'available';
    let prepared = false;
    const session = {
      destroy() {},
      async clone() { return session; },
      async prompt() {
        return JSON.stringify({ goal: 'Planaを作る', steps: ['設計書', ' ', 'コーディング'], current: ' ' });
      },
    };
    Object.defineProperty(window, 'LanguageModel', { value: {
      availability: async () => status,
      async create() {
        if (status === 'downloadable') {
          status = 'available';
          prepared = true;
        } else if (!prepared) {
          status = 'unavailable';
          throw new DOMException('Unavailable', 'NotSupportedError');
        }
        return session;
      },
    } });
    window.addEventListener('storage-ready', () => { status = 'downloadable'; });
  });
  await page.goto('/prototype/focus-home?personal');
  await button(page, '卒制の例を使う').click();
  const text = field(page, '目標と今の状況');
  const example = await text.inputValue();
  expect(example).toContain('次は入力欄と送信ボタンをつなぎたい。');
  await button(page, 'ロードマップを作る').click();
  await expect(page.getByRole('alert')).toContainText('Gemini Nano を利用できません');
  await expect(text).toHaveValue(example);
  await button(page, 'Gemini Nano の利用状況を確認する').click();
  await expect(page.getByText(/22GB以上/)).toBeVisible();
  await button(page, '入力に戻る').click();
  await expect(text).toHaveValue(example);
  await button(page, 'Gemini Nano の利用状況を確認する').click();
  await expect(button(page, 'もう一度確認する')).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event('storage-ready')));
  await button(page, 'もう一度確認する').click();
  await button(page, 'ダウンロードして始める').click();
  await expect(text).toHaveValue(example);
  await button(page, 'ロードマップを作る').click();
  await expect(field(page, '目標名')).toHaveValue('Planaを作る');
  await expect(field(page, '工程2')).toHaveValue('コーディング');
  await expect(page.getByRole('radio', { checked: true })).toHaveCount(0);
  expect((await saved(page))?.goals ?? []).toHaveLength(0);
});

test('起動時の失敗と読み取れない回答を区別し、入力や生の例外をエラーに含めない', async ({ page }) => {
  await page.addInitScript(() => {
    let first = true;
    const session = {
      destroy() {},
      async clone() { return session; },
      async prompt() { return 'broken response'; },
    };
    Object.defineProperty(window, 'LanguageModel', { value: {
      availability: async () => 'available',
      async create() {
        if (first) { first = false; throw new Error('private detail'); }
        return session;
      },
    } });
  });
  await page.goto('/prototype/journey');
  await button(page, 'メモから取り込む').click();
  await field(page, '目標と今の状況').fill(input);
  const alert = page.getByRole('alert');
  await button(page, 'ロードマップを作る').click();
  await expect(alert).toContainText('起動できませんでした');
  await expect(alert).not.toContainText('private detail');
  await button(page, 'ロードマップを作る').click();
  await expect(alert).toContainText('回答を読み取れませんでした');
  await expect(alert).not.toContainText('broken response');
  await expect(field(page, '目標と今の状況')).toHaveValue(input);
  expect((await saved(page))?.goals ?? []).toHaveLength(0);
});

test('以前のブックマークからも同じ入口を開き、検索条件とハッシュを保つ', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'LanguageModel', { value: { availability: async () => 'available' } });
  });
  await page.goto('/prototype/journey/?from=bookmark#setup');
  await expect(page).toHaveURL('/?from=bookmark#setup');
  await expect(field(page, '目標')).toBeVisible();
});

test('以前のセットアップで確定した工程と現在地も、再入力せずに今日の予定とノードへ渡せる', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'LanguageModel', { value: {
      availability: async () => 'available',
      create: () => { throw new Error('A completed roadmap should not be regenerated'); },
    } });
  });
  await page.goto('/prototype/ai-roadmap-setup');
  await field(page, '目標').fill('卒業制作でタスク管理アプリを作りたい。設計書は大体完成してるけど、コーディングはまだほとんど進んでない。');
  await button(page, '送信').click();
  await button(page, '追加する').click();
  await button(page, 'ここを現在地にして完成').click();
  await button(page, '今日の作業を決める').click();
  await expect(page).toHaveURL('/?setup');
  await expect(field(page, '目標名')).toHaveValue('卒業制作でタスク管理アプリを作りたい');
  await button(page, '今日の作業を決める').click();
  await expect(field(page, '今日の作業')).toHaveValue('コーディング');
  await button(page, 'この予定で始める').click();
  await expect(page).toHaveURL('/');
  await expect(page.getByRole('region', { name: 'ホーム' })).toContainText('コーディング');
  await button(page, '今日の予定').click();
  await expect(page.getByRole('group', { name: '予定候補' })).toContainText('コーディング');
  await button(page, 'ノード').click();
  const tree = page.getByRole('region', { name: 'ノード' });
  await expect(tree.getByRole('button', { name: /^設計書、未着手/ })).toBeVisible();
  await expect(tree.getByRole('button', { name: /^コーディング、進行中/ })).toBeVisible();
  await expect(tree.getByRole('button', { name: /^テスト、未着手/ })).toBeVisible();
});
