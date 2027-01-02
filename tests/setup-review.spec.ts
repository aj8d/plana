import { expect, test } from '@playwright/test';
import { personalKey, type Personal } from '../src/tabs/personal';

test('逆算した工程に設計書を差し込み、AIを呼ばずに現在地と工程の前提を保存する', async ({ page }) => {
  test.setTimeout(60000);
  let modelCalls = 0;
  await page.exposeFunction('recordModelCall', () => modelCalls++);
  await page.addInitScript(() => {
    Object.defineProperty(window, 'LanguageModel', { value: {
      availability: async () => 'available',
      async create() {
        await (window as Window & { recordModelCall: () => Promise<void> }).recordModelCall();
        throw new Error('Unexpected model request');
      },
    } });
  });

  const field = (name: string) => page.getByRole('textbox', { name, exact: true });
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await page.goto('/');
  await field('目標').fill('卒制でアプリを作る');
  await expect(button('メモから取り込む')).toHaveCount(0);
  await button('次へ').click();
  for (const step of ['テスト', 'コーディング']) {
    await field('その前に必要なこと').fill(step);
    await button('追加').click();
  }
  await button('ここから始める').click();
  await expect(field('工程1')).toHaveValue('コーディング');
  await expect(field('工程2')).toHaveValue('テスト');
  await expect(field('工程3')).toHaveCount(0);
  await expect(page.getByRole('radio', { name: 'コーディングを現在地にする' })).toBeChecked();

  await button('コーディングの直前に工程を追加').click();
  await expect(field('工程1')).toBeFocused();
  await expect(field('工程1')).toBeEmpty();
  await expect(button('今日の作業を決める')).toBeDisabled();
  await field('工程1').fill('テスト');
  await expect(page.getByRole('alert')).toContainText('同じ名前の工程');
  await expect(button('今日の作業を決める')).toBeDisabled();
  await field('工程1').fill('設計書');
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
  await button('今日の作業を決める').click();
  await expect(field('今日の作業')).toHaveValue('コーディング');
  await expect(page.getByText('設計書', { exact: true })).toBeVisible();
  expect(modelCalls).toBe(0);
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
});
