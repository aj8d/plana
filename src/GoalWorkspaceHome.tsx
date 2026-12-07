import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState, type DragEvent } from 'react';
import { ArrowDown, ArrowUp, ArrowUpRight, Check, Circle, ListFilter, Plus, X } from 'lucide-react';
import type { EditorState } from 'prosemirror-state';
import GoalFilesSidebar from './GoalFilesSidebar';
import GoalNoteEditor, { passageDrag } from './GoalNoteEditor';
import GoalStepTree, { StepMenu } from './GoalStepTree';
import GoalWorkspaceCalendar from './GoalWorkspaceCalendar';
import GoalWorkspaceTabs, { noteTabId, readWorkspaceTabs, WORKSPACE_TABS_KEY, WorkspaceTabPanel,
  type NoteTab } from './GoalWorkspaceTabs';
import { goalColor, type GoalColor } from './goal-colors';
import { localDay } from './today-schedule';
import {
  extractStep, GOAL_WORKSPACE_KEY, newGoal, newNote, planStep, readGoalWorkspace, reviseWorkspaceNote,
  type GoalWorkspace, type StepSource, type TodayInsertion, type WorkspaceGoal, type WorkspaceStep,
} from './goal-workspace';
import { locatePassage } from './passage-range';
import './goal-workspace.css';

type DraggedPassage = { goalId: string; source: StepSource; paragraph: number | null };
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
  const [showCompleted, setShowCompleted] = useState(false);
  const [dragSource, setDragSource] = useState<DraggedPassage | null>(null);
  const [overToday, setOverToday] = useState(false);
  const [todayInsertion, setTodayInsertion] = useState<TodayInsertion | undefined>();
  const [saveFailed, setSaveFailed] = useState(false);
  const [announcement, setAnnouncement] = useState('');
  const [focusTitle, setFocusTitle] = useState(false);
  const titleField = useRef<HTMLInputElement>(null);
  const completionFilter = useRef<HTMLButtonElement>(null);
  const editorCache = useRef(new Map<string, EditorState>());

  const goal = workspace.goals.find(entry => entry.id === workspace.activeGoalId) ?? workspace.goals[0];
  const note = goal.notes.find(entry => entry.id === goal.activeNoteId) ?? goal.notes[0];
  const currentNoteTab = noteTabId({ goalId: goal.id, noteId: note.id });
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
    setDragSource({ goalId: goal.id, source, paragraph });
  }

  function endDrag() {
    setDragSource(null);
    setOverToday(false);
    setTodayInsertion(undefined);
  }

  function dropBeforeOrAfter(event: DragEvent, ownerId: string): TodayInsertion | undefined {
    const target = event.target instanceof Element ? event.target.closest<HTMLElement>('[data-today-step]') : null;
    if (target?.dataset.goal !== ownerId || !target.dataset.todayStep) return;
    const bounds = target.getBoundingClientRect();
    return { targetId: target.dataset.todayStep, edge: event.clientY < bounds.top + bounds.height / 2 ? 'before' : 'after' };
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
      onOpenSource={openSource} onAddToToday={addToToday} onDivide={divide}
      onEdit={(goalId, title, color) => updateGoal(current => ({ ...current, title, color }), goalId)} />

    <section className="gw-paper" aria-label="ワークスペース">
      <GoalWorkspaceTabs workspace={workspace} state={tabs} onSelect={selectTab} onClose={closeTab}>
        <WorkspaceTabPanel className="gw-tab-panel" value="calendar">
          <GoalWorkspaceCalendar goals={workspace.goals} today={today} todaySteps={todaySteps}
            selected={calendarDay ?? today} setSelected={setCalendarDay} openSource={openSource} />
        </WorkspaceTabPanel>
        <WorkspaceTabPanel className="gw-tab-panel" value="graph">
          <Suspense fallback={<p className="gw-empty gw-tab-loading" role="status">グラフを開いています…</p>}>
            <GoalWorkspaceGraph goal={goal} openSource={openSource} />
          </Suspense>
        </WorkspaceTabPanel>
        <WorkspaceTabPanel className="gw-tab-panel" value={currentNoteTab} key={currentNoteTab}>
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
            <GoalNoteEditor note={note} jump={jump} cacheKey={currentNoteTab} editorCache={editorCache.current}
              draggedParagraph={dragSource?.goalId === goal.id && dragSource.source.noteId === note.id ? dragSource.paragraph : null}
              onChange={({ body, softBreaks }, movedPassage) => updateGoal(current => {
                const file = current.notes.find(entry => entry.id === note.id);
                return file ? reviseWorkspaceNote(current, file, body, softBreaks, movedPassage) : current;
              })}
              onSelection={range => setSelection(range && { noteId: note.id, ...range })}
              onDragStart={(event, range, index) => beginDrag(event.dataTransfer, { noteId: note.id, ...range }, index)}
              onDragEnd={endDrag} onAddParagraph={range => addStep({ noteId: note.id, ...range }, true)} />
          </div>
        </WorkspaceTabPanel>
      </GoalWorkspaceTabs>
    </section>

    <aside className="gw-plan" aria-label="タスク一覧" data-dragging={!!dragSource} data-over={overToday}
      onDragOver={event => {
        if (!dragSource || !event.dataTransfer.types.includes(passageDrag)) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = 'copy';
        setOverToday(true);
        const next = dropBeforeOrAfter(event, dragSource.goalId);
        setTodayInsertion(current => current?.targetId === next?.targetId && current?.edge === next?.edge ? current : next);
      }}
      onDragLeave={event => {
        if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) {
          setOverToday(false);
          setTodayInsertion(undefined);
        }
      }}
      onDrop={event => {
        if (!dragSource || event.dataTransfer.getData(passageDrag) !== dragSource.source.noteId) return;
        event.preventDefault();
        addStep(dragSource.source, true, dragSource.goalId, dropBeforeOrAfter(event, dragSource.goalId));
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
          : <p className="gw-empty">メモの段落をここにドラッグできます。</p>)}
        <ol className="gw-today-list">
          {visibleSteps.map(({ owner, step }, index) => <li key={owner.id + '/' + step.id} className="gw-today-row"
            data-goal={owner.id} data-today-step={step.id}
            data-insert={owner.id === dragSource?.goalId && todayInsertion?.targetId === step.id ? todayInsertion.edge : undefined}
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
          <GoalStepTree goal={owner} steps={owner.steps}
            openSource={step => openSource(step, owner.id)} divide={step => divide(step, owner.id)}
            addToToday={step => addToToday(step, owner.id)} />
        </section>)}
      </section>}
    </aside>
    <div className="gw-sr-only" role="status">{announcement}</div>
  </main>;
}
