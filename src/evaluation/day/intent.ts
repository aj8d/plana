import { cases, type Sample } from './cases';
import { readIntent } from './intentNano';
import type { Intent } from './intentPlan';

// Only the scorer sees these values. Empty values mean no such request was
// made. In particular, do not estimate durations or allocate any time here.
const wishes: Record<string, Partial<Intent> & { ordered?: boolean }> = {
  '卒制と外出': { start: '10:00', end: '14:00', tasks: ['u1', 'u2'] },
  '夕方からの再開': { start: '19:00', end: '20:00', tasks: ['u2'], minutes: 30 },
  '手で入れた予定': { start: '09:00', end: '14:00', tasks: ['u2', 'u3'], minutes: 45 },
  '発表練習の順序': { start: '13:15', end: '18:00', tasks: ['u3', 'u2', 'u1'], ordered: true },
  '勉強の合間の休憩': { start: '09:00', end: '12:00', tasks: ['u1', 'u2'], minutes: 45, breakMinutes: 15 },
  '全部は入らない日': { start: '15:30', end: '16:15', tasks: ['u2'], priority: 'u2', minutes: 30 },
  '今日は休む': { rest: true },
};

export function expected(sample: Sample) {
  const fields = sample.wish ?? wishes[sample.name];
  if (!fields) throw new Error('判定条件がありません。');
  return {
    start: '', end: '', tasks: [] as string[], priority: '', minutes: 0, breakMinutes: 0, rest: false,
    ordered: false, ...fields,
  };
}

const labels = {
  start: '開始', end: '終了', tasks: '作業', order: '順序', priority: '優先',
  minutes: '作業時間', breakMinutes: '休憩', rest: '終日休養',
};
type Field = keyof typeof labels;
export type IntentReading = {
  index: number; round: number; ms: number; raw?: string; intent?: Intent;
  fields: Partial<Record<Field, { actual: string; wanted: string; ok: boolean; invalid: boolean; short: string }>>;
  error?: '取得' | '時間切れ' | '形式';
};

const time = (v: unknown) => typeof v === 'string' && (!v || /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(v));
const duration = (v: unknown) => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 1440;
const equal = (a: string[], b: string[]) => a.length === b.length && a.every((key, i) => key === b[i]);

export function grade(sample: Sample, raw: string): Pick<IntentReading, 'fields' | 'error' | 'intent'> {
  const fields: IntentReading['fields'] = {};
  let reply: Record<string, unknown>;
  try {
    reply = JSON.parse(raw);
    if (!reply || typeof reply !== 'object' || Array.isArray(reply)) return { fields, error: '形式' };
  } catch {
    return { fields, error: '形式' };
  }

  const goal = expected(sample);
  const title = (key: string) => sample.data.tasks.find(t => t.key === key)?.title || key;
  function render(field: Field, value: unknown) {
    if (value === undefined) return '欠落';
    if (field === 'tasks' || field === 'order') {
      if (Array.isArray(value) && value.every(v => typeof v === 'string')) {
        return value.length ? value.map(title).join(field === 'order' ? ' → ' : '、') : 'なし';
      }
    } else if (field === 'rest' && typeof value === 'boolean') {
      return value ? '休む' : '休まない';
    } else if (field === 'priority' && typeof value === 'string') {
      return value ? title(value) : '指定なし';
    } else if (typeof value === 'number' && (field === 'minutes' || field === 'breakMinutes')) {
      return value ? value + '分' : '指定なし';
    } else if (typeof value === 'string' && (field === 'start' || field === 'end')) {
      return value || '指定なし';
    }
    return '形式違い';
  }
  // Keep only small, validated values in the shared text. Unrecognised
  // strings stay on the local results screen, including unknown task IDs.
  function short(value: unknown): string {
    if (value === '') return 'なし';
    if (typeof value === 'boolean') return value ? 'あり' : 'なし';
    if (typeof value === 'number') return value ? String(value) : 'なし';
    if (typeof value === 'string' && (time(value) || /^u[1-3]$/.test(value))) return value;
    if (Array.isArray(value) && value.length <= 3 && value.every(v => typeof v === 'string' && /^u[1-3]$/.test(v))) {
      return value.join('>') || 'なし';
    }
    return '不明';
  }
  function check(field: Field, valid: boolean, same?: boolean) {
    const key = field === 'order' ? 'tasks' : field;
    fields[field] = {
      actual: render(field, reply[key]), wanted: render(field, goal[key]),
      ok: valid && (same ?? (reply[key] === goal[key])), invalid: !valid,
      short: valid ? short(reply[key]) : '?',
    };
  }

  // Score usable fields even if one field is missing. A task set and the
  // requested sequence are different questions, especially in the rehearsal.
  check('start', time(reply.start));
  check('end', time(reply.end));
  const keys = reply.tasks;
  const valid = Array.isArray(keys) && keys.every(k => typeof k === 'string');
  check('tasks', valid, valid && equal([...keys].sort(), [...goal.tasks].sort()));
  if (goal.ordered) check('order', valid, valid && equal(keys, goal.tasks));
  check('priority', typeof reply.priority === 'string');
  check('minutes', duration(reply.minutes));
  check('breakMinutes', duration(reply.breakMinutes));
  check('rest', typeof reply.rest === 'boolean');
  if (Object.values(fields).some(f => f.invalid)) return { fields, error: '形式' };
  // Every field has passed its type check. Keep the original values, even
  // when they differ from the expected ones, for the scheduling experiment.
  return { fields, intent: reply as Intent };
}

