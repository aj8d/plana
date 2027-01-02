import { expect, test } from 'bun:test';
import { proposeDay, unassignedCandidates } from './dayProposal';
import { addRoadmap, blankPlanner, changeDay, draftTask, openPlanner, taskRecord } from './personal';
import { schedule } from './timePlan';

const day = '2027-01-05';

function demo() {
  const data = addRoadmap(blankPlanner(day), day, {
    goal: '卒制', purpose: '', steps: ['実装'], current: 0,
    action: '実装', target: '', period: 'morning', closeEarlier: false,
  });
  const [goal, a] = data.tasks;
  function add(title: string) {
    const task = taskRecord(data, draftTask(data, title, goal, day));
    task.day = false;
    data.tasks.push(task);
    return task;
  }
  const b = add('検証'), c = add('レポート'), d = add('発表');
  data.fixed = [{ id: 'errand', title: '外出', start: 720, end: 840 }];
  return { data, a, b, c, d };
}

const slot = (name: string, start: string, end: string) => ({ name, start, end });
const pick = (key: string, slot: string, minutes = 30) => ({ key, slot, minutes, step: '最初の一手 ' + key });

test('順不同の提案を時間順に並べ、手動の時刻・固定予定を守りながら指定された枠のみに配置する', () => {
  const { data, a, b, c, d } = demo();
  data.timing = { [a.key]: { start: 660, minutes: 45 } };
  data.currentWork = { day, key: a.key };
  data.groups[1].id = 'new1';
  const before = structuredClone(data);
  const { plan, skipped } = proposeDay(data, {
    slots: [slot('夕方', '17:00', '18:00'), slot('帰宅後', '14:00', '15:00')],
    items: [pick(d.key, '夕方'), pick(c.key, '帰宅後'), pick(b.key, '午前')],
  }, 620);
  expect(skipped).toEqual([]);
  expect(plan.groups.map(g => g.name)).toEqual(['午前', '帰宅後', '夕方']);
  expect(plan.groups.map(g => g.ids)).toEqual([[b.key, a.key], [c.key], [d.key]]);
  expect(plan.groups[0].id).toBe('am');
  expect(new Set(plan.groups.map(g => g.id)).size).toBe(3);
  expect(schedule(plan).map(r => r.start)).toEqual([620, 660, 840, 1020]);
  expect(plan.fixed).toEqual(data.fixed);
  expect(plan.currentWork).toEqual(data.currentWork);
  expect(plan.timing![a.key]).toEqual(data.timing[a.key]);
  expect(data).toEqual(before);
});

test('時間が足りない候補・未完了の前提・存在しない枠を飛ばし、同じタスクを二重に置かない', () => {
  const { data, a, b, c, d } = demo();
  c.before = [a.key];
  const { plan, skipped } = proposeDay(data, {
    slots: [slot('短時間', '14:00', '15:00'), slot('夜', '19:00', '21:00')],
    items: [pick(b.key, '短時間', 45), pick(c.key, '夜'), pick('不明', '夜'), pick(a.key, '夜'),
      pick(d.key, '短時間', 15), pick(d.key, '夜')],
  }, 875);
  expect(skipped).toEqual([b.key, c.key, '不明', a.key, d.key]);
  expect(schedule(plan).map(r => [r.task.key, r.start])).toEqual([[a.key, 540], [d.key, 875]]);
  expect(plan.groups.map(g => g.ids)).toEqual([[a.key], [d.key], []]);
  const bad = proposeDay(data, { slots: [], items: [pick(b.key, '未登録')] }, 600);
  expect(bad.skipped).toEqual([b.key]);
  expect(bad.plan).toEqual(data);
});

test('表示されない配置や同一タスクの複数の接続も残す。既存の時間帯だけを使う場合は空枠も維持する', () => {
  const { data, a, b, c } = demo();
  data.groups[1].ids = [b.key];
  data.groups[2].ids = [a.key];
  data.groups.push({ id: 'new5', name: '自由', start: '', end: '', sky: 'leaf', ids: [] });
  const { plan, skipped } = proposeDay(data, {
    slots: [], items: [pick(b.key, '夜'), pick(c.key, '午後')],
  }, 600);
  expect(plan.groups.map(g => g.ids)).toEqual([[a.key], [b.key, c.key], [a.key], []]);
  expect(skipped).toEqual([b.key]);
  expect(plan.tasks.find(t => t.key === b.key)?.day).toBeFalse();
  expect(plan.dayTemplate).toBeUndefined();
  expect(schedule(plan).map(r => r.start)).toEqual([540, 840]);
});

test('不正な時刻、終了済み、重複名、手動・固定・提案同士の重なりは反映できない', () => {
  const { data } = demo();
  const before = structuredClone(data);
  for (const candidate of [
    slot('早朝', '06:00', '07:00'), slot('午後', '15:00', '15:00'), slot('午後', '15:00', '14:00'),
    slot('夜', '23:00', '24:00'), slot('午後', '14:60', '15:30'), slot('午前', '15:00', '16:00'),
    slot(' ', '15:00', '16:00'), slot('あ'.repeat(23), '15:00', '16:00'),
    slot('実装', '11:00', '12:00'), slot('復習', '13:30', '14:30'),
    slot('重複', '16:30', '18:00'), slot('夕方', '14:00', '15:00'),
  ]) {
    expect(() => proposeDay(data, { slots: [slot('夕方', '16:00', '17:00'), candidate], items: [] }, 540)).toThrow();
  }
  expect(data).toEqual(before);
});

test('提案を重ね、保存して開き直しても、翌日は元の時間帯に戻り前日の割当履歴は残る', () => {
  const { data, b } = demo();
  data.groups[1].name = '授業の後';
  data.groups[1].start = '16:10';
  const template = data.groups.map(g => ({ ...g, ids: [] }));
  const first = proposeDay(data, {
    slots: [slot('帰宅後', '14:00', '15:00')], items: [pick(b.key, '帰宅後')],
  }, 600).plan;
  const second = proposeDay(first, { slots: [slot('夕方', '16:00', '17:00')], items: [] }, 600).plan;
  let raw: string | null = null;
  const storage = { getItem: () => raw, setItem: (_: string, value: string) => { raw = value; } };
  openPlanner(storage).save(second);
  const saved = openPlanner(storage).data!;
  expect(saved.dayTemplate).toEqual(template);
  expect(saved.groups.map(g => g.name)).toEqual(['午前', '帰宅後', '夕方']);
  const groups = saved.groups;
  expect(changeDay(saved, '2027-01-06')).toBeTrue();
  expect(saved.dayTemplate).toBeUndefined();
  expect(saved.groups).toBe(groups);
  expect(groups).toEqual(template);
  expect(saved.journal.entries[day].find(row => row.key === b.key)?.slot).toBe('帰宅後');
  raw = JSON.stringify({ ...second, dayTemplate: data.groups });
  expect(() => openPlanner(storage)).toThrow('保存データを読み取れません');
});

test('手動の割り当てが12件あっても未配置の作業が候補に残る', () => {
  const { data, b, c, d } = demo();
  for (let i = 0; i < 11; i++) {
    const t = taskRecord(data, draftTask(data, '追加' + i, undefined, day));
    data.tasks.push(t);
    data.groups[0].ids.push(t.key);
  }
  expect(unassignedCandidates(data).map(t => t.key)).toEqual([b.key, c.key, d.key]);
});
