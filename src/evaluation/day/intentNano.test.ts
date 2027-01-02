import { afterEach, expect, test } from 'bun:test';
import { cases } from './cases';
import { readIntent } from './intentNano';

const original = Object.getOwnPropertyDescriptor(globalThis, 'LanguageModel');
afterEach(() => {
  if (original) Object.defineProperty(globalThis, 'LanguageModel', original);
  else Reflect.deleteProperty(globalThis, 'LanguageModel');
});

type Constraint = {
  required: string[];
  properties: { tasks: { items: { enum: string[] } }; priority: { enum: string[] } };
};

function mockModel(reply: () => string) {
  const calls = { inputs: [] as string[], systems: [] as string[], fields: [] as string[], keys: [] as string[][], destroyed: 0 };
  Object.defineProperty(globalThis, 'LanguageModel', { configurable: true, value: {
    async create({ initialPrompts }: { initialPrompts: { content: string }[] }) {
      calls.systems.push(initialPrompts[0].content);
      return {
        async prompt(text: string, { responseConstraint }: { responseConstraint: Constraint }) {
          calls.inputs.push(text);
          calls.fields = responseConstraint.required;
          const { tasks, priority } = responseConstraint.properties;
          calls.keys.push(tasks.items.enum);
          expect(priority.enum).toEqual(['', ...tasks.items.enum]);
          return reply();
        },
        destroy() { calls.destroyed++; },
      };
    },
  } });
  return calls;
}

test('7例を共通の指示・独立したセッションで読み、時刻・希望文・候補と報告だけを送る', async () => {
  const raw = '  { "tasks": ["不明"] }  ';
  const calls = mockModel(() => raw);
  for (const sample of cases) {
    expect(await readIntent(sample, new AbortController().signal)).toBe(raw);
  }
  expect(calls.systems).toHaveLength(7);
  expect(new Set(calls.systems).size).toBe(1);
  expect(calls.destroyed).toBe(7);
  expect(calls.fields.slice().sort()).toEqual(['breakMinutes', 'end', 'minutes', 'priority', 'rest', 'start', 'tasks']);
  expect(calls.inputs).toHaveLength(7);
  calls.inputs.forEach((input, i) => {
    const payload = JSON.parse(input);
    expect(Object.keys(payload).sort()).toEqual(['items', 'note', 'now']);
    expect(calls.keys[i]).toEqual(payload.items.map((item: { key: string }) => item.key));
    expect(payload.note).toBe(cases[i].note);
    for (const item of payload.items) expect(Object.keys(item).sort()).toEqual(['key', 'last', 'title']);
    expect(calls.systems[i]).not.toContain(cases[i].expected);
  });
  const evening = JSON.parse(calls.inputs[1]);
  expect(evening.now).toBe('18:40');
  expect(evening.items.find((item: { key: string }) => item.key === 'u2').last).toContain('送信ボタン');
  expect(JSON.parse(calls.inputs[2]).items.map((item: { key: string }) => item.key)).toEqual(['u2', 'u3']);
});

test('中止済みの呼び出しはセッションを作らず、処理中の中止や失敗でも解放する', async () => {
  const controller = new AbortController();
  const calls = mockModel(() => { controller.abort(); return '{}'; });
  await expect(readIntent(cases[0], AbortSignal.abort())).rejects.toThrow();
  expect(calls.systems).toHaveLength(0);
  await expect(readIntent(cases[0], controller.signal)).rejects.toThrow();
  expect(calls.destroyed).toBe(1);
  const failure = mockModel(() => { throw new Error('モデルの応答に失敗'); });
  await expect(readIntent(cases[0], new AbortController().signal)).rejects.toThrow('モデルの応答に失敗');
  expect(failure.destroyed).toBe(1);
});
