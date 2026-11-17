import { describe, expect, test } from 'bun:test';
import { formatHour, readInteraction } from './clock-interaction';

describe('hour assignments', () => {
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
