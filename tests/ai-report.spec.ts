import { expect, test, type Page } from '@playwright/test';
import { addRoadmap, blankPlanner, openPlanner, personalKey, type Personal } from '../src/tabs/personal';

const day = '2027-01-05';
const action = '入力欄と送信ボタンをつなぐ';
const report = '入力値は取れた。あと30分かかりそう';
const step = '送信ボタンを押してログを確認する';
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const field = (page: Page) => page.locator('#home').getByRole('textbox', { name: '作業報告の本文' });
const read = (page: Page) => page.evaluate(key => JSON.parse(localStorage.getItem(key)!) as Personal, personalKey);
const task = (data: Personal) => data.tasks.find(t => t.title === action)!;

test.use({ timezoneId: 'Asia/Tokyo', reducedMotion: 'reduce' });

async function open(page: Page, mode: 'ready' | 'missing' | 'slow' = 'ready') {
  const data = addRoadmap(blankPlanner(day), day, {
    goal: '卒業制作', purpose: '', steps: [action, 'テスト'], current: 0,
    action, target: '入力値が届く', period: 'morning', closeEarlier: false,
  });
  data.preferences = { startPage: 'home', checkInMinutes: 0, showLastReport: true };
  const first = task(data).key;
  const next = data.tasks.find(t => t.title === 'テスト')!;
  next.day = true;
  data.groups[0].ids.push(next.key);
  data.timing = { [first]: { start: 630, minutes: 30 }, [next.key]: { start: 660, minutes: 30 } };
  data.fixed = [{ id: 'out', title: '外出', start: 720, end: 840 }];
  let value = '';
  openPlanner({ getItem: () => null, setItem: (_, raw) => { value = raw; } }).save(data);
  await page.clock.setFixedTime(new Date(day + 'T10:45:00+09:00'));
  const seed = await page.addInitScript(({ key, value }) => localStorage.setItem(key, value), { key: personalKey, value });

  const events = new Set<string>();
  await page.exposeFunction('modelEvent', (event: string) => { events.add(event); });
  await page.addInitScript(({ mode, step }) => {
    const notify = (window as typeof window & { modelEvent: (event: string) => void }).modelEvent;
    const model = {
      availability: async () => 'available',
      async create() {
        return {
          async prompt(raw: string, { signal, responseConstraint }: {
            signal: AbortSignal; responseConstraint: { required: string[] };
          }) {
            if (!responseConstraint.required.includes('minutes')) throw new Error('Unexpected prompt');
            if (mode === 'slow') {
              signal.addEventListener('abort', () => notify('aborted'), { once: true });
              await new Promise<void>(resolve => {
                window.addEventListener('release-report', () => resolve(), { once: true });
                notify('pending');
              });
            }
            const text = JSON.parse(raw).text;
            const match = text.match(/あと(\d+)分/);
            return JSON.stringify({
              minutes: Number(match?.[1] ?? 0), evidence: match?.[0] ?? '',
              next: text === '全部終わった' ? '' : step, complete: text === '全部終わった',
            });
          },
          destroy() { notify('destroyed'); },
        };
      },
    };
    Object.defineProperty(window, 'LanguageModel', { value: mode === 'missing' ? undefined : model });
  }, { mode, step });
  await page.goto('/');
  await seed.dispose();
  const time = page.locator(`#home [data-time-key="${next.key}"]`);
  await expect(time).toHaveText('11:00');
  return { data, first, next: next.key, time, events };
}

async function send(page: Page, text = report) {
  await field(page).fill(text);
  await button(page, '報告を保存').click();
}

test('10:45の「あと30分」は次の開始を11:15に変更し、再読込と今日の予定にも反映する', async ({ page }) => {
  const { data, first, next, time } = await open(page);
  await send(page);
  await expect(page.locator('#home-last')).toContainText(report);
  await expect(button(page, '残り時間を修正')).toHaveText('あと30分');
  await expect(page.locator('#home-step')).toContainText(step);
  await expect(time).toHaveText(/^11:15/);
  const saved = await read(page);
  expect(saved.timing?.[first]).toMatchObject({ start: 645, minutes: 30 });
  expect(saved.timing?.[next]).toMatchObject({ start: 675, minutes: 30 });
  expect(saved.fixed).toEqual(data.fixed);
  expect(task(saved).reports).toEqual([expect.objectContaining({ text: report, next: step })]);
  expect(task(saved).done).toBe(false);

  await page.reload();
  await expect(time).toHaveText('11:15');
  await expect(page.locator('#home-step')).toContainText(step);
  await button(page, '今日の予定').click();
  await expect(page.locator(`.assigned[data-task="${next}"] .assigned-time`)).toContainText('11:15');
});

test('モデルのない環境では経過時間を無視し、明記した残り時間だけを使う', async ({ page }) => {
  const { data, next, time } = await open(page, 'missing');
  await send(page, '入力の確認に30分かかった');
  await expect(button(page, '報告を直す')).toBeVisible();
  expect((await read(page)).timing).toEqual(data.timing);
  await button(page, '作業を報告').click();
  await send(page);
  await expect(time).toHaveText(/^11:15/);
  const saved = await read(page);
  expect(saved.timing?.[next]?.start).toBe(675);
  expect(task(saved).reports?.map(r => r.text)).toEqual(['入力の確認に30分かかった', report]);
  await expect(page.locator('#home-step')).toHaveCount(0);
});

