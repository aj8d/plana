import { expect, test, type Locator } from '@playwright/test';

async function selectText(editor: Locator, words: string) {
  await editor.evaluate((node, text) => {
    const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
    let part: Node | null;
    while ((part = walker.nextNode())) {
      const start = part.textContent?.indexOf(text) ?? -1;
      if (start < 0) continue;
      (node as HTMLElement).focus();
      window.getSelection()?.setBaseAndExtent(part, start, part, start + text.length);
      return;
    }
    throw new Error('Missing text: ' + text);
  }, words);
  expect(await editor.evaluate(() => window.getSelection()?.toString())).toBe(words);
}

test('a step from a note stays linked through planning, completion and a source jump', async ({ page }) => {
  const first = 'ログインに失敗する入力例を1件書く';
  const second = '期待する結果も隣に書いてみる';
  await page.goto('/prototype/goal-workspace');
  const editor = page.getByRole('textbox', { name: 'メモ本文' });
  const plan = page.getByRole('region', { name: '今日の一歩' });
  const tasks = page.getByRole('complementary', { name: 'タスク一覧' });
  const path = tasks.getByRole('region', { name: 'すべてのタスク' });
  const sidebar = page.getByRole('complementary', { name: '目標' });
  const fold = sidebar.getByRole('button', { name: 'WBSの見直しからのタスク' });
  const sources = sidebar.getByRole('region', { name: 'WBSの見直しからのタスク' });
  const actions = page.getByRole('group', { name: '選んだ一節の操作' });

  await selectText(editor, first);
  await actions.getByRole('button', { name: 'ステップにする', exact: true }).click();
  await expect(editor.locator('.gw-task-source-text')).toHaveText(first);
  await expect(path.getByRole('button', { name: first, exact: true })).toBeVisible();
  await expect(plan.getByRole('button', { name: first, exact: true })).toHaveCount(0);

  await expect(fold).toHaveAttribute('aria-expanded', 'false');
  await fold.click();
  await sources.getByLabel(first + 'の道筋での操作').click();
  await sources.getByRole('button', { name: '細分化する' }).click();
  await expect(editor).toBeFocused();
  await selectText(editor, second);
  await actions.getByRole('button', { name: '今日取り組む' }).dragTo(tasks, { targetPosition: { x: 40, y: 88 } });
  await tasks.getByRole('button', { name: 'すべて', exact: true }).click();
  await expect(path.locator('li > ul').getByRole('button', { name: second, exact: true })).toBeVisible();
  await expect(sources.locator('li > ul').getByRole('button', { name: /期待する結果も隣に書いてみる/ })).toBeVisible();
  await tasks.getByRole('button', { name: '今日', exact: true }).click();
  await expect(plan.getByRole('button', { name: second, exact: true })).toHaveCount(1);
  await expect(editor).toContainText(second);

  await plan.getByRole('button', { name: second + 'を完了' }).click();
  await expect(sources.getByRole('button', { name: second + ' （完了）' })).toBeVisible();
  const completed = plan.locator('summary', { hasText: '完了済み 1件' });
  const checked = plan.getByRole('button', { name: second + 'を未完了に戻す' });
  await expect(plan.getByRole('listitem')).toHaveCount(0);
  await expect(completed).toBeFocused();
  await completed.press('Enter');
  await checked.press('Enter');
  await expect(plan.getByRole('button', { name: second + 'を完了' })).toHaveAttribute('aria-current', 'step');
  await plan.getByRole('button', { name: second + 'を完了' }).click();
  await completed.click();
  await plan.getByRole('button', { name: second, exact: true }).click();
  await expect(editor).toBeFocused();
  expect(await editor.evaluate(() => window.getSelection()?.toString())).toBe(second);
  await editor.press('Control+a');
  await page.keyboard.insertText('メモを整理し直した。');
  await expect(sources.getByText('元の一節は編集済み')).toHaveCount(2);
  await expect(editor.locator('.gw-task-source-text')).toHaveCount(0);
  await plan.getByRole('button', { name: second, exact: true }).click();
  await expect(editor).toBeFocused();
  await expect(page.getByRole('status')).toHaveText('元の一節が見つからないため、メモを開きました。');
  await page.reload();
  await completed.click();
  await expect(checked).toBeVisible();
});

