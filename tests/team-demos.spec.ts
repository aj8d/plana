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
