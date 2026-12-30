import { getPlan, periodAt, periodLabel, periodRows, periods } from './daily';
import { shiftDay } from './dates';
import type { Workspace } from './types';

export function dateTag(day: string, today: string) {
  if (day === today) return '今日';
  if (day === shiftDay(today, 1)) return '明日';
  const date = new Date(day + 'T12:00:00');
  return (date.getMonth() + 1) + '月' + date.getDate() + '日';
}

export type Upcoming = { id: string; title: string; when: string; taskId?: string; time?: string };

// The day board is the source of truth. Clock ticks can retire a displayed
// appointment, but must never complete a task or move the user's current step.
export function upcoming(data: Workspace, today: string, now: string): Upcoming[] {
  const plan = getPlan(data, today);
  const tasks = new Map(data.tasks.map(t => [t.id, t]));
  const placed = new Set(plan.items.filter(i => i.kind === 'task').map(i => i.taskId));
  const rows = periods.flatMap(p => periodRows(plan, p));
  const active = rows.findIndex(r => 'kind' in r && r.kind === 'task' && r.taskId === data.currentId);
  const result: Upcoming[] = [];
  const periodNow = periods.indexOf(periodAt(now));
  for (const [index, row] of rows.entries()) {
    if (result.length === 3) return result;
    if (row.time && row.time < now) continue;
    // Keep a fixed appointment even if work starts out of order.
    if (!('kind' in row)) {
      result.push({ ...row, when: row.time });
      continue;
    }
    if (index <= active || (!row.time && periods.indexOf(row.period) < periodNow)) continue;
    const when = row.time ?? periodLabel[row.period];
    if (row.kind === 'break') result.push({ ...row, when });
    else {
      const task = tasks.get(row.taskId);
      if (task && !task.doneOn) result.push({ ...row, title: task.title, when });
    }
  }

  // If there are few commitments, fill the remaining space with later steps
  // in this goal. Never invent a time or repeat a placement from the board.
  const current = data.tasks.findIndex(t => t.id === data.currentId);
  const later = data.tasks.slice(current + 1).filter(t => t.goalId === data.activeGoalId &&
    !t.doneOn && !placed.has(t.id) && (!t.day || t.day >= today));
  for (const task of later.slice(0, 3 - result.length)) {
    result.push({ id: task.id, taskId: task.id, title: task.title, when: task.day ? dateTag(task.day, today) : '次' });
  }
  return result;
}