test('files open directly while both task views include other goals', async ({ page }) => {
  await page.goto('/prototype/goal-workspace');
  const title = page.getByRole('textbox', { name: 'メモのタイトル' });
  const editor = page.getByRole('textbox', { name: 'メモ本文' });
  const files = page.getByRole('complementary', { name: '目標' });
  const tasks = page.getByRole('complementary', { name: 'タスク一覧' });
  const plan = tasks.getByRole('region', { name: '今日の一歩' });
  const all = tasks.getByRole('region', { name: 'すべてのタスク' });
  const place = page.getByRole('group', { name: '選んだ一節の操作' }).getByRole('button', { name: '今日取り組む' });
  const webStep = 'ボタンを押したときの余韻をCSSで試してみる';

  await files.getByRole('button', { name: '卒業制作にメモを追加' }).click();
  await expect(title).toBeFocused();
  await title.fill('提出前に');
  await editor.fill('動作確認をする');
  await editor.press('End');
  await editor.press('Enter');
  await page.keyboard.insertText('先生に相談する');
  await selectText(editor, '動作確認をする');
  await place.click();
  await selectText(editor, '先生に相談する');
  await place.click();
  const consult = plan.getByRole('button', { name: '先生に相談する', exact: true });
  const rows = plan.getByRole('listitem');
  await consult.dragTo(rows.first(), { targetPosition: { x: 42, y: 6 } });
  await expect(rows.first()).toContainText('先生に相談する');
  const complete = plan.getByRole('button', { name: '先生に相談するを完了', exact: true });
  await expect(complete).toHaveAttribute('aria-current', 'step');
  await complete.click();
  await expect(rows).toHaveCount(1);
  await expect(plan.getByRole('button', { name: '動作確認をするを完了', exact: true })).toHaveAttribute('aria-current', 'step');
  await plan.locator('summary', { hasText: '完了済み 1件' }).click();
  await plan.getByRole('button', { name: '先生に相談するを未完了に戻す' }).click();
  await expect(rows.first()).toContainText('先生に相談する');
  await consult.press('Alt+ArrowDown');
  await expect(rows.last()).toContainText('先生に相談する');
  await expect(plan.getByText('次にやること', { exact: true })).toHaveCount(1);
  await expect(plan.getByLabel('先生に相談するの今日の操作')).toHaveCount(0);

  await files.getByRole('button', { name: '気になる動き' }).click();
  await expect(title).toHaveValue('気になる動き');
  await expect(plan.getByRole('listitem')).toHaveCount(2);
  await tasks.getByRole('button', { name: 'すべて', exact: true }).click();
  await all.getByLabel('先生に相談するの道筋での操作').click();
  await all.getByRole('button', { name: '今日から外す' }).click();
  await tasks.getByRole('button', { name: '今日', exact: true }).click();
  await expect(plan.getByRole('listitem')).toHaveCount(1);
  await expect(title).toHaveValue('気になる動き');

  await selectText(editor, webStep);
  await place.click();
  await expect(plan.getByRole('listitem')).toHaveCount(2);
  await expect(plan.getByRole('listitem').filter({ hasText: webStep })).toContainText('Web表現を学ぶ');
  await expect(plan.getByRole('listitem').filter({ hasText: '動作確認をする' })).toContainText('卒業制作');

  await tasks.getByRole('button', { name: 'すべて', exact: true }).click();
  await expect(title).toHaveValue('気になる動き');
  await expect(all.getByRole('heading', { name: '卒業制作' })).toBeVisible();
  await expect(all.getByRole('heading', { name: 'Web表現を学ぶ' })).toBeVisible();
  await expect(all.getByRole('button', { name: webStep, exact: true })).toBeVisible();
  await all.getByRole('button', { name: '先生に相談する', exact: true }).click();
  await expect(title).toHaveValue('提出前に');
  expect(await editor.evaluate(() => window.getSelection()?.toString())).toBe('先生に相談する');

  await page.reload();
  await expect(title).toHaveValue('提出前に');
  await expect(plan.getByRole('listitem')).toHaveCount(2);
  await expect(plan.getByRole('button', { name: '先生に相談する', exact: true })).toHaveCount(0);
});

