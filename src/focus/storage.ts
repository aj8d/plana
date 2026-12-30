import { useEffect, useState } from 'react';
import { validPlans } from './daily';
import { validReview } from './handoff';
import { localDay, validDay } from './dates';
import type { Workspace } from './types';
import { empty, sample } from './workspace';

const prefix = 'plana.focus.v1.';
export type Space = 'sample' | 'personal';

function get(key: string) {
  try { return localStorage.getItem(prefix + key); }
  catch { return null; }
}

export function useSpace() {
  const [value, setValue] = useState<Space>(() => get('space') === 'personal' ? 'personal' : 'sample');
  return [value, (next: Space) => {
    setValue(next);
    try { localStorage.setItem(prefix + 'space', next); } catch { /* Keep the choice for this visit. */ }
  }] as const;
}

export function useLocalClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    let timer: number;
    const refresh = () => {
      const current = new Date();
      setNow(current);
      window.clearTimeout(timer);
      timer = window.setTimeout(refresh, 60000 - current.getTime() % 60000);
    };
    refresh();
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, []);
  return { today: localDay(now), time: now.toTimeString().slice(0, 5) };
}

function validWorkspace(w: Workspace) {
  const dated = (s: string | null) => s === null || validDay(s);
  if (!Array.isArray(w.goals) || !Array.isArray(w.tasks) || !Array.isArray(w.reports)) return false;
  const goals = new Set(w.goals.map(g => g.id));
  const tasks = new Map<string, string>();
  for (const t of w.tasks) {
    if (!goals.has(t.goalId) || tasks.has(t.id) || typeof t.id !== 'string'
      || typeof t.title !== 'string' || typeof t.note !== 'string' || !dated(t.day) || !dated(t.doneOn)
      || (t.parentId !== null && tasks.get(t.parentId) !== t.goalId)) return false;
    tasks.set(t.id, t.goalId);
  }
  return validPlans(w.plans, tasks) && goals.size === w.goals.length && (w.activeGoalId === null || goals.has(w.activeGoalId))
    && (w.currentId === null || tasks.get(w.currentId) === w.activeGoalId)
    && w.goals.every(g => typeof g.id === 'string' && typeof g.title === 'string' && dated(g.doneOn)
      && (g.purpose === undefined || typeof g.purpose === 'string'))
    && w.reports.every(r => validDay(r.day) && typeof r.text === 'string' && Array.isArray(r.summary)
      && (r.reviews === undefined || (Array.isArray(r.reviews) && r.reviews.every(validReview)))
      && r.summary.every((s: unknown) => typeof s === 'string'));
}

// Load each space independently. A broken or newer save must never be overwritten with defaults.
function load(space: Space, today: string) {
  const raw = get(space);
  if (raw === null) return { data: space === 'sample' ? sample(today, new Date()) : empty, damaged: false };
  try {
    const data: Workspace = JSON.parse(raw);
    if (validWorkspace(data)) return { data, damaged: false };
  } catch { /* Fall through to read-only recovery. */ }
  return { data: empty, damaged: true };
}

export function useWorkspace(space: Space, today: string) {
  const [{ data, damaged }, set] = useState(() => load(space, today));
  const [previous, setPrevious] = useState<Workspace>();
  const [warning, setWarning] = useState('');
  const [conflict, setConflict] = useState(false);
  useEffect(() => {
    function changed(event: StorageEvent) {
      if (event.key === null || event.key === prefix + space) setConflict(true);
    }
    window.addEventListener('storage', changed);
    return () => window.removeEventListener('storage', changed);
  }, [space]);
  useEffect(() => {
    if (damaged || conflict) return;
    try {
      localStorage.setItem(prefix + space, JSON.stringify(data));
      setWarning('');
    } catch {
      setWarning('端末に保存できませんでした。この画面を閉じると変更が失われます。');
    }
  }, [data, space, damaged, conflict]);

  function commit(next: Workspace, undoable = true) {
    if (conflict || damaged) return;
    setPrevious(undoable ? data : undefined);
    set({ data: next, damaged: false });
  }
  const error = damaged ? '保存データを読み取れないため、上書きを停止しました。'
    : conflict ? '別のタブで変更されました。再読み込みしてから続けてください。' : warning;
  return { data, error, commit, undo: previous ? () => commit(previous, false) : undefined, blocked: conflict || damaged };
}
