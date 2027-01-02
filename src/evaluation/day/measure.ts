import { NanoReplyError } from '../../roadmap/nano';
import { suggestDay } from '../../tabs/assistantNano';
import { proposeDay, unassignedCandidates, type DayProposal } from '../../tabs/dayProposal';
import { clock, schedule } from '../../tabs/timePlan';
import { cases, type Issue, type Sample } from './cases';

type Block = { name: string; start: number; end: number };
type Row = { key: string; slot: string; start: number; minutes: number; step: string };
type View = { slots: Block[]; rows: Row[]; issues: string[]; omitted: string[] };
export type PlanResult = { plana?: View & { tags: Issue['tag'][] }; rejection?: string };
export type Comparison = PlanResult & { nano: View };
export const ratings = ['そのまま使える', '少し直す', '組み直す'] as const;
export type Reading = {
  index: number; round: number; ms: number; raw?: string; result?: Comparison; error?: string;
  rating?: typeof ratings[number];
};

function block({ name, start, end }: DayProposal['slots'][number]): Block {
  const minute = (s: string) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3));
  return { name, start: minute(start), end: minute(end) };
}

function assess(sample: Sample, slots: Block[], rows: Row[], occupied: Block[]) {
  const issues = sample.check(slots, rows);
  if (rows.some(r => sample.forbidden?.includes(r.key))) {
    issues.push({ tag: '禁止', message: '明示的に除外された作業が入っています。' });
  }
  const reserved = [...occupied, ...(sample.data.fixed ?? []).map(f => ({ ...f, name: f.title }))];
  for (const [i, slot] of slots.entries()) {
    if (slot.start < sample.now) issues.push({ tag: '時間外', message: '「' + slot.name + '」の開始が現在時刻より前です。' });
    if (i && slots[i - 1].start > slot.start) issues.push({ tag: '順序', message: '時間帯が開始順に並んでいません。' });
    for (const other of reserved) {
      if (slot.start < other.end && other.start < slot.end) {
        issues.push({ tag: '重複', message: '「' + slot.name + '」が「' + other.name + '」と重なります。' });
      }
    }
    reserved.push(slot);
  }
  return issues;
}

// The model specifies the order and duration within a slot, not a start time
// per task. Check its budget independently of Plana's ability to drop tasks.
// The one occupied slot in these fixtures has no free time.
export function compare(sample: Sample, reply: DayProposal): Comparison {
  const { data } = sample;
  const occupied = data.groups.filter(g => g.ids.length).map(block);
  const slots = reply.slots.map(block);
  const byName = new Map([...slots, ...occupied].map(s => [s.name, s]));
  const before = schedule(data);
  const cursors = new Map(before.map(r => [r.slot.name, r.start! + r.minutes]));
  const overflows = new Set<string>();
  const rows = reply.items.map(item => {
    const slot = byName.get(item.slot)!; // Checked by suggestDay.
    const start = cursors.get(slot.name) ?? slot.start;
    const end = start + item.minutes;
    if (end > slot.end) overflows.add('「' + slot.name + '」に作業が収まりません。');
    cursors.set(slot.name, end);
    return { ...item, start };
  });
  const issues = assess(sample, slots, rows, occupied).map(issue => issue.message);
  const nano = { slots, rows, issues: [...issues, ...overflows], omitted: [] };
  return { nano, ...assessPlana(sample, reply) };
}

// Use the same board and end-result checks for both scheduling experiments.
export function assessPlana(sample: Sample, reply: DayProposal): PlanResult {
  const { data, now } = sample;
  const occupied = data.groups.filter(g => g.ids.length).map(block);
  const before = schedule(data);
  let applied;
  try {
    applied = proposeDay(data, reply, now);
  } catch (error) {
    return { rejection: error instanceof Error ? error.message : '案を表示できませんでした。' };
  }
  const { plan, skipped } = applied;
  const placed = schedule(plan);
  const newSlots = plan.groups.filter(g => !data.groups.some(old => old.id === g.id)).map(block);
  const added = placed.filter(r => !before.some(old => old.task.key === r.task.key));
  const visible = added.flatMap(r => r.start == null ? [] : [{
    key: r.task.key, slot: r.slot.name, start: r.start, minutes: r.minutes,
    step: plan.timing?.[r.task.key]?.step ?? '',
  }]);
  const issues = assess(sample, newSlots, visible, occupied);
  if (added.length !== visible.length) issues.push({ tag: '未配置', message: '時刻の決まらない作業があります。' });
  for (const row of before) {
    const after = placed.find(r => r.task.key === row.task.key);
    if (!after || after.start !== row.start || after.minutes !== row.minutes || after.slot.id !== row.slot.id) {
      issues.push({ tag: '既存変更', message: '登録済みの「' + row.task.title + '」が変わりました。' });
    }
  }
  return { plana: {
    slots: newSlots, rows: visible, omitted: skipped,
    issues: issues.map(i => i.message), tags: [...new Set(issues.map(i => i.tag))],
  } };
}