test('the sidebar creates, edits and folds goals without losing their files', async ({ page }) => {
  await page.goto('/prototype/goal-workspace');
  const sidebar = page.getByRole('complementary', { name: '目標' });
  const title = page.getByRole('textbox', { name: 'メモのタイトル' });
  const folder = sidebar.getByRole('button', { name: '卒業制作', exact: true });
  await expect(sidebar.getByRole('navigation', { name: '卒業制作のメモ' })).toBeVisible();
  await expect(sidebar.getByRole('navigation', { name: 'Web表現を学ぶのメモ' })).toBeVisible();
  await folder.click();
  await expect(folder).toHaveAttribute('aria-expanded', 'false');
  await expect(sidebar.getByRole('navigation', { name: '卒業制作のメモ' })).toHaveCount(0);

  await sidebar.getByRole('button', { name: '目標を追加' }).click();
  const newName = sidebar.getByRole('textbox', { name: '新しい目標名' });
  await expect(newName).toBeFocused();
  await newName.fill('作品展の準備');
  await sidebar.getByTitle('空色', { exact: true }).click();
  await newName.press('Enter');
  await expect(title).toBeFocused();
  await title.fill('会場のメモ');

  const marker = (name: string) => sidebar.getByRole('button', { name, exact: true }).locator('.gw-goal-dot');
  const sky = await marker('作品展の準備').evaluate(el => getComputedStyle(el).backgroundImage);
  expect(sky).toContain('linear-gradient');
  const edit = sidebar.getByRole('button', { name: '作品展の準備を編集' });
  await edit.click();
  const editName = sidebar.getByRole('textbox', { name: '目標名', exact: true });
  await expect(editName).toHaveValue('作品展の準備');
  await editName.fill('保存しない名前');
  await editName.press('Escape');
  await expect(edit).toBeFocused();

  await edit.click();
  await editName.fill('展示の準備');
  await sidebar.getByTitle('桜色', { exact: true }).click();
  await sidebar.getByRole('button', { name: '保存', exact: true }).click();
  const rose = await marker('展示の準備').evaluate(el => getComputedStyle(el).backgroundImage);
  expect(rose).toContain('linear-gradient');
  expect(rose).not.toBe(sky);

  await page.reload();
  await expect(title).toHaveValue('会場のメモ');
  await expect(marker('展示の準備')).toHaveCSS('background-image', rose);
  await expect(sidebar.getByRole('button', { name: '会場のメモ' })).toHaveAttribute('aria-current', 'true');
});

test('paragraph handles move text in the note and insert multiline tasks in today', async ({ page }) => {
  await page.goto('/prototype/goal-workspace');
  await page.getByRole('button', { name: '卒業制作にメモを追加' }).click();
  const editor = page.getByRole('textbox', { name: 'メモ本文' });
  const paragraphs = editor.locator('p');
  const tasks = page.getByRole('complementary', { name: 'タスク一覧' });
  const plan = tasks.getByRole('region', { name: '今日の一歩' });
  const rows = plan.getByRole('listitem');

  await editor.click();
  await page.keyboard.insertText('資料を確認する');
  await editor.press('Shift+Enter');
  await page.keyboard.insertText('提出条件を先に読む');
  await editor.press('Enter');
  await page.keyboard.insertText('先生に連絡する');
  await editor.press('Enter');
  await page.keyboard.insertText('自分で動作確認する');
  await expect(paragraphs).toHaveCount(3);

  const handle = (text: string) => editor.getByRole('button', { name: new RegExp('段落を今日に追加「' + text) });
  await handle('自分で動作確認する').press('Enter');
  await expect(rows).toHaveCount(1);
  await handle('資料を確認する').dragTo(rows.first(), { targetPosition: { x: 45, y: 6 } });
  await expect(rows).toHaveCount(2);
  await expect(rows.first()).toContainText('資料を確認する');
  await expect(rows.first()).toContainText('提出条件を先に読む');
  await expect(paragraphs).toHaveCount(3);

  await handle('資料を確認する').dragTo(paragraphs.last(), { targetPosition: { x: 30, y: 23 } });
  await expect(paragraphs.last()).toContainText('資料を確認する');
  await editor.press('Control+z');
  await expect(paragraphs.first()).toContainText('資料を確認する');
  await editor.press('Control+Shift+z');
  await expect(paragraphs.last()).toContainText('資料を確認する');

  await page.reload();
  await expect(paragraphs).toHaveCount(3);
  await expect(paragraphs.last()).toContainText('資料を確認する');
  await rows.first().getByRole('button', { name: '資料を確認する 提出条件を先に読む', exact: true }).click();
  await expect(editor).toBeFocused();
  expect(await editor.evaluate(() => window.getSelection()?.toString())).toBe('資料を確認する\n提出条件を先に読む');
  await expect(rows).toHaveCount(2);
});

