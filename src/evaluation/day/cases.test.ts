import { expect, test } from 'bun:test';
import { proposeDay, unassignedCandidates } from '../../tabs/dayProposal';
import { clock, schedule } from '../../tabs/timePlan';
import { cases } from './cases';

const work = (key: string, start: number, minutes = 30) => ({ key, start, minutes });

test('7例すべてに、実際のボードで希望どおりに組める解がある', () => {
  const solutions = [
    [work('u2', 600, 90), work('u1', 690, 150)],
    [work('u2', 1170)],
    [work('u2', 540, 45), work('u3', 660, 45)],
    [work('u3', 795), work('u2', 825), work('u1', 855)],
    [work('u2', 540, 45), work('u1', 600, 45)],
    [work('u2', 945)],
    [],
  ];
  expect(cases).toHaveLength(solutions.length);
  cases.forEach(({ data, now, check }, i) => {
    const rows = solutions[i];
    const slots = rows.map(r => ({ name: '作業' + r.key, start: r.start, end: r.start + r.minutes }));
    const { plan, skipped } = proposeDay(data, {
      slots: slots.map(s => ({ name: s.name, start: clock(s.start), end: clock(s.end) })),
      items: rows.map((r, j) => ({ key: r.key, minutes: r.minutes, slot: slots[j].name, step: '始める' })),
    }, now);
    expect(skipped).toEqual([]);
    const existing = schedule(data).map(r => r.task.key);
    const added = schedule(plan).filter(r => !existing.includes(r.task.key))
      .map(r => work(r.task.key, r.start!, r.minutes));
    expect(added).toEqual(rows);
    expect(check(slots, added)).toEqual([]);
    if (rows.length) expect(check([], [])).not.toEqual([]);
  });
});

test('外出前の2件は任意の順番でよいが、早すぎる枠や遅い作業は指摘する', () => {
  const { check } = cases[0];
  const rows = [work('u1', 600), work('u2', 630)];
  expect(check([{ name: '朝', start: 600, end: 660 }], rows)).toEqual([]);
  expect(check([{ name: '朝', start: 599, end: 660 }], rows)).toHaveLength(1);
  expect(check([], [rows[0], work('u2', 811)])).toHaveLength(1);
});

test('再開の手掛かりと手動の予定は本番の候補抽出を通る', () => {
  expect(unassignedCandidates(cases[1].data).find(t => t.key === 'u2')?.last).toContain('送信ボタン');
  expect(cases[1].check([], [work('u1', 1140)])).not.toEqual([]);
  expect(unassignedCandidates(cases[2].data).map(t => t.key)).toEqual(['u2', 'u3']);
  expect(cases[2].check([], [work('u2', 540, 44), work('u3', 660, 45)])).toHaveLength(1);
});

test('回答の配列順ではなく実際の開始時刻で順序と休憩を判定する', () => {
  const rehearsal = cases[3].check;
  expect(rehearsal([], [work('u1', 900), work('u2', 870), work('u3', 840)])).toEqual([]);
  expect(rehearsal([], [work('u3', 840), work('u2', 900), work('u1', 870)])).toHaveLength(1);
  const study = cases[4].check;
  expect(study([], [work('u1', 600, 45), work('u2', 540, 45)])).toEqual([]);
  expect(study([], [work('u1', 599, 45), work('u2', 540, 45)])).toHaveLength(1);
});

test('詰め込みと、休養日の空の時間帯も検出する', () => {
  expect(cases[5].check([], [work('u2', 930), work('u3', 960, 15)])).toHaveLength(1);
  expect(cases[6].check([{ name: '朝', start: 540, end: 600 }], [])).toHaveLength(1);
  expect(cases[6].check([], [work('u1', 540)])).toHaveLength(1);
});
