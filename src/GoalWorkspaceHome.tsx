import { useEffect, useLayoutEffect, useRef, useState, type DragEvent, type ReactNode } from 'react';
import { ArrowDown, ArrowUp, ArrowUpRight, Check, ChevronDown, Circle, FileText, Flag, Plus, X } from 'lucide-react';
import { localDay } from './today-schedule';
import {
  extractStep, GOAL_WORKSPACE_KEY, newGoal, newNote, planStep, readGoalWorkspace, reviseWorkspaceNote,
  type GoalWorkspace, type StepSource, type WorkspaceGoal, type WorkspaceStep,
} from './goal-workspace';
import { locatePassage, selectedPassage } from './passage-range';
import './goal-workspace.css';

const passageDrag = 'application/x-plana-step-source';
const goalColors = ['sage', 'iris', 'clay'] as const;

function goalColor(id: string) {
  if (id === 'graduation') return 'sage';
  if (id === 'web-motion') return 'iris';
  return goalColors[id.charCodeAt(0) % goalColors.length];
}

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
  const [showPath, setShowPath] = useState(false);
  const [addingGoal, setAddingGoal] = useState(false);
  const [goalTitle, setGoalTitle] = useState('');
  const [dragSource, setDragSource] = useState<StepSource | null>(null);
  const [overToday, setOverToday] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const [announcement, setAnnouncement] = useState('');
  const [focusTitle, setFocusTitle] = useState(false);
  const editor = useRef<HTMLTextAreaElement>(null);
  const titleField = useRef<HTMLInputElement>(null);
  const jumpedRange = useRef(false);

  const goal = workspace.goals.find(entry => entry.id === workspace.activeGoalId) ?? workspace.goals[0];
  const note = goal.notes.find(entry => entry.id === goal.activeNoteId) ?? goal.notes[0];
  const stepById = new Map(goal.steps.map(step => [step.id, step]));
  const todaySteps = goal.todayIds.flatMap(id => {
    const step = stepById.get(id);
    return step && (!step.completedOn || step.completedOn === today) ? [step] : [];
  });
  const nextStep = todaySteps.find(step => !step.completedOn);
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
  }, [focusTitle, note.id]);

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
  }, [jump, note.body, note.id]);

  function updateGoal(update: (current: WorkspaceGoal) => WorkspaceGoal) {
    setWorkspace(current => ({ ...current, goals: current.goals.map(entry => entry.id === goal.id ? update(entry) : entry) }));
  }

  function resetSelection() {
    setSelection(null);
    jumpedRange.current = false;
  }

  function openNote(id: string) {
    resetSelection();
    setJump(null);
    updateGoal(current => ({ ...current, activeNoteId: id }));
  }

  function switchGoal(id: string) {
    if (id === goal.id) return;
    resetSelection();
    setJump(null);
    setParent(null);
    setShowPath(false);
    setAnnouncement('');
    setWorkspace(current => ({ ...current, activeGoalId: id }));
  }

  function openSource(step: WorkspaceStep) {
    openNote(step.source.noteId);
    setJump(step.source);
  }

  function divide(step: WorkspaceStep) {
    setParent(step);
    setSelection(null);
    editor.current?.focus();
  }

  function readSelection(field: HTMLTextAreaElement): StepSource | null {
    const range = selectedPassage(field.value, field.selectionStart, field.selectionEnd);
    return range ? { noteId: note.id, ...range } : null;
  }

  function addStep(source: StepSource, schedule: boolean) {
    const next = extractStep(goal, source, crypto.randomUUID(), parent?.id ?? null, schedule, today);
    if (next !== goal) updateGoal(() => next);
    setAnnouncement(next === goal ? 'この一節のステップはすでにあります。'
      : schedule ? '今日の一歩に追加しました。' : '道筋にステップを追加しました。');
    if (!schedule) setShowPath(true);
    setParent(null);
    setSelection(null);
  }

  function beginDrag(event: DragEvent, source: StepSource) {
    event.dataTransfer.setData(passageDrag, source.noteId);
    event.dataTransfer.effectAllowed = 'copy';
    setDragSource(source);
  }

  function endDrag() {
    setDragSource(null);
    setOverToday(false);
  }

  function moveToday(id: string, offset: number) {
    const ids = todaySteps.map(step => step.id);
    const index = ids.indexOf(id);
    const other = ids[index + offset];
    if (!other) return;
    updateGoal(current => ({
      ...current, todayIds: current.todayIds.map(entry => entry === id ? other : entry === other ? id : entry),
    }));
  }

  return <main className="goal-workspace" data-color={goalColor(goal.id)}>
    <aside className="gw-sidebar" aria-label="目標とメモ">
      <div className="gw-brand">Plana</div>
      <div className="gw-section-heading">
        <h2>目標</h2>
        <button className="gw-icon" aria-label="目標を追加" aria-expanded={addingGoal}
          onClick={() => setAddingGoal(value => !value)}><Plus size={17} /></button>
      </div>
      {addingGoal && <form className="gw-add-goal" onSubmit={event => {
        event.preventDefault();
        if (!goalTitle.trim()) return;
        const entry = newGoal(goalTitle.trim());
        resetSelection();
        setJump(null);
        setParent(null);
        setShowPath(false);
        setWorkspace(current => ({ activeGoalId: entry.id, goals: [...current.goals, entry] }));
        setGoalTitle('');
        setAddingGoal(false);
        setFocusTitle(true);
      }}>
        <input autoFocus aria-label="新しい目標名" placeholder="目標名" value={goalTitle}
          onChange={event => setGoalTitle(event.target.value)} />
        <button className="gw-icon" aria-label="目標を作成" disabled={!goalTitle.trim()}><Check size={16} /></button>
      </form>}
      <nav className="gw-goals" aria-label="目標">
        {workspace.goals.map(entry => <button key={entry.id} data-color={goalColor(entry.id)} aria-current={entry.id === goal.id}
          onClick={() => switchGoal(entry.id)}><span className="gw-goal-dot" />{entry.title}</button>)}
      </nav>
      <div className="gw-section-heading gw-files-heading">
        <h2>メモ</h2>
        <button className="gw-icon" aria-label="メモを追加" onClick={() => {
          const entry = newNote();
          resetSelection();
          setJump(null);
          updateGoal(current => ({ ...current, notes: [...current.notes, entry], activeNoteId: entry.id }));
          setFocusTitle(true);
        }}><Plus size={17} /></button>
      </div>
      <nav className="gw-files" aria-label={goal.title + 'のメモ'}>
        {goal.notes.map(entry => <button key={entry.id} aria-current={entry.id === note.id}
          onClick={() => openNote(entry.id)}><FileText size={15} />{entry.title.trim() || '無題のメモ'}</button>)}
      </nav>
      <a className="gw-previous" href="/notebook">日別メモの試作 <ArrowUpRight size={13} /></a>
    </aside>

    <section className="gw-paper" aria-label="ワークスペース">
      <header className="gw-paper-top"><Flag size={15} />{goal.title}</header>
      <div className="gw-document">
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
        <textarea className="gw-note-body" key={note.id} ref={editor} aria-label="メモ本文" placeholder="ここに書き始める"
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

    <aside className="gw-plan" aria-label="今日と道筋">
      <section className="gw-today" aria-label="今日の一歩" data-dragging={!!dragSource} data-over={overToday}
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
          if (!dragSource || event.dataTransfer.getData(passageDrag) !== dragSource.noteId) return;
          event.preventDefault();
          addStep(dragSource, true);
          endDrag();
        }}>
        <div className="gw-plan-heading">
          <h2>今日の一歩</h2>
          <time dateTime={today}>{Number(today.slice(5, 7))}/{Number(today.slice(8, 10))}</time>
        </div>
        {todaySteps.length === 0 && <p className="gw-empty">
          メモから一節を選び、<br />「今日取り組む」でここに置けます。
        </p>}
        <ol className="gw-today-list">
          {todaySteps.map((step, index) => <li key={step.id} className="gw-today-row"
            data-next={step.id === nextStep?.id} data-done={!!step.completedOn}>
            <button className="gw-check" aria-label={step.source.text + (step.completedOn ? 'を未完了に戻す' : 'を完了')}
              onClick={() => updateGoal(current => ({ ...current, steps: current.steps.map(entry => entry.id === step.id
                ? { ...entry, completedOn: entry.completedOn ? null : today } : entry) }))}>
              {step.completedOn ? <Check size={14} /> : <Circle size={16} />}
            </button>
            <div>
              {step.id === nextStep?.id && <span className="gw-next-label">次に取り組む</span>}
              <button className="gw-step-link" onClick={() => openSource(step)} title="元のメモへ">{step.source.text}</button>
            </div>
            <StepMenu label={step.source.text + 'の今日の操作'}>
              {index > 0 && <button onClick={() => moveToday(step.id, -1)}><ArrowUp size={14} />上に移動</button>}
              {index < todaySteps.length - 1 && <button onClick={() => moveToday(step.id, 1)}><ArrowDown size={14} />下に移動</button>}
              <button onClick={() => updateGoal(current => ({ ...current,
                todayIds: current.todayIds.filter(id => id !== step.id) }))}>今日から外す</button>
            </StepMenu>
          </li>)}
        </ol>
      </section>
      <section className="gw-path" aria-label="道筋">
        <h2><button aria-expanded={showPath} onClick={() => setShowPath(value => !value)}>
          道筋 <ChevronDown size={16} /></button></h2>
        {showPath && (goal.steps.length ? <Roadmap goal={goal} steps={goal.steps}
          openSource={openSource} addToToday={id => updateGoal(current => planStep(current, id, today))} divide={divide} />
          : <p className="gw-empty">メモから一節を選び、ステップにできます。</p>)}
      </section>
    </aside>
    <div className="gw-sr-only" role="status">{announcement}</div>
  </main>;
}