test('the sidebar views keep the open note tabs and their edits', async ({ page }) => {
  await page.goto('/prototype/goal-workspace');
  const tabs = page.getByRole('tablist', { name: 'ワークスペースのタブ' });
  const fileTab = tabs.getByRole('tab', { name: 'WBSの見直し', exact: true });
  const sidebar = page.getByRole('complementary', { name: '目標' });
  const graphView = sidebar.getByRole('button', { name: '目標グラフ', exact: true });
  const calendarView = sidebar.getByRole('button', { name: 'カレンダー', exact: true });
  const editor = page.getByRole('textbox', { name: 'メモ本文' });
  const quote = 'まずは、ログインに失敗する入力例を1件書く。';
  const today = page.getByRole('region', { name: '今日の一歩' });

  await expect(fileTab).toHaveAttribute('aria-selected', 'true');
  await expect(tabs.getByRole('tab')).toHaveCount(1);
  await editor.getByRole('button', { name: '段落を今日に追加「' + quote + '」' }).click();
  await editor.press('Control+End');
  await editor.press('Enter');
  await page.keyboard.insertText('グラフを開く前の追記');
  await graphView.click();
  const graph = page.getByRole('region', { name: '卒業制作のグラフ' });
  await expect(graph.getByRole('heading', { name: '卒業制作のグラフ' })).toBeVisible();
  await expect(graph.locator('.react-flow__edge')).toHaveCount(1);
  await expect(fileTab).toHaveAttribute('aria-selected', 'false');
  await expect(sidebar.getByRole('button', { name: 'WBSの見直し', exact: true })).toHaveAttribute('aria-current', 'false');
  await fileTab.click();
  await expect(editor).toContainText('グラフを開く前の追記');
  await graphView.click();
  await expect(today.getByRole('button', { name: quote, exact: true })).toBeVisible();
  await graph.getByRole('button', { name: quote, exact: true }).click();
  await expect(fileTab).toHaveAttribute('aria-selected', 'true');
  await expect(editor).toBeFocused();

  await calendarView.click();
  const calendar = page.getByRole('region', { name: '月間カレンダー' });
  const entries = calendar.getByRole('region', { name: '選んだ日のタスク' });
  await expect(entries.getByRole('button', { name: quote, exact: true })).toBeVisible();
  await calendar.getByRole('button', { name: '前の月' }).click();
  await expect(entries.getByText('この日の記録はありません。')).toBeVisible();
  await calendar.getByRole('button', { name: '今日', exact: true }).click();
  await expect(entries.getByRole('button', { name: quote, exact: true })).toBeVisible();

  await sidebar.getByRole('button', { name: '気になる動き', exact: true }).click();
  const webTab = tabs.getByRole('tab', { name: '気になる動き', exact: true });
  await expect(webTab).toHaveAttribute('aria-selected', 'true');
  await expect(fileTab).toBeVisible();
  await fileTab.click();
  await expect(page.getByRole('textbox', { name: 'メモのタイトル' })).toHaveValue('WBSの見直し');
  await page.reload();
  await expect(fileTab).toHaveAttribute('aria-selected', 'true');
  await expect(webTab).toBeVisible();

  await fileTab.press('Delete');
  await expect(fileTab).toHaveCount(0);
  await expect(webTab).toBeFocused();
  await expect(webTab).toHaveAttribute('aria-selected', 'true');
  await tabs.getByRole('button', { name: '気になる動きのタブを閉じる' }).click();
  await expect(calendarView).toHaveAttribute('aria-pressed', 'true');
  await expect(graphView).toBeVisible();
  await expect(tabs.getByRole('tab')).toHaveCount(0);
});

