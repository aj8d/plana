import { askNano } from './reportNano';
import type { Analysis, Change, ReportContext, Task } from './types';

// Changes are proposals. Never let a free-form label address an unrelated task.
const key = (s: string) => s.normalize('NFKC').toLowerCase().replace(/[\s「」『』。、.!！]/g, '').replace(/を?する$/, '');
const partial = /途中|まだ|一部|だけ|のみ|まで(?:は|が)?でき|進捗|ほぼ|大体|だいたい|てな[いか]|ていな[いか]|未完|できな|終わらな/;
const finished = /(?:終わった|終わりました|済んだ|できた|出来た|できました|終えた|やった|やり切った|済み|(?:完了|完成|終了)(?:に?した|しました|に?して)?)(?:です|だ)?(?:よ|ね|ぞ|な)?$/;
const isQuestion = (text: string) => /[?？]|(?:っけ|ですか|ますか|どう|どこまで|教えて|教えてください|したらいい|振り返りたい|見せて)[。！!]*$/.test(text);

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

export async function interpretNano(context: ReportContext, text: string, signal: AbortSignal, onProgress: (n: number) => void): Promise<Analysis> {
  const ctx = activeContext(context);
  const result = await askNano(ctx, text, signal, onProgress);
  if (isQuestion(text.trim()) || result.question) return { reply: result.reply, question: true, changes: [] };
  // A direct statement of partial progress must never become a completed task.
  if (result.changes.some(c => c.kind === 'complete') && partial.test(text)
    && !text.split(/[。、,！!\n]/).some(line => !partial.test(line) && finished.test(line.trim()))) {
    const handoff = result.changes.find(c => c.kind === 'complete' && c.taskId === ctx.current?.id)?.handoff;
    return { question: false, changes: [{ kind: 'progress', taskId: ctx.current?.id, title: text.trim(), ...(handoff && { handoff }) }],
      reply: '途中経過として残せます。' };
  }
  return { ...result, changes: unique(ctx, result.changes) };
}
