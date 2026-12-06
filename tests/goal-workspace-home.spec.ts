import { expect, test, type Locator } from '@playwright/test';

async function selectText(editor: Locator, words: string) {
  await editor.evaluate((node, text) => {
    const field = node as HTMLTextAreaElement;
    const start = field.value.indexOf(text);
    if (start < 0) throw new Error('Missing text: ' + text);
    field.focus();
    field.setSelectionRange(start, start);
  }, words);
  for (const _character of words) await editor.press('Shift+ArrowRight');
}

test('a step from a note stays linked through planning, completion and a source jump', async ({ page }) => {
  const first = 'ログインに失敗する入力例を1件書く';
  const second = '期待する結果も隣に書いてみる';
  await page.goto('/');
  const editor = page.getByRole('textbox', { name: 'メモ本文' });
  const plan = page.getByRole('region', { name: '今日の一歩' });
  const path = page.getByRole('region', { name: '道筋' });
  const actions = page.getByRole('group', { name: '選んだ一節の操作' });

  await selectText(editor, first);
  await actions.getByRole('button', { name: 'ステップにする', exact: true }).click();
  await expect(path.getByRole('button', { name: first, exact: true })).toBeVisible();
  await expect(plan.getByRole('button', { name: first, exact: true })).toHaveCount(0);

  await path.getByLabel(first + 'の道筋での操作').click();
  await path.getByRole('button', { name: '細分化する' }).click();
  await selectText(editor, second);
  await actions.getByRole('button', { name: '今日取り組む' }).dragTo(plan);
  await expect(path.locator('li > ul').getByRole('button', { name: second, exact: true })).toBeVisible();
  await expect(plan.getByRole('button', { name: second, exact: true })).toHaveCount(1);
  await expect(editor).toHaveValue(new RegExp(second));

  await plan.getByRole('button', { name: second + 'を完了' }).click();
  const sources = page.getByRole('region', { name: 'このメモから' });
  await expect(sources.getByRole('button', { name: second + ' （完了）' })).toBeVisible();
  const filter = plan.getByRole('button', { name: '完了も表示' });
  await expect(plan.getByRole('listitem')).toHaveCount(0);
  await expect(filter).toBeFocused();
  await filter.press('Enter');
  await expect(filter).toHaveAttribute('aria-pressed', 'true');
  await plan.getByRole('button', { name: second + 'を未完了に戻す' }).click();
  await filter.click();
  await expect(plan.getByRole('button', { name: second, exact: true })).toBeVisible();
  await plan.getByRole('button', { name: second + 'を完了' }).click();
  await filter.click();
  await plan.getByRole('button', { name: second, exact: true }).click();
  await expect(editor).toBeFocused();
  expect(await editor.evaluate(field => field.value.slice(field.selectionStart, field.selectionEnd))).toBe(second);
  await editor.fill('メモを整理し直した。');
  await expect(sources.getByText('元の一節は編集済み')).toHaveCount(2);
  await plan.getByRole('button', { name: second, exact: true }).click();
  await expect(editor).toBeFocused();
  await expect(page.getByRole('status')).toHaveText('元の一節が見つからないため、メモを開きました。');
});