export async function measure(index: number, round: number, signal: AbortSignal): Promise<Reading> {
  const sample = cases[index];
  const { data, now, note } = sample;
  const result: Reading = { index, round, ms: 0 };
  const input = { now, note, items: unassignedCandidates(data), groups: data.groups, fixed: data.fixed ?? [] };
  const timeout = AbortSignal.timeout(60000);
  const start = performance.now();
  try {
    const reply = await suggestDay(input, AbortSignal.any([signal, timeout]), text => {
      result.raw = text.length > 8000 ? text.slice(0, 8000) + '…（省略）' : text;
    });
    result.ms = performance.now() - start;
    result.result = compare(sample, reply);
  } catch (error) {
    signal.throwIfAborted();
    result.ms = performance.now() - start;
    result.error = timeout.aborted ? '60秒以内に回答がありませんでした。'
      : result.raw === undefined ? 'Chrome から回答を取得できませんでした。'
      : error instanceof SyntaxError ? '回答のJSONを読み取れませんでした。'
      : error instanceof NanoReplyError ? error.message : '回答を検証できませんでした。';
  }
  return result;
}

export const seconds = (ms: number) => (ms / 1000).toFixed(2) + '秒';
export const interval = ({ start, end }: { start: number; end: number }) => clock(start) + '–' + clock(end);
export const matched = (reading: Reading, side: 'nano' | 'plana') => reading.result?.[side]?.issues.length === 0;

export function scores(readings: Reading[]) {
  const matches = (side: 'nano' | 'plana') => readings.filter(r => matched(r, side)).length + ' / ' + readings.length;
  const times = readings.filter(r => r.raw !== undefined).map(r => r.ms).sort((a, b) => a - b);
  const middle = Math.floor(times.length / 2);
  return [
    ['Nanoの条件一致', matches('nano')],
    ['Planaの条件一致', matches('plana')],
    ['取得・形式エラー', readings.filter(r => r.error).length + '件'],
    ['応答の中央値', times.length ? seconds((times[middle] + times[Math.floor((times.length - 1) / 2)]) / 2) : '—'],
  ];
}

export function context({ data, expected }: Sample) {
  const candidates = unassignedCandidates(data);
  const rows = [['候補', candidates.map(t => t.title).join(' ／ ')]];
  for (const item of candidates) {
    if (item.last) rows.push(['前回の報告', item.title + '　' + item.last.replaceAll('\n', ' ')]);
  }
  for (const fixed of data.fixed ?? []) rows.push(['固定予定', interval(fixed) + '　' + fixed.title]);
  for (const row of schedule(data)) rows.push(['配置済み', interval(block(row.slot)) + '　' + row.task.title]);
  return [...rows, ['判定条件', expected]];
}

export function describe(sample: Sample, view: View, side: 'nano' | 'plana') {
  const title = (key: string) => sample.data.tasks.find(task => task.key === key)?.title ?? key;
  const lines = view.slots.map(s => interval(s) + '　' + s.name);
  for (const row of view.rows) {
    const when = side === 'nano' ? row.slot : interval({ start: row.start, end: row.start + row.minutes });
    lines.push(when + '　' + title(row.key) + '（' + row.minutes + '分）', '最初に　' + row.step);
  }
  if (!lines.length) lines.push('新しい時間帯・作業なし');
  if (view.omitted.length) lines.push('配置できず除外　' + view.omitted.map(title).join('、'));
  return lines;
}

export const methodology = 'エラーも含めた全試行が分母です。Nanoの各作業は枠の先頭から回答順に並べて判定します。Planaは実際の配置を判定します。';
export function report(readings: Reading[]) {
  const lines = [
    'Plana　今日の予定　Gemini Nano の測定結果　' + readings.length + '件',
    methodology,
    '応答時間はセッション準備を含み、事前のダウンロードを除きます。中央値は回答が返った試行のみです。',
    '最初の一手の質や実際に使いたいかは自動採点に含めません。',
    ...scores(readings).map(parts => parts.join('　')),
  ];
  for (const reading of readings) {
    const { index, round, ms, result, raw, error, rating } = reading;
    const sample = cases[index];
    lines.push('', (index + 1) + '. ' + sample.name + '　' + round + '回目　' + clock(sample.now) + '時点　' + seconds(ms),
      sample.note, ...context(sample).map(parts => parts.join('　')));
    lines.push('候補ID　' + unassignedCandidates(sample.data).map(t => t.key + ' ' + t.title).join(' ／ '));
    if (error) lines.push('エラー　' + error);
    if (result) {
      for (const side of ['nano', 'plana'] as const) {
        const view = result[side];
        lines.push((side === 'nano' ? 'Nanoの回答' : 'Planaの表示') + '　' +
          (!view ? '案を表示できず' : view.issues.length ? '条件外' : '条件一致'));
        if (view) lines.push(...describe(sample, view, side), ...view.issues);
        else if (result.rejection) lines.push(result.rejection);
      }
    }
    if (rating) lines.push('使いやすさ　' + rating);
    if (raw !== undefined) lines.push('Nanoの原文　' + raw);
  }
  return lines.join('\n');
}
