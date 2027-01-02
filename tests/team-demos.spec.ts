import { execFileSync } from 'node:child_process';
import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { personalKey } from '../src/tabs/personal';

test('操作例の一覧は単独で動き、編集内容や保存データを共有用HTMLに含めない', async ({ page }, info) => {
  test.setTimeout(90_000);
  const dir = info.outputPath('demos');
  execFileSync('bun', ['scripts/team-demos/build.ts', dir]);
  const files = (await readdir(dir)).filter(file => /^\d\d-.*\.html$/.test(file));
  expect(files).toHaveLength(14);
  const errors: string[] = [];
  const catalog = 'https://plana.example/index.html';
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/*', route => {
    if (route.request().url() === catalog) return route.fulfill({ path: join(dir, 'index.html') });
    errors.push(route.request().url());
    return route.abort();
  });
  await page.addInitScript(key => {
    if (window === window.top) localStorage.setItem(key, 'private');
  }, personalKey);
  await page.goto(catalog);
  const links = page.locator('#list .open');
  await expect(links).toHaveCount(files.length);
  const frame = page.frameLocator('iframe');
  await page.locator('#list a[href="#setup"]').click();
  const button = (name: string) => frame.getByRole('button', { name, exact: true });
  const field = (name: string) => frame.getByRole('textbox', { name, exact: true });
  await expect(field('目標')).toHaveValue('卒業制作でPlanaを完成させる');
  await button('次へ').click();
  for (const step of ['発表の準備', 'テスト', 'コーディング']) {
    await expect(field('その前に必要なこと')).toBeEmpty();
    await expect(button(step)).toHaveCount(0);
    await button('候補を見る').click();
    await button(step).click();
    await expect(field('その前に必要なこと')).toHaveValue(step);
    await button('追加').click();
  }
  await button('ここから始める').click();
  await expect(field('工程1')).toHaveValue('コーディング');
  await expect(field('工程2')).toHaveValue('テスト');
  await expect(field('工程3')).toHaveValue('発表の準備');
  await button('今日の作業を決める').click();
  await expect(field('今日の作業')).toHaveValue('コーディング');
  await button('この予定で始める').click();
  await expect(frame.getByRole('region', { name: 'ホーム' })).toContainText('コーディング');
  await page.getByRole('link', { name: '一覧へ' }).click();
  await page.locator('#list a[href="#home"]').click();
  await frame.getByRole('button', { name: '作業を報告' }).click();
  await frame.getByRole('textbox', { name: '作業報告の本文' }).fill('共有しない文面');
  await frame.getByRole('button', { name: '報告を保存' }).click();
  await expect(frame.locator('#home-last')).toContainText('共有しない文面');

  const download = page.waitForEvent('download');
  await page.locator('#viewer .save').click();
  const file = await download;
  expect(file.suggestedFilename()).toBe('02-home.html');
  const initial = await readFile(join(dir, file.suggestedFilename()), 'utf8');
  expect((await readFile(await file.path(), 'utf8')) === initial).toBe(true);

  await page.getByRole('button', { name: 'やり直す' }).click();
  await expect(frame.locator('#home-last')).toContainText('メール欄');
  await page.getByRole('link', { name: '一覧へ' }).click();
  await page.locator('#list a[href="#resume"]').click();
  await frame.getByRole('button', { name: '続きから始める' }).click();
  await frame.locator('#home').getByRole('button', { name: /^午後/ }).click();
  await expect(frame.getByRole('button', { name: '作業を報告' })).toBeVisible();
  expect(await page.evaluate(key => localStorage.getItem(key), personalKey)).toBe('private');
  expect(errors).toEqual([]);
});
