import type { Personal } from './personal';
import { schedule } from './timePlan';

type Suggestion = { key: string; minutes: number; step: string };
type Task = Personal['tasks'][number];
type Report = NonNullable<Task['reports']>[number];

function newestFirst(a?: Report, b?: Report) {
  return (b?.day ?? '').localeCompare(a?.day ?? '') || (b?.time ?? '').localeCompare(a?.time ?? '')
    || (b?.savedAt ?? 0) - (a?.savedAt ?? 0);
}

function eligible(data: Personal) {
  const today = data.journal.day;
  const tasks = new Map(data.tasks.map(t => [t.key, t]));
  const parents = new Set(data.tasks.filter(t => !t.bin).map(t => t.parent));
  const assigned = new Set(data.groups.flatMap(g => g.ids));

  function ready(t: Task) {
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
  return eligible(data)
    .sort((a, b) => a.rank - b.rank || newestFirst(a.report, b.report)
      || (a.task.due || '9999-12-31').localeCompare(b.task.due || '9999-12-31'))
    .slice(0, 12)
    .map(({ task: { key, title, memo, due }, report }) => ({
      key, title, memo, last: [report?.text, report?.next].filter(Boolean).join('\n'), due,
    }));
}

// Test only the gaps between existing work. Using the board's own scheduler
// ensures the preview will give exactly the same times after approval.
function insert(plan: Personal, pick: Suggestion, earliest: number) {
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
