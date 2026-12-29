import { shiftDay, validDay } from './dates';
import { askNano } from './reportNano';
import type { Analysis, Change, ReportContext, Task } from './types';

// Changes are proposals. Never let a free-form label address an unrelated task.
const key = (s: string) => s.normalize('NFKC').toLowerCase().replace(/[\s「」『』。、.!！]/g, '').replace(/を?する$/, '');
const partial = /途中|まだ|一部|だけ|のみ|まで(?:は|が)?でき|進捗|ほぼ|大体|だいたい|てな[いか]|ていな[いか]|未完|できな|終わらな/;
const finished = /(?:終わった|終わりました|済んだ|できた|出来た|できました|終えた|やった|やり切った|済み|(?:完了|完成|終了)(?:に?した|しました|に?して)?)(?:です|だ)?(?:よ|ね|ぞ|な)?$/;
const isQuestion = (text: string) => /[?？]|(?:っけ|ですか|ますか|どう|どこまで|教えて|教えてください|したらいい|振り返りたい|見せて)[。！!]*$/.test(text);

function recall(ctx: ReportContext, text: string): Analysis {
  const { today, current, tasks, recent } = ctx;
  const day = text.includes('昨日') ? shiftDay(today, -1) : text.includes('今日') ? today : null;
  const last = recent.find(entry => !day || entry.day === day);
  const done = tasks.filter(task => task.doneOn && (!day || task.doneOn === day));
  const answers: string[] = [];
  if (last) answers.push(last.day + ' の報告「' + last.text + '」');
  if (done.length) answers.push('完了 ' + done.length + '件（' + done.slice(-3).map(t => t.title).join('、') + '）');
  if (!answers.length) answers.push((day ? day + ' の' : '') + '作業記録はまだありません。');
  if (current) answers.push('次は「' + current.title + '」から再開できます。' + (current.note && !last?.text.includes(current.note) ? ' ' + current.note : ''));
  return { question: true, changes: [], reply: answers.join('\n') };
}

function taskMatch(tasks: Task[], subject: string) {
  const label = key(subject);
  const exact = tasks.filter(task => key(task.title) === label);
  if (exact.length || label.length < 3) return exact.length === 1 ? exact[0] : undefined;
  const matches = tasks.filter(task => key(task.title).includes(label));
  return matches.length === 1 ? matches[0] : undefined;
}

// Calendar dates are local civil days; no conversion through UTC.
function dateIn(line: string, today: string) {
  const relative = line.match(/明後日|あさって|明日|あした|今日|きょう/);
  if (relative) {
    const offset = /明後日|あさって/.test(relative[0]) ? 2 : /明日|あした/.test(relative[0]) ? 1 : 0;
    return { raw: relative[0], day: shiftDay(today, offset) };
  }
  const weekday = line.match(/(来週の?)?([日月火水木金土])曜日?/);
  if (weekday) {
    const now = new Date(today + 'T12:00:00').getDay();
    const then = '日月火水木金土'.indexOf(weekday[2]);
    const delta = weekday[1] ? (then || 7) + 7 - (now || 7) : (then - now + 7) % 7;
    return { raw: weekday[0], day: shiftDay(today, delta) };
  }
  const date = line.match(/(?:(\d{4})[年/-])?(\d{1,2})[月/-](\d{1,2})日?/);
  if (date) {
    const md = '-' + date[2].padStart(2, '0') + '-' + date[3].padStart(2, '0');
    let day = (date[1] ?? today.slice(0, 4)) + md;
    if (!date[1] && day < today) day = (Number(today.slice(0, 4)) + 1) + md;
    if (validDay(day)) return { raw: date[0], day };
  }
}

