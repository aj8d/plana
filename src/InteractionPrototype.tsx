import { useEffect, useRef, useState, type FormEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { forceCollide, forceLink, forceManyBody, forceSimulation, type Simulation } from 'd3-force';
import { Check, ChevronRight, Clock3, Crosshair, Expand, FolderTree, GitBranch, Minus, Pencil, Plus, SlidersHorizontal, Trash2, Unlock, X } from 'lucide-react';
import { addChild, findTask, getTaskPath, readWorkspace, STORAGE_KEY, updateTask, type Task } from './model';
import { makePhysicsGraph, originGravity, type PhysicsLink, type PhysicsNode } from './physics';
import { clockGeometry, formatHour, hourAtPoint, INTERACTION_STORAGE_KEY, readInteraction, shouldShowClock, type Point, type SavedInteraction } from './clock-interaction';
import './interaction.css';
import GoalExplorer from './GoalExplorer';
import { forToday, localDay, SCHEDULE_DAY_KEY } from './today-schedule';
import UnavailableTimeSettings from './UnavailableTimeSettings';
import { blockedHours, blockingRules, readUnavailability, UNAVAILABILITY_STORAGE_KEY, type UnavailableRule } from './unavailability';
import './mvp.css';

type Snapshot = { node: PhysicsNode; x: number; y: number; fx?: number; fy?: number };
type NodeDrag = {
  id: string; pointerId: number; origin: Point; offset: Point; snapshots: Snapshot[];
  moved: boolean; visible: boolean; inside: boolean; cursor: Point;
};
type Viewport = { x: number; y: number; k: number };
type DragDisplay = { id: string; visible: boolean; inside: boolean; cursor: Point; hour: number | null };

function initialState() {
  let workspaceRaw: string | null = null, interactionRaw: string | null = null, day: string | null = null, unavailableRaw: string | null = null;
  try { workspaceRaw = localStorage.getItem(STORAGE_KEY); interactionRaw = localStorage.getItem(INTERACTION_STORAGE_KEY); day = localStorage.getItem(SCHEDULE_DAY_KEY); unavailableRaw = localStorage.getItem(UNAVAILABILITY_STORAGE_KEY); } catch { /* Save errors are reported below. */ }
  const workspace = readWorkspace(workspaceRaw);
  return { workspace, graph: makePhysicsGraph(workspace.root, workspace.root.id, 'all'), saved: forToday(readInteraction(interactionRaw), day), unavailable: readUnavailability(unavailableRaw) };
}

function endId(value: PhysicsLink['source']) { return typeof value === 'object' ? value.id : value; }
function coordinate(value: PhysicsLink['source'], axis: 'x' | 'y') { return typeof value === 'object' ? value[axis] || 0 : 0; }

function clockSector(hour: number) {
  const point = (radius: number, step: number) => {
    const angle = step / 24 * Math.PI * 2 - Math.PI / 2;
    return `${144 + Math.cos(angle) * radius},${144 + Math.sin(angle) * radius}`;
  };
  return `M${point(137, hour - .5)} A137,137 0 0 1 ${point(137, hour + .5)} L${point(89, hour + .5)} A89,89 0 0 0 ${point(89, hour - .5)} Z`;
}

export default function InteractionPrototype() {
  const [initial] = useState(initialState);
  const [workspace, setWorkspace] = useState(initial.workspace);
  const rootRef = useRef(workspace.root);
  rootRef.current = workspace.root;
  const nodes = useRef(structuredClone(initial.graph.nodes));
  const links = useRef(structuredClone(initial.graph.links));
  const [saved, setSaved] = useState(initial.saved);
  const savedRef = useRef(saved);
  const [selected, setSelected] = useState(initial.graph.nodes.find((node) => node.id === 'wbs')?.id || initial.graph.nodes[0]!.id);
  const [dragDisplay, setDragDisplay] = useState<DragDisplay | null>(null);
  const [size, setSize] = useState({ width: 1000, height: 700 });
  const sizeRef = useRef(size);
  const surface = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const layer = useRef<SVGGElement>(null);
  const nodeElements = useRef(new Map<string, SVGGElement>());
  const edgeElements = useRef(new Map<number, SVGLineElement>());
  const sim = useRef<Simulation<PhysicsNode, PhysicsLink> | null>(null);
  const dragState = useRef<NodeDrag | null>(null);
  const panState = useRef<{ pointerId: number; cursor: Point; viewport: Viewport } | null>(null);
  const temporaryPins = useRef(new Set<string>());
  const viewport = useRef<Viewport>({ x: 500, y: 280, k: 1 });
  const [zoom, setZoom] = useState(100);
  const [message, setMessage] = useState('');
  const [storageError, setStorageError] = useState(false);
  const [manualHour, setManualHour] = useState('9');
  const [unavailableRules, setUnavailableRules] = useState(initial.unavailable.rules);
  const unavailableRef = useRef(unavailableRules);
  const [unavailableOpen, setUnavailableOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editor, setEditor] = useState<'add' | 'rename' | null>(null);
  const [editValue, setEditValue] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const deleteDialog = useRef<HTMLDialogElement>(null);
  const editInput = useRef<HTMLInputElement>(null);
  const dayRef = useRef(localDay());
  const selectedTask = findTask(workspace.root, selected) || workspace.root;
  const selectedPath = getTaskPath(workspace.root, selectedTask.id);
  const pathIds = new Set(selectedPath.map((task) => task.id));
  const nearIds = new Set([selectedTask.id, ...selectedTask.children.map((task) => task.id), ...selectedPath.slice(-2).map((task) => task.id)]);
  const branchColor = new Map<string, string>();
  function colorBranch(task: Task, color: string) { branchColor.set(task.id, color); task.children.forEach((child) => colorBranch(child, color)); }
  workspace.root.children.forEach((task, index) => colorBranch(task, ['#809d69', '#7b9eab', '#b29c75', '#a18daf'][index % 4]!));
  const clock = clockGeometry(size.width, size.height);
  const unavailableToday = blockedHours(unavailableRules, new Date());

  function saveUnavailableRules(rules: UnavailableRule[]) {
    unavailableRef.current = rules; setUnavailableRules(rules);
    try { localStorage.setItem(UNAVAILABILITY_STORAGE_KEY, JSON.stringify({ version: 1, rules })); }
    catch { setStorageError(true); }
  }

  function labelOnLeft(node: PhysicsNode) {
    const parent = links.current.find((link) => String(endId(link.target)) === node.id)?.source;
    return typeof parent === 'object' && (node.x || 0) < (parent.x || 0) - 20;
  }

  function draw() {
    const parents = new Map(links.current.map((link) => [String(endId(link.target)), link.source]));
    for (const node of nodes.current) {
      const element = nodeElements.current.get(node.id), parent = parents.get(node.id);
      element?.setAttribute('transform', `translate(${node.x || 0},${node.y || 0})`);
      element?.setAttribute('data-label-left', String(typeof parent === 'object' && (node.x || 0) < (parent.x || 0) - 20));
    }
    links.current.forEach((link, index) => {
      const element = edgeElements.current.get(index);
      if (!element) return;
      element.setAttribute('x1', String(coordinate(link.source, 'x'))); element.setAttribute('y1', String(coordinate(link.source, 'y')));
      element.setAttribute('x2', String(coordinate(link.target, 'x'))); element.setAttribute('y2', String(coordinate(link.target, 'y')));
    });
  }

  function paintViewport(value: Viewport) {
    viewport.current = value;
    layer.current?.setAttribute('transform', `translate(${value.x},${value.y}) scale(${value.k})`);
    setZoom(Math.round(value.k * 100));
  }

  function localPoint(clientX: number, clientY: number): Point {
    const bounds = surface.current!.getBoundingClientRect();
    return { x: clientX - bounds.left, y: clientY - bounds.top };
  }

  function worldPoint(point: Point): Point {
    const view = viewport.current;
    return { x: (point.x - view.x) / view.k, y: (point.y - view.y) / view.k };
  }

  function releaseTemporary() {
    for (const node of nodes.current) if (temporaryPins.current.has(node.id)) {
      const pin = savedRef.current.positions[node.id];
      node.fx = pin?.x; node.fy = pin?.y;
    }
    temporaryPins.current.clear();
  }

  function persist(next: SavedInteraction) {
    savedRef.current = next; setSaved(next);
    try { localStorage.setItem(INTERACTION_STORAGE_KEY, JSON.stringify(next)); localStorage.setItem(SCHEDULE_DAY_KEY, dayRef.current); setStorageError(false); }
    catch { setStorageError(true); }
  }

  function assignHour(id: string, hour: number) {
    if (!Number.isInteger(hour) || hour < 0 || hour > 23) return false;
    const conflicts = blockingRules(unavailableRef.current, new Date(), hour);
    if (conflicts.length) {
      setMessage(`${formatHour(hour)}は「${conflicts.map((rule) => rule.label).join('・')}」のため選べません。`);
      return false;
    }
    const today = localDay();
    const current = forToday(savedRef.current, dayRef.current, today);
    dayRef.current = today;
    persist({ ...current, hours: { ...current.hours, [id]: hour } });
    return true;
  }

  function restore(snapshots: Snapshot[]) {
    sim.current?.alphaTarget(0).stop();
    for (const item of snapshots) { item.node.x = item.x; item.node.y = item.y; item.node.fx = item.fx; item.node.fy = item.fy; item.node.vx = 0; item.node.vy = 0; }
    temporaryPins.current.clear(); draw();
  }

  function releaseCapture(pointerId: number) {
    try { if (svg.current?.hasPointerCapture(pointerId)) svg.current.releasePointerCapture(pointerId); } catch { /* The browser may have already released a canceled pointer. */ }
  }

  function cancelGesture() {
    const active = dragState.current;
    dragState.current = null;
    if (active) { restore(active.snapshots); setDragDisplay(null); releaseCapture(active.pointerId); setMessage('移動と時刻の変更を取り消しました。'); }
    const pan = panState.current;
    panState.current = null;
    if (pan) { paintViewport(pan.viewport); releaseCapture(pan.pointerId); }
  }

  const cancelRef = useRef(cancelGesture);
  cancelRef.current = cancelGesture;

  useEffect(() => {
    document.title = 'Plana — 目標を、取り組める一歩に。';
    persist(savedRef.current);
    const interval = window.setInterval(() => {
      const today = localDay();
      if (today !== dayRef.current) {
        const current = forToday(savedRef.current, dayRef.current, today);
        dayRef.current = today; persist(current);
      }
    }, 60000);
    for (const node of nodes.current) {
      const pin = savedRef.current.positions[node.id];
      if (pin) { node.x = node.fx = pin.x; node.y = node.fy = pin.y; }
    }
    const simulation = forceSimulation<PhysicsNode>(nodes.current).stop()
      .force('link', forceLink<PhysicsNode, PhysicsLink>(links.current).id((node) => node.id).distance(154).strength(.13))
      .force('charge', forceManyBody<PhysicsNode>().strength(-780))
      .force('collide', forceCollide<PhysicsNode>(37).strength(.7))
      .force('gravity', originGravity(.006)).velocityDecay(.42).alphaDecay(.035);
    sim.current = simulation;
    simulation.tick(150); draw();
    simulation.on('tick', draw).on('end', () => { if (!dragState.current) releaseTemporary(); });

    let firstSize = true;
    const observer = new ResizeObserver(([entry]) => {
      const next = { width: entry!.contentRect.width, height: entry!.contentRect.height };
      const previous = sizeRef.current;
      if (!firstSize && next.width === previous.width && next.height === previous.height) return;
      cancelRef.current();
      sizeRef.current = next; setSize(next);
      if (firstSize) {
        const xs = nodes.current.map((node) => Math.abs(node.x || 0));
        const ys = nodes.current.map((node) => Math.abs(node.y || 0));
        const k = Math.min(1, (next.width - 80) / (Math.max(...xs, 100) * 2 + 100), (next.height * .7) / (Math.max(...ys, 90) * 2 + 70));
        paintViewport({ x: next.width / 2, y: next.height * .4, k: Math.max(.45, k) });
        firstSize = false;
      } else paintViewport({ ...viewport.current, x: viewport.current.x + (next.width - previous.width) / 2, y: viewport.current.y + (next.height - previous.height) * .4 });
    });
    observer.observe(surface.current!);
    const keydown = (event: KeyboardEvent) => { if (event.key === 'Escape') cancelRef.current(); };
    const blur = () => cancelRef.current();
    window.addEventListener('keydown', keydown); window.addEventListener('blur', blur);
    const element = surface.current!;
    const wheel = (event: WheelEvent) => {
      event.preventDefault();
      if (dragState.current || panState.current) return;
      const point = localPoint(event.clientX, event.clientY), world = worldPoint(point);
      const k = Math.max(.45, Math.min(2, viewport.current.k * Math.exp(-event.deltaY * .0015)));
      paintViewport({ x: point.x - world.x * k, y: point.y - world.y * k, k });
    };
    element.addEventListener('wheel', wheel, { passive: false });
    return () => { clearInterval(interval); observer.disconnect(); simulation.stop(); sim.current = null; window.removeEventListener('keydown', keydown); window.removeEventListener('blur', blur); element.removeEventListener('wheel', wheel); };
  }, []);

  useEffect(() => { if (editor) editInput.current?.focus(); }, [editor]);
  useEffect(() => {
    if (confirmDelete) deleteDialog.current?.showModal();
    else deleteDialog.current?.close();
  }, [confirmDelete]);

  function focusNode(id: string) {
    cancelGesture(); setSelected(id); setEditor(null); setDrawerOpen(false);
    const node = nodes.current.find((item) => item.id === id);
    if (node) {
      const k = Math.max(.85, Math.min(1.2, viewport.current.k));
      paintViewport({ x: sizeRef.current.width * .46 - (node.x || 0) * k, y: sizeRef.current.height * .46 - (node.y || 0) * k, k });
    }
  }

  function synchronizeGraph(root: Task) {
    const next = makePhysicsGraph(root, root.id, 'all');
    const existing = new Map(nodes.current.map((node) => [node.id, node]));
    nodes.current = next.nodes.map((data) => {
      const current = existing.get(data.id);
      if (current) { current.title = data.title; current.depth = data.depth; return current; }
      const parentId = next.links.find((link) => endId(link.target) === data.id)?.source;
      const parent = existing.get(String(parentId));
      return { ...data, x: (parent?.x || 0) + 95, y: (parent?.y || 0) + 60 };
    });
    links.current = next.links;
    sim.current?.nodes(nodes.current);
    sim.current?.force<ReturnType<typeof forceLink<PhysicsNode, PhysicsLink>>>('link')?.links(links.current);
    sim.current?.alphaTarget(0).alpha(.2).restart();
    draw();
  }

  function saveRoot(root: Task) {
    const next = { ...workspace, root };
    rootRef.current = root; synchronizeGraph(root); setWorkspace(next);
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(next)); } catch { setStorageError(true); }
  }

  function startAdd(parentId: string) {
    focusNode(parentId); setEditor('add'); setEditValue('');
  }

  function submitEdit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = editValue.trim();
    if (!value) return;
    cancelGesture();
    if (editor === 'add') {
      const id = crypto.randomUUID();
      saveRoot(addChild(rootRef.current, selectedTask.id, value, id));
      setSelected(id); setEditor(null);
      requestAnimationFrame(() => focusNode(id));
      setMessage('作業を追加しました。');
    } else {
      saveRoot(updateTask(rootRef.current, selectedTask.id, (task) => ({ ...task, title: value })));
      setEditor(null); setMessage('名前を変更しました。');
    }
  }

  function removeSelected() {
    const parent = selectedPath.at(-2);
    if (!parent) return;
    cancelGesture();
    const root = updateTask(rootRef.current, parent.id, (task) => ({ ...task, children: task.children.filter((child) => child.id !== selectedTask.id) }));
    const alive = new Set(makePhysicsGraph(root, root.id, 'all').nodes.map((node) => node.id));
    persist({ ...savedRef.current, positions: Object.fromEntries(Object.entries(savedRef.current.positions).filter(([id]) => alive.has(id))), hours: Object.fromEntries(Object.entries(savedRef.current.hours).filter(([id]) => alive.has(id))) });
    saveRoot(root); setConfirmDelete(false); setEditor(null); setSelected(parent.id);
    requestAnimationFrame(() => focusNode(parent.id));
    setMessage('作業と、その下の作業を削除しました。');
  }

  function fitAll() {
    if (dragState.current) return;
    const xs = nodes.current.map((node) => node.x || 0), ys = nodes.current.map((node) => node.y || 0);
    const minX = Math.min(...xs) - 40, maxX = Math.max(...xs) + 200;
    const minY = Math.min(...ys) - 55, maxY = Math.max(...ys) + 55;
    const k = Math.min(1.1, Math.max(.3, Math.min((size.width - 70) / (maxX - minX), (size.height - 140) / (maxY - minY))));
    paintViewport({ x: size.width / 2 - (minX + maxX) / 2 * k, y: size.height * .46 - (minY + maxY) / 2 * k, k });
  }

  function beginNodeDrag(event: ReactPointerEvent<SVGGElement>, node: PhysicsNode) {
    if (event.button !== 0 || dragState.current || panState.current) return;
    event.preventDefault(); event.stopPropagation();
    releaseTemporary(); sim.current?.stop();
    const cursor = localPoint(event.clientX, event.clientY), world = worldPoint(cursor);
    const snapshots = nodes.current.map((item) => ({ node: item, x: item.x || 0, y: item.y || 0, fx: item.fx, fy: item.fy }));
    const near = new Set([node.id]);
    for (let step = 0; step < 2; step++) {
      const before = new Set(near);
      for (const link of links.current) {
        const source = String(endId(link.source)), target = String(endId(link.target));
        if (before.has(source)) near.add(target);
        if (before.has(target)) near.add(source);
      }
    }
    for (const item of nodes.current) if (!near.has(item.id) && !savedRef.current.positions[item.id]) {
      item.fx = item.x; item.fy = item.y; temporaryPins.current.add(item.id);
    }
    node.fx = node.x; node.fy = node.y;
    dragState.current = { id: node.id, pointerId: event.pointerId, origin: cursor, offset: { x: (node.x || 0) - world.x, y: (node.y || 0) - world.y }, snapshots, moved: false, visible: false, inside: false, cursor };
    setSelected(node.id); setMessage(''); setEditor(null);
    setDragDisplay({ id: node.id, cursor, visible: false, inside: false, hour: null });
    svg.current!.setPointerCapture(event.pointerId);
    sim.current?.alpha(.22).alphaTarget(.08).restart();
  }

  function pointerMove(event: ReactPointerEvent<SVGSVGElement>) {
    const cursor = localPoint(event.clientX, event.clientY);
    const active = dragState.current;
    if (active && active.pointerId === event.pointerId) {
      active.moved ||= Math.hypot(cursor.x - active.origin.x, cursor.y - active.origin.y) > 3;
      if (!active.moved) return;
      const bounds = sizeRef.current, dial = clockGeometry(bounds.width, bounds.height);
      active.visible = shouldShowClock(cursor, bounds.width, bounds.height, active.visible);
      active.inside = active.visible && Math.hypot(cursor.x - dial.cx, cursor.y - dial.cy) <= dial.radius;
      active.cursor = cursor;
      const node = nodes.current.find((item) => item.id === active.id)!;
      if (active.inside) {
        const original = active.snapshots.find((item) => item.node.id === active.id)!;
        node.x = node.fx = original.x; node.y = node.fy = original.y;
      } else {
        const world = worldPoint(cursor);
        node.x = node.fx = world.x + active.offset.x; node.y = node.fy = world.y + active.offset.y;
      }
      draw();
      setDragDisplay({ id: active.id, cursor, visible: active.visible, inside: active.inside, hour: active.visible ? hourAtPoint(cursor, dial) : null });
    } else if (panState.current?.pointerId === event.pointerId) {
      const pan = panState.current;
      paintViewport({ ...pan.viewport, x: pan.viewport.x + cursor.x - pan.cursor.x, y: pan.viewport.y + cursor.y - pan.cursor.y });
    }
  }

  function pointerUp(event: ReactPointerEvent<SVGSVGElement>) {
    const active = dragState.current;
    if (active?.pointerId === event.pointerId) {
      const cursor = localPoint(event.clientX, event.clientY), bounds = sizeRef.current;
      const dial = clockGeometry(bounds.width, bounds.height);
      const inside = active.visible && Math.hypot(cursor.x - dial.cx, cursor.y - dial.cy) <= dial.radius;
      const hour = active.visible ? hourAtPoint(cursor, dial) : null;
      dragState.current = null; setDragDisplay(null); releaseCapture(event.pointerId);
      if (!active.moved || cursor.x < 0 || cursor.x > bounds.width || cursor.y < 0 || cursor.y > bounds.height || (inside && hour === null)) {
        restore(active.snapshots);
        if (active.moved) setMessage('時刻も位置も変更していません。');
        return;
      }
      if (hour !== null) {
        restore(active.snapshots);
        if (assignHour(active.id, hour)) setMessage(`「${nodes.current.find((node) => node.id === active.id)!.title}」に ${formatHour(hour)} を割り当てました。`);
      } else {
        const node = nodes.current.find((item) => item.id === active.id)!;
        const world = worldPoint(cursor);
        const position = { x: world.x + active.offset.x, y: world.y + active.offset.y };
        node.x = node.fx = position.x; node.y = node.fy = position.y;
        persist({ ...savedRef.current, positions: { ...savedRef.current.positions, [node.id]: position } });
        sim.current?.alphaTarget(0).alpha(.25).restart(); draw();
        setMessage(`「${node.title}」をこの位置に置きました。`);
      }
    } else if (panState.current?.pointerId === event.pointerId) { panState.current = null; releaseCapture(event.pointerId); }
  }

  function zoomBy(factor: number) {
    if (dragState.current) return;
    const { width, height } = sizeRef.current, view = viewport.current;
    const point = { x: width / 2, y: height / 2 }, world = worldPoint(point);
    const k = Math.max(.45, Math.min(2, view.k * factor));
    paintViewport({ x: point.x - world.x * k, y: point.y - world.y * k, k });
  }

  function unpin() {
    const node = nodes.current.find((item) => item.id === selected)!;
    const positions = { ...savedRef.current.positions }; delete positions[selected];
    node.fx = undefined; node.fy = undefined;
    persist({ ...savedRef.current, positions }); sim.current?.alpha(.2).restart();
    setMessage('固定を解除しました。');
  }

  const clockNode = dragDisplay ? nodes.current.find((node) => node.id === dragDisplay.id) : undefined;
  const angle = (dragDisplay?.hour || 0) / 24 * Math.PI * 2 - Math.PI / 2;
  const assigned = saved.hours[selected];
  const blockedAim = dragDisplay?.hour !== null && dragDisplay?.hour !== undefined && unavailableToday.has(dragDisplay.hour);
  const aimReasons = blockedAim ? blockingRules(unavailableRules, new Date(), dragDisplay!.hour!).map((rule) => rule.label).join('・') : '';

  return <div className="interaction-app mvp-app">
    <header className="interaction-header"><button className="mvp-tree-toggle" aria-label="目標と作業を開く" aria-expanded={drawerOpen} onClick={() => setDrawerOpen((open) => !open)}><FolderTree size={19} /></button><span className="interaction-back"><span>plana.</span></span><div className="interaction-title"><span>MAKE ROOM FOR YOUR NEXT STEP</span><h1>目標を、取り組める一歩に。</h1></div><a href="/experiments" className="mvp-experiments">表示の比較</a><span className="interaction-local">このブラウザに保存</span></header>
    <div className="mvp-layout">
      {drawerOpen && <button className="mvp-sidebar-backdrop" aria-label="目標と作業を閉じる" onClick={() => setDrawerOpen(false)} />}
      <aside className={`mvp-sidebar${drawerOpen ? ' open' : ''}`}>
        <GoalExplorer root={workspace.root} selectedId={selectedTask.id} onSelect={focusNode} onAdd={startAdd} />
        <section className="mvp-today" aria-label="今日の時間"><header><span><Clock3 size={14} />今日の時間</span><small>{new Date().toLocaleDateString('ja-JP', { month: 'long', day: 'numeric' })}</small></header>
          <button className="mvp-unavailable-button" aria-label="使えない時間を設定" onClick={() => { cancelGesture(); setUnavailableOpen(true); }}><SlidersHorizontal size={13} />使えない時間{unavailableRules.some((rule) => rule.enabled) && <small>{unavailableToday.size}時間</small>}</button>
          {Object.entries(saved.hours).filter(([id]) => findTask(workspace.root, id)).length ? <ul>{Object.entries(saved.hours).filter(([id]) => findTask(workspace.root, id)).sort((a, b) => a[1] - b[1]).map(([id, hour]) => <li key={id}>
            <button onClick={() => focusNode(id)}><time>{formatHour(hour)}</time><span>{findTask(workspace.root, id)!.title}</span>{unavailableToday.has(hour) && <small className="today-time-conflict">使えない時間と重なっています</small>}</button>
            <button className="today-remove" aria-label={`${findTask(workspace.root, id)!.title}の時刻を解除`} onClick={() => { const hours = { ...savedRef.current.hours }; delete hours[id]; persist({ ...savedRef.current, hours }); }}><X size={12} /></button>
          </li>)}</ul> : <p>作業を下の時計に置くと、<br />ここに時刻が並びます。</p>}
        </section>
      </aside>
    <div ref={surface} className={`interaction-surface${dragDisplay ? ' is-dragging' : ''}`}>
      <div className="mvp-stage-context"><span className="mvp-stage-caption"><GitBranch size={13} />目標のつながり</span><nav aria-label="選択中の作業の道筋">{selectedPath.map((task, index) => <span key={task.id}>{index > 0 && <ChevronRight size={12} />}<button onClick={() => focusNode(task.id)} aria-current={task.id === selectedTask.id ? 'page' : undefined}>{task.title}</button></span>)}</nav><p>気になる作業を選んで分ける。最後に、下の時計へ。</p></div>
      <svg ref={svg} className={`interaction-svg${nodes.current.length > 30 || zoom < 65 ? ' compact-labels' : ''}`} width="100%" height="100%" aria-label="ノードを動かすグラフ"
        onPointerDown={(event) => {
          if (event.button !== 0 || dragState.current || panState.current) return;
          panState.current = { pointerId: event.pointerId, cursor: localPoint(event.clientX, event.clientY), viewport: { ...viewport.current } };
          svg.current!.setPointerCapture(event.pointerId);
        }} onPointerMove={pointerMove} onPointerUp={pointerUp}
        onPointerCancel={(event) => { if (dragState.current?.pointerId === event.pointerId || panState.current?.pointerId === event.pointerId) cancelGesture(); }}
        onLostPointerCapture={(event) => { if (dragState.current?.pointerId === event.pointerId || panState.current?.pointerId === event.pointerId) cancelGesture(); }}>
        <defs><pattern id="interaction-grid" width="28" height="28" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r=".7" fill="#cdd7c3" /></pattern></defs>
        <rect width="100%" height="100%" fill="url(#interaction-grid)" opacity=".45" />
        <g ref={layer} className="interaction-viewport" transform={`translate(${viewport.current.x},${viewport.current.y}) scale(${viewport.current.k})`}>
          <g className="interaction-links">{links.current.map((link, index) => <line key={index} className={pathIds.has(String(endId(link.source))) && pathIds.has(String(endId(link.target))) ? 'on-path' : ''} ref={(element) => { if (element) edgeElements.current.set(index, element); }} x1={coordinate(link.source, 'x')} y1={coordinate(link.source, 'y')} x2={coordinate(link.target, 'x')} y2={coordinate(link.target, 'y')} />)}</g>
          {nodes.current.map((node) => <g key={node.id} ref={(element) => { if (element) nodeElements.current.set(node.id, element); }} className={`interaction-node${selected === node.id ? ' selected' : ''}${pathIds.has(node.id) ? ' ancestor' : ''}${nearIds.has(node.id) ? ' near' : ' distant'}${saved.positions[node.id] ? ' pinned' : ''}${dragDisplay?.id === node.id ? ' dragged' : ''}${dragDisplay?.id === node.id && dragDisplay.inside ? ' at-clock' : ''}`} style={{ '--branch-color': branchColor.get(node.id) || '#799668' } as React.CSSProperties} data-node-id={node.id} data-label-left={labelOnLeft(node)} data-pinned={!!saved.positions[node.id]} role="button" tabIndex={0} aria-label={`${node.title}を動かす`} transform={`translate(${node.x || 0},${node.y || 0})`}
            onPointerDown={(event) => beginNodeDrag(event, node)} onFocus={() => setSelected(node.id)} onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); focusNode(node.id); } }}>
            <title>{node.title}</title><circle className="node-touch-area" r="24" /><circle className="node-halo" r="21" /><circle className="node-dot" r={node.depth === 0 ? 11 : 9} />
            <text className="interaction-node-label" x="27" y={saved.hours[node.id] === undefined ? 4 : -4}>{node.title}</text>
            {saved.hours[node.id] !== undefined && <text className="interaction-node-hour" x="27" y="17">{formatHour(saved.hours[node.id]!)}</text>}
            {saved.positions[node.id] && <circle className="pin-mark" cx="-13" cy="-13" r="3.5" />}
          </g>)}
        </g>
      </svg>

      <div className={`clock-approach${dragDisplay && !dragDisplay.visible ? ' active' : ''}`} aria-hidden="true"><Clock3 size={18} /><span>このあたりまで運ぶと、時計が現れます</span></div>
      {dragDisplay?.visible && <div className={`drop-clock${dragDisplay.inside ? ' over' : ''}${blockedAim ? ' unavailable-aim' : ''}`} role="group" aria-label="時刻を割り当てる時計" style={{ width: clock.radius * 2, height: clock.radius * 2, left: clock.cx - clock.radius, top: clock.cy - clock.radius }}>
        <svg viewBox="0 0 288 288" aria-hidden="true"><circle className="clock-face" cx="144" cy="144" r="140" /><circle className="clock-inner" cx="144" cy="144" r="103" />
          {Array.from(unavailableToday).map((hour) => <path key={hour} className="clock-unavailable-sector" data-hour={hour} d={clockSector(hour)} />)}
          {Array.from({ length: 24 }, (_, hour) => {
            const a = hour / 24 * Math.PI * 2 - Math.PI / 2, active = dragDisplay.hour === hour;
            return <g key={hour} data-hour={hour} className={`${hour % 6 === 0 ? 'major ' : ''}${active ? 'active ' : ''}${unavailableToday.has(hour) ? 'unavailable' : ''}`}><line x1={144 + Math.cos(a) * 125} y1={144 + Math.sin(a) * 125} x2={144 + Math.cos(a) * (hour % 6 === 0 ? 132 : 130)} y2={144 + Math.sin(a) * (hour % 6 === 0 ? 132 : 130)} /><text x={144 + Math.cos(a) * 112} y={144 + Math.sin(a) * 112 + 3.5}>{String(hour).padStart(2, '0')}</text></g>;
          })}
          {dragDisplay.hour !== null && <><line className="clock-hand" x1={144 + Math.cos(angle) * 71} y1={144 + Math.sin(angle) * 71} x2={144 + Math.cos(angle) * 98} y2={144 + Math.sin(angle) * 98} /><circle className="clock-knob" cx={144 + Math.cos(angle) * 95} cy={144 + Math.sin(angle) * 95} r="4" /></>}
        </svg><div className="clock-readout" role="status" aria-live="polite"><span>{dragDisplay.hour !== null ? formatHour(dragDisplay.hour) : '— : —'}</span><small>{blockedAim ? <>選べません<span className="clock-block-reason">{aimReasons}</span></> : dragDisplay.hour !== null ? 'ここで離して割り当て' : '外周で時刻を選ぶ'}</small></div>
      </div>}
    {dragDisplay?.visible && clockNode && <div className={`drag-chip${dragDisplay.inside ? ' targeting' : ''}`} style={{ left: dragDisplay.inside ? clock.cx : Math.max(12, Math.min(dragDisplay.cursor.x + 17, size.width - 272)), top: dragDisplay.inside ? clock.cy - clock.radius - 47 : Math.max(12, dragDisplay.cursor.y - 38) }}><span className="chip-dot" /><span className="chip-title">{clockNode.title}</span>{dragDisplay.hour !== null && <b>{formatHour(dragDisplay.hour)}</b>}</div>}

      <div className="interaction-zoom"><button aria-label="縮小" onClick={() => zoomBy(.85)}><Minus size={15} /></button><span>{zoom}%</span><button aria-label="拡大" onClick={() => zoomBy(1.15)}><Plus size={15} /></button><button aria-label="選択中を表示" title="選択中を表示" onClick={() => focusNode(selectedTask.id)}><Crosshair size={15} /></button><button aria-label="全体を見る" title="全体を見る" onClick={fitAll}><Expand size={15} /></button></div>
      <aside className="interaction-inspector" aria-label="選択中のノード"><span className="inspector-caption">{selectedTask.id === workspace.root.id ? '目標' : '選択中の作業'}</span><strong>{selectedTask.title}</strong><div className="mvp-node-actions"><button className="mvp-split" onClick={() => startAdd(selectedTask.id)}><Plus size={13} />分ける</button><button aria-label="名前を変える" title="名前を変える" onClick={() => { setEditValue(selectedTask.title); setEditor('rename'); }}><Pencil size={13} /></button>{selectedTask.id !== workspace.root.id && <button aria-label="削除する" title="削除する" onClick={() => setConfirmDelete(true)}><Trash2 size={13} /></button>}</div>
        {editor && <form className="mvp-edit-form" onSubmit={submitEdit}><label htmlFor="mvp-edit-title">{editor === 'add' ? 'この作業を、どんな一歩に分けますか？' : '作業の名前'}</label><input ref={editInput} id="mvp-edit-title" aria-label={editor === 'add' ? '新しい作業名' : '作業名'} value={editValue} onChange={(event) => setEditValue(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter' && (event.nativeEvent.isComposing || event.keyCode === 229)) event.preventDefault(); }} maxLength={160} placeholder="例：必要な資料を3つ開く" autoComplete="off" /><div><button type="button" onClick={() => setEditor(null)}>キャンセル</button><button type="submit" disabled={!editValue.trim()}>{editor === 'add' ? '追加する' : '変更する'}</button></div></form>}
        <div className="inspector-state"><span>{assigned === undefined ? '今日の時刻は未設定' : <><Clock3 size={12} />{formatHour(assigned)}</>}</span>{saved.positions[selected] && <button onClick={unpin}><Unlock size={11} />固定を解除</button>}{assigned !== undefined && <button onClick={() => { const hours = { ...savedRef.current.hours }; delete hours[selected]; persist({ ...savedRef.current, hours }); setMessage('時刻を解除しました。'); }}>時刻を解除</button>}</div>
        {assigned !== undefined && unavailableToday.has(assigned) && <p className="today-time-conflict">使えない時間と重なっています</p>}
        <details><summary>時刻を選んで割り当てる</summary><form onSubmit={(event) => { event.preventDefault(); if (assignHour(selected, Number(manualHour))) setMessage(`${formatHour(Number(manualHour))} を割り当てました。`); }}><select aria-label="割り当てる時刻" value={manualHour} disabled={unavailableToday.size === 24} onChange={(event) => setManualHour(event.target.value)}>{Array.from({ length: 24 }, (_, hour) => <option key={hour} value={hour} disabled={unavailableToday.has(hour)}>{formatHour(hour)}{unavailableToday.has(hour) ? '（使えない時間）' : ''}</option>)}</select><button type="submit" disabled={unavailableToday.has(Number(manualHour))}>割り当てる</button></form>{unavailableToday.size === 24 && <p>今日は選べる時刻がありません。</p>}</details></aside>
      <div className={`interaction-message${message ? ' shown' : ''}`} role="status" aria-live="polite">{message && <Check size={14} />}{message}</div>
      <div className="interaction-footer-hint">{dragDisplay?.visible ? 'Escで取り消し' : dragDisplay ? 'グラフで離すと位置を固定 · Escで取り消し' : '余白をドラッグして移動 · ホイールで拡大・縮小'}</div>
      {storageError && <div className="interaction-storage-error" role="alert">このブラウザに保存できません。閉じる前に保存設定と空き容量を確認してください。</div>}
    </div>
    </div>
    <UnavailableTimeSettings open={unavailableOpen} rules={unavailableRules} onChange={saveUnavailableRules} onClose={() => setUnavailableOpen(false)} />
    <dialog ref={deleteDialog} className="mvp-delete-dialog" aria-labelledby="delete-heading" onCancel={() => setConfirmDelete(false)}><h2 id="delete-heading">この作業を削除しますか？</h2><p>「{selectedTask.title}」{selectedTask.children.length > 0 ? 'と、その下のすべての作業' : ''}を削除します。位置と時刻も削除されます。</p><div><button onClick={() => setConfirmDelete(false)}>キャンセル</button><button className="confirm-remove" onClick={removeSelected}>削除する</button></div></dialog>
  </div>;
}
