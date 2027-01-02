import { expect, test } from '@playwright/test';
import { personalKey, type Personal } from '../src/tabs/personal';

test('原文にある設計書を登録前に差し込み、現在地と工程の前提を保存する', async ({ page }) => {
  test.setTimeout(60000);
  const input = '卒制でアプリを作る。設計書は大体できた。今はコーディング中で、その次はテスト。';
  const prompts: string[] = [];
  await page.exposeFunction('recordPrompt', (kind: string) => prompts.push(kind));
  await page.addInitScript(() => {
    const session = {
      destroy() {},
      async clone() { return session; },
      async prompt(_: string, { responseConstraint }: { responseConstraint: { required: string[] } }) {
        const keys = responseConstraint.required;
        const kind = keys.includes('steps') ? 'steps' : keys.includes('proposals') ? 'proposals' : 'other';
        await (window as Window & { recordPrompt: (kind: string) => Promise<void> }).recordPrompt(kind);
        if (kind === 'steps') return JSON.stringify({
          goal: '卒制', steps: ['コーディング', 'テスト'], current: 'コーディング',
        });
        if (kind === 'proposals') return JSON.stringify({
          proposals: [{ title: '発表準備', gap: 0, reason: '完成したアプリを紹介するため。' }],
        });
        throw new Error('Unexpected prompt');
      },
    };
    Object.defineProperty(window, 'LanguageModel', { value: {
      availability: async () => 'available', create: async () => session,
    } });
  });

  const field = (name: string) => page.getByRole('textbox', { name, exact: true });
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await page.goto('/');
  await button('メモから取り込む').click();
  await field('目標と今の状況').fill(input);
  await button('ロードマップを作る').click();
  await expect(field('工程1')).toHaveValue('コーディング');
  await expect(page.getByText(input, { exact: true })).toBeVisible();
  await expect(button('発表準備を追加')).toBeVisible();

  await button('コーディングの直前に工程を追加').click();
  await expect(field('工程1')).toBeFocused();
  await expect(field('工程1')).toBeEmpty();
  await expect(button('今日の作業を決める')).toBeDisabled();
  await field('工程1').fill('テスト');
  await expect(page.getByRole('alert')).toContainText('同じ名前の工程');
  await expect(button('今日の作業を決める')).toBeDisabled();
  await field('工程1').fill('設計書');
  await expect(button('発表準備を追加')).toBeVisible();
  await expect(field('工程2')).toHaveValue('コーディング');
  await expect(field('工程3')).toHaveValue('テスト');
  await expect(page.getByRole('radio', { name: 'コーディングを現在地にする' })).toBeChecked();
  const closeEarlier = page.getByRole('checkbox', { name: /完了/ });
  await expect(closeEarlier).not.toBeChecked();
  await closeEarlier.check();
  await button('コーディングの直前に工程を追加').click();
  await expect(field('工程2')).toBeFocused();
  await field('工程2').fill('画面設計');
  await expect(closeEarlier).not.toBeChecked();
  await expect(field('工程3')).toHaveValue('コーディング');
  await button('画面設計を外す').click();
  await expect(button('発表準備を追加')).toBeVisible();
  await button('今日の作業を決める').click();
  await expect(field('今日の作業')).toHaveValue('コーディング');
  await expect(page.getByText('設計書', { exact: true })).toBeVisible();
  expect(await page.evaluate(key => localStorage.getItem(key), personalKey)).toBeNull();
  await button('この予定で始める').click();

  await button('ノード').click();
  const nodes = page.getByRole('region', { name: 'ノード', exact: true });
  await expect(nodes.getByRole('button', { name: /^設計書、未着手/ })).toBeVisible();
  await nodes.getByRole('button', { name: /^コーディング、進行中/ }).click();
  const detail = page.getByRole('dialog', { name: 'タスクの詳細' });
  await expect(detail.getByRole('button', { name: /前提.*設計書/ })).toBeVisible();
  const { tasks }: Personal = await page.evaluate(key => JSON.parse(localStorage.getItem(key)!), personalKey);
  const steps = tasks.filter(t => t.id !== 'root');
  expect(steps.map(t => t.title)).toEqual(['設計書', 'コーディング', 'テスト']);
  expect(steps.map(t => t.before)).toEqual([[], [steps[0].key], [steps[1].key]]);
  expect(prompts).toEqual(['steps', 'proposals']);
});
