import { afterEach, expect, test } from 'bun:test';
import { suggestDay } from './daySuggestions';
import { empty, sample } from './workspace';

const today = '2027-01-01';
const host = globalThis as { LanguageModel?: unknown };
const original = Object.getOwnPropertyDescriptor(host, 'LanguageModel');
afterEach(() => {
  if (original) Object.defineProperty(host, 'LanguageModel', original);
  else delete host.LanguageModel;
});

function simulate(reply: (input: string) => object) {
  let destroyed = false;
  host.LanguageModel = {
    create: async () => ({
      prompt: async (input: string) => JSON.stringify(reply(input)),
      destroy() { destroyed = true; },
    }),
  };
  return () => destroyed;
}

test('配置済み・完了済み・未来の作業を除き、固定時刻と休憩を考慮して重複のない候補を返す', async () => {
  const data = sample(today);
  const current = data.tasks[3];
  const planned = data.tasks[4];
  planned.day = today;
  data.tasks[5].day = '2026-12-31';
  data.tasks[6].day = null;
  data.plans = { [today]: {
    items: [
      { id: planned.id, kind: 'task', taskId: planned.id, period: 'morning' },
      { id: 'rest', kind: 'break', title: '自由時間', period: 'evening' },
    ],
    fixed: [{ id: 'fixed', title: 'チームの会議', time: '13:30' }],
    targets: { [current.id]: '余白を直す' },
  } };
  const before = structuredClone(data);
  const destroyed = simulate(input => {
    const request = JSON.parse(input);
    expect(request.fixed).toEqual(['13:30']);
    expect(request.planned).toContainEqual({ period: 'morning', tasks: 1, breaks: 0 });
    expect(request.planned).toContainEqual({ period: 'evening', tasks: 0, breaks: 1 });
    expect(request.candidates.map((t: { title: string }) => t.title).sort())
      .toEqual([current.title, data.tasks[5].title, data.tasks[6].title].sort());
    expect(input).not.toContain(current.id);
    expect(input).not.toContain('チームの会議');
    const task = request.candidates.find((t: { current: boolean }) => t.current);
    expect(task.target).toBe('余白を直す');
    return { placements: [
      { taskNumber: task.taskNumber, period: 'morning' },
      { taskNumber: task.taskNumber, period: 'evening' },
    ] };
  });
  expect(await suggestDay(data, today, new AbortController().signal)).toEqual([{ taskId: current.id, period: 'morning' }]);
  expect(data).toEqual(before);
  expect(destroyed()).toBe(true);
});

test('送った候補の範囲外や不正な時間帯は採用せず、セッションを解放する', async () => {
  for (const invalid of [{ taskNumber: 2, period: 'morning' }, { taskNumber: 1, period: 'noon' }, null]) {
    const destroyed = simulate(() => ({ placements: [invalid] }));
    await expect(suggestDay(sample(today), today, new AbortController().signal)).rejects.toThrow();
    expect(destroyed()).toBe(true);
  }
});

test('候補がなければ呼び出さず、中止後に届いた提案を破棄する', async () => {
  delete host.LanguageModel;
  const controller = new AbortController();
  expect(await suggestDay(empty, today, controller.signal)).toEqual([]);
  const destroyed = simulate(() => {
    controller.abort();
    return { placements: [{ taskNumber: 1, period: 'morning' }] };
  });
  await expect(suggestDay(sample(today), today, controller.signal)).rejects.toThrow();
  expect(destroyed()).toBe(true);
});
