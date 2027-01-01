import type { Personal } from './personal';

type Task = Personal['tasks'][number];
type Slot = Personal['groups'][number];
type Work = { task: Task; slot: Slot };

// A task can be scheduled in several slots. Finishing it once closes all its
// placements, so it should also appear just once in the home switcher.
export function homePlan(data: Personal) {
  const candidates = new Map(data.tasks
    .filter(t => t.id !== 'root' && t.day && !t.done && !t.bin)
    .map(t => [t.key, t]));
  const queue: Work[] = [];
  for (const slot of data.groups) {
    for (const key of slot.ids) {
      const task = candidates.get(key);
      if (!task) continue;
      queue.push({ task, slot });
      candidates.delete(key);
    }
  }
  const selected = data.currentWork?.day === data.journal.day ? data.currentWork.key : null;
  const index = Math.max(0, queue.findIndex(w => w.task.key === selected));
  const current = queue[index];
  const next = queue.length > 1 ? queue[(index + 1) % queue.length] : undefined;

  // A previous report is only a way back in. Never reserve time without a choice.
  let resume: Task | undefined;
  let latest = '';
  let latestStamp = 0;
  if (!current) {
    for (const task of candidates.values()) {
      for (const report of task.reports ?? []) {
        const at = report.day + report.time;
        const stamp = report.savedAt ?? 0;
        if (report.day >= data.journal.day || !report.text.trim()) continue;
        if (at > latest || (at === latest && stamp > latestStamp)) {
          latestStamp = stamp;
          latest = at;
          resume = task;
        }
      }
    }
  }
  return { queue, current, next, resume };
}
