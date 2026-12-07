import { useEffect, useLayoutEffect, useRef, useState, type DragEvent, type KeyboardEvent } from 'react';
import {
  ArrowDown, ArrowUp, ArrowUpRight, CalendarDays, Check, ChevronLeft, ChevronRight, Circle,
  FileText, Flag, GripVertical, ListPlus, PanelLeft, PanelRight, Plus, Timer, Undo2, Waypoints,
} from 'lucide-react';
import { nextDay } from './day-plan';
import { Dialog } from './PlanEditors';
import {
  finishDay, isPassage, outlineParent, NOTEBOOK_KEY, passageAt, readNotebook, reviseNote, samePassage, setFlow,
  type FlowItem, type Notebook, type Passage,
} from './notebook';
import { localDay, validDay } from './today-schedule';
import './notebook.css';

const dateLabel = new Intl.DateTimeFormat('ja-JP', { month: 'long', day: 'numeric', weekday: 'long' });
const monthLabel = new Intl.DateTimeFormat('ja-JP', { year: 'numeric', month: 'long' });
const weekdays = ['月', '火', '水', '木', '金', '土', '日'];
const dateOf = (day: string) => new Date(day + 'T12:00:00');
const shortDay = (day: string) => day.slice(5).replace('-', '/');
const dayLabel = (day: string) => dateLabel.format(dateOf(day));
const offsetFromMonday = (date: Date) => (date.getDay() + 6) % 7;
const noteDragType = 'application/x-plana-passage';
const flowDragType = 'application/x-plana-flow';

function load(today: string) {
  try { return readNotebook(localStorage.getItem(NOTEBOOK_KEY), today); }
  catch { return readNotebook(null, today); }
}

function FocusTimer({ item, close }: { item: FlowItem | undefined; close: () => void }) {
  const [minutes, setMinutes] = useState(25);
  const [deadline, setDeadline] = useState<number | null>(null);
  const [remaining, setRemaining] = useState(25 * 60);
  useEffect(() => {
    if (deadline === null) return;
    const tick = () => {
      const seconds = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      setRemaining(seconds);
      if (!seconds) setDeadline(null);
    };
    const interval = window.setInterval(tick, 200);
    return () => window.clearInterval(interval);
  }, [deadline]);
  const formatted = [Math.floor(remaining / 60), remaining % 60].map(value => String(value).padStart(2, '0')).join(':');
  return <Dialog heading="集中タイマー" close={close}>
    {item && <p className="nb-focus-task">{item.source.text}</p>}
    <div className="nb-clock" role="timer" aria-label="残り時間">{formatted}</div>
    <div className="nb-timer-actions">
      <label>時間
        <select value={minutes} disabled={deadline !== null} onChange={event => {
          const next = Number(event.target.value);
          setMinutes(next);
          setRemaining(next * 60);
        }}>
          {[5, 15, 25, 45].map(value => <option key={value} value={value}>{value}分</option>)}
        </select>
      </label>
      <button className="nb-action" onClick={() => {
        if (deadline !== null) setDeadline(null);
        else {
          const seconds = remaining || minutes * 60;
          setRemaining(seconds);
          setDeadline(Date.now() + seconds * 1000);
        }
      }}>{deadline !== null ? '一時停止' : remaining === minutes * 60 || !remaining ? '開始' : '再開'}</button>
      <button className="nb-action" onClick={() => { setDeadline(null); setRemaining(minutes * 60); }}>リセット</button>
    </div>
    {!remaining && <p role="status">集中時間が終わりました。</p>}
  </Dialog>;
}

