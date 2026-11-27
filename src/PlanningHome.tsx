import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import { ArrowRight, ListPlus, CornerDownRight, GitFork, GripVertical, Map as MapIcon, NotebookPen, PanelLeft, PanelsTopLeft, Waypoints, X } from 'lucide-react';
import GoalExplorer from './GoalExplorer';
import { addChild, findTask, getTaskPath, updateTask } from './model';
import { localDay } from './today-schedule';
import { PLAN_KEY, nextDay } from './day-plan';
import {
  ORDERED_PLAN_KEY, cueLabel, insertItem, loadOrderedPlan, makeTaskItem, removeItem,
  setEffort, transferItems, updateCueItem, updateTaskItem, type OrderedPlan,
} from './ordered-plan';
import PlanMap, { taskColor } from './PlanMap';
import OrderedAgenda, { insertionAt, planTransferDay } from './OrderedAgenda';
import { CueEditor, TaskPlanEditor } from './OrderEditors';
import { TaskEditor } from './PlanEditors';
import './planning-home.css';

type Editor = { type: 'note' | 'child' | 'item'; id: string } | { type: 'newCue' };
type Dragging = { id: string; x: number; y: number };
type Gesture = Dragging & { pointer: number; originX: number; originY: number; active: boolean; source: HTMLElement };
type HistoryEntry = Pick<OrderedPlan, 'days' | 'efforts'>;

