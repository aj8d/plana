import { useEffect, useLayoutEffect, useRef, useState, type DragEvent, type ReactNode } from 'react';
import { ArrowDown, ArrowUp, ArrowUpRight, Check, Circle, ListFilter, Plus, X } from 'lucide-react';
import GoalFilesSidebar from './GoalFilesSidebar';
import { goalColor, type GoalColor } from './goal-colors';
import { localDay } from './today-schedule';
import {
  extractStep, GOAL_WORKSPACE_KEY, newGoal, newNote, planStep, readGoalWorkspace, reviseWorkspaceNote,
  type GoalWorkspace, type StepSource, type WorkspaceGoal, type WorkspaceStep,
} from './goal-workspace';
import { locatePassage, selectedPassage } from './passage-range';
import './goal-workspace.css';

const passageDrag = 'application/x-plana-step-source';

function loadWorkspace() {
  try {
    return readGoalWorkspace(localStorage.getItem(GOAL_WORKSPACE_KEY));
  } catch {
    return readGoalWorkspace(null);
  }
}

function StepMenu({ label, children }: { label: string; children: ReactNode }) {
  return <details className="gw-step-menu" onClick={event => {
    if (event.target instanceof Element && event.target.closest('button')) event.currentTarget.open = false;
  }} onKeyDown={event => {
    if (event.key === 'Escape' && event.currentTarget.open) {
      event.currentTarget.open = false;
      event.currentTarget.querySelector('summary')?.focus();
    }
  }}>
    <summary aria-label={label}>···</summary>
    <div>{children}</div>
  </details>;
}

function Roadmap({ goal, steps, parentId = null, openSource, addToToday, divide }: {
  goal: WorkspaceGoal;
  steps: WorkspaceStep[];
  parentId?: string | null;
  openSource: (step: WorkspaceStep) => void;
  addToToday: (id: string) => void;
  divide: (step: WorkspaceStep) => void;
}) {
  const children = steps.filter(step => step.parentId === parentId);
  if (!children.length) return null;

  return <ul className="gw-path-list">
    {children.map(step => <li key={step.id}>
      <div className="gw-path-row">
        {step.completedOn ? <Check size={14} /> : <Circle size={9} />}
        <button className="gw-step-link" onClick={() => openSource(step)}>{step.source.text}</button>
        <StepMenu label={step.source.text + 'の道筋での操作'}>
          {!step.completedOn && !goal.todayIds.includes(step.id) &&
            <button onClick={() => addToToday(step.id)}>今日取り組む</button>}
          <button onClick={() => divide(step)}>細分化する</button>
        </StepMenu>
      </div>
      <Roadmap {...{ goal, steps, openSource, addToToday, divide }} parentId={step.id} />
    </li>)}
  </ul>;
}

