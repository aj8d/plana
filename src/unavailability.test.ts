import { describe, expect, test } from 'bun:test';
import { blockedHours, blockingRules, DAY_OPTIONS, formatRuleDays, formatRuleTime, readUnavailability, type UnavailableRule } from './unavailability';

const monday = new Date(2026, 10, 16, 0, 5);
const sunday = new Date(2026, 10, 22);
const nextMonday = new Date(2026, 10, 23);
const saturday = new Date(2026, 10, 21);

function rule(overrides: Partial<UnavailableRule> = {}): UnavailableRule {
  return { id: 'school', label: '授業', days: [1, 2, 3, 4, 5], startHour: 9, endHour: 17, enabled: true, ...overrides };
}

describe('recurring unavailable periods', () => {
  test('uses local weekdays and end-exclusive hour boundaries', () => {
    const school = rule();
    expect(monday.getDay()).toBe(1);
    expect(blockingRules([school], monday, 8)).toEqual([]);
    expect(blockingRules([school], monday, 9)).toEqual([school]);
    expect(blockingRules([school], monday, 16)).toEqual([school]);
    expect(blockingRules([school], monday, 17)).toEqual([]);
    expect(blockingRules([school], saturday, 9)).toEqual([]);
    expect(blockingRules([school], sunday, 9)).toEqual([]);
    expect(blockingRules([rule({ days: [0, 6] })], sunday, 9)).toHaveLength(1);
  });

  test('overnight weekdays refer to the start day, including Sunday to Monday', () => {
    const overnight = rule({ id: 'sleep', label: '睡眠', days: [0], startHour: 22, endHour: 6 });
    expect([...blockedHours([overnight], sunday)]).toEqual([22, 23]);
    expect([...blockedHours([overnight], nextMonday)]).toEqual([0, 1, 2, 3, 4, 5]);
    expect(blockingRules([overnight], nextMonday, 6)).toEqual([]);
    expect(blockingRules([overnight], sunday, 5)).toEqual([]);
    expect(blockingRules([overnight], nextMonday, 22)).toEqual([]);
  });

  test('end 24 covers midnight only on the chosen date, while 00 to 24 covers all day', () => {
    const late = rule({ days: [0], startHour: 22, endHour: 24 });
    expect([...blockedHours([late], sunday)]).toEqual([22, 23]);
    expect([...blockedHours([late], nextMonday)]).toEqual([]);
    const allDay = rule({ days: [1], startHour: 0, endHour: 24 });
    expect([...blockedHours([allDay], monday)]).toEqual(Array.from({ length: 24 }, (_, hour) => hour));
    expect(blockedHours([allDay], sunday).size).toBe(0);
  });

  test('merges overlaps into unique blocked hours while retaining explanations', () => {
    const first = rule({ id: 'morning', startHour: 9, endHour: 12 });
    const second = rule({ id: 'lunch', label: '昼休み', startHour: 11, endHour: 15 });
    const third = rule({ id: 'evening', startHour: 16, endHour: 18 });
    expect([...blockedHours([first, second, third], monday)]).toEqual([9, 10, 11, 12, 13, 14, 16, 17]);
    expect(blockingRules([first, second, third], monday, 11)).toEqual([first, second]);
    expect(blockingRules([first, second, third], monday, 15)).toEqual([]);
  });

  test('ignores disabled rules and invalid query dates or hours', () => {
    expect(blockedHours([rule({ startHour: 0, endHour: 24, enabled: false })], monday).size).toBe(0);
    for (const hour of [-1, 24, 9.5, Number.NaN]) expect(blockingRules([rule()], monday, hour)).toEqual([]);
    expect(blockingRules([rule()], new Date(Number.NaN), 9)).toEqual([]);
  });
});

describe('unavailability storage', () => {
  test('restores valid independent rules, including disabled and overnight rules', () => {
    const rules = [rule(), rule({ id: 'sleep', label: '睡眠', days: [0, 6], startHour: 23, endHour: 7, enabled: false })];
    const restored = readUnavailability(JSON.stringify({ version: 1, rules }));
    expect(restored).toEqual({ version: 1, rules });
    restored.rules[0]!.days.pop();
    expect(rules[0]!.days).toHaveLength(5);
    expect(readUnavailability(null)).toEqual({ version: 1, rules: [] });
  });

  test('rejects the whole payload for a malformed rule or duplicate ID', () => {
    const invalid: unknown[] = [
      null, [], {}, { ...rule(), id: '' }, { ...rule(), label: ' ' },
      { ...rule(), days: [] }, { ...rule(), days: [1, 1] }, { ...rule(), days: [7] },
      { ...rule(), days: ['1'] }, { ...rule(), days: [1.5] },
      { ...rule(), startHour: -1 }, { ...rule(), startHour: 24 },
      { ...rule(), endHour: 0 }, { ...rule(), endHour: 25 },
      { ...rule(), startHour: 9.5 }, { ...rule(), endHour: 9 }, { ...rule(), enabled: 'true' },
    ];
    for (const bad of invalid) expect(readUnavailability(JSON.stringify({ version: 1, rules: [rule({ id: 'valid-first' }), bad] }))).toEqual({ version: 1, rules: [] });
    expect(readUnavailability(JSON.stringify({ version: 1, rules: [rule(), rule()] }))).toEqual({ version: 1, rules: [] });
    for (const bad of ['', '{', 'null', '[]', '{"version":2,"rules":[]}', '{"version":1,"rules":{}}']) expect(readUnavailability(bad)).toEqual({ version: 1, rules: [] });
    expect(readUnavailability('{"version":1,"rules":[{"id":"bad","label":"不正","days":[1],"startHour":1e999,"endHour":17,"enabled":true}]}')).toEqual({ version: 1, rules: [] });
  });

  test('copies only known fields without assigning prototype keys from input', () => {
    const raw = '{"version":1,"rules":[{"id":"safe","label":"授業","days":[1],"startHour":9,"endHour":17,"enabled":true,"__proto__":{"polluted":true}}]}';
    expect(readUnavailability(raw).rules[0]).toEqual({ id: 'safe', label: '授業', days: [1], startHour: 9, endHour: 17, enabled: true });
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });
});

test('formats day selections in Monday-to-Sunday order and distinguishes overnight times', () => {
  expect(DAY_OPTIONS.map((day) => day.value)).toEqual([1, 2, 3, 4, 5, 6, 0]);
  expect(formatRuleDays([0, 6, 5, 4, 3, 2, 1])).toBe('毎日');
  expect(formatRuleDays([5, 1, 2, 3, 4])).toBe('平日');
  expect(formatRuleDays([0, 6])).toBe('土日');
  expect(formatRuleDays([0, 3, 1])).toBe('月・水・日');
  expect(formatRuleDays([])).toBe('曜日未設定');
  expect(formatRuleTime(rule())).toBe('09:00〜17:00');
  expect(formatRuleTime(rule({ startHour: 22, endHour: 6 }))).toBe('22:00〜翌06:00');
  expect(formatRuleTime(rule({ startHour: 22, endHour: 24 }))).toBe('22:00〜24:00');
  expect(formatRuleTime(rule({ startHour: 0, endHour: 24 }))).toBe('終日');
});