function readPlan() {
  try {
    return loadOrderedPlan(localStorage.getItem(ORDERED_PLAN_KEY), localStorage.getItem(PLAN_KEY));
  } catch {
    return loadOrderedPlan(null, null);
  }
}
export default function PlanningHome() {
  const [plan, setPlan] = useState(readPlan);
  const [selected, setSelected] = useState(() => plan.root.children.find(t => t.id === 'outline')?.id ?? plan.root.id);
  const [focus, setFocus] = useState(0);
  const [drawer, setDrawer] = useState(false);
  const [today, setToday] = useState(localDay);
  const [date, setDate] = useState<string | null>(null);
  const day = date ?? today;
  const [editor, setEditor] = useState<Editor | null>(null);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [message, setMessage] = useState('');
  const [saveError, setSaveError] = useState(false);
  const [drag, setDrag] = useState<Dragging | null>(null);
  const [target, setTarget] = useState<number | null>(null);
  const gesture = useRef<Gesture | null>(null);
  const scrollEdge = useRef({ direction: 0, since: 0 });
  const swallowClick = useRef(false);
  const treeToggle = useRef<HTMLButtonElement>(null);
  const library = useRef<HTMLElement>(null);
  const drawerWasOpen = useRef(false);
  const task = findTask(plan.root, selected) ?? plan.root;
  const path = getTaskPath(plan.root, task.id);
  const items = plan.days[day] ?? [];
  const taskItem = items.find(item => item.id === task.id);
  const dayName = day === today ? '今日' : day === nextDay(today) ? '明日' : 'この日';

  function persist(next: OrderedPlan) {
    setPlan(next);
    try { localStorage.setItem(ORDERED_PLAN_KEY, JSON.stringify(next)); setSaveError(false); }
    catch { setSaveError(true); }
  }
  useEffect(() => {
    try { if (!localStorage.getItem(ORDERED_PLAN_KEY)) localStorage.setItem(ORDERED_PLAN_KEY, JSON.stringify(plan)); }
    catch { setSaveError(true); }
    const refreshDay = () => setToday(localDay());
    const timer = setInterval(refreshDay, 30000);
    function sync(e: StorageEvent) {
      if (e.key !== ORDERED_PLAN_KEY && e.key !== null) return;
      cancel(); setEditor(null); setHistory([]); setPlan(readPlan()); setMessage('');
    }
    window.addEventListener('focus', refreshDay); window.addEventListener('storage', sync);
    window.addEventListener('blur', cancel);
    return () => { clearInterval(timer); window.removeEventListener('focus',refreshDay); window.removeEventListener('storage',sync); window.removeEventListener('blur',cancel); };
  }, []);
  useEffect(() => { cancel(); setEditor(null); setMessage(''); }, [day]);
  useEffect(() => {
    if (drawer) library.current?.querySelector<HTMLElement>('[aria-selected="true"]')?.focus({preventScroll:true});
    else if (drawerWasOpen.current) treeToggle.current?.focus({preventScroll:true});
    drawerWasOpen.current = drawer;
    if (!drawer) return;
    const desktop = matchMedia('(min-width:1081px)');
    const dock = () => { if (desktop.matches) setDrawer(false); };
    desktop.addEventListener('change',dock);
    return () => desktop.removeEventListener('change',dock);
  }, [drawer]);
  useEffect(() => {
    function escape(e: KeyboardEvent) {
      if (e.key !== 'Escape') return;
      if (gesture.current) { cancel(); e.preventDefault(); }
      else if (drawer) { setDrawer(false); treeToggle.current?.focus(); }
    }
    window.addEventListener('keydown', escape); return () => window.removeEventListener('keydown',escape);
  }, [drawer]);
  function select(id: string, center = false) {
    setSelected(id); setDrawer(false);
    if (center) setFocus(n => n + 1);
  }
  function commit(next: OrderedPlan, feedback: string) {
    if (next === plan) return;
    setHistory(entries => [...entries.slice(-19), { days: plan.days, efforts: plan.efforts }]);
    persist(next);
    setMessage(feedback);
  }

  function undo() {
    const previous = history.at(-1);
    if (!previous) return;
    persist({ ...plan, ...previous });
    setHistory(history.slice(0, -1));
    setMessage('元に戻しました');
  }

  function editItem(id: string) {
    if (findTask(plan.root, id)) select(id);
    setEditor({ type: 'item', id });
  }

  function addOrEdit() {
    if (taskItem) editItem(task.id);
    else commit(insertItem(plan, day, makeTaskItem(task.id)), dayName + 'のプランに追加しました');
  }

  function moveBy(id: string, delta: number) {
    const index = items.findIndex(item => item.id === id);
    const item = items[index];
    const newIndex = index + delta;
    if (!item || newIndex < 0 || newIndex >= items.length) return;
    const anchor = items[delta < 0 ? newIndex : newIndex + 1];
    commit(insertItem(plan, day, item, anchor?.id), '順番を変更しました');
    setEditor(null);
  }

  function transfer(ids: string[], toDay: string) {
    const next = transferItems(plan, day, toDay, ids);
    const moved = items.length - (next.days[day]?.length ?? 0);
    const destination = toDay === today ? '今日' : toDay === nextDay(today) ? '明日' : '翌日';
    if (moved) {
      const skipped = ids.length - moved;
      const feedback = moved + '件を' + destination + 'へ移しました';
      commit(next, skipped ? feedback + '（' + skipped + '件は移動先に登録済み）' : feedback);
    } else {
      setMessage('移動先に同じ項目があります');
    }
    setEditor(null);
  }

  function cancel() {
    const g = gesture.current;
    gesture.current = null;
    scrollEdge.current.direction = 0;
    if (g?.active) swallowClick.current = true;
    if (g?.source.hasPointerCapture(g.pointer)) g.source.releasePointerCapture(g.pointer);
    setDrag(null); setTarget(null);
  }
  function grab(e: PointerEvent<HTMLElement>, id: string) {
    if (e.button !== 0 || !e.isPrimary || gesture.current) return;
    swallowClick.current = false;
    gesture.current = { id, x:e.clientX, y:e.clientY, originX:e.clientX, originY:e.clientY,
      pointer:e.pointerId, active:false, source:e.currentTarget };
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function track(g: Gesture) {
    setDrag({id:g.id, x:g.x, y:g.y});
    setTarget(insertionAt(g.x, g.y));
  }
  function move(e: PointerEvent) {
    const g = gesture.current;
    if (!g || g.pointer !== e.pointerId) return;
    g.x = e.clientX; g.y = e.clientY;
    if (!g.active && Math.hypot(g.x - g.originX, g.y - g.originY) < 5) return;
    if (!g.active) { g.active = true; setMessage(''); }
    track(g);
  }
  const autoScroll = useRef(() => {});
  autoScroll.current = () => {
    const g = gesture.current;
    if (!g?.active) return;
    const el = document.elementFromPoint(g.x,g.y)?.closest<HTMLElement>('[data-order-scroll]');
    if (!el) { scrollEdge.current.direction = 0; return; }
    const r = el.getBoundingClientRect(), edge = Math.min(44, r.height / 5);
    const delta = g.y < r.top + edge ? g.y - r.top - edge : Math.max(0, g.y - r.bottom + edge);
    // Wait briefly at the edge so moving across a short list does not scroll it.
    const direction = Math.sign(delta);
    if (direction !== scrollEdge.current.direction) scrollEdge.current = { direction, since: performance.now() };
    if (!direction || performance.now() - scrollEdge.current.since < 220) return;
    const prev = el.scrollTop;
    el.scrollTop += direction * Math.ceil(Math.abs(delta) / 4);
    if (el.scrollTop !== prev) track(g);
  };
  const dragging = !!drag;
  useEffect(() => {
    if (!dragging) return;
    let frame = 0;
    function step() { autoScroll.current(); frame = requestAnimationFrame(step); }
    frame = requestAnimationFrame(step); return () => cancelAnimationFrame(frame);
  }, [dragging]);
  function up(e: PointerEvent) {
    const g = gesture.current;
    if (!g || g.pointer !== e.pointerId) return;
    const index = g.active ? insertionAt(e.clientX, e.clientY) : null;
    cancel();
    if (index === null) return;
    const existing = items.find(item => item.id === g.id);
    const item = existing ?? makeTaskItem(g.id);
    commit(insertItem(plan, day, item, items[index]?.id), existing ? '順番を変更しました' : dayName + 'のプランに追加しました');
    if (item.kind === 'task') select(item.id);
  }
  const editedItem = editor?.type === 'item' ? items.find(item => item.id === editor.id) : undefined;
  const editedTask = editor && (editor.type === 'note' || editor.type === 'child') ? findTask(plan.root, editor.id) : null;
  const draggedItem = drag && items.find(item => item.id === drag.id);
  const dragTitle = draggedItem?.kind === 'cue' ? cueLabel(draggedItem, plan.root) : drag && findTask(plan.root, drag.id)?.title;
  const closeEditor = () => setEditor(null);
  const editorActions = {
    plan, day, today, close: closeEditor,
    onMove: (delta: number) => { if (editedItem) moveBy(editedItem.id, delta); },
    onTransfer: () => { if (editedItem) transfer([editedItem.id], planTransferDay(day, today)); },
    onRemove: () => {
      if (editedItem) commit(removeItem(plan, day, editedItem.id), 'プランから外しました');
      closeEditor();
    },
  };
  return <main className="planning-home" onPointerMove={move} onPointerUp={up}
    onLostPointerCapture={e => { if (gesture.current?.pointer === e.pointerId) cancel(); }}
    onPointerCancel={e => { if (gesture.current?.pointer === e.pointerId) cancel(); }}
    onClickCapture={e => { if (swallowClick.current && e.detail !== 0) { e.stopPropagation(); swallowClick.current = false; } }}
    onPointerDownCapture={() => { if (!gesture.current) swallowClick.current = false; }}>
    {drawer && <button className="plan-scrim" aria-label="ツリーを閉じる" onClick={() => setDrawer(false)}/>}
    <aside ref={library} id="plan-library" className={'plan-library' + (drawer ? ' open' : '')} aria-label="目標へのアクセス">
      <div className="plan-brand"><span><Waypoints size={21} strokeWidth={1.8}/></span>Plana
        <button className="drawer-close icon-btn" aria-label="目標の一覧を閉じる" onClick={() => setDrawer(false)}><X size={16}/></button></div>
      <GoalExplorer root={plan.root} selectedId={task.id} onSelect={id => select(id,true)} onAdd={id => {select(id); setEditor({type:'child',id});}}/>
      <a className="old-workspace" href="/interaction"><PanelsTopLeft size={15}/>以前のワークスペース<ArrowRight size={13}/></a>
    </aside>
    <section className="plan-center" aria-label="目標と作業" inert={drawer}>
      <header className="map-heading"><div><button ref={treeToggle} className="drawer-toggle icon-btn" aria-label="目標の一覧を開く" aria-expanded={drawer} aria-controls="plan-library" onClick={() => setDrawer(true)}><PanelLeft size={18}/></button>
        <span className="map-label"><MapIcon size={15}/>目標マップ</span></div><h1>{plan.root.title}</h1></header>
      <PlanMap plan={plan} selected={task.id} focus={focus} onSelect={select} onGrab={grab}/>
      <div className="plan-inspector"><div className="selection-path"><CornerDownRight size={13}/>{path.length > 1 ? path.slice(0,-1).map(t => t.title).join(' / ') : '目標'}</div>
        <div className="selection-title"><i className="branch-dot" style={{'--branch':taskColor(plan.root,task.id)} as CSSProperties}/><h2>{task.title}</h2></div>
        <div className="selection-bottom"><div className="selection-actions"><button onClick={() => setEditor({type:'note',id:task.id})}><NotebookPen size={15}/>メモ</button>
          <button onClick={() => setEditor({type:'child',id:task.id})}><GitFork size={15}/>細分化</button></div>
          <button className="plan-primary" onClick={addOrEdit}><ListPlus size={15}/>{taskItem ? 'プランの詳細' : dayName + 'のプランに追加'}</button></div>
        {task.note && <p className="selection-note">{task.note}</p>}
      </div>
      <div className="map-help"><GripVertical size={14}/>ノードをプランにドラッグして追加</div>
    </section>
    <OrderedAgenda inert={drawer} plan={plan} day={day} today={today} dragId={drag?.id ?? null} insertion={target}
      message={message} canUndo={history.length > 0} onDay={value => setDate(value === today ? null : value)}
      onUndo={undo} onGrab={grab} onEdit={editItem} onCue={() => setEditor({ type: 'newCue' })} onTransfer={transfer}
      onToggle={id => {
        const item = items.find(entry => entry.id === id);
        if (item?.kind === 'task') {
          commit(updateTaskItem(plan, day, id, { done: !item.done }), item.done ? '未完了に戻しました' : '完了しました');
        }
      }}/>
    {drag && <div className={'plan-ghost' + (target !== null || drag.x > innerWidth - 260 ? ' left' : '')}
      style={{left:drag.x,top:drag.y}} aria-hidden="true"><GripVertical size={15}/>{dragTitle}</div>}
    {saveError && <div className="plan-save-error" role="alert">ブラウザに保存できません。変更はこの画面に保持しています。</div>}
    {editedItem?.kind === 'task' && <TaskPlanEditor key={editedItem.id} {...editorActions} item={editedItem} onSave={(item, effort) => {
      const next = updateTaskItem(plan, day, item.id, { start: item.start, cueId: item.cueId });
      commit(setEffort(next, item.id, effort), '詳細を保存しました');
      closeEditor();
    }}/>}
    {(editor?.type === 'newCue' || editedItem?.kind === 'cue') &&
      <CueEditor key={editedItem?.id ?? 'new'} {...editorActions} item={editedItem?.kind === 'cue' ? editedItem : null} onSave={cue => {
        if (editedItem) commit(updateCueItem(plan, day, cue.id, cue.cueType, cue.value), 'きっかけを更新しました');
        else commit(insertItem(plan, day, cue), 'きっかけを追加しました');
        closeEditor();
      }}/>}
    {editor && (editor.type === 'note' || editor.type === 'child') && editedTask && <TaskEditor mode={editor.type} task={editedTask} close={() => setEditor(null)} save={(title,note) => {
      const id = editor.type === 'child' ? crypto.randomUUID() : editedTask.id;
      const root = editor.type === 'child' ? addChild(plan.root,editedTask.id,title,id) : plan.root;
      persist({...plan,root:updateTask(root,id,t => ({...t,title,note}))}); select(id,true); setEditor(null);
    }}/>}
  </main>;
}