test('dragging a paragraph opens a card-sized slot and marks the source after dropping', async ({ page }) => {
  await page.goto('/prototype/goal-workspace');
  const editor = page.getByRole('textbox', { name: 'メモ本文' });
  const plan = page.getByRole('region', { name: '今日の一歩' });
  const handles = editor.getByRole('button', { name: /^段落を今日に追加/ });
  await handles.first().click();
  const firstTask = plan.getByRole('listitem').first();
  const source = editor.locator('.gw-note-paragraph').nth(1);
  const grip = await handles.nth(1).boundingBox();
  const target = await firstTask.boundingBox();
  if (!grip || !target) throw new Error('Missing drag source or target');

  const x = target.x + 45;
  const y = target.y + 9;
  const start = { x: grip.x + grip.width / 2, y: grip.y + grip.height / 2 };
  const slot = plan.locator('.gw-plan-slot');
  async function dragToSlot() {
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.mouse.move(x, y, { steps: 12 });
    await page.mouse.move(x + 1, y + 1);
    await expect(slot).toBeVisible();
  }

  await dragToSlot();
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await expect(slot).toHaveCount(0);
  await expect(plan.getByRole('listitem')).toHaveCount(1);
  await expect(source).not.toHaveAttribute('data-task-source', 'true');

  await dragToSlot();
  await expect(source).toHaveAttribute('data-drag-source', 'true');
  await expect(source).not.toHaveAttribute('data-task-source', 'true');
  await page.mouse.up();

  await expect(slot).toHaveCount(0);
  await expect(firstTask).toContainText('別の人が読んでも同じ手順でテストできるようにしたい。');
  await expect(source).toHaveAttribute('data-task-source', 'true');
  await page.reload();
  await expect(source).toHaveAttribute('data-task-source', 'true');
});

test('top search finds goals, notes and tasks and opens the matching source', async ({ page }) => {
  await page.goto('/prototype/goal-workspace');
  const search = page.getByRole('combobox', { name: '目標・メモ・タスクを検索' });
  const options = page.getByRole('listbox', { name: '検索結果' });
  const title = page.getByRole('textbox', { name: 'メモのタイトル' });
  const editor = page.getByRole('textbox', { name: 'メモ本文' });

  await expect(search).toBeVisible();
  await page.keyboard.press('Control+k');
  await expect(search).toBeFocused();
  await search.fill('ｗｂｓ');
  await expect(options.getByRole('option', { name: /WBSの見直し/ })).toBeVisible();
  await search.press('Enter');
  await expect(title).toHaveValue('WBSの見直し');
  await expect(editor).toBeFocused();

  await search.fill('Web表現を学ぶ');
  await options.getByRole('option', { name: /Web表現を学ぶ.*目標/ }).click();
  await expect(title).toHaveValue('気になる動き');

  await search.fill('動きの長さ');
  await search.press('Enter');
  await expect(editor).toBeFocused();
  expect(await editor.evaluate(() => window.getSelection()?.toString())).toBe('見比べられるように、動きの長さを2通り用意する。');

  const quote = 'まずは、ボタンを押したときの余韻をCSSで試してみる。';
  await editor.getByRole('button', { name: '段落を今日に追加「' + quote + '」' }).click();
  await page.getByRole('complementary', { name: '目標' }).getByRole('button', { name: 'WBSの見直し', exact: true }).click();
  await search.fill('余韻をcss');
  const task = options.getByRole('option', { name: /ボタンを押したときの余韻.*タスク/ });
  await expect(task).toHaveAttribute('aria-selected', 'true');
  await search.press('ArrowDown');
  await expect(options.getByRole('option', { name: /^気になる動き/ })).toHaveAttribute('aria-selected', 'true');
  await search.press('ArrowUp');
  await search.press('Enter');
  await expect(title).toHaveValue('気になる動き');
  await expect(editor).toBeFocused();
  expect(await editor.evaluate(() => window.getSelection()?.toString())).toBe(quote);

  await search.fill('存在しない検索語');
  await expect(page.getByText('一致する項目がありません。')).toBeVisible();
  await search.press('Escape');
  await expect(search).toHaveAttribute('aria-expanded', 'false');
  await expect(search).toBeFocused();
});

