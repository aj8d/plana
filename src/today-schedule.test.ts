import { expect, test } from 'bun:test';
import { readInteraction } from './clock-interaction';
import { forToday, localDay } from './today-schedule';

function saved() {
  return readInteraction('{"version":1,"positions":{"node":{"x":40,"y":-12}},"hours":{"node":9}}');
}

test('localDay formats local calendar getters, including padded month and day', () => {
  expect(localDay(new Date(2026, 10, 16))).toBe('2026-11-16');
  expect(localDay(new Date(2026, 0, 5, 0, 3))).toBe('2026-01-05');
  expect(localDay(new Date(2026, 10, 16, 23, 59))).toBe('2026-11-16');
  expect(() => localDay(new Date(Number.NaN))).toThrow(RangeError);
});

test('a day rollover clears only assigned hours and retains saved coordinates', () => {
  const previous = saved();
  const next = forToday(previous, '2026-11-15', '2026-11-16');
  expect(next).not.toBe(previous);
  expect(next.version).toBe(1);
  expect(next.positions).toBe(previous.positions);
  expect(next.positions.node).toEqual({ x: 40, y: -12 });
  expect(Object.keys(next.hours)).toHaveLength(0);
  expect(previous.hours.node).toBe(9);
});

test('same day and legacy missing or invalid markers preserve the original state', () => {
  const previous = saved();
  for (const marker of [null, '', 'yesterday', '2026-1-1', '2026-02-30', '2026-13-01', '2026-00-10', '2026-11-00', '2026-11-16']) {
    expect(forToday(previous, marker, '2026-11-16')).toBe(previous);
    expect(previous.hours.node).toBe(9);
  }
});

test('real leap days are valid markers and invalid leap days preserve legacy hours', () => {
  const previous = saved();
  expect(Object.keys(forToday(previous, '2024-02-29', '2026-11-16').hours)).toHaveLength(0);
  expect(forToday(previous, '2025-02-29', '2026-11-16')).toBe(previous);
  expect(forToday(previous, '1900-02-29', '2026-11-16')).toBe(previous);
  expect(Object.keys(forToday(previous, '2000-02-29', '2026-11-16').hours)).toHaveLength(0);
});
