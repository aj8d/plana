import { describe, expect, test } from 'bun:test';
import { nextDay } from './day-plan';
import { findTask } from './model';
import {
  cueLabel, insertItem, loadOrderedPlan, makeCueItem, makeTaskItem, removeItem,
  setEffort, transferItems, updateCueItem, updateTaskItem, type OrderedPlan,
} from './ordered-plan';

const today = '2026-11-30';
const tomorrow = '2026-12-01';
const sample = () => loadOrderedPlan(null, null, today);
function legacyExample(day: string) {
  const { root, estimates } = sample();
  return { version: 1, root, estimates, slots: [
    { id: 'research', day, start: 540 as number | null, duration: 30, fixed: false },
    { id: 'works', day, start: 600, duration: 30, fixed: false },
    { id: 'design', day, start: 780, duration: 60, fixed: false },
  ] };
}
const itemIds = (plan: OrderedPlan, day = today) => plan.days[day]?.map(item => item.id) ?? [];
const item = (plan: OrderedPlan, id: string, day = today) => plan.days[day]?.find(row => row.id === id);

describe('順番で組み立てる今日のプラン', () => {
  test('初回は時刻入力なしのサンプルを開き、保存後は端末の日付が変わっても再生成しない', () => {
    const plan = sample();
    expect(itemIds(plan)).toEqual(['research', 'cue-dinner', 'works', 'design']);
    expect(item(plan, 'works')).toMatchObject({ start: '', cueId: 'cue-dinner', done: false });
    expect(nextDay(today)).toBe(tomorrow);
    const reloaded = loadOrderedPlan(JSON.stringify(plan), JSON.stringify(legacyExample(tomorrow)), tomorrow);
    expect(reloaded).toEqual(plan);
    expect(itemIds(reloaded, tomorrow)).toEqual([]);
  });

  test('旧ホームの時刻順、日付、作業名、メモ、所要時間を維持し、新しいきっかけを注入しない', () => {
    const legacy = legacyExample(today);
    legacy.root.children[0]!.title = '選ぶ作業';
    legacy.root.children[0]!.note = '途中までできた';
    legacy.root.children[0]!.completed = true;
    const [research, works, design] = legacy.slots;
    legacy.slots = [{ ...works!, start: 600, duration: 45 }, { ...design!, start: null }, { ...research!, start: 0 },
      { ...works!, start: 60, fixed: true, day: tomorrow }];
    const plan = loadOrderedPlan('{', JSON.stringify(legacy), tomorrow);
    expect(plan.root).toEqual(legacy.root);
    expect(plan.estimates).toEqual(legacy.estimates);
    expect(plan.efforts).toEqual({});
    expect(setEffort(plan, 'works', 'medium')).toBe(plan);
    expect(itemIds(plan)).toEqual(['research', 'works', 'design']);
    expect(item(plan, 'research')).toMatchObject({ start: '00:00' });
    expect(item(plan, 'works')).toMatchObject({ start: '10:00', done: true, duration: 45 });
    expect(item(plan, 'design')).toMatchObject({ start: '' });
    expect(item(plan, 'works', tomorrow)).toMatchObject({ start: '01:00', duration: 30 });
    expect(loadOrderedPlan(JSON.stringify(plan), null, tomorrow)).toEqual(plan);
  });

  test('移行時に読めない旧予定があっても同じ目標の他の予定とメモを残す', () => {
    const legacy = legacyExample(today);
    legacy.root.note = '旧ホームの記録';
    const slots = [...legacy.slots, null, { ...legacy.slots[0], day: '2026-02-31' }];
    const plan = loadOrderedPlan(null, JSON.stringify({ ...legacy, slots }), today);
    expect(plan.root.note).toBe('旧ホームの記録');
    expect(Object.keys(plan.days)).toEqual([today]);
    expect(itemIds(plan)).toEqual(['research', 'works', 'design']);
    expect(loadOrderedPlan(null, '{', today)).toEqual(sample());
  });

  test('挿入・並べ替え・完了は時刻や他の作業を変更せず、同じ位置のドロップはUndoに積まない', () => {
    let plan = sample();
    plan = updateTaskItem(plan, today, 'works', { start: '14:07', done: true });
    plan = insertItem(plan, today, makeTaskItem('outline'), 'works');
    plan = insertItem(plan, today, makeTaskItem('works'), 'research');
    expect(itemIds(plan)).toEqual(['works', 'research', 'cue-dinner', 'outline', 'design']);
    expect(item(plan, 'works')).toMatchObject({ done: true, start: '14:07', cueId: 'cue-dinner' });
    expect(findTask(plan.root, 'works')!.completed).toBe(false);
    for (const anchor of ['research', 'works', 'missing']) {
      expect(insertItem(plan, today, makeTaskItem('works'), anchor)).toBe(plan);
    }
    expect(insertItem(plan, today, makeTaskItem('design'))).toBe(plan);
    expect(insertItem(plan, today, makeTaskItem('missing'))).toBe(plan);
  });

  test('きっかけを明示した作業だけを関連付け、自分の完了や不正な時刻を指定できない', () => {
    let plan = sample();
    const time = makeCueItem('time', '19:00');
    const previous = makeCueItem('completion', 'works');
    plan = insertItem(plan, today, time, 'research');
    plan = insertItem(plan, today, previous, 'design');
    expect(item(plan, 'research')).toMatchObject({ cueId: null });
    expect(cueLabel(time, plan.root)).toBe('19:00になったら');
    expect(cueLabel(previous, plan.root)).toContain('作品を3つ選ぶ');
    plan = updateTaskItem(plan, today, 'design', { cueId: previous.id });
    expect(updateTaskItem(plan, today, 'works', { cueId: previous.id })).toBe(plan);
    expect(updateTaskItem(plan, today, 'research', { start: '24:09' })).toBe(plan);
    expect(updateCueItem(plan, today, time.id, 'time', '19:60')).toBe(plan);
    expect(insertItem(plan, today, { ...time, id: 'works' })).toBe(plan);
    plan = updateCueItem(plan, today, previous.id, 'completion', 'design');
    expect(item(plan, 'design')).toMatchObject({ cueId: null });
    plan = updateTaskItem(plan, today, 'research', { cueId: time.id });
    plan = removeItem(plan, today, time.id);
    expect(item(plan, 'research')).toMatchObject({ cueId: null });
    plan = removeItem(plan, today, 'research');
    expect(findTask(plan.root, 'research')).toBeDefined();
  });

  test('一括移動で相対順と一緒に運んだきっかけを保ち、別日の同一作業は上書きしない', () => {
    const original = insertItem(sample(), tomorrow, { ...makeTaskItem('design'), start: '08:30' });
    const plan = transferItems(original, today, tomorrow, ['works', 'design', 'cue-dinner']);
    expect(itemIds(plan)).toEqual(['research', 'design']);
    expect(itemIds(plan, tomorrow)).toEqual(['design', 'cue-dinner', 'works']);
    expect(item(plan, 'works', tomorrow)).toMatchObject({ cueId: 'cue-dinner' });
    expect(item(plan, 'design', tomorrow)).toMatchObject({ start: '08:30' });
    expect(itemIds(original)).toHaveLength(4);
    expect(transferItems(plan, today, tomorrow, ['design'])).toBe(plan);
    const returned = transferItems(plan, tomorrow, today, ['works']);
    expect(item(returned, 'works')).toMatchObject({ cueId: null });
  });

  test('きっかけのみを別日へ運ぶと残った作業の関連を解除し、同名のきっかけを誤って引き継がない', () => {
    const plan = sample();
    const moved = transferItems(plan, today, tomorrow, ['cue-dinner']);
    expect(item(moved, 'works')).toMatchObject({ cueId: null });
    const withOtherCue = insertItem(plan, tomorrow, { id: 'cue-dinner', kind: 'cue', cueType: 'routine', value: '帰宅したら' });
    const taskMoved = transferItems(withOtherCue, today, tomorrow, ['cue-dinner', 'works']);
    expect(item(taskMoved, 'works', tomorrow)).toMatchObject({ cueId: null });
    expect(item(taskMoved, 'cue-dinner', tomorrow)).toMatchObject({ value: '帰宅したら' });
  });

  test('負担は独立した作業の設定、完了と開始時刻はその日ごとの設定', () => {
    let plan = insertItem(sample(), tomorrow, makeTaskItem('works'));
    const estimates = { ...plan.estimates };
    plan = setEffort(plan, 'works', 'heavy');
    plan = updateTaskItem(plan, today, 'works', { done: true, start: '08:12' });
    expect(plan.efforts.works).toBe('heavy');
    expect(plan.estimates).toEqual(estimates);
    expect(item(plan, 'works', tomorrow)).toMatchObject({ done: false, start: '' });
    expect(itemIds(plan)).toEqual(['research', 'cue-dinner', 'works', 'design']);
  });

  test('保存された一部の行が不正でも読めるメモや並びを回収する', () => {
    const plan = sample();
    plan.days[today] = [makeTaskItem('missing'), { ...makeTaskItem('works'), cueId: 'absent' }, makeTaskItem('works')];
    const recovered = loadOrderedPlan(JSON.stringify(plan), null, today);
    expect(itemIds(recovered)).toEqual(['works']);
    expect(item(recovered, 'works')).toMatchObject({ cueId: null });
    expect(recovered.root).toEqual(plan.root);
  });
});