test('today shows one compact next action and folds two completed tasks', async ({ page }) => {
  await page.goto('/prototype/goal-workspace');
  const editor = page.getByRole('textbox', { name: 'メモ本文' });
  const handles = editor.getByRole('button', { name: /^段落を今日に追加/ });
  const plan = page.getByRole('region', { name: '今日の一歩' });
  const pending = plan.getByRole('list', { name: '未完了のタスク' });
  const aside = page.getByRole('complementary', { name: 'タスク一覧' });
  for (let index = 0; index < 3; index++) await handles.nth(index).click();
  await pending.getByRole('button', { name: /を完了$/ }).first().click();
  await pending.getByRole('button', { name: /を完了$/ }).first().click();

  const next = pending.getByRole('listitem');
  await expect(next).toHaveCount(1);
  await expect(next).toContainText('次にやること');
  await expect(next).toContainText('ログインに失敗する入力例を1件書く');
  expect((await next.boundingBox())?.height).toBeLessThan(100);
  const completed = plan.locator('summary', { hasText: '完了済み 2件' });
  await expect(completed).toBeVisible();
  await expect(plan.getByRole('list', { name: '完了したタスク' })).toBeHidden();
  await completed.click();
  await expect(plan.getByRole('list', { name: '完了したタスク' }).getByRole('listitem')).toHaveCount(2);

  await expect(aside).toHaveAttribute('data-dragging', 'false');
  const grip = await handles.nth(3).boundingBox();
  const sidebar = await aside.boundingBox();
  if (!grip || !sidebar) throw new Error('Missing drop area');
  const drop = { x: sidebar.x + 50, y: sidebar.y + sidebar.height - 35 };
  await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
  await page.mouse.down();
  await page.mouse.move(drop.x, drop.y, { steps: 12 });
  await page.mouse.move(drop.x + 1, drop.y + 1);
  await expect(aside).toHaveAttribute('data-over', 'true');
  await expect(aside.locator('.gw-plan-slot')).toBeVisible();
  await page.mouse.up();
  await expect(pending.getByRole('listitem')).toHaveCount(2);
  await expect(aside).toHaveAttribute('data-dragging', 'false');
});

test('the seven-day footer stays below long notes and opens the saved daily memo', async ({ page }) => {
  await page.addInitScript(() => {
    const body = Array.from({ length: 65 }, (_, index) => 'メモの' + (index + 1) + '行目').join('\n');
    const goal = { id: 'long', title: '長いメモの確認', activeNoteId: 'note', steps: [], todayIds: [],
      notes: [{ id: 'note', title: '長いメモ', body }] };
    localStorage.setItem('plana.goal-workspace.v1', JSON.stringify({ activeGoalId: goal.id, goals: [goal] }));

    const day = new Date();
    day.setDate(day.getDate() - 2);
    const savedDay = [day.getFullYear(), String(day.getMonth() + 1).padStart(2, '0'), String(day.getDate()).padStart(2, '0')].join('-');
    localStorage.setItem('plana.notebook.v1', JSON.stringify({
      notes: { [savedDay]: '旧版で保存した日別メモ' }, goals: [], closed: [], flow: {},
    }));
  });
  await page.goto('/prototype/goal-workspace');
  const footer = page.getByRole('navigation', { name: '直近7日の日別メモ' });
  const links = footer.getByRole('link');
  await expect(links).toHaveCount(7);
  await expect(links.last()).toHaveAttribute('data-today', 'true');
  const before = await footer.boundingBox();
  const last = page.getByText('メモの65行目', { exact: true });
  await last.scrollIntoViewIfNeeded();
  const scroll = await page.locator('.gw-workspace-view').evaluate(element => element.scrollTop);
  expect(scroll).toBeGreaterThan(0);
  const after = await footer.boundingBox();
  const line = await last.boundingBox();
  if (!before || !after || !line) throw new Error('Missing footer or final line');
  expect(after.y).toBe(before.y);
  expect(line.y + line.height).toBeLessThan(after.y);
  expect(Math.abs(after.x + after.width / 2 - page.viewportSize()!.width / 2)).toBeLessThan(2);

  const saved = footer.getByRole('link', { name: /メモあり/ });
  await expect(saved).toHaveCount(1);
  const href = await saved.getAttribute('href');
  await saved.click();
  await expect(page).toHaveURL(new RegExp('/notebook\\?day=' + href?.split('=')[1] + '$'));
  await expect(page.getByRole('textbox', { name: '日別メモ本文' })).toHaveValue('旧版で保存した日別メモ');
  await page.goBack();
  await expect(saved).toHaveAttribute('aria-current', 'date');
  await expect(page.getByRole('tab', { name: '長いメモ' })).toHaveAttribute('aria-selected', 'true');
});
