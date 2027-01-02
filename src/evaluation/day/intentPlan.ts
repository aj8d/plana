import type { Personal } from '../../tabs/personal';
import { unassignedCandidates, type DayProposal } from '../../tabs/dayProposal';
import { clock, firstGap, minute } from '../../tabs/timePlan';

export type Intent = {
  start: string;
  end: string;
  tasks: string[];
  priority: string;
  minutes: number;
  breakMinutes: number;
  rest: boolean;
};

// Only the model's structured reply, current time and board are available here.
// The original text and evaluation criteria are deliberately absent.
export function planIntent(data: Personal, now: number, intent: Intent) {
  const proposal: DayProposal = { slots: [], items: [] };
  const deferred: string[] = [];
  const { tasks, priority, rest, breakMinutes } = intent;
  const candidates = new Set(unassignedCandidates(data).map(t => t.key));
  for (const key of tasks) {
    if (!candidates.delete(key)) throw new Error('候補にない作業か重複した作業が含まれています。');
  }
  if (priority && !tasks.includes(priority)) throw new Error('最優先の作業が対象にありません。');
  if (rest) return { proposal, deferred };
  if (intent.start && intent.end && intent.start >= intent.end) {
    throw new Error('作業の終了が開始より後になっていません。');
  }

  // Protect the whole of each occupied group, just as proposeDay does.
  const occupied = data.groups.filter(g => g.ids.length);
  const blocks = [
    ...occupied.map(g => ({ start: minute(g.start), end: minute(g.end) })),
    ...(data.fixed ?? []),
  ].sort((a, b) => a.start - b.start);
  const names = new Set(occupied.map(g => g.name));
  const order = priority ? [priority, ...tasks.filter(key => key !== priority)] : tasks;
  let cursor = Math.max(now, intent.start ? minute(intent.start) : now);
  const end = minute(intent.end || '23:59');
  let serial = 0;
  for (const key of order) {
    const timing = data.timing?.[key];
    const minutes = timing?.minutes ?? (intent.minutes || 30);
    const start = firstGap(Math.max(cursor, timing?.start ?? 0), end, minutes, blocks);
    if (start === null || minutes > 480) {
      deferred.push(key);
      continue;
    }

    // Keep adjacent work together. A break is an actual gap between slots.
    const finish = start + minutes;
    let slot = proposal.slots.at(-1);
    if (slot && slot.end === clock(start)) {
      slot.end = clock(finish);
    } else {
      let name: string;
      do { name = '作業' + ++serial; } while (names.has(name));
      slot = { name, start: clock(start), end: clock(finish) };
      proposal.slots.push(slot);
    }
    proposal.items.push({ key, slot: slot.name, minutes, step: '' });
    cursor = finish + breakMinutes;
  }
  return { proposal, deferred };
}