test('外出をまたぐ移動は確認を待ち、予定だけを戻しても報告は残る', async ({ page }) => {
  const { data, first, next, time } = await open(page);
  const text = '入力値は取れた。あと60分必要';
  await send(page, text);
  await expect(button(page, 'そのままにする')).toBeVisible();
  const pending = await read(page);
  expect(pending.groups).toEqual(data.groups);
  expect(pending.timing).toEqual(data.timing);
  await button(page, '14:00に移す').click();
  await expect(time).toHaveText(/^14:00/);
  const moved = await read(page);
  expect(moved.groups.map(g => g.ids)).toEqual([[first], [next], []]);
  expect(moved.fixed).toEqual(data.fixed);
  expect(moved.timing?.[next]?.start).toBe(840);
  expect(moved.journal.entries[day].find(t => t.key === next)?.slot).toBe('午後');
  await button(page, '予定を戻す').click();
  await expect(time).toHaveText('11:00');
  const restored = await read(page);
  expect(restored.groups).toEqual(data.groups);
  expect(restored.timing).toEqual(data.timing);
  expect(task(restored).reports?.map(r => r.text)).toEqual([text]);
});

test('報告中の30分をワンクリックで60分に直し、移動の確認中は直前の予定を保つ', async ({ page }) => {
  const { time } = await open(page);
  await send(page);
  await expect(time).toHaveText(/^11:15/);
  await button(page, '残り時間を修正').click();
  await page.getByRole('dialog').getByRole('button', { name: '60分' }).click();
  await expect(button(page, '14:00に移す')).toBeVisible();
  await expect(time).toHaveText(/^11:15/);
  await button(page, '14:00に移す').click();
  await expect(time).toHaveText(/^14:00/);
  expect(task(await read(page)).reports?.map(r => r.text)).toEqual([report]);
});

test('移動を見送り、完了の提案があっても自分で完了を選ぶまでタスクは残る', async ({ page }) => {
  const { data, time } = await open(page);
  await send(page, 'あと60分必要');
  await button(page, 'そのままにする').click();
  await expect(time).toHaveText('11:00');
  expect((await read(page)).timing).toEqual(data.timing);
  await button(page, '作業を報告').click();
  await send(page, '全部終わった');
  await expect(page.locator('#home')).toContainText('この作業を完了にしますか？');
  expect(task(await read(page)).done).toBe(false);
  await button(page, '完了').click();
  expect(task(await read(page)).done).toBe(true);
});

test('時間だけの変更は原文を保ち、見積もりを含まない本文に直すと予定も戻る', async ({ page }) => {
  const { data, first, time } = await open(page);
  await send(page);
  await button(page, '残り時間を修正').click();
  await page.getByRole('spinbutton', { name: '残り時間（分）' }).fill('45');
  await button(page, '反映する').click();
  await expect(time).toHaveText(/^11:30/);
  const revised = await read(page);
  expect(revised.timing?.[first]?.minutes).toBe(45);
  expect(task(revised).reports?.map(r => r.text)).toEqual([report]);

  await button(page, '報告を直す').click();
  await expect(field(page)).toHaveValue(report);
  await send(page, '入力値は取れた。');
  await expect(time).toHaveText('11:00');
  const corrected = await read(page);
  expect(corrected.timing).toEqual(data.timing);
  expect(task(corrected).reports?.map(r => r.text)).toEqual(['入力値は取れた。']);
});

test('タブ移動で解析を中止し、遅い回答で予定を書き換えず送信済みの報告を残す', async ({ page }) => {
  const { data, events, time } = await open(page, 'slow');
  await send(page);
  await expect.poll(() => events.has('pending')).toBe(true);
  expect(task(await read(page)).reports?.map(r => r.text)).toEqual([report]);
  await button(page, '今日の予定').click();
  await expect.poll(() => events.has('aborted')).toBe(true);
  await page.evaluate(() => { window.dispatchEvent(new Event('release-report')); });
  await expect.poll(() => events.has('destroyed')).toBe(true);
  await button(page, 'ホーム').click();
  await expect(time).toHaveText('11:00');
  const saved = await read(page);
  expect(saved.timing).toEqual(data.timing);
  expect(task(saved).reports?.map(r => r.text)).toEqual([report]);
  expect(task(saved).reports?.[0].next).toBeUndefined();
});

test('次の一手を手で直したら、予定の取消や報告の再解析でもその内容を守る', async ({ page }) => {
  const { time } = await open(page);
  await send(page);
  await button(page, step).click();
  const manual = '実機で送信ボタンを試す';
  await page.getByRole('textbox', { name: '次の一手' }).fill(manual);
  await button(page, '反映する').click();
  await button(page, '予定を戻す').click();
  await expect(time).toHaveText('11:00');
  await button(page, '報告を直す').click();
  await send(page, '入力値が取れた。あと15分');
  await expect(button(page, '報告を直す')).toBeVisible();
  await page.reload();
  await expect(button(page, manual)).toBeVisible();
  await button(page, '今日はここまで').click();
  await expect(page.locator('#home .wrap-next')).toContainText(manual);
  expect(task(await read(page)).reports).toHaveLength(1);
});