export async function measureIntent(index: number, round: number, signal: AbortSignal, sample = cases[index]): Promise<IntentReading> {
  const timeout = AbortSignal.timeout(60000);
  const start = performance.now();
  try {
    const raw = await readIntent(sample, AbortSignal.any([signal, timeout]));
    signal.throwIfAborted();
    timeout.throwIfAborted();
    const ms = performance.now() - start;
    return { index, round, ms, raw, ...grade(sample, raw) };
  } catch {
    signal.throwIfAborted();
    return { index, round, ms: performance.now() - start, fields: {}, error: timeout.aborted ? '時間切れ' : '取得' };
  }
}

export const exact = (r: IntentReading) => !r.error && Object.values(r.fields).every(f => f.ok);
export function differences(r: IntentReading) {
  return (Object.keys(r.fields) as Field[]).filter(k => !r.fields[k]!.ok)
    .map(k => ({ name: labels[k], ...r.fields[k]! }));
}

export function intentScores(rows: IntentReading[]) {
  const count = (test: (r: IntentReading) => boolean) => rows.filter(test).length + '/' + rows.length;
  return [
    ['完全一致', count(exact)],
    ['開始・終了', count(r => !!(r.fields.start?.ok && r.fields.end?.ok))],
    ['作業の選択', count(r => !!r.fields.tasks?.ok)],
    ['取得・形式エラー', rows.filter(r => r.error).length + '件'],
  ];
}

// A bounded vocabulary keeps the paste short even for 21 different replies.
// Never copy the raw model response, task titles, or the prompt.
export function brief(rows: IntentReading[]) {
  const [[, all], [, time], [, tasks]] = intentScores(rows);
  const failures = rows.filter(r => r.error && r.error !== '形式').length;
  const invalid = rows.filter(r => r.error === '形式').length;
  const lines = ['Nano希望 ' + all + ' 時刻' + time + ' 作業' + tasks + ' 取得失敗' + failures + ' 形式' + invalid];
  cases.forEach((_, index) => {
    const runs = rows.filter(r => r.index === index);
    if (!runs.length) return;
    const errors = new Map<string, number>();
    for (const r of runs) {
      const issues = differences(r).map(d => d.name);
      if (r.error) issues.unshift(r.error);
      for (const name of issues) errors.set(name, (errors.get(name) ?? 0) + 1);
    }
    const count = runs.filter(exact).length;
    const score = runs.length > 1 ? count + '/' + runs.length : count ? '○' : '×';
    let issues = [...errors].map(([name, n]) => name + (runs.length > 1 ? '×' + n : '')).join('・');
    if (runs.length === 1 && !runs[0].error) {
      const values = differences(runs[0]).map(d => d.name + '=' + d.short).join(' ');
      if (values.length <= 42) issues = values;
    }
    lines.push([String(index + 1), score, issues].filter(Boolean).join(' '));
  });
  return lines.join('\n');
}
