import { expect, test, type Page } from '@playwright/test';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const title = 'ログイン画面を作る';
const target = '見た目の候補を2案描いて比較する';
const next = 'B案の送信ボタンを入力欄の右端に揃える';
test.use({ timezoneId: 'Asia/Tokyo' });

test('卒制の登録、到達点の判断、途中の引継ぎ、翌日の再開が一続きになる', async ({ page }) => {
  test.setTimeout(90000);
  await page.addInitScript(({ title, target }) => {
    Object.defineProperty(window, 'LanguageModel', { value: {
      availability: async () => 'available',
      create: async () => ({
        destroy() {},
        async prompt(raw: string) {
          const { tasks, input, current } = JSON.parse(raw);
          const blank = { taskNumber: 0, day: '', result: '', paused: '', next: '' };
          if (input.includes('卒業制作')) {
            return JSON.stringify({ question: false, reply: '目標と作業を確認してください。', changes: [
              { ...blank, kind: 'goal', title: '卒業制作でPlanaを実演する' },
              { ...blank, kind: 'task', title },
            ] });
          }
          if (tasks[0].target !== target) throw new Error('No target');
          return JSON.stringify({ question: false, reply: '途中経過を記録できます。', changes: [
            { ...blank, kind: 'progress', title: '画面案', taskNumber: current,
              result: '2案を比較した', paused: 'B案を選んだところ', next: 'ボタンの位置を調整する' },
          ] });
        },
      }),
    } });
  }, { title, target });
  await page.clock.setFixedTime(new Date('2026-12-31T09:00:00+09:00'));
  await page.goto('/prototype/focus-home');
  await button(page, '自分のデータで始める').click();
  await button(page, '自分用に切り替える').click();

  async function send(text: string) {
    await button(page, '作業を記録する').click();
    await page.getByLabel('作業メモ').fill(text);
    await button(page, '送信').click();
  }
  await send('卒業制作でPlanaを実演したい。先にログイン画面を作る。');
  await button(page, '反映する').click();
  await button(page, '今日の予定').click();
  await button(page, title + 'を午前に追加').click();
  await button(page, title + 'の今日の到達点').click();
  await page.getByLabel('今日はどこまで進めたいですか？').fill(target);
  await button(page, '保存する').click();
  await button(page, title + 'を始める').click();
  await expect(page.getByRole('heading', { name: title })).toBeVisible();
  await expect(page.locator('.fk-target')).toContainText(target);
  await send('2案を比較してB案に決めた。実装は途中。次はボタンの位置を直す。');
  await expect(page.getByLabel('できたこと')).toHaveValue('2案を比較した');
  await expect(page.getByLabel('止まったところ')).toHaveValue('B案を選んだところ');
  await page.getByLabel('次の一手').fill(next);
  await button(page, '到達した').click();
  await page.clock.setFixedTime(new Date('2027-01-01T00:01:00+09:00'));
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(page.getByRole('dialog')).toContainText('の報告として記録します');
  await expect(page.getByRole('dialog')).toContainText(target);
  await button(page, '反映する').click();
  await expect(page.getByRole('button', { name: /引継ぎメモ/ })).toContainText(next);
  await expect(page.locator('[aria-current="step"]')).toContainText(title);

  await page.clock.setFixedTime(new Date('2027-01-01T10:30:00+09:00'));
  await page.reload();
  await expect(page.getByRole('heading', { name: title })).toBeVisible();
  await expect(page.getByRole('button', { name: /引継ぎメモ/ })).toContainText(next);
  await expect(button(page, '今日の到達点を決める')).toBeVisible();
  await button(page, '報告履歴').click();
  const history = page.getByRole('dialog');
  await expect(history.locator('article').first()).toContainText('2026-12-31');
  await expect(history).toContainText(target);
  await expect(history).toContainText('到達した');
  await expect(history).toContainText(next);
  await button(page, '閉じる').click();
  await button(page, '今日の予定').click();
  await expect(page.getByRole('region', { name: '午前', exact: true })).not.toContainText(title);
  await expect(page.getByRole('region', { name: '未配置の候補' })).toContainText(title);
  await button(page, 'カレンダー').click();
  await page.getByRole('button', { pressed: true }).press('ArrowLeft');
  const agenda = page.getByRole('region', { name: '選んだ日のタスク' });
  await expect(agenda).toContainText('午前');
  await expect(agenda).toContainText(target);
});
