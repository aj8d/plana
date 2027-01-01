import { expect, test } from 'bun:test';
import { addRoadmap, blankPlanner, openPlanner } from './personal';
import { clock, reschedule, schedule } from './timePlan';

const day = '2027-01-05';
const now = 10 * 60 + 45;

function demo() {
  const data = addRoadmap(blankPlanner(day), day, {
    goal: '卒制', purpose: '', steps: ['実装', 'テスト', '報告', '発表'], current: 0,
    action: '実装', target: '', period: 'morning', closeEarlier: false,
  });
  const [, a, b, c, d] = data.tasks.map(task => task.key);
  data.tasks.slice(1).forEach(task => { task.day = true; });
  data.groups[0].ids.push(b);
  data.timing = {
    [a]: { start: 630, minutes: 30, step: '送信処理をつなぐ' },
    [b]: { start: 660, minutes: 30 },
  };
  data.fixed = [{ id: 'out', title: '外出', start: 720, end: 840 }];
  return { data, a, b, c, d };
}

test('候補の最初の配置を使い、完了・削除済みのタスクは含めない', () => {
  const { data, a, b, c, d } = demo();
  data.groups[1].ids.push(a, c, d);
  data.tasks[3].done = true;
  data.tasks[4].bin = 1;
  data.timing = undefined;
  const rows = schedule(data);
  expect(rows.map(r => [r.task.key, r.start, r.minutes])).toEqual([[a, 540, 30], [b, 570, 30]]);
  expect(rows[0].slot).toBe(data.groups[0]);
  expect(clock(5)).toBe('00:05');
  expect(clock(1440)).toBe('24:00');
});

test('指定時刻と重なる固定予定を順に避け、時間帯をまたいでも二重に割り当てない', () => {
  const { data, b, c } = demo();
  data.groups[0].end = '16:00';
  data.groups[1].ids.push(c);
  data.timing![b].start = 710;
  data.fixed!.unshift({ id: 'break', title: '休憩', start: 830, end: 850 });
  const original = structuredClone(data);
  expect(schedule(data).map(r => r.start)).toEqual([630, 850, 880]);
  expect(data).toEqual(original);
});

test('枠の不足や時刻未設定で配置できない場合も一覧に残し、別の時間帯へ送らない', () => {
  const { data, b, c, d } = demo();
  data.timing![b].minutes = 61;
  data.groups[1].ids.push(c);
  data.groups[1].start = data.groups[1].end = '';
  data.groups[2].ids.push(d);
  expect(schedule(data).map(r => r.start)).toEqual([630, null, null, 1140]);
});

test('10:45 から残り30分なら後続は11:15。固定予定の直前まで使えて確認は不要', () => {
  const { data, a } = demo();
  const original = structuredClone(data);
  const { plan, confirm, blocked } = reschedule(data, a, now, 30);
  expect({ confirm, blocked }).toEqual({ confirm: false, blocked: false });
  expect(schedule(plan).map(r => r.start)).toEqual([645, 675]);
  expect(plan.timing![a].step).toBe('送信処理をつなぐ');
  expect(plan.groups).toEqual(data.groups);
  expect(reschedule(data, a, now, 45).confirm).toBe(false);
  expect(data).toEqual(original);
});

test('残り60分なら12時からの外出後の14時を提案し、順序と時刻が保存後も一致する', () => {
  const { data, a, b, c, d } = demo();
  data.groups[0].ids.push(c);
  data.groups[1].ids.push(d);
  const original = structuredClone(data);
  const { plan, confirm, blocked } = reschedule(data, a, now, 60);
  expect({ confirm, blocked }).toEqual({ confirm: true, blocked: false });
  expect(plan.groups.map(g => g.ids)).toEqual([[a], [b, c, d], []]);
  expect(schedule(plan).map(r => r.start)).toEqual([645, 840, 870, 900]);
  expect(plan.fixed).toEqual(data.fixed);
  let raw: string | null = null;
  const storage = { getItem: () => raw, setItem: (_: string, value: string) => { raw = value; } };
  openPlanner(storage).save(plan);
  const loaded = openPlanner(storage).data!;
  expect(schedule(loaded)).toEqual(schedule(plan));
  expect(loaded.journal.entries[day].find(r => r.key === b)?.slot).toBe('午後');
  expect(data).toEqual(original);
});

test('同じ時間帯の中でも休憩に重なれば確認し、後続を休憩の後へ送る', () => {
  const { data, a } = demo();
  data.groups[0].end = '16:00';
  const result = reschedule(data, a, now, 60);
  expect(result.confirm).toBe(true);
  expect(schedule(result.plan).map(r => r.start)).toEqual([645, 840]);
  expect(result.plan.groups).toEqual(data.groups);
});

test('前の行には触れず、残り時間を短くしても後続の開始を早めない', () => {
  const { data, a, b, c } = demo();
  data.groups[0].ids.push(c);
  const { plan, blocked } = reschedule(data, b, 665, 5);
  expect(blocked).toBe(false);
  expect(plan.timing![a]).toEqual(data.timing![a]);
  expect(schedule(plan).map(r => r.start)).toEqual([630, 665, 690]);
});

test('作業中の衝突、移動先不足、後続の手動配置を越える変更は部分反映しない', () => {
  const { data, a, b, c } = demo();
  data.groups[0].end = '15:00';
  function checkBlocked(key: string, remaining: number) {
    const original = structuredClone(data);
    const result = reschedule(data, key, now, remaining);
    expect(result).toEqual({ plan: original, confirm: false, blocked: true });
    expect(data).toEqual(original);
  }
  checkBlocked(a, 90);
  checkBlocked(b, 5);
  checkBlocked('deleted', 15);
  data.groups[0].end = '12:00';
  data.groups[0].ids.push(c);
  data.groups[1].ids.push(c);
  checkBlocked(a, 60);
  data.groups[1].end = '14:30';
  checkBlocked(a, 60);
  data.groups[1].ids = [];
  data.groups.pop();
  checkBlocked(a, 60);
});
