import { useLayoutEffect, useRef, type ReactNode } from 'react';
import * as Tabs from '@radix-ui/react-tabs';
import { CalendarDays, FileText, Waypoints, X } from 'lucide-react';
import type { GoalWorkspace } from './goal-workspace';

export const WORKSPACE_TABS_KEY = 'plana.workspace-tabs.v1';
export const WorkspaceTabPanel = Tabs.Content;
export type NoteTab = { goalId: string; noteId: string };
export type WorkspaceTabsState = { notes: NoteTab[]; active: string };

export function noteTabId({ goalId, noteId }: NoteTab) {
  return 'note-' + encodeURIComponent(JSON.stringify([goalId, noteId]));
}

export function readWorkspaceTabs(workspace: GoalWorkspace, raw: string | null): WorkspaceTabsState {
  const goal = workspace.goals.find(entry => entry.id === workspace.activeGoalId) ?? workspace.goals[0];
  const file = goal.notes.find(entry => entry.id === goal.activeNoteId) ?? goal.notes[0];
  const current = { goalId: goal.id, noteId: file.id };
  const currentId = noteTabId(current);
  const notes: NoteTab[] = [];
  try {
    const saved = raw ? JSON.parse(raw) : null;
    if (Array.isArray(saved?.notes)) {
      const seen = new Set<string>();
      for (const note of saved.notes as NoteTab[]) {
        if (!note || !workspace.goals.find(goal => goal.id === note.goalId)?.notes.some(file => file.id === note.noteId)) continue;
        const id = noteTabId(note);
        if (seen.has(id)) continue;
        seen.add(id);
        notes.push({ goalId: note.goalId, noteId: note.noteId });
      }
    }
    if (saved?.active === 'calendar' || saved?.active === 'graph') return { notes, active: saved.active };
  } catch { /* Start from the current note if the tab session cannot be read. */ }
  if (!notes.some(note => noteTabId(note) === currentId)) notes.push(current);
  return { notes, active: currentId };
}

export default function GoalWorkspaceTabs({ workspace, state, onSelect, onClose, children }: {
  workspace: GoalWorkspace;
  state: WorkspaceTabsState;
  onSelect: (value: string) => void;
  onClose: (note: NoteTab) => void;
  children: ReactNode;
}) {
  const triggers = useRef(new Map<string, HTMLButtonElement>());
  const restoreFocus = useRef(false);

  useLayoutEffect(() => {
    const active = triggers.current.get(state.active);
    if (restoreFocus.current) {
      restoreFocus.current = false;
      active?.focus({ preventScroll: true });
    }
    const strip = active?.closest('.gw-tab-scroll');
    if (!active || !strip) return;
    const tabBounds = (active.closest('.gw-note-tab') ?? active).getBoundingClientRect();
    const stripBounds = strip.getBoundingClientRect();
    if (tabBounds.left < stripBounds.left) strip.scrollLeft += tabBounds.left - stripBounds.left - 6;
    else if (tabBounds.right > stripBounds.right) strip.scrollLeft += tabBounds.right - stripBounds.right + 6;
  }, [state.active, state.notes]);

  function control(value: string) {
    return (node: HTMLButtonElement | null) => {
      if (node) triggers.current.set(value, node);
      else triggers.current.delete(value);
    };
  }

  function close(note: NoteTab) {
    restoreFocus.current = true;
    onClose(note);
  }

  return <Tabs.Root className="gw-workspace-tabs" value={state.active} onValueChange={onSelect} activationMode="manual">
    <Tabs.List className="gw-tab-list" aria-label="ワークスペースのタブ">
      <div className="gw-fixed-tabs">
        <Tabs.Trigger className="gw-fixed-tab" value="calendar" ref={control('calendar')} aria-label="カレンダー" title="カレンダー">
          <CalendarDays size={16} aria-hidden="true" />
        </Tabs.Trigger>
        <Tabs.Trigger className="gw-fixed-tab" value="graph" ref={control('graph')} aria-label="グラフ" title="グラフ">
          <Waypoints size={16} aria-hidden="true" />
        </Tabs.Trigger>
      </div>
      <div className="gw-tab-scroll">
        {state.notes.map(note => {
          const owner = workspace.goals.find(goal => goal.id === note.goalId);
          const file = owner?.notes.find(entry => entry.id === note.noteId);
          if (!owner || !file) return null;
          const id = noteTabId(note);
          const name = file.title.trim() || '無題のメモ';
          return <div className="gw-note-tab" key={id} data-active={state.active === id}>
            <Tabs.Trigger value={id} ref={control(id)} title={owner.title + ' / ' + name} aria-keyshortcuts="Delete"
              onKeyDown={event => {
                if (event.key !== 'Delete') return;
                event.preventDefault();
                close(note);
              }}><FileText size={14} /><span>{name}</span></Tabs.Trigger>
            <button className="gw-close-tab" type="button" tabIndex={-1} aria-label={name + 'のタブを閉じる'}
              onClick={() => close(note)}><X size={13} /></button>
          </div>;
        })}
      </div>
    </Tabs.List>
    {children}
  </Tabs.Root>;
}