function MonthCalendar({ day, today, book, open }: {
  day: string; today: string; book: Notebook; open: (day: string) => void;
}) {
  const [month, setMonth] = useState(day.slice(0, 7) + '-01');
  const date = dateOf(month);
  const padding = offsetFromMonday(date);
  const last = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
  function step(offset: number) {
    const changed = dateOf(month);
    changed.setMonth(changed.getMonth() + offset);
    setMonth(localDay(changed));
  }
  return <section className="nb-calendar" aria-label="カレンダー">
    <header className="nb-content-header">
      <h1>{monthLabel.format(date)}</h1>
      <div>
        <button className="nb-icon" aria-label="前の月" onClick={() => step(-1)}><ChevronLeft size={17}/></button>
        <button className="nb-icon" aria-label="次の月" onClick={() => step(1)}><ChevronRight size={17}/></button>
      </div>
    </header>
    <div className="nb-month">
      {weekdays.map(label => <span key={label} className="nb-weekday">{label}</span>)}
      {Array.from({ length: padding }, (_, i) => <span key={'pad-' + i}/>)}
      {Array.from({ length: last }, (_, i) => {
        const dayKey = nextDay(month, i);
        return <button key={dayKey} className="nb-month-date" data-today={dayKey === today} onClick={() => open(dayKey)}
          aria-label={dayLabel(dayKey) + (book.closed.includes(dayKey) ? '、締め済み' : '')}>
          <span>{i + 1}</span>
          {book.closed.includes(dayKey) ? <Check size={14}/> : book.notes[dayKey]?.trim() && <i/>}
        </button>;
      })}
    </div>
  </section>;
}

