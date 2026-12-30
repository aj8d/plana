import { expect, type Page } from '@playwright/test';

// Respond to the browser's real prompt payload, including its task numbers and dates.
export async function openFocus(page: Page, failFirstPrompt = false) {
  await page.addInitScript(failFirst => {
    let prompts = 0;
    Object.defineProperty(window, 'LanguageModel', { value: {
      availability: async () => 'available',
      create: async () => ({
        destroy() {},
        async prompt(text: string, { responseConstraint }: { responseConstraint: { required: string[] } }) {
          if (failFirst && ++prompts === 1) throw new Error('Prompt failed');
          if (!responseConstraint.required.includes('changes')) throw new Error('Missing report schema');
          const { input, current, tomorrow, tasks, recent } = JSON.parse(text);
          const complete = { kind: 'complete', taskNumber: current, title: '見た目の調整', day: '' };
          const task = { kind: 'task', taskNumber: 0, day: tomorrow };
          const propose = (...changes: object[]) => JSON.stringify({
            reply: '次の予定も確認しましょう。', question: false, changes,
          });
          switch (input) {
            case 'ログイン画面の見た目はできた。明日は入力欄と送信ボタンをつなぐ。': {
              const next = tasks.find((t: { title: string }) => t.title === '入力欄と送信ボタンをつなぐ');
              return propose(complete, { kind: 'schedule', taskNumber: next.taskNumber, title: next.title, day: tomorrow });
            }
            case '昨日どこまでやったっけ？':
              return JSON.stringify({ reply: recent[1].text, question: true, changes: [] });
            case '今月中に簿記3級に合格したい。明日は過去問を解く。':
              return propose({ kind: 'goal', taskNumber: 0, title: '簿記3級に合格する', day: '' },
                { ...task, title: '過去問を解く' });
            case '終わった。明日はリハーサル。':
              return propose(complete, { ...task, title: 'リハーサルをする' });
            case 'まだ途中。入力欄の余白を調整した。':
              return propose({ kind: 'progress', taskNumber: current, title: '入力欄の余白を調整した', day: '' });
            default: throw new Error('Unexpected report');
          }
        },
      }),
    } });
  }, failFirstPrompt);
  await page.clock.setFixedTime(new Date('2024-02-29T10:00:00Z'));
  await page.goto('/prototype/focus-home');
  await expect(page.locator('[aria-current="step"]')).toContainText('ログイン画面の見た目を整える');
}
