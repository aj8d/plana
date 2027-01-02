import { expect, test } from 'bun:test';
import { periodAt, sameTitle } from './journey';

test('セットアップの時間帯は正午と18時に切り替わる', () => {
  expect(periodAt('11:59')).toBe('morning');
  expect(periodAt('12:00')).toBe('afternoon');
  expect(periodAt('17:59')).toBe('afternoon');
  expect(periodAt('18:00')).toBe('evening');
});

test('表記ゆれのある目標や工程を同一と判定する', () => {
  expect(sameTitle('Ｐｌａｎａを 作る。', 'planaを作る')).toBe(true);
  expect(sameTitle('設計', '設計の確認')).toBe(false);
});
