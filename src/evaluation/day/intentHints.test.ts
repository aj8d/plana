import { expect, test } from 'bun:test';
import { applyHints } from './intentHints';

const items = [{ key: 'left', title: '掃除をする' }, { key: 'right', title: '洗濯する' }];
const raw = { tasks: ['left', 'right'], priority: '', start: '', end: '', minutes: 0, breakMinutes: 0, rest: false };

test('入力の列挙順と異なる指定も読み、既に合っている順序や原文のない順序を変えない', () => {
  for (const text of ['洗濯してから掃除', '掃除の前に洗濯', '洗濯、掃除の順で', '洗濯→掃除']) {
    const { intent, corrections } = applyHints(text, items, raw);
    expect(intent.tasks).toEqual(['right', 'left']);
    expect(corrections).toEqual(['順序']);
    expect(applyHints(text, items, intent).corrections).toEqual([]);
  }
  for (const text of ['洗濯と掃除', '洗濯を最後に、掃除から始めたい', '掃除してから夕食の前に洗濯', '洗濯してから掃除はやめた']) {
    expect(applyHints(text, items, raw).intent).toEqual(raw);
  }
});

test('最優先の明示だけを拾い、否定・複数指定・候補間で同じ単語なら補わない', () => {
  for (const text of ['「洗濯」を最優先に。', '最優先は洗濯。', '洗濯を優先して、掃除もしたい。']) {
    expect(applyHints(text, items, raw).intent.priority).toBe('right');
  }
  for (const text of ['洗濯を最優先にしないで、掃除を先に', '掃除は最優先にしたくない', '洗濯と掃除を優先', '掃除は優先せず、洗濯を優先']) {
    expect(applyHints(text, items, raw).corrections).toEqual([]);
  }
  const shared = items.map(item => ({ ...item, title: '部屋の' + item.title }));
  expect(applyHints('部屋を最優先にしたい', shared, raw).corrections).toEqual([]);
});

test('作業の追加、未知の作業・重複の削除、休養の取り消しはしない', () => {
  for (const change of [{ tasks: ['left'] }, { tasks: ['x'] }, { tasks: ['right','right'] }, { rest: true }]) {
    const intent = { ...raw, ...change };
    expect(applyHints('洗濯を最優先に。', items, intent).intent).toEqual(intent);
  }
});