function parseLine(ctx: ReportContext, line: string): Change {
  const { current, tasks, today } = ctx;
  const progress: Change = { kind: 'progress', title: line, taskId: current?.id };
  const when = dateIn(line, today);
  const explicitGoal = /^(?:新しい)?(?:目標|ゴール)(?:は|を|に|[:：])/;
  if (explicitGoal.test(line) || (/(?:たい|を目指す|を目標にする)(?:です|な)?$/.test(line) && (!when || /まで|には/.test(line)))) {
    const title = line.replace(explicitGoal, '').replace(/です$/, '').replace(/たいな$/, 'たい').trim();
    return title ? { kind: 'goal', title } : progress;
  }
  if (partial.test(line)) return progress;
  const body = (when ? line.replace(when.raw, '')
    .replace(/(?:に|へ)(?:(?:変更|延期|移動)(?:して|する)?|回す|回して|する|して)$/, '')
    .replace(/^(?:までに|には|に|は|の|から|中に)/, '') : line).trim();
  const complete = finished.test(body);
  const subject = body.replace(finished, '').replace(/^(?:次は|次に|まずは?|それから|あとで|これから)/, '')
    .replace(/(?:を|の)?(?:タスク|予定)に(?:入れて|追加して|追加)$/, '')
    .replace(/(?:の予定|する予定|するつもり|ところから|しなきゃ|しないと|だよ|です)$/, '')
    .replace(/[がはをにへ]$/, '').trim();
  const direct = /^(?:これ|それ|今の|現在の|この|作業中の)?(?:タスク|作業|予定|続き)?$/;
  const task = direct.test(subject) ? current : taskMatch(tasks, subject);
  if (complete) return task ? { kind: 'complete', title: task.title, taskId: task.id } : { kind: 'progress', title: line };
  if (task && when) return { kind: 'schedule', taskId: task.id, title: task.title, day: when.day };
  if (task || !subject || /疲れ|中断|休み|作業中|難しい|うまくいか|やめ|やらない|できない|しない$/.test(line)) return progress;
  if (when || /^(?:次は|次に|まず|これから)|(?:追加して|追加|入れて|予定|しなきゃ|しないと|する|く|る|す|む|う)$/.test(line)) {
    return { kind: 'task', title: subject, day: when?.day };
  }
  return progress;
}

function unique(ctx: ReportContext, changes: Change[]) {
  const result: Change[] = [];
  for (const change of changes) {
    if (change.kind === 'goal' && (result.some(c => c.kind === 'goal') || key(change.title) === key(ctx.goal?.title ?? ''))) continue;
    if (change.kind === 'schedule' && ctx.tasks.some(t => t.id === change.taskId && t.day === change.day)) continue;
    const prior = result.find(c => c.kind === change.kind && (change.taskId
      ? c.taskId === change.taskId
      : key(c.title) === key(change.title)));
    if (!prior) result.push(change);
    else if (change.kind === 'progress' && change.title !== prior.title) prior.title += '。' + change.title;
    else if (change.day) prior.day = change.day;
  }
  return result;
}

function activeContext(ctx: ReportContext): ReportContext {
  const inGoal = (t: Task) => t.goalId === ctx.goal?.id;
  const current = ctx.tasks.find(t => inGoal(t) && !t.doneOn && t.id === ctx.current?.id) ?? null;
  const tasks = ctx.tasks.filter(t => inGoal(t) && !t.doneOn && t.id !== current?.id);
  if (current) tasks.unshift(current);
  return { ...ctx, current, tasks, recent: ctx.recent.filter(r => !r.goalId || r.goalId === ctx.goal?.id || r.relatedGoalId === ctx.goal?.id) };
}

export function interpretLocal(context: ReportContext, text: string): Analysis {
  const input = text.trim();
  const ctx = activeContext(context);
  if (isQuestion(input)) return recall({ ...ctx, tasks: context.tasks.filter(t => t.goalId === ctx.goal?.id) }, input);
  const lines = input.normalize('NFKC').split(/[。!\n]+|[、,]\s*(?=明日|あした|明後日|今日|次は|次に|目標|来週|[月火水木金土日]曜)/)
    .map(s => s.trim()).filter(Boolean);
  const changes = unique(ctx, lines.map(s => parseLine(ctx, s)));
  const reply = !changes.length ? '予定やタスクに変更はありません。今回の報告を残せます。'
    : changes.some(c => c.kind === 'complete') ? 'お疲れさまです。完了した作業を確認しましょう。'
    : changes.some(c => c.kind === 'progress') ? '続きが分かるように、経過を残せます。'
    : '反映する内容を確認してください。';
  return { reply, changes, question: false };
}

export async function interpretNano(context: ReportContext, text: string, signal: AbortSignal, onProgress: (n: number) => void): Promise<Analysis> {
  const ctx = activeContext(context);
  const result = await askNano(ctx, text, signal, onProgress);
  if (isQuestion(text.trim()) || result.question) return { reply: result.reply, question: true, changes: [] };
  // A direct statement of partial progress must never become a completed task.
  if (result.changes.some(c => c.kind === 'complete') && partial.test(text)
    && !text.split(/[。、,！!\n]/).some(line => !partial.test(line) && finished.test(line.trim()))) {
    return { question: false, changes: [{ kind: 'progress', taskId: ctx.current?.id, title: text.trim() }],
      reply: '途中経過として残せます。' };
  }
  const changes = unique(ctx, result.changes);
  if (!changes.length) throw new Error('変更を読み取れませんでした。');
  return { ...result, changes };
}
