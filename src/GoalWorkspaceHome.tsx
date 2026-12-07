import { Fragment, lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import { ArrowUpRight, Check, ChevronRight, Plus, X } from 'lucide-react';
import type { EditorState } from 'prosemirror-state';
import GoalFilesSidebar from './GoalFilesSidebar';
import GoalWorkspaceSearch from './GoalWorkspaceSearch';
import GoalWorkspaceDays from './GoalWorkspaceDays';
import GoalNoteEditor, { passageDrag } from './GoalNoteEditor';
import GoalStepTree from './GoalStepTree';
import GoalWorkspaceCalendar from './GoalWorkspaceCalendar';
import GoalWorkspaceTabs, { noteTabId, readWorkspaceTabs, WORKSPACE_TABS_KEY, WorkspaceTabPanel,
  type NoteTab } from './GoalWorkspaceTabs';
import { goalColor, type GoalColor } from './goal-colors';
import { localDay } from './today-schedule';
import {
  extractStep, GOAL_WORKSPACE_KEY, movePlannedStep, newGoal, newNote, planStep, readGoalWorkspace, reviseWorkspaceNote,
  type GoalWorkspace, type StepSource, type TodayInsertion, type WorkspaceGoal, type WorkspaceStep,
} from './goal-workspace';
import { locatePassage } from './passage-range';
import './goal-workspace.css';

type PlanDrag = { kind: 'passage'; goalId: string; source: StepSource; paragraph: number | null }
  | { kind: 'today'; goalId: string; stepId: string };
type TodayRow = { owner: WorkspaceGoal; step: WorkspaceStep };
const todayOrderDrag = 'application/x-plana-today-step';
const GoalWorkspaceGraph = lazy(() => import('./GoalWorkspaceGraph'));

function loadWorkspace() {
  try {
    return readGoalWorkspace(localStorage.getItem(GOAL_WORKSPACE_KEY));
  } catch {
    return readGoalWorkspace(null);
  }
}

export default function GoalWorkspaceHome() {
  const [workspace, setWorkspace] = useState(loadWorkspace);
  const [tabs, setTabs] = useState(() => {
    try { return readWorkspaceTabs(workspace, localStorage.getItem(WORKSPACE_TABS_KEY)); }
    catch { return readWorkspaceTabs(workspace, null); }
  });
  const [today, setToday] = useState(localDay);
  const [calendarDay, setCalendarDay] = useState<string | null>(null);
  const [selection, setSelection] = useState<StepSource | null>(null);
  const [jump, setJump] = useState<{ start: number; end: number } | null>(null);
  const [parent, setParent] = useState<WorkspaceStep | null>(null);
  const [taskView, setTaskView] = useState<'today' | 'all'>('today');
  const [dragSource, setDragSource] = useState<PlanDrag | null>(null);
  const [overToday, setOverToday] = useState(false);
  const [todayInsertion, setTodayInsertion] = useState<TodayInsertion | undefined>();
  const [saveFailed, setSaveFailed] = useState(false);
  const [announcement, setAnnouncement] = useState('');
  const [focusTitle, setFocusTitle] = useState(false);
  const titleField = useRef<HTMLInputElement>(null);
  const editorCache = useRef(new Map<string, EditorState>());
  const surface = useRef<HTMLElement>(null);
  const planSurface = useRef<HTMLElement>(null);
  const taskFocus = useRef<{ goalId: string; id: string } | null>(null);

  const goal = workspace.goals.find(entry => entry.id === workspace.activeGoalId) ?? workspace.goals[0];
  const note = goal.notes.find(entry => entry.id === goal.activeNoteId) ?? goal.notes[0];
  const currentNoteTab = noteTabId({ goalId: goal.id, noteId: note.id });
  const view = tabs.active === 'calendar' || tabs.active === 'graph' ? tabs.active : null;
  const taskPassages = useMemo(() => goal.steps.filter(step => step.source.noteId === note.id).map(step => step.source),
    [goal.steps, note.id]);
  const todaySteps = workspace.goals.flatMap(owner => {
    const byId = new Map(owner.steps.map(step => [step.id, step]));
    return owner.todayIds.flatMap(id => {
      const step = byId.get(id);
      return step && (!step.completedOn || step.completedOn === today) ? [{ owner, step }] : [];
    });
  });
  const pendingSteps = todaySteps.filter(({ step }) => !step.completedOn);
  const completedSteps = todaySteps.filter(({ step }) => !!step.completedOn);
  const completedDrag = dragSource?.kind === 'today' && completedSteps.some(({ owner, step }) =>
    owner.id === dragSource.goalId && step.id === dragSource.stepId);
  const dragSteps = completedDrag ? completedSteps : pendingSteps;
  const goalsWithTasks = workspace.goals.filter(owner => owner.steps.length > 0);
  const dragType = dragSource?.kind === 'today' ? todayOrderDrag : passageDrag;
  const dragGoal = workspace.goals.find(owner => owner.id === dragSource?.goalId);
  const slotIndex = dragSource && overToday ? dropSlotIndex(dragSource.goalId, todayInsertion) : -1;
  const endDrag = useCallback(() => {
    setDragSource(null);
    setOverToday(false);
    setTodayInsertion(undefined);
  }, []);

  useEffect(() => {
    if (!dragSource) return;
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') endDrag();
    };
    window.addEventListener('keydown', escape, true);
    window.addEventListener('dragend', endDrag, true);
    return () => {
      window.removeEventListener('keydown', escape, true);
      window.removeEventListener('dragend', endDrag, true);
    };
  }, [dragSource, endDrag]);

  useEffect(() => {
    try {
      localStorage.setItem(GOAL_WORKSPACE_KEY, JSON.stringify(workspace));
      setSaveFailed(false);
    } catch {
      setSaveFailed(true);
    }
  }, [workspace]);

  useEffect(() => {
    try { localStorage.setItem(WORKSPACE_TABS_KEY, JSON.stringify(tabs)); }
    catch { /* Tab switching still works for this visit. */ }
  }, [tabs]);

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
    const target = taskFocus.current;
    if (!target) return;
    taskFocus.current = null;
    const plan = planSurface.current;
    const row = [...plan?.querySelectorAll<HTMLElement>('[data-today-step]') ?? []].find(element =>
      element.dataset.goal === target.goalId && element.dataset.todayStep === target.id);
    const control = row?.closest('details:not([open])')?.querySelector<HTMLElement>('summary')
      ?? row?.querySelector<HTMLButtonElement>('.gw-check');
    control?.focus({ preventScroll: true });
  }, [workspace]);

  function updateGoal(update: (current: WorkspaceGoal) => WorkspaceGoal, goalId = goal.id) {
    setWorkspace(current => ({ ...current, goals: current.goals.map(entry => entry.id === goalId ? update(entry) : entry) }));
  }

  function openNote(goalId: string, id: string, newFile?: ReturnType<typeof newNote>) {
    setSelection(null);
    setJump(null);
    if (goalId !== goal.id) setParent(null);
    setWorkspace(current => ({
      activeGoalId: goalId,
      goals: current.goals.map(entry => entry.id === goalId
        ? { ...entry, activeNoteId: id, notes: newFile ? [...entry.notes, newFile] : entry.notes }
        : entry),
    }));
    revealNoteTab({ goalId, noteId: id });
  }

  function revealNoteTab(tab: NoteTab) {
    const id = noteTabId(tab);
    setTabs(current => ({ active: id, notes: current.notes.some(note => noteTabId(note) === id)
      ? current.notes : [...current.notes, tab] }));
  }

  function selectTab(value: string) {
    const file = tabs.notes.find(tab => noteTabId(tab) === value);
    if (file) openNote(file.goalId, file.noteId);
    else {
      setSelection(null);
      setJump(null);
      setTabs(current => ({ ...current, active: value }));
    }
  }

  function closeTab(tab: NoteTab) {
    const id = noteTabId(tab);
    const index = tabs.notes.findIndex(entry => noteTabId(entry) === id);
    if (index < 0) return;
    const notes = tabs.notes.filter(entry => noteTabId(entry) !== id);
    const neighbor = notes[index] ?? notes[index - 1];
    editorCache.current.delete(id);
    if (tabs.active !== id) setTabs(current => ({ ...current, notes }));
    else {
      if (neighbor) openNote(neighbor.goalId, neighbor.noteId);
      else setParent(null);
      setTabs({ notes, active: neighbor ? noteTabId(neighbor) : 'calendar' });
    }
  }

  function createNote(goalId: string) {
    const entry = newNote();
    openNote(goalId, entry.id, entry);
    setFocusTitle(true);
  }

  function createGoal(title: string, color: GoalColor) {
    const entry = { ...newGoal(title), color };
    setSelection(null);
    setJump(null);
    setParent(null);
    setWorkspace(current => ({ activeGoalId: entry.id, goals: [...current.goals, entry] }));
    revealNoteTab({ goalId: entry.id, noteId: entry.activeNoteId });
    setFocusTitle(true);
  }

  function openSource(step: WorkspaceStep, goalId: string, mode: 'select' | 'continue' = 'select') {
    const file = workspace.goals.find(owner => owner.id === goalId)?.notes.find(entry => entry.id === step.source.noteId);
    const start = file ? locatePassage(file.body, step.source) : -1;
    openNote(goalId, step.source.noteId);
    const end = start < 0 ? 0 : start + step.source.text.length;
    setJump({ start: mode === 'continue' ? end : Math.max(0, start), end });
    if (start < 0) setAnnouncement('元の一節が見つからないため、メモを開きました。');
  }

  function divide(step: WorkspaceStep, goalId: string) {
    openSource(step, goalId, 'continue');
    setParent(step);
    setSelection(null);
  }

  function addToToday(step: WorkspaceStep, goalId: string) {
    updateGoal(current => planStep(current, step.id, today), goalId);
    setTaskView('today');
    setAnnouncement('今日の一歩に追加しました。');
  }

  function addStep(source: StepSource, schedule: boolean, goalId = goal.id, insertion?: TodayInsertion) {
    const owner = workspace.goals.find(entry => entry.id === goalId);
    if (!owner) return;
    const next = extractStep(owner, source, crypto.randomUUID(), goalId === goal.id ? parent?.id ?? null : null, schedule, today, insertion);
    if (next !== owner) updateGoal(() => next, goalId);
    setAnnouncement(next === owner ? 'この一節のステップはすでにあります。'
      : schedule ? '今日の一歩に追加しました。' : '道筋にステップを追加しました。');
    setTaskView(schedule ? 'today' : 'all');
    setParent(null);
    setSelection(null);
  }

  function beginDrag(transfer: DataTransfer | null, source: StepSource, paragraph: number | null = null) {
    if (!transfer) return;
    transfer.setData(passageDrag, source.noteId);
    transfer.effectAllowed = paragraph === null ? 'copy' : 'copyMove';
    setDragCard(transfer, source.text, goalColor(goal));
    setDragSource({ kind: 'passage', goalId: goal.id, source, paragraph });
  }

  function setDragCard(transfer: DataTransfer, text: string, color: GoalColor) {
    if (!surface.current) return;
    const card = document.createElement('div');
    card.className = 'gw-drag-card';
    card.dataset.color = color;
    card.setAttribute('aria-hidden', 'true');
    const title = document.createElement('span');
    title.textContent = text;
    card.append(title);
    surface.current.append(card);
    transfer.setDragImage(card, 18, 18);
    requestAnimationFrame(() => card.remove());
  }

  function dropBeforeOrAfter(event: DragEvent, source: PlanDrag): TodayInsertion | undefined {
    // Keep the native drop surface still while the cards underneath it make room.
    const target = document.elementsFromPoint(event.clientX, event.clientY).find((element): element is HTMLElement =>
      element instanceof HTMLElement && element.matches('.gw-plan-slot, [data-today-step]') && event.currentTarget.contains(element));
    if (target?.classList.contains('gw-plan-slot')) return todayInsertion;
    if (target?.dataset.goal !== source.goalId || !target.dataset.todayStep || (target.dataset.done === 'true') !== completedDrag) {
      const last = dragSteps[dropSlotIndex(source.goalId, undefined) - 1];
      if (last?.owner.id !== source.goalId || (source.kind === 'today' && source.stepId === last.step.id)) return;
      return { targetId: last.step.id, edge: 'after' };
    }
    if (source.kind === 'today' && target.dataset.todayStep === source.stepId) return;
    const bounds = target.getBoundingClientRect();
    return { targetId: target.dataset.todayStep, edge: event.clientY < bounds.top + bounds.height / 2 ? 'before' : 'after' };
  }

  function dropSlotIndex(goalId: string, anchor: TodayInsertion | undefined) {
    if (anchor) {
      const index = dragSteps.findIndex(({ owner, step }) => owner.id === goalId && step.id === anchor.targetId);
      if (index >= 0) return index + (anchor.edge === 'after' ? 1 : 0);
    }
    const position = workspace.goals.findIndex(owner => owner.id === goalId);
    const throughOwner = new Set(workspace.goals.slice(0, position + 1).map(owner => owner.id));
    return dragSteps.filter(({ owner }) => throughOwner.has(owner.id)).length;
  }

  function moveToday(stepId: string, goalId: string, insertion: TodayInsertion) {
    updateGoal(current => movePlannedStep(current, stepId, insertion), goalId);
    setAnnouncement('今日の順番を変更しました。');
  }

  const previewSlot = <li className="gw-plan-slot" aria-hidden="true" data-color={dragGoal && goalColor(dragGoal)} />;

  function renderPlanRows(rows: TodayRow[], completed: boolean) {
    const insertionIndex = completed === completedDrag ? slotIndex : -1;
    return <ol className="gw-today-list" aria-label={completed ? '完了したタスク' : '未完了のタスク'}>
      {rows.map(({ owner, step }, index) => {
        const isNext = !completed && index === 0;
        return <Fragment key={owner.id + '/' + step.id}>
          {insertionIndex === index && previewSlot}
          <li className="gw-today-row" data-goal={owner.id} data-today-step={step.id}
            data-drag-source={dragSource?.kind === 'today' && dragSource.goalId === owner.id && dragSource.stepId === step.id}
            data-color={goalColor(owner)} data-done={completed}>
            <button type="button" className="gw-check" aria-current={isNext ? 'step' : undefined}
              aria-label={step.source.text + (completed ? 'を未完了に戻す' : 'を完了')} onClick={() => {
                taskFocus.current = { goalId: owner.id, id: step.id };
                updateGoal(current => ({ ...current, steps: current.steps.map(entry => entry.id === step.id
                  ? { ...entry, completedOn: entry.completedOn ? null : today } : entry) }), owner.id);
                setAnnouncement(completed ? '未完了に戻しました。' : '完了しました。');
              }}>
              <span className="gw-check-marker" aria-hidden="true">{completed && <Check size={12} />}</span>
            </button>
            <div>
              {isNext && <small className="gw-next-label">次にやること</small>}
              <button type="button" className="gw-step-link" draggable aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown"
                title="クリックで元のメモへ、ドラッグで並べ替え" onClick={() => openSource(step, owner.id)}
                onDragStart={event => {
                  event.dataTransfer.setData(todayOrderDrag, step.id);
                  event.dataTransfer.effectAllowed = 'move';
                  setDragCard(event.dataTransfer, step.source.text, goalColor(owner));
                  setDragSource({ kind: 'today', goalId: owner.id, stepId: step.id });
                }} onDragEnd={endDrag}
                onKeyDown={event => {
                  if (!event.altKey || (event.key !== 'ArrowUp' && event.key !== 'ArrowDown')) return;
                  const upwards = event.key === 'ArrowUp';
                  const other = rows[index + (upwards ? -1 : 1)];
                  if (other?.owner.id !== owner.id) return;
                  event.preventDefault();
                  moveToday(step.id, owner.id, { targetId: other.step.id, edge: upwards ? 'before' : 'after' });
                }}>{step.source.text}</button>
              <small className="gw-step-goal">{owner.title}</small>
            </div>
          </li>
        </Fragment>;
      })}
      {insertionIndex === rows.length && previewSlot}
    </ol>;
  }

  return <main className="goal-workspace" data-color={goalColor(goal)} ref={surface}>
    <GoalWorkspaceSearch goals={workspace.goals} onChoose={result => {
      if (result.kind === 'task') {
        openSource(result.step, result.goalId);
        return;
      }
      openNote(result.goalId, result.noteId);
      const start = result.passage?.start ?? 0;
      setJump({ start, end: start + (result.passage?.text.length ?? 0) });
    }} />
    <GoalFilesSidebar active={goal} currentNoteId={view ? null : note.id} view={view} goals={workspace.goals}
      onOpen={openNote} onOpenView={selectTab}
      onAddNote={createNote} onCreate={createGoal}
      onOpenSource={openSource} onAddToToday={addToToday} onDivide={divide}
      onEdit={(goalId, title, color) => updateGoal(current => ({ ...current, title, color }), goalId)} />

    <section className="gw-paper" aria-label="ワークスペース">
      <GoalWorkspaceTabs workspace={workspace} state={tabs} onSelect={selectTab} onClose={closeTab}>
        {view === 'calendar' && <div className="gw-workspace-view">
          <GoalWorkspaceCalendar goals={workspace.goals} today={today} todaySteps={todaySteps}
            selected={calendarDay ?? today} setSelected={setCalendarDay} openSource={openSource} />
        </div>}
        {view === 'graph' && <div className="gw-workspace-view">
          <Suspense fallback={<p className="gw-empty gw-tab-loading" role="status">グラフを開いています…</p>}>
            <GoalWorkspaceGraph goal={goal} openSource={openSource} />
          </Suspense>
        </div>}
        {!view && <WorkspaceTabPanel className="gw-workspace-view" value={currentNoteTab} key={currentNoteTab}>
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
                <div><span>{parent.source.text} を分ける</span>
                  <small>次にやることを書き、一節を選びます。</small></div>
                <button className="gw-icon" aria-label="細分化をキャンセル" onClick={() => setParent(null)}><X size={14} /></button>
              </div>}
              {selection && <div className="gw-selection-actions" role="group" aria-label="選んだ一節の操作">
                <button onClick={() => addStep(selection, false)}><Plus size={14} />{parent ? '子ステップにする' : 'ステップにする'}</button>
                <button className="gw-primary" draggable onDragStart={event => beginDrag(event.dataTransfer, selection)}
                  onDragEnd={endDrag} onClick={() => addStep(selection, true)}><ArrowUpRight size={14} />今日取り組む</button>
              </div>}
            </div>
            <GoalNoteEditor note={note} jump={jump} cacheKey={currentNoteTab} editorCache={editorCache.current} taskPassages={taskPassages}
              draggedParagraph={dragSource?.kind === 'passage' && dragSource.goalId === goal.id &&
                dragSource.source.noteId === note.id ? dragSource.paragraph : null}
              onChange={({ body, softBreaks }, movedPassage) => updateGoal(current => {
                const file = current.notes.find(entry => entry.id === note.id);
                return file ? reviseWorkspaceNote(current, file, body, softBreaks, movedPassage) : current;
              })}
              onSelection={range => setSelection(range && { noteId: note.id, ...range })}
              onDragStart={(event, range, index) => beginDrag(event.dataTransfer, { noteId: note.id, ...range }, index)}
              onDragEnd={endDrag} onAddParagraph={range => addStep({ noteId: note.id, ...range }, true)} />
          </div>
        </WorkspaceTabPanel>}
      </GoalWorkspaceTabs>
    </section>

    <aside className="gw-plan" ref={planSurface} aria-label="タスク一覧" data-dragging={!!dragSource} data-over={overToday}
      onDragOver={event => {
        if (!dragSource || !event.dataTransfer.types.includes(dragType)) return;
        const next = dropBeforeOrAfter(event, dragSource);
        const canDrop = dragSource.kind === 'passage' || !!next;
        if (canDrop) {
          event.preventDefault();
          event.dataTransfer.dropEffect = dragSource.kind === 'today' ? 'move' : 'copy';
        }
        setOverToday(canDrop);
        setTodayInsertion(current => current?.targetId === next?.targetId && current?.edge === next?.edge ? current : next);
      }}
      onDragLeave={event => {
        if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) {
          setOverToday(false);
          setTodayInsertion(undefined);
        }
      }}
      onDrop={event => {
        if (!dragSource) return;
        const id = dragSource.kind === 'today' ? dragSource.stepId : dragSource.source.noteId;
        if (event.dataTransfer.getData(dragType) !== id) return;
        event.preventDefault();
        const insertion = dropBeforeOrAfter(event, dragSource);
        if (dragSource.kind === 'passage') addStep(dragSource.source, true, dragSource.goalId, insertion);
        else if (insertion) moveToday(dragSource.stepId, dragSource.goalId, insertion);
        endDrag();
      }}>
      <div className="gw-plan-scroll">
        <div className="gw-plan-heading">
          <div className="gw-task-switch" role="group" aria-label="タスクの表示">
            <button type="button" aria-pressed={taskView === 'today'} onClick={() => setTaskView('today')}>今日</button>
            <button type="button" aria-pressed={taskView === 'all'} onClick={() => setTaskView('all')}>すべて</button>
          </div>
          {taskView === 'today' && <time dateTime={today}>{Number(today.slice(5, 7))}/{Number(today.slice(8, 10))}</time>}
        </div>
        {taskView === 'today' ? <section className="gw-today" aria-label="今日の一歩">
          {pendingSteps.length === 0 && (slotIndex < 0 || completedDrag) && <p className="gw-empty">未完了のタスクはありません。</p>}
          {renderPlanRows(pendingSteps, false)}
          {completedSteps.length > 0 && <details className="gw-completed">
            <summary>完了済み {completedSteps.length}件 <ChevronRight size={13} aria-hidden="true" /></summary>
            {renderPlanRows(completedSteps, true)}
          </details>}
        </section> : <section className="gw-all-tasks" aria-label="すべてのタスク">
          {dragSource?.kind === 'passage' && overToday && <p className="gw-plan-slot">ここに置くと今日に追加</p>}
          {goalsWithTasks.length === 0 && <p className="gw-empty">タスクはありません。</p>}
          {goalsWithTasks.map(owner => <section key={owner.id} className="gw-task-group" data-color={goalColor(owner)}>
            <h2><span className="gw-goal-dot gw-goal-gradient" />{owner.title}</h2>
            <GoalStepTree goal={owner} steps={owner.steps}
              openSource={step => openSource(step, owner.id)} divide={step => divide(step, owner.id)}
              addToToday={step => addToToday(step, owner.id)} removeFromToday={step => {
                updateGoal(current => ({ ...current, todayIds: current.todayIds.filter(id => id !== step.id) }), owner.id);
                setAnnouncement('今日の予定から外しました。');
              }} />
          </section>)}
        </section>}
      </div>
    </aside>
    <GoalWorkspaceDays today={today} />
    <div className="gw-sr-only" role="status">{announcement}</div>
  </main>;
}