export default function NotebookHome() {
  const [today, setToday] = useState(localDay);
  const [book, setBook] = useState(() => load(today));
  const [date, setDate] = useState<string | null>(() => {
    const requested = new URLSearchParams(window.location.search).get('day');
    return validDay(requested) ? requested : null;
  });
  const [tab, setTab] = useState<'note' | 'calendar' | 'goals'>('note');
  const [savedError, setSavedError] = useState(false);
  const [hidden, setHidden] = useState({ files: false, flow: false });
  const [selection, setSelection] = useState<Passage | null>(null);
  const [goalId, setGoalId] = useState('');
  const [newGoal, setNewGoal] = useState('');
  const [message, setMessage] = useState('');
  const [undo, setUndo] = useState<Pick<Notebook, 'flow' | 'closed'> | null>(null);
  const [focus, setFocus] = useState<{ item?: FlowItem } | null>(null);
  const [target, setTarget] = useState<number | null>(null);
  const [jump, setJump] = useState<Passage | null>(null);
  const undoNotes = useRef<Notebook['notes'] | null>(null);
  const editor = useRef<HTMLTextAreaElement>(null);
  const allowTab = useRef(false);
  const day = date ?? today;
  const note = book.notes[day] ?? '';
  const items = (book.flow[today] ?? []).filter(item => !item.movedTo);
  const nextTask = items.find(item => !item.done);
  const closed = book.closed.includes(today);
  const weekStart = nextDay(day, -offsetFromMonday(dateOf(day)));
  const dates = [...new Set([today, day, ...Object.keys(book.notes)])].sort().reverse();
  const activeGoal = book.goals.find(goal => goal.id === goalId) ?? book.goals[0];

  function save(next: Notebook) {
    setBook(next);
    try {
      localStorage.setItem(NOTEBOOK_KEY, JSON.stringify(next));
      setSavedError(false);
    } catch {
      setSavedError(true);
    }
  }

  useEffect(() => {
    try { if (!localStorage.getItem(NOTEBOOK_KEY)) localStorage.setItem(NOTEBOOK_KEY, JSON.stringify(book)); }
    catch { setSavedError(true); }
    const refresh = () => setToday(localDay());
    const interval = window.setInterval(refresh, 15000);
    const sync = (event: StorageEvent) => {
      if (event.key !== NOTEBOOK_KEY && event.key !== null) return;
      setBook(load(localDay()));
      setUndo(null);
      setSelection(null);
      setTarget(null);
    };
    window.addEventListener('focus', refresh);
    window.addEventListener('storage', sync);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener('focus', refresh);
      window.removeEventListener('storage', sync);
    };
  }, []);

  useLayoutEffect(() => {
    if (!jump || !editor.current) return;
    const field = editor.current;
    const found = jump.start >= 0 && field.value.slice(jump.start, jump.start + jump.text.length) === jump.text;
    field.focus({ preventScroll: true });
    if (found) {
      field.setSelectionRange(jump.start, jump.start + jump.text.length);
      const marker = document.createElement('span');
      const mirror = document.createElement('div');
      mirror.className = 'nb-editor nb-editor-mirror';
      mirror.style.width = field.clientWidth + 'px';
      mirror.append(field.value.slice(0, jump.start), marker, field.value.slice(jump.start));
      field.parentElement?.append(mirror);
      marker.scrollIntoView({ block: 'center' });
      // The mirror and the text area share the same origin and wrapping.
      mirror.remove();
    } else {
      field.setSelectionRange(0, 0);
      setMessage('元の一節は編集されています。メモの日付を開きました');
    }
    setJump(null);
  }, [day, tab, jump]);

  function open(day: string) {
    setDate(day === today ? null : day);
    setTab('note');
    setSelection(null);
    allowTab.current = false;
  }

  function openSource(source: Passage) {
    open(source.day);
    setJump({ ...source });
  }

  function changeNote(text: string) {
    save(reviseNote(book, day, text));
    setSelection(null);
  }

  function readSelection() {
    const field = editor.current;
    return field ? passageAt(day, field.value, field.selectionStart, field.selectionEnd) : null;
  }

  function commitFlow(next: Notebook, feedback: string) {
    undoNotes.current = book.notes;
    setUndo({ flow: book.flow, closed: book.closed });
    save(next);
    setMessage(feedback);
  }

  function place(source: Passage, index = items.length) {
    if ((book.notes[source.day] ?? '').slice(source.start, source.start + source.text.length) !== source.text || source.start < 0) return;
    if (items.some(item => samePassage(item.source, source))) {
      setMessage('この一節は今日の流れにあります');
      return;
    }
    const next = [...items];
    next.splice(index, 0, { id: crypto.randomUUID(), source, done: false });
    commitFlow(setFlow(book, today, next), '今日の流れに追加しました');
  }

  function moveItem(id: string, before: number) {
    const index = items.findIndex(item => item.id === id);
    if (index < 0 || before === index || before === index + 1) return;
    const next = [...items];
    const [item] = next.splice(index, 1);
    next.splice(before > index ? before - 1 : before, 0, item!);
    commitFlow(setFlow(book, today, next), '順番を変更しました');
  }

  function captureDrag(event: DragEvent, source: Passage) {
    event.dataTransfer.setData(noteDragType, JSON.stringify(source));
    event.dataTransfer.effectAllowed = 'copy';
  }

  function dropIndex(event: DragEvent) {
    const row = (event.target as HTMLElement).closest<HTMLElement>('[data-flow-index]');
    if (!row) return items.length;
    const box = row.getBoundingClientRect();
    return Number(row.dataset.flowIndex) + Number(event.clientY > box.top + box.height / 2);
  }

  function acceptDrag(event: DragEvent) {
    if (!event.dataTransfer.types.some(type => type === noteDragType || type === flowDragType)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = event.dataTransfer.types.includes(flowDragType) ? 'move' : 'copy';
    setTarget(dropIndex(event));
  }

  function drop(event: DragEvent) {
    event.preventDefault();
    const index = dropIndex(event);
    setTarget(null);
    const id = event.dataTransfer.getData(flowDragType);
    if (id) moveItem(id, index);
    const raw = event.dataTransfer.getData(noteDragType);
    if (raw) {
      try {
        const source: unknown = JSON.parse(raw);
        if (isPassage(source)) place(source, index);
      } catch { /* Only Plana passages can be dropped here. */ }
    }
  }

  function editorKey(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.nativeEvent.isComposing) return;
    if (event.key === 'Escape') allowTab.current = true;
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      const source = readSelection();
      if (source) place(source);
    }
    if (event.key !== 'Tab') return;
    if (allowTab.current || event.altKey || event.ctrlKey || event.metaKey) {
      allowTab.current = false;
      return;
    }
    const field = event.currentTarget;
    const start = field.selectionStart;
    const end = field.selectionEnd;
    const line = start ? note.lastIndexOf('\n', start - 1) + 1 : 0;
    const ending = note.indexOf('\n', end);
    const limit = ending < 0 ? note.length : ending;
    const fragment = note.slice(line, limit);
    const edited = fragment.split('\n').map(value => event.shiftKey ? value.replace(/^( {1,2}|\t)/, '') : '  ' + value).join('\n');
    if (fragment === edited) return;
    event.preventDefault();
    const firstDelta = edited.split('\n')[0]!.length - fragment.split('\n')[0]!.length;
    changeNote(note.slice(0, line) + edited + note.slice(limit));
    requestAnimationFrame(() => {
      if (editor.current === field) {
        field.setSelectionRange(Math.max(line, start + firstDelta), Math.max(line, end + edited.length - fragment.length));
        setSelection(readSelection());
      }
    });
  }

  function attachGoal() {
    const source = selection;
    if (!source || !activeGoal || activeGoal.passages.some(passage => samePassage(passage, source))) return;
    save({ ...book, goals: book.goals.map(goal => goal.id === activeGoal.id
      ? { ...goal, passages: [...goal.passages, source] } : goal) });
    setMessage('「' + activeGoal.title + '」に関連付けました');
  }

  return <main className="notebook-home" onDragEnd={() => setTarget(null)}>
    <header className="nb-top">
      <a className="nb-brand" href="/" aria-label="Plana ホーム"><Waypoints size={21}/><span>Plana</span></a>
      <div className="nb-top-actions">
        <button className="nb-icon" title="メモ一覧" aria-label="メモ一覧を切り替える" aria-pressed={!hidden.files}
          onClick={() => setHidden({ ...hidden, files: !hidden.files })}><PanelLeft size={17}/></button>
        <button className="nb-icon" title="今日の流れ" aria-label="今日の流れを切り替える" aria-pressed={!hidden.flow}
          onClick={() => setHidden({ ...hidden, flow: !hidden.flow })}><PanelRight size={17}/></button>
        <button className="nb-icon" title="集中タイマー" aria-label="集中タイマー" onClick={() => setFocus({ item: nextTask })}><Timer size={18}/></button>
        <details className="nb-history-links">
          <summary aria-label="以前の試作">···</summary>
          <div><a href="/plan-map">目標マップの試作</a><a href="/interaction">以前のワークスペース</a></div>
        </details>
      </div>
    </header>

    <div className="nb-layout" data-files={!hidden.files} data-flow={!hidden.flow}>
      {!hidden.files && <aside className="nb-files" aria-label="日別メモ一覧">
        <header className="nb-rail-heading"><h2>日別メモ</h2><button className="nb-icon" aria-label="今日のメモを開く" title="今日のメモを開く" onClick={() => open(today)}><Plus size={16}/></button></header>
        <nav>{dates.map(value => <button key={value} aria-current={value === day && tab === 'note' ? 'date' : undefined} onClick={() => open(value)}>
          <FileText size={14}/><span>{value === today ? '今日' : dayLabel(value)}</span><small>{value === today ? shortDay(today) : ''}</small>
        </button>)}</nav>
      </aside>}

      <section className="nb-workspace" aria-label="ワークスペース">
        <nav className="nb-tabs" aria-label="ワークスペースの表示">
          <button aria-pressed={tab === 'note'} onClick={() => setTab('note')}><FileText size={15}/>{shortDay(day)}のメモ</button>
          <button aria-pressed={tab === 'calendar'} onClick={() => setTab('calendar')}><CalendarDays size={15}/>カレンダー</button>
          <button aria-pressed={tab === 'goals'} onClick={() => setTab('goals')}><Flag size={15}/>目標ロードマップ</button>
        </nav>
        <div className="nb-sheet" key={tab + day}>
          {tab === 'note' && <div className="nb-document">
            <div className="nb-content-header"><h1>{dayLabel(day)}</h1></div>
            <div className="nb-editor-wrap">
              <textarea ref={editor} className="nb-editor" aria-label="日別メモ本文" spellCheck={false}
                value={note} placeholder="考えていることを書き出す…"
                aria-keyshortcuts="Control+Enter Meta+Enter"
                title="Tabで字下げ。入力欄から移動するにはEscのあとにTab"
                onChange={event => changeNote(event.target.value)}
                onSelect={() => setSelection(readSelection())}
                onFocus={() => setSelection(readSelection())}
                onKeyDown={editorKey}
                onDragStart={event => {
                  if (event.currentTarget.selectionStart === event.currentTarget.selectionEnd) return;
                  const source = readSelection();
                  if (source) captureDrag(event, source);
                }}/>
            </div>
            <div className="nb-note-actions">
              <button className="nb-action" disabled={!selection} draggable={!!selection}
                title="一行または選んだ一節をドラッグできます"
                onDragStart={event => { if (selection) captureDrag(event, selection); }}
                onClick={() => { if (selection) place(selection); }}>
                <GripVertical size={15}/><ListPlus size={16}/>今日の流れに追加
              </button>
              {activeGoal && <div className="nb-goal-link">
                <select aria-label="関連付ける目標" value={activeGoal.id} onChange={event => setGoalId(event.target.value)}>
                  {book.goals.map(goal => <option key={goal.id} value={goal.id}>{goal.title}</option>)}
                </select>
                <button className="nb-action" disabled={!selection} onClick={attachGoal}>目標につなぐ</button>
              </div>}
            </div>
            {day !== today && (book.flow[day] ?? []).some(item => item.movedTo) &&
              <ul className="nb-carry-history">{(book.flow[day] ?? []).filter(item => item.movedTo).map(item =>
                <li key={item.id}><ArrowUpRight size={14}/>{item.source.text}<small>{shortDay(item.movedTo!)}に持ち越し</small></li>
              )}</ul>}
          </div>}
          {tab === 'calendar' && <MonthCalendar day={day} today={today} book={book} open={open}/>}
          {tab === 'goals' && <section className="nb-roadmap">
            <div className="nb-content-header"><h1>目標ロードマップ</h1></div>
            <form className="nb-goal-form" onSubmit={event => {
              event.preventDefault();
              const title = newGoal.trim();
              if (!title) return;
              const id = crypto.randomUUID();
              save({ ...book, goals: [...book.goals, { id, title, passages: [] }] });
              setGoalId(id);
              setNewGoal('');
            }}>
              <input value={newGoal} onChange={event => setNewGoal(event.target.value)} aria-label="新しい目標" placeholder="達成したい目標を書く"/>
              <button className="nb-action" disabled={!newGoal.trim()}><Plus size={15}/>目標を追加</button>
            </form>
            {book.goals.map(goal => <section className="nb-goal" key={goal.id}>
              <h2><Flag size={16}/>{goal.title}</h2>
              {goal.passages.length === 0 && <p>日別メモの一節を選んで、この目標につなげられます。</p>}
              {[...goal.passages].sort((a, b) => b.day.localeCompare(a.day) || a.start - b.start).map((source, index) =>
                <button className="nb-passage" key={index} draggable
                  onDragStart={event => captureDrag(event, source)}
                  onClick={() => openSource(source)}>
                  <time dateTime={source.day}>{shortDay(source.day)}</time><span>{source.text}</span><ArrowUpRight size={15}/>
                </button>
              )}
            </section>)}
          </section>}
        </div>
      </section>

      {!hidden.flow && <aside className="nb-flow" aria-label="今日の流れ">
        <header className="nb-rail-heading"><h2>今日の流れ</h2><time dateTime={today}>{shortDay(today)}</time></header>
        <div className="nb-flow-content" onDragOver={acceptDrag} onDrop={drop}
          onDragLeave={event => {
            const to = event.relatedTarget;
            if (!(to instanceof Node) || !event.currentTarget.contains(to)) setTarget(null);
          }}>
          <ol className="nb-flow-list">
            {items.map((item, index) => {
              const parent = outlineParent(book.notes[item.source.day] ?? '', item.source);
              return <li key={item.id} data-flow-index={index}
              data-insert={target === index} data-next={item.id === nextTask?.id} data-done={item.done}>
              <div className="nb-flow-row">
                <button className="nb-status-dot" aria-label={item.source.text + (item.done ? 'を未完了に戻す' : 'を完了')}
                  aria-pressed={item.done} onClick={() => commitFlow(setFlow(book, today, items.map(entry =>
                    entry.id === item.id ? { ...entry, done: !entry.done } : entry)), item.done ? '未完了に戻しました' : '完了しました')}>
                  {item.done ? <Check size={13}/> : <Circle size={15}/>}
                </button>
                <button className="nb-flow-title" draggable onClick={() => openSource(item.source)} title="元のメモへ"
                  aria-label={item.source.text}
                  onDragStart={event => {
                    event.dataTransfer.setData(flowDragType, item.id);
                    event.dataTransfer.effectAllowed = 'move';
                  }}>{item.source.text}{parent && <small className="nb-flow-parent">{parent}</small>}</button>
                <details className="nb-row-menu">
                  <summary aria-label={item.source.text + 'の操作'}>···</summary>
                  <div>
                    <button onClick={() => setFocus({ item })}><Timer size={14}/>集中タイマー</button>
                    <button disabled={index === 0} onClick={() => moveItem(item.id, index - 1)}><ArrowUp size={14}/>上へ</button>
                    <button disabled={index === items.length - 1} onClick={() => moveItem(item.id, index + 2)}><ArrowDown size={14}/>下へ</button>
                    <button onClick={() => commitFlow(setFlow(book, today, items.filter(entry => entry.id !== item.id)), '今日の流れから外しました')}>今日の流れから外す</button>
                  </div>
                </details>
              </div>
            </li>;
            })}
          </ol>
          <div className="nb-flow-drop" data-insert={target === items.length}>{!items.length && 'メモの一節をここへ'}</div>
        </div>
        <footer className="nb-flow-footer">
          {closed ? <span className="nb-closed"><Check size={15}/>今日を締めました</span> :
            <button className="nb-action" disabled={!items.length && !book.notes[today]?.trim()}
              onClick={() => commitFlow(finishDay(book, today), nextTask ? '残りを明日に移して、今日を締めました' : '今日を締めました')}>
              {nextTask ? '残りを明日へ送り、締める' : '今日を締める'}
            </button>}
          <button className="nb-icon" disabled={!undo} title="元に戻す" aria-label="元に戻す" onClick={() => {
            if (!undo) return;
            // Keep the note and its latest references when undoing a plan change.
            let restored = { ...book, ...undo };
            for (const date of dates) {
              const previous = restored.notes[date] ?? '';
              const original = undoNotes.current?.[date] ?? '';
              if (previous !== original) restored = reviseNote({ ...restored, notes: { ...restored.notes, [date]: original } }, date, previous);
            }
            save({ ...restored, goals: book.goals });
            setUndo(null);
            setMessage('元に戻しました');
          }}><Undo2 size={16}/></button>
        </footer>
      </aside>}
    </div>

    <footer className="nb-bottom">
      <p className="nb-feedback" role="status">{savedError ? '保存できませんでした。この画面に変更を保持しています。' : message}</p>
      <nav className="nb-week" aria-label="週間履歴">
        <button className="nb-icon" aria-label="前の週" onClick={() => open(nextDay(day, -7))}><ChevronLeft size={15}/></button>
        {weekdays.map((label, index) => {
          const value = nextDay(weekStart, index);
          const done = book.closed.includes(value);
          return <button key={value} className="nb-week-day" aria-current={value === day ? 'date' : undefined}
            aria-label={dayLabel(value) + (value === today ? '、今日' : '') + (done ? '、締め済み' : '')}
            data-today={value === today} data-closed={done} onClick={() => open(value)}>
            <span>{done ? <Check size={12}/> : label}</span><small>{shortDay(value)}</small>
          </button>;
        })}
        <button className="nb-icon" aria-label="次の週" onClick={() => open(nextDay(day, 7))}><ChevronRight size={15}/></button>
      </nav>
    </footer>
    {focus && <FocusTimer item={focus.item} close={() => setFocus(null)}/>}
  </main>;
}
