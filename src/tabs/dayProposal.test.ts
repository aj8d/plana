import { expect, test } from 'bun:test';
import { candidates, propose } from './dayProposal';
import { addRoadmap, blankPlanner, draftTask, openPlanner, taskRecord } from './personal';
import { schedule } from './timePlan';

const day = '2027-01-05';

function demo() {
  const data = addRoadmap(blankPlanner(day), day, {
    goal: '卒制', purpose: '', steps: ['実装'], current: 0,
    action: '実装', target: '', period: 'morning', closeEarlier: false,
  });
  const [goal, a] = data.tasks;
  function add(title: string, parent = goal) {
    const task = taskRecord(data, draftTask(data, title, parent, day));
    task.day = false;
    data.tasks.push(task);
    return task;
  }
  const b = add('資料集め'), c = add('報告'), d = add('発表');
  return { data, a, b, c, d, add };
}
const pick = (key: string, minutes = 30) => ({ key, minutes, step: '最初の一手 ' + key });

test('手動配置、最近の再開候補、今日の候補と現在地を末端タスクより優先し、12件に絞る', () => {
  const { data, a, b, c, d, add } = demo();
  b.memo = '参考資料';
  b.due = day;
  b.reports = [
    { day, time: '08:20', title: b.title, text: '候補を2件選定', next: '内容を比較' },
    { day: '2027-01-04', time: '18:10', title: b.title, text: '資料を探した' },
  ];
  c.day = true;
  d.active = true;
  const parent = add('親');
  add('子', parent);
  for (let i = 0; i < 20; i++) add('項目' + i);
  const rows = candidates(data);
  expect(rows).toHaveLength(12);
  expect(rows.slice(0, 4).map(r => r.key)).toEqual([a.key, b.key, c.key, d.key]);
  expect(rows[1]).toEqual({ key: b.key, title: b.title, memo: b.memo, due: day, last: '候補を2件選定\n内容を比較' });
  expect(rows.some(r => r.key === parent.key || r.key === data.tasks[0].key)).toBe(false);
});

test('完了、ゴミ箱、未来日、未完了の前提や存在しない項目は候補からも配置からも除外する', () => {
  const { data, a, b, c, d, add } = demo();
  b.before.push(a.key);
  c.startDate = '2027-01-06';
  d.plannedOn = '2027-01-07';
  add('ゴミ箱').bin = 20;
  add('完了').done = true;
  expect(candidates(data).map(t => t.key)).toEqual([a.key]);
  const blocked = [...data.tasks.filter(t => t !== a).map(t => t.key), 'deleted'];
  const result = propose(data, blocked.map(key => pick(key)), 550);
  expect(result.skipped).toEqual(blocked);
  expect(result.plan).toEqual(data);
  a.done = true;
  expect(candidates(data).map(t => t.key)).toEqual([b.key]);
});

test('手動の時刻・複数の配置・固定予定を守り、指定順に空きを使い、保存時にも再現する', () => {
  const { data, a, b, c, d } = demo();
  data.groups[1].ids.push(a.key);
  data.timing = { [a.key]: { minutes: 30, start: 660 } };
  data.currentWork = { key: a.key, day };
  data.fixed = [{ id: 'appointment', title: '外出', start: 720, end: 840 }];
  const before = structuredClone(data);
  const { plan, skipped } = propose(data, [pick(a.key, 60), pick(b.key), pick(c.key, 45), pick(d.key)], 620);
  expect(skipped).toEqual([]);
  expect(schedule(plan).map(r => [r.task.key, r.start])).toEqual([
    [b.key, 620], [a.key, 660], [c.key, 840], [d.key, 885],
  ]);
  expect(plan.groups.map(g => g.ids)).toEqual([[b.key, a.key], [a.key, c.key, d.key], []]);
  expect(plan.timing![a.key]).toEqual({ ...data.timing[a.key], step: pick(a.key).step });
  expect(plan.timing![c.key]).toEqual({ minutes: 45, step: pick(c.key).step, start: 840 });
  expect(plan.currentWork).toEqual(data.currentWork);
  expect(plan.fixed).toEqual(data.fixed);
  expect(data).toEqual(before);
  let raw: string | null = null;
  const storage = { getItem: () => raw, setItem: (_: string, value: string) => { raw = value; } };
  openPlanner(storage).save(plan);
  expect(schedule(openPlanner(storage).data!)).toEqual(schedule(plan));
});

test('既存の開始を動かさず、入らない項目を飛ばして次を試し、同じ作業は一度だけ追加する', () => {
  const { data, a, b, c, d } = demo();
  data.groups.splice(1);
  data.groups[0].end = '10:00';
  data.timing = { [a.key]: { start: 550, minutes: 30 } };
  const { plan, skipped } = propose(data, [pick(b.key), pick(c.key, 15), pick(d.key, 10), pick(c.key)], 540);
  expect(skipped).toEqual([b.key, d.key]);
  expect(plan.groups[0].ids).toEqual([a.key, c.key]);
  expect(schedule(plan).map(r => r.start)).toEqual([550, 580]);
  expect(plan.timing?.[b.key]).toBeUndefined();
  expect(plan.tasks.find(t => t.key === b.key)?.day).toBe(false);
});

test('ピンを外した配置の再利用で重複を作らず、既存の時刻が変わる場合は保留する', () => {
  const { data, a, b, c } = demo();
  data.groups[0].ids.unshift(b.key);
  data.groups[1].ids.push(c.key);
  const { plan, skipped } = propose(data, [pick(b.key), pick(c.key)], 540);
  expect(skipped).toEqual([b.key]);
  expect(plan.groups).toEqual(data.groups);
  expect(schedule(plan).map(r => [r.task.key, r.start])).toEqual([[a.key, 540], [c.key, 780]]);
});

test('提案に一手が含まれない場合は既存の手がかりを消さない', () => {
  const { data, a } = demo();
  data.timing = { [a.key]: { minutes: 25, step: 'ログイン画面を開く' } };
  const { plan } = propose(data, [{ key: a.key, minutes: 30, step: '' }], 500);
  expect(plan).toEqual(data);
});
