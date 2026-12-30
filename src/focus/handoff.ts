import type { Change, Review, Handoff, Task, Workspace } from './types';

export const handoffLabels = { result: 'できたこと', paused: '止まったところ', next: '次の一手' };
export const fields = Object.keys(handoffLabels) as (keyof Handoff)[];
export const blankHandoff: Handoff = { result: '', paused: '', next: '' };

export function noteText(handoff: Handoff) {
  return fields.filter(k => handoff[k]).map(k => handoffLabels[k] + '　' + handoff[k]).join('\n');
}

export function snapshot(task: Task, change: Change, target: string): Review {
  return {
    taskId: task.id, taskTitle: task.title, target,
    result: change.handoff?.result.trim() ?? change.title,
    paused: change.handoff?.paused.trim() ?? '',
    next: change.handoff?.next.trim() ?? '',
    met: target ? change.met : undefined,
  };
}

export function latestReview(data: Workspace, task: Task | null) {
  if (!task) return;
  for (const entry of data.reports) {
    const review = entry.reviews?.find(item => item.taskId === task.id);
    // A manual edit to the note always takes precedence over a prior summary.
    if (review) {
      // Reports without structured fields store their result as a plain note.
      const plain = !review.paused && !review.next && review.result === task.note;
      return plain || noteText(review) === task.note ? { review, day: entry.day } : undefined;
    }
  }
}

export function validReview(review: Review) {
  return [review.taskId, review.taskTitle, review.target, ...fields.map(k => review[k])].every(v => typeof v === 'string')
    && (review.met === undefined || typeof review.met === 'boolean');
}
