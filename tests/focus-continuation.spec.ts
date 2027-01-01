import { expect, test, type Page } from '@playwright/test';
import { noteText } from '../src/focus/handoff';
import type { Workspace } from '../src/focus/types';

test.use({ timezoneId: 'Asia/Tokyo', viewport: { width: 1280, height: 720 } });
const today = '2027-01-03';
const day = '2026-12-31';
const review = {
  taskId: 'login', taskTitle: 'ログイン画面を実装する', target: '入力欄の調整', met: true,
  result: '入力欄を揃えた', paused: 'クリックしても反応しない', next: '送信処理を確認する',
};

function initial(): Workspace {
  return {
    activeGoalId: 'grad', currentId: 'login',
    goals: [{ id: 'grad', title: '卒業制作でPlanaを実演する', doneOn: null }],
    tasks: [{ id: 'login', goalId: 'grad', parentId: null, title: review.taskTitle,
      note: noteText(review), day: null, doneOn: null }],
    reports: [{ id: 'entry', day, goalId: 'grad', text: '年末の作業', reviews: [review], summary: [] }],
    plans: {
      [day]: { items: [{ id: 'login', taskId: 'login', kind: 'task', period: 'morning' }],
        fixed: [], targets: { login: review.target } },
    },
  };
}

async function open(page: Page, data: Workspace) {
  await page.addInitScript(state => {
    Object.defineProperty(window, 'LanguageModel', { value: { availability: async () => 'available' } });
    if (!localStorage.getItem('plana.focus.v1.personal')) {
      localStorage.setItem('plana.focus.v1.personal', JSON.stringify(state));
      localStorage.setItem('plana.focus.v1.space', 'personal');
    }
  }, data);
  await page.clock.setFixedTime(new Date(today + 'T15:00:00+09:00'));
  await page.goto('/prototype/focus-home?personal');
  await expect(page.getByRole('heading', { name: review.taskTitle })).toBeVisible();
}

const saved = (page: Page) => page.evaluate((): Workspace => JSON.parse(localStorage.getItem('plana.focus.v1.personal')!));

test('数日空いた続きは、内容と時間帯を確認してから今日の予定に加える', async ({ page }) => {
  const data = initial();
  await open(page, data);
  const resume = page.getByRole('region', { name: '前回の続き' });
  await expect(resume).toContainText(review.result);
  await expect(resume).toContainText(review.paused);
  const input = resume.getByRole('textbox', { name: '今日の到達点' });
  await expect(input).toHaveValue(review.next);
  await input.fill('送信処理に値が届くか試す');
  const when = resume.getByRole('combobox', { name: '再開する時間帯' });
  await expect(when).toHaveValue('afternoon');
  await when.selectOption('evening');
  await resume.getByRole('button', { name: '引継ぎメモ' }).click();
  await expect(page.getByRole('dialog')).toContainText(review.next);
  await page.keyboard.press('Escape');
  expect((await saved(page)).plans?.[today]).toBeUndefined();
  await resume.getByRole('button', { name: '続きから始める' }).press('Enter');
  await expect(resume).toHaveCount(0);
  await page.reload();
  await expect(page.locator('.fk-target')).toContainText('送信処理に値が届くか試す');
  await expect(resume).toHaveCount(0);
  const workspace = await saved(page);
  expect(workspace.plans?.[today].items).toEqual([{ id: 'login', kind: 'task', taskId: 'login', period: 'evening' }]);
  expect(workspace.plans?.[day]).toEqual(data.plans?.[day]);
  expect(workspace.reports).toEqual(data.reports);
  expect(workspace.tasks).toEqual(data.tasks);
});

test('手書きの引継ぎを古い報告で上書きしない', async ({ page }) => {
  const data = initial();
  data.tasks[0].note = '送信処理の調査は済んだ。次は結果を表示する。';
  await open(page, data);
  await expect(page.getByRole('region', { name: '前回の続き' })).toHaveCount(0);
  await page.getByRole('button', { name: '引継ぎメモ' }).click();
  await expect(page.getByRole('dialog')).toContainText(data.tasks[0].note);
  await expect(page.getByRole('dialog')).not.toContainText(review.next);
});

test('自分で決めた今日の到達点を優先し、空欄でも再開できる', async ({ page }) => {
  const data = initial();
  data.plans![today] = { items: [], fixed: [], targets: { login: '別の端末で試す' } };
  await open(page, data);
  const input = page.getByRole('textbox', { name: '今日の到達点' });
  await expect(input).toHaveValue('別の端末で試す');
  await input.clear();
  await page.getByRole('button', { name: '続きから始める' }).click();
  await expect(page.getByRole('button', { name: '今日の到達点を決める' })).toBeVisible();
  expect((await saved(page)).plans?.[today].targets).toEqual({});
});