export default function GoalWorkspaceHome() {
  const [workspace, setWorkspace] = useState(loadWorkspace);
  const [today, setToday] = useState(localDay);
  const [selection, setSelection] = useState<StepSource | null>(null);
  const [jump, setJump] = useState<StepSource | null>(null);
  const [parent, setParent] = useState<WorkspaceStep | null>(null);
  const [taskView, setTaskView] = useState<'today' | 'all'>('today');
  const [showCompleted, setShowCompleted] = useState(false);
  const [dragSource, setDragSource] = useState<{ goalId: string; source: StepSource } | null>(null);
  const [overToday, setOverToday] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const [announcement, setAnnouncement] = useState('');
  const [focusTitle, setFocusTitle] = useState(false);
  const editor = useRef<HTMLTextAreaElement>(null);
  const titleField = useRef<HTMLInputElement>(null);
  const completionFilter = useRef<HTMLButtonElement>(null);
  const jumpedRange = useRef(false);

  const goal = workspace.goals.find(entry => entry.id === workspace.activeGoalId) ?? workspace.goals[0];
  const note = goal.notes.find(entry => entry.id === goal.activeNoteId) ?? goal.notes[0];
  const todaySteps = workspace.goals.flatMap(owner => {
    const byId = new Map(owner.steps.map(step => [step.id, step]));
    return owner.todayIds.flatMap(id => {
      const step = byId.get(id);
      return step && (!step.completedOn || step.completedOn === today) ? [{ owner, step }] : [];
    });
  });
  const visibleSteps = showCompleted ? todaySteps : todaySteps.filter(({ step }) => !step.completedOn);
  const nextStep = todaySteps.find(({ step }) => !step.completedOn);
  const goalsWithTasks = workspace.goals.filter(owner => owner.steps.length > 0);
  const noteSteps = goal.steps.filter(step => step.source.noteId === note.id);

  useEffect(() => {
    try {
      localStorage.setItem(GOAL_WORKSPACE_KEY, JSON.stringify(workspace));
      setSaveFailed(false);
    } catch {
      setSaveFailed(true);
    }
  }, [workspace]);

  useEffect(() => {
    const refresh = () => setToday(localDay());
    const timer = window.setInterval(refresh, 30_000);
    window.addEventListener('focus', refresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', refresh);
    };
  }, []);

  useLayoutEffect(() => {
    if (focusTitle) {
      titleField.current?.focus();
      setFocusTitle(false);
    }
  }, [focusTitle, note.id, goal.id]);

  useLayoutEffect(() => {
    const field = editor.current;
    if (!jump || !field || jump.noteId !== note.id) return;
    field.focus();
    const start = locatePassage(note.body, jump);
    jumpedRange.current = true;
    field.setSelectionRange(Math.max(0, start), start < 0 ? 0 : start + jump.text.length);
    // Measure the wrapped text before the selection so the source stays visible in long notes.
    if (start >= 0) {
      const maxScroll = field.scrollHeight - field.clientHeight;
      const mirror = document.createElement('div');
      const style = getComputedStyle(field);
      Object.assign(mirror.style, {
        position: 'absolute', visibility: 'hidden', top: '0', width: field.clientWidth + 'px',
        font: style.font, letterSpacing: style.letterSpacing, lineHeight: style.lineHeight,
        padding: style.padding, whiteSpace: 'pre-wrap', overflowWrap: 'break-word',
      });
      mirror.textContent = note.body.slice(0, start) + '｜';
      field.parentElement?.append(mirror);
      field.scrollTop = Math.min(maxScroll, Math.max(0, mirror.offsetHeight - field.clientHeight / 2));
      mirror.remove();
    } else {
      field.scrollTop = 0;
      setAnnouncement('元の一節が見つからないため、メモを開きました。');
    }
    setJump(null);
  }, [jump, note.body, note.id, goal.id]);

  function updateGoal(update: (current: WorkspaceGoal) => WorkspaceGoal, goalId = goal.id) {
    setWorkspace(current => ({ ...current, goals: current.goals.map(entry => entry.id === goalId ? update(entry) : entry) }));
  }

  function resetSelection() {
    setSelection(null);
    jumpedRange.current = false;
  }

  function openNote(goalId: string, id: string, newFile?: ReturnType<typeof newNote>) {
    resetSelection();
    setJump(null);
    if (goalId !== goal.id) setParent(null);
    setWorkspace(current => ({
      activeGoalId: goalId,
      goals: current.goals.map(entry => entry.id === goalId
        ? { ...entry, activeNoteId: id, notes: newFile ? [...entry.notes, newFile] : entry.notes }
        : entry),
    }));
  }

  function createNote(goalId: string) {
    const entry = newNote();
    openNote(goalId, entry.id, entry);
    setFocusTitle(true);
  }

  function createGoal(title: string, color: GoalColor) {
    const entry = { ...newGoal(title), color };
    resetSelection();
    setJump(null);
    setParent(null);
    setWorkspace(current => ({ activeGoalId: entry.id, goals: [...current.goals, entry] }));
    setFocusTitle(true);
  }

  function openSource(step: WorkspaceStep, goalId = goal.id) {
    openNote(goalId, step.source.noteId);
    setJump(step.source);
  }

  function divide(step: WorkspaceStep, goalId: string) {
    if (goalId !== goal.id) openSource(step, goalId);
    else editor.current?.focus();
    setParent(step);
    setSelection(null);
  }

  function readSelection(field: HTMLTextAreaElement): StepSource | null {
    const range = selectedPassage(field.value, field.selectionStart, field.selectionEnd);
    return range ? { noteId: note.id, ...range } : null;
  }

  function addStep(source: StepSource, schedule: boolean, goalId = goal.id) {
    const owner = workspace.goals.find(entry => entry.id === goalId);
    if (!owner) return;
    const next = extractStep(owner, source, crypto.randomUUID(), goalId === goal.id ? parent?.id ?? null : null, schedule, today);
    if (next !== owner) updateGoal(() => next, goalId);
    setAnnouncement(next === owner ? 'この一節のステップはすでにあります。'
      : schedule ? '今日の一歩に追加しました。' : '道筋にステップを追加しました。');
    setTaskView(schedule ? 'today' : 'all');
    setParent(null);
    setSelection(null);
  }

  function beginDrag(event: DragEvent, source: StepSource) {
    event.dataTransfer.setData(passageDrag, source.noteId);
    event.dataTransfer.effectAllowed = 'copy';
    setDragSource({ goalId: goal.id, source });
  }

  function endDrag() {
    setDragSource(null);
    setOverToday(false);
  }

  function moveToday(index: number, offset: number) {
    const row = visibleSteps[index];
    const other = visibleSteps[index + offset];
    if (!row || other?.owner.id !== row.owner.id) return;
    const id = row.step.id;
    updateGoal(current => ({
      ...current, todayIds: current.todayIds.map(entry => entry === id ? other.step.id : entry === other.step.id ? id : entry),
    }), row.owner.id);
  }

  return <main className="goal-workspace" data-color={goalColor(goal)}>
    <GoalFilesSidebar active={goal} currentNoteId={note.id} goals={workspace.goals} onOpen={openNote}
      onAddNote={createNote} onCreate={createGoal}
      onEdit={(goalId, title, color) => updateGoal(current => ({ ...current, title, color }), goalId)} />

    <section className="gw-paper" aria-label="ワークスペース">
      <div className="gw-document">
        <p className="gw-current-goal"><span className="gw-goal-dot gw-goal-gradient" />{goal.title}</p>
        {saveFailed && <p role="alert" className="gw-warning">ブラウザに変更を保存できませんでした。</p>}
        <input className="gw-note-title" ref={titleField} aria-label="メモのタイトル" value={note.title}
          placeholder="無題のメモ" onChange={event => {
            const title = event.target.value;
            updateGoal(current => ({ ...current, notes: current.notes.map(entry => entry.id === note.id ? { ...entry, title } : entry) }));
          }} />
        <div className="gw-selection-slot">
          {parent && <div className="gw-parent-label">
            <span>{parent.source.text} を分ける</span>
            <button className="gw-icon" aria-label="細分化をキャンセル" onClick={() => setParent(null)}><X size={14} /></button>
          </div>}
          {selection && <div className="gw-selection-actions" role="group" aria-label="選んだ一節の操作">
            <button onClick={() => addStep(selection, false)}><Plus size={14} />{parent ? '子ステップにする' : 'ステップにする'}</button>
            <button className="gw-primary" draggable onDragStart={event => beginDrag(event, selection)}
              onDragEnd={endDrag} onClick={() => addStep(selection, true)}><ArrowUpRight size={14} />今日取り組む</button>
          </div>}
        </div>
        <textarea className="gw-note-body" key={goal.id + '/' + note.id} ref={editor} aria-label="メモ本文" placeholder="ここに書き始める"
          value={note.body} onChange={event => {
            const body = event.target.value;
            resetSelection();
            updateGoal(current => reviseWorkspaceNote(current, current.notes.find(entry => entry.id === note.id) ?? note, body));
          }}
          onSelect={event => {
            const field = event.currentTarget;
            if (!jumpedRange.current) setSelection(readSelection(field));
          }}
          onPointerDown={() => { jumpedRange.current = false; }}
          onKeyDown={() => { jumpedRange.current = false; }}
          onDragStart={event => {
            const source = readSelection(event.currentTarget);
            if (source) beginDrag(event, source);
          }}
          onDragEnd={endDrag} />
        {noteSteps.length > 0 && <section className="gw-note-steps" aria-label="このメモから">
          <h2>このメモから</h2>
          <ul>{noteSteps.map(step => <li key={step.id}>
            <button className="gw-step-link" onClick={() => openSource(step)}>
              {step.completedOn ? <Check size={15} /> : <Circle size={10} />}
              <span>{step.source.text}</span>
              <span className="gw-sr-only">{step.completedOn ? '（完了）' : '（未完了）'}</span>
            </button>
            {locatePassage(note.body, step.source) < 0 && <small>元の一節は編集済み</small>}
          </li>)}</ul>
        </section>}
      </div>
    </section>

    <aside className="gw-plan" aria-label="タスク一覧" data-dragging={!!dragSource} data-over={overToday}
      onDragOver={event => {
        if (!event.dataTransfer.types.includes(passageDrag)) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = 'copy';
        setOverToday(true);
      }}
      onDragLeave={event => {
        if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) setOverToday(false);
      }}
      onDrop={event => {
        if (!dragSource || event.dataTransfer.getData(passageDrag) !== dragSource.source.noteId) return;
        event.preventDefault();
        addStep(dragSource.source, true, dragSource.goalId);
        endDrag();
      }}>
      <div className="gw-plan-heading">
        <div className="gw-task-switch" role="group" aria-label="タスクの表示">
          <button type="button" aria-pressed={taskView === 'today'} onClick={() => setTaskView('today')}>今日</button>
          <button type="button" aria-pressed={taskView === 'all'} onClick={() => setTaskView('all')}>すべて</button>
        </div>
        {taskView === 'today' && <time dateTime={today}>{Number(today.slice(5, 7))}/{Number(today.slice(8, 10))}</time>}
      </div>
      {taskView === 'today' ? <section className="gw-today" aria-label="今日の一歩">
        <button type="button" className="gw-completion-filter" ref={completionFilter} aria-pressed={showCompleted}
          onClick={() => setShowCompleted(value => !value)}><ListFilter size={14} />完了も表示</button>
        {visibleSteps.length === 0 && (todaySteps.length
          ? <p className="gw-empty">未完了のタスクはありません。</p>
          : <p className="gw-empty">メモから一節を選び、<br />「今日取り組む」でここに置けます。</p>)}
        <ol className="gw-today-list">
          {visibleSteps.map(({ owner, step }, index) => <li key={owner.id + '/' + step.id} className="gw-today-row"
            data-color={goalColor(owner)} data-next={owner.id === nextStep?.owner.id && step.id === nextStep?.step.id} data-done={!!step.completedOn}>
            <button className="gw-check" aria-label={step.source.text + (step.completedOn ? 'を未完了に戻す' : 'を完了')}
              onClick={event => {
                updateGoal(current => ({ ...current, steps: current.steps.map(entry => entry.id === step.id
                  ? { ...entry, completedOn: entry.completedOn ? null : today } : entry) }), owner.id);
                if (!showCompleted && !step.completedOn) {
                  const row = event.currentTarget.closest('li');
                  const adjacent = row?.nextElementSibling ?? row?.previousElementSibling;
                  (adjacent?.querySelector<HTMLButtonElement>('.gw-check') ?? completionFilter.current)?.focus();
                }
                setAnnouncement(step.completedOn ? '未完了に戻しました。' : '完了しました。');
              }}>
              {step.completedOn ? <Check size={14} /> : <Circle size={16} />}
            </button>
            <div>
              {owner.id === nextStep?.owner.id && step.id === nextStep?.step.id && <span className="gw-next-label">次に取り組む</span>}
              <button className="gw-step-link" onClick={() => openSource(step, owner.id)} title="元のメモへ">{step.source.text}</button>
              <small className="gw-step-goal">{owner.title}</small>
            </div>
            <StepMenu label={step.source.text + 'の今日の操作'}>
              {visibleSteps[index - 1]?.owner.id === owner.id && <button onClick={() => moveToday(index, -1)}><ArrowUp size={14} />上に移動</button>}
              {visibleSteps[index + 1]?.owner.id === owner.id && <button onClick={() => moveToday(index, 1)}><ArrowDown size={14} />下に移動</button>}
              <button onClick={() => updateGoal(current => ({ ...current,
                todayIds: current.todayIds.filter(id => id !== step.id) }), owner.id)}>今日から外す</button>
            </StepMenu>
          </li>)}
        </ol>
      </section> : <section className="gw-all-tasks" aria-label="すべてのタスク">
        {goalsWithTasks.length === 0 && <p className="gw-empty">タスクはありません。</p>}
        {goalsWithTasks.map(owner => <section key={owner.id} className="gw-task-group" data-color={goalColor(owner)}>
          <h2><span className="gw-goal-dot gw-goal-gradient" />{owner.title}</h2>
          <Roadmap goal={owner} steps={owner.steps}
            openSource={step => openSource(step, owner.id)} divide={step => divide(step, owner.id)}
            addToToday={id => {
              updateGoal(current => planStep(current, id, today), owner.id);
              setTaskView('today');
              setAnnouncement('今日の一歩に追加しました。');
            }} />
        </section>)}
      </section>}
    </aside>
    <div className="gw-sr-only" role="status">{announcement}</div>
  </main>;
}
