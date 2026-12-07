import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { CalendarDays, ChevronRight, Ellipsis, FilePlus, FileText, Plus, Waypoints } from 'lucide-react';
import { goalColor, goalColorOptions, type GoalColor } from './goal-colors';
import { stepsFromNote, type WorkspaceGoal, type WorkspaceStep } from './goal-workspace';
import GoalStepTree from './GoalStepTree';
import type { WorkspaceView } from './GoalWorkspaceTabs';

type GoalEditor = { mode: 'create' } | { mode: 'edit'; goalId: string };

export default function GoalFilesSidebar({ active, currentNoteId, view, goals, onOpen, onOpenView, onAddNote, onEdit, onCreate,
  onOpenSource, onAddToToday, onDivide }: {
  active: WorkspaceGoal;
  currentNoteId: string | null;
  view: WorkspaceView | null;
  goals: WorkspaceGoal[];
  onOpen: (goalId: string, noteId: string) => void;
  onOpenView: (view: WorkspaceView) => void;
  onAddNote: (goalId: string) => void;
  onEdit: (goalId: string, title: string, color: GoalColor) => void;
  onCreate: (title: string, color: GoalColor) => void;
  onOpenSource: (step: WorkspaceStep, goalId: string) => void;
  onAddToToday: (step: WorkspaceStep, goalId: string) => void;
  onDivide: (step: WorkspaceStep, goalId: string) => void;
}) {
  const [panel, setPanel] = useState<GoalEditor | null>(null);
  const [title, setTitle] = useState('');
  const [color, setColor] = useState<GoalColor>(() => goalColor(active));
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set());
  const [expandedNotes, setExpandedNotes] = useState<Set<string>>(() => new Set());
  const trigger = useRef<HTMLButtonElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const formId = useId();

  useEffect(() => {
    if (!currentNoteId) return;
    setCollapsed(current => {
      if (!current.has(active.id)) return current;
      const next = new Set(current);
      next.delete(active.id);
      return next;
    });
  }, [active.id, currentNoteId]);

  useLayoutEffect(() => {
    if (panel) form.current?.querySelector('input')?.focus();
  }, [panel]);

  function openEditor(button: HTMLButtonElement, goal?: WorkspaceGoal) {
    trigger.current = button;
    if (goal) {
      setTitle(goal.title);
      setColor(goalColor(goal));
      setPanel({ mode: 'edit', goalId: goal.id });
    } else {
      const usedColors = new Set(goals.map(goalColor));
      const available = goalColorOptions.find(option => !usedColors.has(option.id));
      setTitle('');
      setColor((available ?? goalColorOptions[goals.length % goalColorOptions.length]).id);
      setPanel({ mode: 'create' });
    }
  }

  function closeEditor() {
    setPanel(null);
    trigger.current?.focus();
  }

  const editor = panel && <form id={formId} ref={form} className="gw-goal-form" aria-label={panel.mode === 'edit' ? '目標を編集' : '目標を作成'}
    onKeyDown={event => {
      if (event.key === 'Escape' && !event.nativeEvent.isComposing) {
        event.preventDefault();
        closeEditor();
      }
    }} onSubmit={event => {
      event.preventDefault();
      const name = title.trim();
      if (!name) return;
      if (panel.mode === 'edit') {
        onEdit(panel.goalId, name, color);
        closeEditor();
      } else {
        onCreate(name, color);
        setPanel(null);
      }
    }}>
    <label htmlFor={formId + '-name'}>{panel.mode === 'edit' ? '目標名' : '新しい目標名'}</label>
    <input type="text" id={formId + '-name'} value={title} onChange={event => setTitle(event.target.value)} required />
    <fieldset className="gw-goal-palette">
      <legend>目標の色</legend>
      {goalColorOptions.map(option => <label key={option.id} title={option.label} data-color={option.id}>
        <input type="radio" className="gw-sr-only" name={formId + '-color'} value={option.id}
          checked={color === option.id} onChange={() => setColor(option.id)} />
        <span className="gw-color-swatch gw-goal-gradient" />
        <span className="gw-sr-only">{option.label}</span>
      </label>)}
    </fieldset>
    <div className="gw-goal-form-actions">
      <button type="button" onClick={closeEditor}>キャンセル</button>
      <button type="submit" disabled={!title.trim()}>{panel.mode === 'edit' ? '保存' : '作成'}</button>
    </div>
  </form>;

  return <aside className="gw-sidebar" aria-labelledby={formId + '-heading'}>
    <div className="gw-sidebar-scroll">
    <div className="gw-section-heading">
      <h2 id={formId + '-heading'}>目標</h2>
      <button type="button" className="gw-icon" aria-label="目標を追加" title="目標を追加"
        aria-expanded={panel?.mode === 'create'} onClick={event => {
          if (panel?.mode === 'create') closeEditor();
          else openEditor(event.currentTarget);
        }}><Plus size={17} /></button>
    </div>
    {panel?.mode === 'create' && editor}
    <div className="gw-goal-folders">
      {goals.map(goal => {
        const open = !collapsed.has(goal.id);
        const editing = panel?.mode === 'edit' && panel.goalId === goal.id;
        const noteIdsWithSteps = new Set(goal.steps.map(step => step.source.noteId));
        return <section className="gw-goal-folder" key={goal.id} data-color={goalColor(goal)}>
          <div className="gw-goal-folder-row">
            <button type="button" className="gw-folder-toggle" aria-expanded={open} onClick={() => {
              setCollapsed(current => {
                const next = new Set(current);
                if (next.has(goal.id)) next.delete(goal.id);
                else next.add(goal.id);
                return next;
              });
            }}><ChevronRight size={12} /><span className="gw-goal-dot gw-goal-gradient" /><span>{goal.title}</span></button>
            <button type="button" className="gw-icon" aria-label={goal.title + 'にメモを追加'} title="メモを追加"
              onClick={() => { setPanel(null); onAddNote(goal.id); }}><FilePlus size={15} /></button>
            <button type="button" className="gw-icon" aria-label={goal.title + 'を編集'} title="目標を編集"
              aria-expanded={editing} onClick={event => {
                if (editing) closeEditor();
                else openEditor(event.currentTarget, goal);
              }}><Ellipsis size={16} /></button>
          </div>
          {editing && editor}
          {open && <nav className="gw-files" aria-label={goal.title + 'のメモ'}>
            {goal.notes.map(note => {
              const name = note.title.trim() || '無題のメモ';
              const label = name + 'からのタスク';
              const key = JSON.stringify([goal.id, note.id]);
              const branchId = formId + '-branch-' + encodeURIComponent(key);
              const hasSteps = noteIdsWithSteps.has(note.id);
              const expanded = expandedNotes.has(key);
              return <div key={note.id}>
                <div className="gw-file-row" data-current={goal.id === active.id && note.id === currentNoteId}>
                  <button className="gw-file-link" type="button" aria-current={goal.id === active.id && note.id === currentNoteId}
                    onClick={() => { setPanel(null); onOpen(goal.id, note.id); }}>
                    <FileText size={14} /><span>{name}</span>
                  </button>
                  {hasSteps && <button className="gw-icon gw-note-toggle" type="button" aria-label={label} aria-expanded={expanded}
                    aria-controls={branchId} title="このメモからのタスク" onClick={() => setExpandedNotes(current => {
                      const next = new Set(current);
                      if (next.has(key)) next.delete(key);
                      else next.add(key);
                      return next;
                    })}><ChevronRight size={13} /></button>}
                </div>
                {hasSteps && <section id={branchId} className="gw-note-branch" aria-label={label} hidden={!expanded}>
                  {expanded && <GoalStepTree goal={goal} steps={stepsFromNote(goal.steps, note.id)} fromNoteId={note.id}
                    openSource={step => onOpenSource(step, goal.id)} addToToday={step => onAddToToday(step, goal.id)}
                    divide={step => onDivide(step, goal.id)} />}
                </section>}
              </div>;
            })}
          </nav>}
        </section>;
      })}
    </div>
    </div>
    <nav className="gw-sidebar-views" aria-label="ワークスペースの表示">
      <button type="button" aria-pressed={view === 'calendar'} onClick={() => { setPanel(null); onOpenView('calendar'); }}>
        <CalendarDays size={15} aria-hidden="true" />カレンダー
      </button>
      <button type="button" aria-pressed={view === 'graph'} onClick={() => { setPanel(null); onOpenView('graph'); }}>
        <Waypoints size={15} aria-hidden="true" />目標グラフ
      </button>
    </nav>
  </aside>;
}
