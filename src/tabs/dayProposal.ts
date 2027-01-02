import type { Personal } from './personal';
import { schedule } from './timePlan';

type Suggestion = { key: string; minutes: number; step: string };
type Task = Personal['tasks'][number];
type Report = NonNullable<Task['reports']>[number];

function newestFirst(a?: Report, b?: Report) {
  return (b?.day ?? '').localeCompare(a?.day ?? '') || (b?.time ?? '').localeCompare(a?.time ?? '')
    || (b?.savedAt ?? 0) - (a?.savedAt ?? 0);
}

function eligible(data: Personal, excludeAssigned = false) {
  const today = data.journal.day;
  const tasks = new Map(data.tasks.map(t => [t.key, t]));
  const parents = new Set(data.tasks.filter(t => !t.bin).map(t => t.parent));
  const assigned = new Set(data.groups.flatMap(g => g.ids));

  function ready(t: Task) {
    if (excludeAssigned && assigned.has(t.key)) return false;
    if (t.id === 'root' || t.done || t.bin || (t.startDate && t.startDate > today)
      || (t.plannedOn && t.plannedOn > today)) return false;
    return t.before.every(key => {
      const prior = tasks.get(key);
      return prior?.done && !prior.bin;
    });
  }

  return data.tasks.filter(ready).flatMap(t => {
    const report = t.reports?.filter(r => r.day <= today && r.text.trim()).reverse().sort(newestFirst)[0];
    const selected = t.day && assigned.has(t.key);
    const pinned = t.day || t.active || t.plannedOn === today;
    if (!selected && !report && !pinned && parents.has(t.key)) return [];
    const rank = selected ? 0 : report ? 1 : pinned ? 2 : 3;
    return [{ task: t, rank, report }];
  });
}

export function candidates(data: Personal) {
  return shortlist(eligible(data));
}

export function unassignedCandidates(data: Personal) {
  // Exclude occupied tasks before applying the model's 12-item limit.
  return shortlist(eligible(data, true));
}

function shortlist(rows: ReturnType<typeof eligible>) {
  return rows
    .sort((a, b) => a.rank - b.rank || newestFirst(a.report, b.report)
      || (a.task.due || '9999-12-31').localeCompare(b.task.due || '9999-12-31'))
    .slice(0, 12)
    .map(({ task: { key, title, memo, due }, report }) => ({
      key, title, memo, last: [report?.text, report?.next].filter(Boolean).join('\n'), due,
    }));
}

// Test only the gaps between existing work. Using the board's own scheduler
// ensures the preview will give exactly the same times after approval.
function insert(plan: Personal, pick: Suggestion, earliest: number, slotName?: string) {
  const { key } = pick;
  const previous = schedule(plan);
  const old = new Map(previous.map(r => [r.task.key, r.start]));
  const existing = plan.timing?.[key];
  const minutes = existing?.minutes ?? pick.minutes;
  const step = pick.step || existing?.step;
  const trial = {
    ...plan,
    tasks: plan.tasks.map(t => t.key === key ? { ...t, day: true } : t),
    groups: plan.groups.map(g => ({ ...g, ids: g.ids.slice() })),
    timing: { ...plan.timing, [key]: { minutes, start: Math.max(earliest, existing?.start ?? 0), step } },
  };
  function fit() {
    const rows = schedule(trial);
    const start = rows.find(r => r.task.key === key)?.start;
    if (start == null || rows.some(r => r.task.key !== key && r.start !== old.get(r.task.key))) return;
    trial.timing[key].start = start;
    return { plan: trial, end: start + minutes };
  }

  // Unpinning hides a placement without removing its ID. Reusing that task
  // may reactivate the old placement, but should never duplicate or move it.
  if (trial.groups.some(g => g.ids.includes(key))) return fit();
  for (const slot of trial.groups) {
    if (slotName !== undefined && slot.name !== slotName) continue;
    for (let i = 0; i <= slot.ids.length; i++) {
      if (i < slot.ids.length && (old.get(slot.ids[i]) ?? -1) < earliest + minutes) continue;
      slot.ids.splice(i, 0, key);
      const placed = fit();
      if (placed) return placed;
      slot.ids.splice(i, 1);
    }
  }
}

