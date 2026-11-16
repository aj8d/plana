import { describe, expect, test } from 'bun:test';
import { clockGeometry, formatHour, hourAtPoint, readInteraction, shouldShowClock, type ClockGeometry } from './clock-interaction';

const clock: ClockGeometry = { cx: 300, cy: 300, radius: 144 };
const atHour = (hour: number, radius = clock.radius * .8) => ({
  x: clock.cx + Math.sin(hour / 24 * Math.PI * 2) * radius,
  y: clock.cy - Math.cos(hour / 24 * Math.PI * 2) * radius,
});

describe('24-hour circular drop target', () => {
  test('fits the available viewport and keeps a 24px bottom margin', () => {
    expect(clockGeometry(1200, 800)).toEqual({ cx: 600, cy: 632, radius: 144 });
    const narrow = clockGeometry(320, 700);
    expect(narrow.radius).toBe(140);
    expect(narrow.cy + narrow.radius).toBe(676);
    const short = clockGeometry(1000, 300);
    expect(short.radius).toBe(69);
    expect(short.cy - short.radius).toBeGreaterThanOrEqual(0);
    expect(clockGeometry(Number.NaN, Number.POSITIVE_INFINITY)).toEqual({ cx: 0, cy: 0, radius: 0 });
  });

  test('places midnight at the top and advances clockwise through all hours', () => {
    for (let hour = 0; hour < 24; hour++) expect(hourAtPoint(atHour(hour), clock)).toBe(hour);
    expect(hourAtPoint({ x: 300, y: 156 }, clock)).toBe(0);
    expect(hourAtPoint({ x: 444, y: 300 }, clock)).toBe(6);
    expect(hourAtPoint({ x: 300, y: 444 }, clock)).toBe(12);
    expect(hourAtPoint({ x: 156, y: 300 }, clock)).toBe(18);
  });

  test('rounds to the nearest hour and wraps across midnight', () => {
    expect(hourAtPoint(atHour(.49), clock)).toBe(0);
    expect(hourAtPoint(atHour(.51), clock)).toBe(1);
    expect(hourAtPoint(atHour(23.49), clock)).toBe(23);
    expect(hourAtPoint(atHour(23.51), clock)).toBe(0);
  });

  test('rejects the dead centre, the outside, and invalid coordinates', () => {
    expect(hourAtPoint({ x: 300, y: 300 }, clock)).toBeNull();
    expect(hourAtPoint(atHour(6, clock.radius * .19), clock)).toBeNull();
    expect(hourAtPoint(atHour(6, clock.radius * .21), clock)).toBe(6);
    expect(hourAtPoint(atHour(6, clock.radius * 1.01), clock)).toBeNull();
    expect(hourAtPoint({ x: Number.NaN, y: 300 }, clock)).toBeNull();
    expect(hourAtPoint(atHour(6), { ...clock, radius: 0 })).toBeNull();
  });

  test('reveals near the bottom and stays visible while crossing to the upper dial', () => {
    const geometry = clockGeometry(1200, 800);
    const topOfDial = { x: geometry.cx, y: geometry.cy - geometry.radius };
    expect(shouldShowClock({ x: 600, y: 650 }, 1200, 800, false)).toBe(true);
    expect(shouldShowClock(topOfDial, 1200, 800, false)).toBe(false);
    expect(shouldShowClock(topOfDial, 1200, 800, true)).toBe(true);
    expect(shouldShowClock({ x: 600, y: 430 }, 1200, 800, true)).toBe(false);
    expect(shouldShowClock({ x: 10, y: 500 }, 1200, 800, true)).toBe(false);
    expect(shouldShowClock({ x: -200, y: 790 }, 1200, 800, true)).toBe(false);
    expect(shouldShowClock({ x: Number.NaN, y: 790 }, 1200, 800, true)).toBe(false);
  });

  test('formats only valid 24-hour assignments', () => {
    expect(formatHour(0)).toBe('00:00');
    expect(formatHour(6)).toBe('06:00');
    expect(formatHour(23)).toBe('23:00');
    for (const invalid of [-1, 24, 2.5, Number.NaN]) expect(() => formatHour(invalid)).toThrow(RangeError);
  });
});

describe('saved positions and assigned times', () => {
  test('restores finite positions and hours, with safe empty defaults', () => {
    const restored = readInteraction(JSON.stringify({ version: 1, positions: { task: { x: -140.5, y: 32 } }, hours: { task: 0 } }));
    expect(restored.positions.task).toEqual({ x: -140.5, y: 32 });
    expect(restored.hours.task).toBe(0);
    expect(Object.getPrototypeOf(restored.positions)).toBeNull();
    expect(JSON.parse(JSON.stringify(restored))).toEqual({ version: 1, positions: { task: { x: -140.5, y: 32 } }, hours: { task: 0 } });
    expect(readInteraction(null).positions).toEqual({});
  });

  test('rejects malformed or invalid storage without keeping partially parsed state', () => {
    for (const raw of [
      '', '{', 'null', '[]', '{"version":2,"positions":{},"hours":{}}',
      '{"version":1,"positions":[],"hours":{}}',
      '{"version":1,"positions":{"first":{"x":1,"y":2},"second":{"x":null,"y":2}},"hours":{}}',
      '{"version":1,"positions":{"first":{"x":1,"y":2}},"hours":{"first":24}}',
      '{"version":1,"positions":{},"hours":{"first":2.5}}',
      '{"version":1,"positions":{},"hours":{"first":"12"}}',
      '{"version":1,"positions":{"first":{"x":1e999,"y":2}},"hours":{}}',
    ]) {
      const restored = readInteraction(raw);
      expect(Object.keys(restored.positions)).toHaveLength(0);
      expect(Object.keys(restored.hours)).toHaveLength(0);
    }
  });

  test('rejects prototype keys and creates independent records on each read', () => {
    const unsafe = '{"version":1,"positions":{"__proto__":{"x":1,"y":2}},"hours":{}}';
    expect(Object.keys(readInteraction(unsafe).positions)).toHaveLength(0);
    expect(Object.keys(readInteraction('{"version":1,"positions":{},"hours":{"constructor":12}}').hours)).toHaveLength(0);
    const first = readInteraction(null);
    first.positions.changed = { x: 1, y: 1 };
    expect(readInteraction(null).positions.changed).toBeUndefined();
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });
});
