import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import { ArrowRight, CalendarPlus, Clock3, CornerDownRight, GitFork, GripVertical, Map as MapIcon, NotebookPen, PanelLeft, PanelsTopLeft, Waypoints, X } from 'lucide-react';
import GoalExplorer from './GoalExplorer';
import { addChild, findTask, getTaskPath, updateTask } from './model';
import { localDay } from './today-schedule';
import { PLAN_KEY, clockTime, durationOf, loadPlan, nextDay, placeSlot, type Plan, type Slot, type Placement } from './day-plan';
import PlanMap, { taskColor } from './PlanMap';
import SpatialTimeline, { dropAt, type Dragging, type Drop } from './SpatialTimeline';
import { SlotEditor, TaskEditor } from './PlanEditors';
import './planning-home.css';

type Editor = { type: 'note' | 'child'; id: string } | { type: 'slot'; initial: Slot };
type Gesture = Dragging & { pointer: number; originX: number; originY: number; active: boolean; source: HTMLElement };
function readPlan() {
  try { return loadPlan(localStorage.getItem(PLAN_KEY)); } catch { return loadPlan(null); }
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
  const [undo, setUndo] = useState<Pick<Plan, 'slots' | 'estimates'> | null>(null);
  const [message, setMessage] = useState('');
  const [saveError, setSaveError] = useState(false);
  const [drag, setDrag] = useState<Dragging | null>(null);
  const [target, setTarget] = useState<Drop | null>(null);
  const gesture = useRef<Gesture | null>(null);
  const scrollEdge = useRef({ direction: 0, since: 0 });
  const swallowClick = useRef(false);
  const treeToggle = useRef<HTMLButtonElement>(null);
  const library = useRef<HTMLElement>(null);
  const drawerWasOpen = useRef(false);
  const task = findTask(plan.root, selected) ?? plan.root;
  const path = getTaskPath(plan.root, task.id);
  const slots = plan.slots.filter(s => s.day === day);
  const taskSlot = slots.find(s => s.id === task.id);
  function persist(next: Plan) {
    setPlan(next);
    try { localStorage.setItem(PLAN_KEY, JSON.stringify(next)); setSaveError(false); }
    catch { setSaveError(true); }
  }
  useEffect(() => {
    try { if (!localStorage.getItem(PLAN_KEY)) localStorage.setItem(PLAN_KEY, JSON.stringify(plan)); }
    catch { setSaveError(true); }
    const refreshDay = () => setToday(localDay());
    const timer = setInterval(refreshDay, 30000);
    function sync(e: StorageEvent) {
      if (e.key !== PLAN_KEY && e.key !== null) return;
      cancel(); setEditor(null); setUndo(null); setPlan(readPlan());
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
  function slotFor(id: string, start?: number | null): Slot {
    const existing = slots.find(s => s.id === id);
    return { id, day, start: start === undefined ? (existing ? existing.start : null) : start,
      duration: existing?.duration ?? durationOf(plan,id), fixed: existing?.fixed ?? false };
  }
  function editSlot(id: string, start?: number | null) {
    select(id);
    const initial = slotFor(id,start);
    setEditor({ type:'slot', initial });
  }
  function commit(result: Placement) {
    if ('error' in result) { setMessage(result.error); return; }
    if (result.slots === plan.slots) { setEditor(null); return; }
    setUndo({ slots: plan.slots, estimates: plan.estimates });
    persist({ ...plan, slots: result.slots, estimates: { ...plan.estimates, [result.slot.id]: result.slot.duration } });
    const { slot, shifted } = result;
    const when = slot.start === null ? '時刻未定' : clockTime(slot.start) + '–' + clockTime(slot.start + slot.duration);
    setMessage((slot.day !== day ? '翌日へ · ' : '') + when + (shifted ? ' · 後ろの予定を' + shifted + '件移動' : ' に配置'));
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
  function grab(e: PointerEvent<HTMLElement>, id: string, offset = 0) {
    if (e.button !== 0 || !e.isPrimary || gesture.current) return;
    swallowClick.current = false;
    gesture.current = { id, x:e.clientX, y:e.clientY, offset, originX:e.clientX, originY:e.clientY,
      pointer:e.pointerId, active:false, source:e.currentTarget };
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function track(g: Gesture) {
    setDrag({id:g.id, x:g.x, y:g.y, offset:g.offset});
    setTarget(dropAt(g.x,g.y,g.offset,slots,g.id));
  }
  function move(e: PointerEvent) {
    const g = gesture.current;
    if (!g || g.pointer !== e.pointerId) return;
    g.x = e.clientX; g.y = e.clientY;
    if (!g.active && Math.hypot(g.x - g.originX, g.y - g.originY) < 5) return;
    if (!g.active) { g.active = true; setSelected(g.id); setMessage(''); }
    track(g);
  }
  const autoScroll = useRef(() => {});
  autoScroll.current = () => {
    const g = gesture.current;
    if (!g?.active) return;
    const el = document.elementFromPoint(g.x,g.y)?.closest<HTMLElement>('[data-clock-scroll]');
    if (!el) { scrollEdge.current.direction = 0; return; }
    const r = el.getBoundingClientRect(), edge = Math.min(44, r.height / 5);
    const delta = g.y < r.top + edge ? g.y - r.top - edge : Math.max(0, g.y - r.bottom + edge);
    // Crossing the top edge from the untimed shelf should not shift the target.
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
    const drop = g.active ? dropAt(e.clientX,e.clientY,g.offset,slots,g.id) : null;
    cancel();
    if (drop) commit(placeSlot(plan.slots,slotFor(g.id,drop.start)));
  }
  const preview = drag && target ? placeSlot(plan.slots,slotFor(drag.id,target.start)) : null;
  const editedTask = editor && findTask(plan.root, editor.type === 'slot' ? editor.initial.id : editor.id);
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
          <button className="plan-primary" onClick={() => editSlot(task.id)}><CalendarPlus size={15}/>{taskSlot ? '予定を編集' : '予定に置く'}</button></div>
        {task.note && <p className="selection-note">{task.note}</p>}
      </div>
      <div className="map-help"><GripVertical size={14}/>ノードを時間軸へドラッグして配置</div>
    </section>
    <SpatialTimeline inert={drawer} plan={plan} day={day} today={today} slots={slots} selected={task.id} drag={drag} target={target} preview={preview}
      message={message} canUndo={!!undo} onDate={n => setDate(n === 'today' ? null : nextDay(day,n))}
      onUndo={() => {if (undo) {persist({...plan,...undo}); setUndo(null); setMessage('元に戻しました');}}} onGrab={grab} onEdit={editSlot}/>
    {drag && <div className={'plan-ghost' + (target || drag.x > innerWidth - 260 ? ' left' : '')} style={{left:drag.x,top:drag.y}} aria-hidden="true"><GripVertical size={15}/>{findTask(plan.root,drag.id)?.title}<Clock3 size={12}/>{slotFor(drag.id).duration}分</div>}
    {saveError && <div className="plan-save-error" role="alert">ブラウザに保存できません。変更はこの画面に保持しています。</div>}
    {editor?.type === 'slot' && editedTask && <SlotEditor plan={plan} task={editedTask} initial={editor.initial} existing={slots.some(s => s.id === editedTask.id)}
      close={() => setEditor(null)} save={s => commit(placeSlot(plan.slots,s,day))} remove={() => {
        setUndo({slots:plan.slots,estimates:plan.estimates}); persist({...plan,slots:plan.slots.filter(s => !(s.day === day && s.id === editedTask.id))});
        setMessage('予定から外しました'); setEditor(null);
      }}/>}
    {editor && editor.type !== 'slot' && editedTask && <TaskEditor mode={editor.type} task={editedTask} close={() => setEditor(null)} save={(title,note) => {
      const id = editor.type === 'child' ? crypto.randomUUID() : editedTask.id;
      const root = editor.type === 'child' ? addChild(plan.root,editedTask.id,title,id) : plan.root;
      persist({...plan,root:updateTask(root,id,t => ({...t,title,note}))}); select(id,true); setEditor(null);
    }}/>}
  </main>;
}