export function propose(data: Personal, picks: Suggestion[], now: number) {
  let plan = structuredClone(data);
  const skipped: string[] = [];
  const allowed = new Set(eligible(data).map(({ task }) => task.key));
  const seen = new Set<string>();
  const assigned = new Map(schedule(data).map(r => [r.task.key, r.minutes]));
  let cursor = now;
  for (const pick of picks) {
    const { key, minutes, step } = pick;
    if (seen.has(key)) continue;
    seen.add(key);
    if (!allowed.has(key) || !Number.isInteger(minutes) || minutes < 1 || minutes > 1440) {
      skipped.push(key);
      continue;
    }
    const duration = assigned.get(key);
    if (duration !== undefined) {
      if (!step) continue;
      const timing = plan.timing ??= {};
      timing[key] = { ...timing[key], minutes: duration, step };
      continue;
    }
    const placed = insert(plan, pick, cursor);
    if (!placed) {
      skipped.push(key);
      continue;
    }
    plan = placed.plan;
    cursor = placed.end;
  }
  return { plan, skipped };
}

export type DayProposal = {
  slots: { name: string; start: string; end: string }[];
  items: (Suggestion & { slot: string })[];
};

function proposedGroups(data: Personal, slots: DayProposal['slots'], now: number) {
  // An occupied slot may include a hidden task that can be restored later.
  // Keep those groups in their original relative order, even if not chronological.
  const groups = data.groups.filter(g => g.ids.length);
  const ids = new Set(data.groups.map(g => g.id));
  let serial = 0;
  const hhmm = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
  const minute = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
  for (const slot of slots) {
    const name = slot.name.trim();
    const { start, end } = slot;
    if (!name || name.length > 22 || /[\p{Cc}\p{Cf}<>]/u.test(name) || groups.some(g => g.name === name)) {
      throw new Error('時間帯の名前が重複しているか、使用できません。');
    }
    if (!hhmm.test(start) || !hhmm.test(end) || start >= end || minute(end) <= now) {
      throw new Error('時間帯の開始と終了を見直してください。');
    }
    if (groups.some(g => g.start && g.end && start < g.end && g.start < end)
      || data.fixed?.some(f => minute(start) < f.end && f.start < minute(end))) {
      throw new Error('時間帯がほかの時間帯や固定予定と重なっています。');
    }
    while (ids.has('new' + ++serial)) {}
    const sky = start < '12:00' ? 'rise' : start < '17:00' ? 'blue' : start < '19:00' ? 'dusk' : 'moon';
    const next = groups.findIndex(g => g.start > start);
    groups.splice(next < 0 ? groups.length : next, 0, { id: 'new' + serial, name, start, end, sky, ids: [] });
  }
  return groups;
}

export function proposeDay(data: Personal, proposal: DayProposal, now: number) {
  let plan = structuredClone(data);
  if (proposal.slots.length) {
    // A second proposal today must not overwrite tomorrow's original layout.
    plan.dayTemplate ??= plan.groups.map(g => ({ ...g, ids: [] }));
    plan.groups = proposedGroups(plan, proposal.slots, now);
  }
  const allowed = new Set(unassignedCandidates(data).map(item => item.key));
  const cursor = new Map<string, number>();
  const skipped: string[] = [];
  for (const pick of proposal.items) {
    const { key, minutes, slot } = pick;
    if (!allowed.delete(key) || !slot || !Number.isInteger(minutes) || minutes < 1 || minutes > 480) {
      skipped.push(key);
      continue;
    }
    const placed = insert(plan, pick, cursor.get(slot) ?? now, slot);
    if (!placed) {
      skipped.push(key);
      continue;
    }
    plan = placed.plan;
    cursor.set(slot, placed.end);
  }
  return { plan, skipped };
}
