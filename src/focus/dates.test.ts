import { expect, test } from 'bun:test';
import { localDay, validDay } from './dates';

test('localDay formats local calendar getters, including padded month and day', () => {
  expect(localDay(new Date(2026, 10, 16))).toBe('2026-11-16');
  expect(localDay(new Date(2026, 0, 5, 0, 3))).toBe('2026-01-05');
  expect(localDay(new Date(2026, 10, 16, 23, 59))).toBe('2026-11-16');
  expect(() => localDay(new Date(Number.NaN))).toThrow(RangeError);
});

test('validDay rejects malformed and impossible local dates', () => {
  for (const day of [null, '', 'yesterday', '2026-1-1', '2026-02-30', '2026-13-01', '2026-00-10', '2026-11-00']) {
    expect(validDay(day)).toBe(false);
  }
  expect(validDay('2026-11-16')).toBe(true);
});

test('validDay uses the Gregorian leap year rules', () => {
  expect(validDay('2024-02-29')).toBe(true);
  expect(validDay('2025-02-29')).toBe(false);
  expect(validDay('1900-02-29')).toBe(false);
  expect(validDay('2000-02-29')).toBe(true);
});