test('goal switching and reload preserve separate notes and plans', async ({ page }) => {
  await page.goto('/');
  const title = page.getByRole('textbox', { name: 'メモのタイトル' });
  const editor = page.getByRole('textbox', { name: 'メモ本文' });
  const plan = page.getByRole('region', { name: '今日の一歩' });
  const switcher = page.getByRole('button', { name: '目標を切り替える' });
  const goals = page.getByRole('navigation', { name: '切り替える目標' });
  await page.getByRole('button', { name: 'メモを追加' }).click();
  await expect(title).toBeFocused();
  await title.fill('提出前に');
  await editor.fill('動作確認をする\n先生に相談する');
  await selectText(editor, '動作確認をする');
  await page.getByRole('group', { name: '選んだ一節の操作' }).getByRole('button', { name: '今日取り組む' }).click();
  await selectText(editor, '先生に相談する');
  await page.getByRole('group', { name: '選んだ一節の操作' }).getByRole('button', { name: '今日取り組む' }).click();
  await plan.getByLabel('先生に相談するの今日の操作').click();
  await plan.getByRole('button', { name: '上に移動' }).click();
  await expect(plan.getByRole('listitem').first()).toContainText('先生に相談する');

  await switcher.click();
  await goals.getByRole('button', { name: 'Web表現を学ぶ' }).click();
  await expect(title).toHaveValue('気になる動き');
  await expect(plan.getByRole('listitem')).toHaveCount(0);
  await switcher.click();
  await goals.getByRole('button', { name: '卒業制作' }).click();
  await expect(title).toHaveValue('提出前に');

  await page.reload();
  await expect(title).toHaveValue('提出前に');
  await expect(plan.getByRole('listitem').first()).toContainText('先生に相談する');
  await plan.getByLabel('先生に相談するの今日の操作').click();
  await plan.getByRole('button', { name: '今日から外す' }).click();
  await expect(plan.getByRole('listitem')).toHaveCount(1);
  await page.getByRole('button', { name: '道筋', exact: true }).click();
  await expect(page.getByRole('region', { name: '道筋' }).getByRole('button', { name: '先生に相談する', exact: true })).toBeVisible();
});

test('the top-left controls create and rename a goal without losing its files', async ({ page }) => {
  await page.goto('/');
  const toolbar = page.getByRole('group', { name: '目標の操作' });
  const sidebar = page.getByRole('complementary', { name: 'メモ一覧' });
  const switcher = toolbar.getByRole('button', { name: '目標を切り替える' });
  const title = page.getByRole('textbox', { name: 'メモのタイトル' });
  await expect(sidebar.getByRole('button', { name: '卒業制作' })).toHaveCount(0);

  await toolbar.getByRole('button', { name: '目標を追加' }).click();
  const newName = toolbar.getByRole('textbox', { name: '新しい目標名' });
  await expect(newName).toBeFocused();
  await newName.fill('作品展の準備');
  await toolbar.getByTitle('空色', { exact: true }).click();
  await expect(toolbar.getByRole('radio', { name: '空色' })).toBeChecked();
  await newName.press('Enter');
  await expect(title).toBeFocused();
  await title.fill('会場のメモ');

  const sky = await switcher.evaluate(button => getComputedStyle(button).backgroundImage);
  expect(sky).toContain('linear-gradient');

  const edit = toolbar.getByRole('button', { name: '目標を編集' });
  await edit.click();
  const editName = toolbar.getByRole('textbox', { name: '目標名', exact: true });
  await expect(editName).toHaveValue('作品展の準備');
  await editName.fill('保存しない名前');
  await toolbar.getByTitle('若草色', { exact: true }).click();
  await editName.press('Escape');
  await expect(edit).toBeFocused();
  await expect(switcher).toHaveCSS('background-image', sky);
  await expect(sidebar.getByRole('navigation', { name: '作品展の準備のメモ' })).toBeVisible();
  await edit.click();
  await editName.fill('展示の準備');
  await toolbar.getByTitle('桜色', { exact: true }).click();
  await toolbar.getByRole('button', { name: '保存', exact: true }).click();
  const rose = await switcher.evaluate(button => getComputedStyle(button).backgroundImage);
  expect(rose).toContain('linear-gradient');
  expect(rose).not.toBe(sky);
  await expect(sidebar.getByRole('navigation', { name: '展示の準備のメモ' })).toBeVisible();

  await page.reload();
  await expect(title).toHaveValue('会場のメモ');
  await expect(switcher).toHaveCSS('background-image', rose);
  await switcher.click();
  const goals = toolbar.getByRole('navigation', { name: '切り替える目標' });
  await expect(goals.getByRole('button', { name: '展示の準備' })).toHaveAttribute('aria-current', 'true');
  await expect(goals.getByRole('button', { name: '卒業制作' })).toBeVisible();
  await expect(goals.getByRole('button', { name: '作品展の準備' })).toHaveCount(0);
  await goals.getByRole('button', { name: '卒業制作' }).click();
  await expect(switcher).not.toHaveCSS('background-image', rose);
  await switcher.click();
  await goals.getByRole('button', { name: '展示の準備' }).click();
  await expect(switcher).toHaveCSS('background-image', rose);
});
