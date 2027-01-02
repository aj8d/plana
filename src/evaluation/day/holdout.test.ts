import { expect, test } from 'bun:test';
import { cases, type Sample } from './cases';
import { holdout } from './holdout';
import { expected, exact, grade } from './intent';
import { assessPlana } from './measure';
import { planIntent } from './intentPlan';

test('新規20例は従来の7例と独立し、明示した作業・時間・順序を元のボードで実現できる', () => {
  expect(holdout).toHaveLength(20);
  for (const field of ['name', 'note'] as const) {
    expect(new Set([...cases, ...holdout].map(s => s[field])).size).toBe(27);
  }
  expect(holdout.filter(s => s.wish?.ordered).length).toBeGreaterThanOrEqual(5);
  expect(holdout.filter(s => s.wish?.priority).length).toBeGreaterThanOrEqual(5);
  for (const [index, sample] of holdout.entries()) {
    const data = structuredClone(sample.data);
    const { ordered, ...answer } = expected(sample);
    const raw = JSON.stringify(answer);
    expect(exact({ ...grade(sample, raw), index, round: 1, ms: 0 })).toBe(true);
    const { proposal } = planIntent(sample.data, sample.now, answer);
    const result = assessPlana(sample, proposal);
    expect(result.plana?.issues).toEqual([]);
    expect(sample.data).toEqual(data);
    if (ordered) {
      const wrong = { ...answer, tasks: [...answer.tasks].reverse() };
      expect(grade(sample, JSON.stringify(wrong)).fields.order?.ok).toBe(false);
      expect(assessPlana(sample, planIntent(data, sample.now, wrong).proposal).plana?.issues.length).toBeGreaterThan(0);
    }
    if (answer.priority) {
      const wrong = { ...answer, priority: '' };
      expect(grade(sample, JSON.stringify(wrong)).fields.priority?.ok).toBe(false);
    }
  }
});

test('禁止した作業の追加は件数が合っていても違反として残る', () => {
  const sample: Sample = holdout.find(s => s.forbidden?.length && !s.wish?.rest)!;
  const { data, now } = sample;
  const response = { ...expected(sample), tasks: [sample.forbidden![0]] };
  const result = assessPlana(sample, planIntent(data, now, response).proposal);
  expect(result.plana?.tags).toContain('禁止');
});
