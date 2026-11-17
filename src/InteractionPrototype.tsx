import { useEffect, useRef, useState, type FormEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { forceLink, type Simulation } from 'd3-force';
import { createInteractionSimulation } from './interaction-layout';
import TaskNotes from './TaskNotes';
import { Check, ChevronRight, Clock3, Crosshair, Expand, FolderTree, GitBranch, Minus, Pencil, Plus, SlidersHorizontal, Trash2, X } from 'lucide-react';
import { addChild, findTask, getTaskPath, readWorkspace, STORAGE_KEY, toggleTask, updateTask, type Task } from './model';
import { makePhysicsGraph, type PhysicsLink, type PhysicsNode } from './physics';
import { formatHour, INTERACTION_STORAGE_KEY, readInteraction, type Point, type SavedInteraction } from './clock-interaction';
import './interaction.css';
import GoalExplorer from './GoalExplorer';
import { forToday, localDay, SCHEDULE_DAY_KEY } from './today-schedule';
import UnavailableTimeSettings from './UnavailableTimeSettings';
import { blockedHours, blockingRules, readUnavailability, UNAVAILABILITY_STORAGE_KEY, type UnavailableRule } from './unavailability';
import './mvp.css';

type Snapshot = { node: PhysicsNode; x: number; y: number };
type NodeDrag = {
  id: string; pointerId: number; origin: Point; offset: Point; snapshots: Snapshot[];
  moved: boolean;
};
type Viewport = { x: number; y: number; k: number };

function initialState() {
  let workspaceRaw: string | null = null, interactionRaw: string | null = null, day: string | null = null, unavailableRaw: string | null = null;
  try { workspaceRaw = localStorage.getItem(STORAGE_KEY); interactionRaw = localStorage.getItem(INTERACTION_STORAGE_KEY); day = localStorage.getItem(SCHEDULE_DAY_KEY); unavailableRaw = localStorage.getItem(UNAVAILABILITY_STORAGE_KEY); } catch { /* Save errors are reported below. */ }
  const workspace = readWorkspace(workspaceRaw);
  return { workspace, graph: makePhysicsGraph(workspace.root, workspace.root.id, 'all'), saved: forToday(readInteraction(interactionRaw), day), unavailable: readUnavailability(unavailableRaw) };
}

function endId(value: PhysicsLink['source']) { return typeof value === 'object' ? value.id : value; }
function coordinate(value: PhysicsLink['source'], axis: 'x' | 'y') { return typeof value === 'object' ? value[axis] || 0 : 0; }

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
  const [draggedId, setDraggedId] = useState<string | null>(null);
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
  const viewport = useRef<Viewport>({ x: 500, y: 280, k: 1 });
  const [zoom, setZoom] = useState(100);
  const [message, setMessage] = useState('');
  const [storageErrors, setStorageErrors] = useState({ workspace: false, interaction: false, unavailability: false });
  const storageError = Object.values(storageErrors).some(Boolean);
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
  const unavailableToday = blockedHours(unavailableRules, new Date());

  function saveUnavailableRules(rules: UnavailableRule[]) {
    unavailableRef.current = rules; setUnavailableRules(rules);
    try { localStorage.setItem(UNAVAILABILITY_STORAGE_KEY, JSON.stringify({ version: 1, rules })); reportStorage('unavailability', false); }
    catch { reportStorage('unavailability', true); }
  }

  function reportStorage(key: keyof typeof storageErrors, failed: boolean) {
    setStorageErrors((current) => current[key] === failed ? current : { ...current, [key]: failed });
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

  // Pins exist only while a local layout is moving, never in saved data.
  function releaseTemporary() {
    for (const node of nodes.current) { node.fx = undefined; node.fy = undefined; }
  }

  function holdDistant(changedIds: string[]) {
    const near = new Set(changedIds);
    for (let step = 0; step < 2; step++) {
      const before = new Set(near);
      for (const link of links.current) {
        const source = String(endId(link.source)), target = String(endId(link.target));
        if (before.has(source)) near.add(target);
        if (before.has(target)) near.add(source);
      }
    }
    for (const node of nodes.current) if (!near.has(node.id)) {
      node.fx = node.x; node.fy = node.y;
    }
  }

  function persistLayout() {
    const positions = { ...savedRef.current.positions };
    for (const node of nodes.current) positions[node.id] = { x: node.x || 0, y: node.y || 0 };
    persist({ ...savedRef.current, positions });
  }

  function persist(next: SavedInteraction) {
    savedRef.current = next; setSaved(next);
    try { localStorage.setItem(INTERACTION_STORAGE_KEY, JSON.stringify(next)); localStorage.setItem(SCHEDULE_DAY_KEY, dayRef.current); reportStorage('interaction', false); }
    catch { reportStorage('interaction', true); }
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
    for (const item of snapshots) { item.node.x = item.x; item.node.y = item.y; item.node.fx = undefined; item.node.fy = undefined; item.node.vx = 0; item.node.vy = 0; }
    draw();
  }

  function releaseCapture(pointerId: number) {
    try { if (svg.current?.hasPointerCapture(pointerId)) svg.current.releasePointerCapture(pointerId); } catch { /* The browser may have already released a canceled pointer. */ }
  }

  function cancelGesture() {
    const active = dragState.current;
    dragState.current = null;
    if (active) { restore(active.snapshots); setDraggedId(null); releaseCapture(active.pointerId); setMessage('移動を取り消しました。'); }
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
    let missingPositions = false;
    for (const node of nodes.current) {
      const position = savedRef.current.positions[node.id];
      if (position) { node.x = node.fx = position.x; node.y = node.fy = position.y; }
      else missingPositions = true;
    }
    const simulation = createInteractionSimulation(nodes.current, links.current);
    sim.current = simulation;
    // Restore saved coordinates exactly. Only unsaved nodes need an initial layout.
    if (missingPositions) simulation.tick(150);
    releaseTemporary(); draw(); persistLayout();
    simulation.on('tick', draw).on('end', () => {
      if (!dragState.current) { releaseTemporary(); persistLayout(); }
    });

    let firstSize = true;
    const observer = new ResizeObserver(([entry]) => {
      const next = { width: entry!.contentRect.width, height: entry!.contentRect.height };
      const previous = sizeRef.current;
      if (!firstSize && next.width === previous.width && next.height === previous.height) return;
      cancelRef.current();
      sizeRef.current = next; setSize(next);
      if (firstSize) {
        frameGraph(1);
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
      paintViewport({ x: sizeRef.current.width * .5 - (node.x || 0) * k, y: sizeRef.current.height * .46 - (node.y || 0) * k, k });
    }
  }

  function synchronizeGraph(root: Task) {
    const next = makePhysicsGraph(root, root.id, 'all');
    const existing = new Map(nodes.current.map((node) => [node.id, node]));
    const topologyChanged = next.nodes.length !== nodes.current.length || next.nodes.some((node) => !existing.has(node.id));
    // Writing, renaming and checking a task must never restart the layout.
    if (!topologyChanged) {
      for (const data of next.nodes) { const node = existing.get(data.id)!; node.title = data.title; node.depth = data.depth; }
      return;
    }
    sim.current?.stop(); releaseTemporary();
    const added: string[] = [];
    nodes.current = next.nodes.map((data) => {
      const current = existing.get(data.id);
      if (current) { current.title = data.title; current.depth = data.depth; return current; }
      added.push(data.id);
      const parentId = next.links.find((link) => endId(link.target) === data.id)?.source;
      const parent = existing.get(String(parentId));
      const angle = next.links.filter((link) => endId(link.source) === parentId).findIndex((link) => endId(link.target) === data.id) * 2.399963;
      return { ...data, x: (parent?.x || 0) + Math.cos(angle) * 115, y: (parent?.y || 0) + Math.sin(angle) * 115 };
    });
    links.current = next.links;
    sim.current?.nodes(nodes.current);
    sim.current?.force<ReturnType<typeof forceLink<PhysicsNode, PhysicsLink>>>('link')?.links(links.current);
    if (added.length) { holdDistant(added); sim.current?.alphaTarget(0).alpha(.18).restart(); }
    persistLayout(); draw();
  }

  function saveRoot(root: Task) {
    const next = { ...workspace, root };
    rootRef.current = root; synchronizeGraph(root); setWorkspace(next);
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(next)); reportStorage('workspace', false); } catch { reportStorage('workspace', true); }
  }

  function addSelectedChild(title: string) {
    saveRoot(addChild(rootRef.current, selectedTask.id, title));
    setMessage('子タスクを追加しました。');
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

  // Frame coordinates wherever they were saved; moving the camera never moves tasks.
  function frameGraph(maxScale: number) {
    const { width, height } = sizeRef.current;
    const minX = Math.min(...nodes.current.map((node) => (node.x || 0) - (labelOnLeft(node) ? Math.min(230, node.title.length * 13) + 30 : 32)));
    const maxX = Math.max(...nodes.current.map((node) => (node.x || 0) + (labelOnLeft(node) ? 32 : Math.min(230, node.title.length * 13) + 30)));
    const minY = Math.min(...nodes.current.map((node) => node.y || 0)) - 40;
    const maxY = Math.max(...nodes.current.map((node) => node.y || 0)) + 40;
    const top = height < 450 ? 45 : 120, bottom = 85;
    const k = Math.min(maxScale, Math.max(.3, Math.min((width - 48) / Math.max(1, maxX - minX), (height - top - bottom) / Math.max(1, maxY - minY))));
    paintViewport({ x: width / 2 - (minX + maxX) / 2 * k, y: top + (height - top - bottom) / 2 - (minY + maxY) / 2 * k, k });
  }

  function fitAll() {
    if (!dragState.current) frameGraph(1.1);
  }

  function beginNodeDrag(event: ReactPointerEvent<SVGGElement>, node: PhysicsNode) {
    if (event.button !== 0 || dragState.current || panState.current) return;
    event.preventDefault(); event.stopPropagation();
    sim.current?.stop(); releaseTemporary(); persistLayout();
    const cursor = localPoint(event.clientX, event.clientY), world = worldPoint(cursor);
    const snapshots = nodes.current.map((item) => ({ node: item, x: item.x || 0, y: item.y || 0 }));
    dragState.current = { id: node.id, pointerId: event.pointerId, origin: cursor, offset: { x: (node.x || 0) - world.x, y: (node.y || 0) - world.y }, snapshots, moved: false };
    svg.current!.setPointerCapture(event.pointerId);
  }

  function pointerMove(event: ReactPointerEvent<SVGSVGElement>) {
    const cursor = localPoint(event.clientX, event.clientY);
    const active = dragState.current;
    if (active && active.pointerId === event.pointerId) {
      if (!active.moved) {
        if (Math.hypot(cursor.x - active.origin.x, cursor.y - active.origin.y) <= 5) return;
        active.moved = true; holdDistant([active.id]); setDraggedId(active.id); setMessage('');
        sim.current?.alpha(.18).alphaTarget(.06).restart();
      }
      const node = nodes.current.find((item) => item.id === active.id)!;
      const world = worldPoint(cursor);
      node.x = node.fx = world.x + active.offset.x; node.y = node.fy = world.y + active.offset.y;
      draw();
    } else if (panState.current?.pointerId === event.pointerId) {
      const pan = panState.current;
      paintViewport({ ...pan.viewport, x: pan.viewport.x + cursor.x - pan.cursor.x, y: pan.viewport.y + cursor.y - pan.cursor.y });
    }
  }

  function pointerUp(event: ReactPointerEvent<SVGSVGElement>) {
    const active = dragState.current;
    if (active?.pointerId === event.pointerId) {
      const cursor = localPoint(event.clientX, event.clientY), bounds = sizeRef.current;
      dragState.current = null; setDraggedId(null); releaseCapture(event.pointerId);
      if (cursor.x < 0 || cursor.x > bounds.width || cursor.y < 0 || cursor.y > bounds.height) {
        restore(active.snapshots); return;
      }
      if (!active.moved) {
        restore(active.snapshots);
        // A click changes the memo without recentering the graph.
        setSelected(active.id); setEditor(null); setMessage('');
        return;
      }
      const node = nodes.current.find((item) => item.id === active.id)!;
      const world = worldPoint(cursor);
      node.x = world.x + active.offset.x; node.y = world.y + active.offset.y;
      node.fx = undefined; node.fy = undefined; node.vx = 0; node.vy = 0;
      persistLayout();
      // Let attached nodes settle gently; no node remains permanently fixed.
      sim.current?.alphaTarget(0).alpha(.035).restart(); draw();
      setMessage(`「${node.title}」を移動しました。`);
    } else if (panState.current?.pointerId === event.pointerId) { panState.current = null; releaseCapture(event.pointerId); }
  }

  function zoomBy(factor: number) {
    if (dragState.current) return;
    const { width, height } = sizeRef.current, view = viewport.current;
    const point = { x: width / 2, y: height / 2 }, world = worldPoint(point);
    const k = Math.max(.45, Math.min(2, view.k * factor));
    paintViewport({ x: point.x - world.x * k, y: point.y - world.y * k, k });
  }

  const assigned = saved.hours[selected];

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
          </li>)}</ul> : <p>作業を選んで時刻を指定すると、<br />ここに予定が並びます。</p>}
        </section>
      </aside>
    <div ref={surface} className={`interaction-surface${draggedId ? ' is-dragging' : ''}`}>
      <div className="mvp-stage-context"><span className="mvp-stage-caption"><GitBranch size={13} />目標のつながり</span><nav aria-label="選択中の作業の道筋">{selectedPath.map((task, index) => <span key={task.id}>{index > 0 && <ChevronRight size={12} />}<button onClick={() => focusNode(task.id)} aria-current={task.id === selectedTask.id ? 'page' : undefined}>{task.title}</button></span>)}</nav><p>作業を選んで、メモから次の一歩へ。</p></div>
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
          {nodes.current.map((node) => <g key={node.id} ref={(element) => { if (element) nodeElements.current.set(node.id, element); }} className={`interaction-node${selected === node.id ? ' selected' : ''}${pathIds.has(node.id) ? ' ancestor' : ''}${nearIds.has(node.id) ? ' near' : ' distant'}${draggedId === node.id ? ' dragged' : ''}${findTask(workspace.root, node.id)?.completed ? ' completed' : ''}`} style={{ '--branch-color': branchColor.get(node.id) || '#799668' } as React.CSSProperties} data-node-id={node.id} data-label-left={labelOnLeft(node)} aria-pressed={selected === node.id} role="button" tabIndex={0} aria-label={`${node.title}を動かす`} transform={`translate(${node.x || 0},${node.y || 0})`}
            onPointerDown={(event) => beginNodeDrag(event, node)} onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); focusNode(node.id); } }}>
            <title>{node.title}</title><circle className="node-touch-area" r="24" /><circle className="node-halo" r="21" /><circle className="node-dot" r={node.depth === 0 ? 11 : 9} />
            <text className="interaction-node-label" x="27" y={saved.hours[node.id] === undefined ? 4 : -4}>{node.title}</text>
            {saved.hours[node.id] !== undefined && <text className="interaction-node-hour" x="27" y="17">{formatHour(saved.hours[node.id]!)}</text>}
          </g>)}
        </g>
      </svg>

      <div className="interaction-zoom"><button aria-label="縮小" onClick={() => zoomBy(.85)}><Minus size={15} /></button><span>{zoom}%</span><button aria-label="拡大" onClick={() => zoomBy(1.15)}><Plus size={15} /></button><button aria-label="選択中を表示" title="選択中を表示" onClick={() => focusNode(selectedTask.id)}><Crosshair size={15} /></button><button aria-label="全体を見る" title="全体を見る" onClick={fitAll}><Expand size={15} /></button></div>
      <div className={`interaction-message${message ? ' shown' : ''}`} role="status" aria-live="polite">{message && <Check size={14} />}{message}</div>
      <div className="interaction-footer-hint">{draggedId ? 'ドラッグで位置を移動 · Escで取り消し' : 'クリックでメモ · ドラッグで移動'}</div>
      {storageError && <div className="interaction-storage-error" role="alert">このブラウザに保存できません。閉じる前に保存設定と空き容量を確認してください。</div>}
    </div>
      <aside className="interaction-inspector" aria-label="選択中のノード"><span className="inspector-caption">{selectedTask.id === workspace.root.id ? '目標' : '選択中の作業'}</span><strong>{selectedTask.title}</strong><div className="mvp-node-actions"><button className="mvp-split" onClick={() => startAdd(selectedTask.id)}><Plus size={13} />分ける</button><button aria-label="名前を変える" title="名前を変える" onClick={() => { setEditValue(selectedTask.title); setEditor('rename'); }}><Pencil size={13} /></button>{selectedTask.id !== workspace.root.id && <button aria-label="削除する" title="削除する" onClick={() => setConfirmDelete(true)}><Trash2 size={13} /></button>}</div>
        {editor && <form className="mvp-edit-form" onSubmit={submitEdit}><label htmlFor="mvp-edit-title">{editor === 'add' ? 'この作業を、どんな一歩に分けますか？' : '作業の名前'}</label><input ref={editInput} id="mvp-edit-title" aria-label={editor === 'add' ? '新しい作業名' : '作業名'} value={editValue} onChange={(event) => setEditValue(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter' && (event.nativeEvent.isComposing || event.keyCode === 229)) event.preventDefault(); }} maxLength={160} placeholder="例：必要な資料を3つ開く" autoComplete="off" /><div><button type="button" onClick={() => setEditor(null)}>キャンセル</button><button type="submit" disabled={!editValue.trim()}>{editor === 'add' ? '追加する' : '変更する'}</button></div></form>}
        <TaskNotes task={selectedTask}
          onNoteChange={(note) => saveRoot(updateTask(rootRef.current, selectedTask.id, (task) => ({ ...task, note })))}
          onToggleChild={(id) => saveRoot(toggleTask(rootRef.current, id))}
          onSelectChild={focusNode} onAddChild={addSelectedChild} />
        <div className="inspector-state"><span>{assigned === undefined ? '今日の時刻は未設定' : <><Clock3 size={12} />{formatHour(assigned)}</>}</span>{assigned !== undefined && <button onClick={() => { const hours = { ...savedRef.current.hours }; delete hours[selected]; persist({ ...savedRef.current, hours }); setMessage('時刻を解除しました。'); }}>時刻を解除</button>}</div>
        {assigned !== undefined && unavailableToday.has(assigned) && <p className="today-time-conflict">使えない時間と重なっています</p>}
        <details><summary>時刻を選んで割り当てる</summary><form onSubmit={(event) => { event.preventDefault(); if (assignHour(selected, Number(manualHour))) setMessage(`${formatHour(Number(manualHour))} を割り当てました。`); }}><select aria-label="割り当てる時刻" value={manualHour} disabled={unavailableToday.size === 24} onChange={(event) => setManualHour(event.target.value)}>{Array.from({ length: 24 }, (_, hour) => <option key={hour} value={hour} disabled={unavailableToday.has(hour)}>{formatHour(hour)}{unavailableToday.has(hour) ? '（使えない時間）' : ''}</option>)}</select><button type="submit" disabled={unavailableToday.has(Number(manualHour))}>割り当てる</button></form>{unavailableToday.size === 24 && <p>今日は選べる時刻がありません。</p>}</details></aside>
    </div>
    <UnavailableTimeSettings open={unavailableOpen} rules={unavailableRules} onChange={saveUnavailableRules} onClose={() => setUnavailableOpen(false)} />
    <dialog ref={deleteDialog} className="mvp-delete-dialog" aria-labelledby="delete-heading" onCancel={() => setConfirmDelete(false)}><h2 id="delete-heading">この作業を削除しますか？</h2><p>「{selectedTask.title}」{selectedTask.children.length > 0 ? 'と、その下のすべての作業' : ''}を削除します。位置と時刻も削除されます。</p><div><button onClick={() => setConfirmDelete(false)}>キャンセル</button><button className="confirm-remove" onClick={removeSelected}>削除する</button></div></dialog>
  </div>;
}
