import { afterEach, expect, test } from 'bun:test';
import { suggestDay } from './assistantNano';
import { blankPlanner } from './personal';

const groups = blankPlanner('2027-01-10').groups;
groups[0].ids = ['u99'];
const input = {
  note: '午後から2時間ほど。夜は休む。', now: 545, groups,
  fixed: [{ id: 'meeting', title: '打ち合わせ', start: 720, end: 780 }],
  items: ['u1', 'u2'].map(key => ({ key, title: '設計', memo: '図を描く', due: '', last: '' })),
};
const slot = { name: '昼の集中', start: '13:00', end: '15:00' };
const item = { key: 'u2', slot: slot.name, minutes: 45, step: 'データの流れを描く' };
const original = Object.getOwnPropertyDescriptor(globalThis, 'LanguageModel');
afterEach(() => {
  if (original) Object.defineProperty(globalThis, 'LanguageModel', original);
  else Reflect.deleteProperty(globalThis, 'LanguageModel');
});

function nano(answer: () => unknown) {
  const calls = { count: 0, destroyed: 0, payload: '', required: [] as string[] };
  Object.defineProperty(globalThis, 'LanguageModel', { configurable: true, value: {
    availability: async () => 'available',
    async create() {
      return {
        async prompt(text: string, options: {responseConstraint: {required: string[]}}) {
          calls.count++;
          calls.payload = text;
          calls.required = options.responseConstraint.required;
          return JSON.stringify(answer());
        },
        destroy() { calls.destroyed++; },
      };
    },
  } });
  return calls;
}
const signal = () => new AbortController().signal;

test('時間帯と作業を一度に提案し、既存の配置や固定予定の個人情報は渡さない', async () => {
  const calls = nano(() => ({ slots: [{ ...slot, ids: ['u99'] }], items: [{ ...item, done: true }] }));
  expect(await suggestDay(input, signal())).toEqual({ slots: [slot], items: [item] });
  expect(calls.count).toBe(1);
  expect(calls.destroyed).toBe(1);
  expect(calls.required).toEqual(['slots', 'items']);
  expect(JSON.parse(calls.payload)).toEqual({
    note: input.note, now: '09:05', items: input.items, fixed: [{ start: '12:00', end: '13:00' }],
    groups: groups.map(({ name, start, end, ids }) => ({ name, start, end, locked: !!ids.length })),
  });
});

test('作業が無い日の時間帯、既存枠への追加と休みを区別する', async () => {
  const windows = { slots: [slot], items: [] };
  nano(() => windows);
  expect(await suggestDay({ ...input, items: [] }, signal())).toEqual(windows);
  const addition = { slots: [], items: [{ ...item, slot: '午前' }] };
  nano(() => addition);
  expect(await suggestDay({ ...input, note: '午前中に少し' }, signal())).toEqual(addition);
  const rest = { slots: [], items: [] };
  nano(() => rest);
  expect(await suggestDay({ ...input, note: '今日は休む' }, signal())).toEqual(rest);
});

test('時刻や名称の誤り、使用中の枠の再定義、参照先のない作業を採用しない', async () => {
  const invalidSlots = [
    { start: '13:4' }, { end: '14:60' }, { end: '24:00' }, { end: slot.start },
    { start: 1300 }, { name: ' ' }, { name: '午前' }, { name: 'a'.repeat(23) }, { name: '<偽の時間帯>' },
  ];
  const invalidItems = [
    { key: 'u99' }, { slot: '夜' }, { minutes: 0 }, { minutes: 5.5 }, { minutes: 481 }, { step: ' ' },
  ];
  for (const reply of [
    { slots: Array.from({ length: 7 }, (_, i) => ({ ...slot, name: String(i) })), items: [] },
    { slots: [slot] }, { slots: [slot, slot], items: [] }, { slots: [slot], items: [item, item] },
    ...invalidSlots.map(change => ({ slots: [{ ...slot, ...change }], items: [] })),
    ...invalidItems.map(change => ({ slots: [slot], items: [{ ...item, ...change }] })),
  ]) {
    const calls = nano(() => reply);
    await expect(suggestDay(input, signal())).rejects.toThrow();
    expect(calls.destroyed).toBe(1);
  }
});

test('提案の中止後に届いた回答は破棄しセッションを解放する', async () => {
  const controller = new AbortController();
  const calls = nano(() => { controller.abort(); return { slots: [slot], items: [item] }; });
  await expect(suggestDay(input, controller.signal)).rejects.toThrow();
  expect(calls.destroyed).toBe(1);
});
