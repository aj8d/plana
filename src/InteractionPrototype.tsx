import { useEffect, useRef, useState, type FormEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { forceLink, type Simulation } from 'd3-force';
import { createInteractionSimulation } from './interaction-layout';
import TaskNotes from './TaskNotes';
import { Check, ChevronRight, Crosshair, Expand, FileText, Maximize2, Minimize2, Minus, PanelLeft, PanelRight, Pencil, Plus, SlidersHorizontal, Timer, Trash2, X } from 'lucide-react';
import { PaneDivider, useWorkspacePanes } from './workspace-panes';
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

function linkCurve({ source, target }: PhysicsLink) {
  if (typeof source !== 'object' || typeof target !== 'object') return '';
  const x1 = source.x ?? 0, y1 = source.y ?? 0, x2 = target.x ?? 0, y2 = target.y ?? 0;
  const dx = x2 - x1, dy = y2 - y1;
  const bend = Math.min(.12, 22 / (Math.hypot(dx, dy) || 1));
  return `M ${x1} ${y1} Q ${(x1 + x2) / 2 - dy * bend} ${(y1 + y2) / 2 + dx * bend} ${x2} ${y2}`;
}

const graphemes = new Intl.Segmenter('ja', { granularity: 'grapheme' });

function graphCaption(title: string) {
  if (title.length <= 18) return title;
  const characters = Array.from(graphemes.segment(title), ({ segment }) => segment);
  return characters.length > 18 ? characters.slice(0, 17).join('') + '…' : title;
}

function NodeMark({ selected, root, completed }: { selected: boolean; root: boolean; completed: boolean }) {
  return <g className={`node-mark${root ? ' node-goal' : ''}`} aria-hidden="true">
    {root ? <rect className="node-dot" x="-8" y="-8" width="16" height="16" rx="2.5" transform="rotate(45)" />
      : <circle className="node-dot" r={selected ? 10 : 7.5} />}
    {completed && <path className="node-check" d="m-3.5 0 2.3 2.4 4.7-5" />}
  </g>;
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
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [size, setSize] = useState({ width: 1000, height: 700 });
  const sizeRef = useRef(size);
  const surface = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const layer = useRef<SVGGElement>(null);
  const nodeElements = useRef(new Map<string, SVGGElement>());
  const edgeElements = useRef(new Map<number, SVGPathElement>());
  const sim = useRef<Simulation<PhysicsNode, PhysicsLink> | null>(null);
  const dragState = useRef<NodeDrag | null>(null);
  const panState = useRef<{ pointerId: number; cursor: Point; viewport: Viewport } | null>(null);
  const viewport = useRef<Viewport>({ x: 500, y: 280, k: 1 });
  const [zoom, setZoom] = useState(100);
  const [message, setMessage] = useState('');
  const [storageErrors, setStorageErrors] = useState({ workspace: false, interaction: false, unavailability: false });
  const storageError = Object.values(storageErrors).some(Boolean);
  const [manualHour, setManualHour] = useState('9');
  const [scheduleMessage, setScheduleMessage] = useState('');
  const [unavailableRules, setUnavailableRules] = useState(initial.unavailable.rules);
  const unavailableRef = useRef(unavailableRules);
  const [unavailableOpen, setUnavailableOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const panes = useWorkspacePanes();
  const [memoExpanded, setMemoExpanded] = useState(false);
  const treeToggle = useRef<HTMLButtonElement>(null);
  const treeVisible = !memoExpanded && (panes.treeDocked ? panes.treeOpen : drawerOpen);
  const drawerVisible = treeVisible && !panes.treeDocked;
  const treeToggleLabel = treeVisible ? '目標と作業を閉じる' : '目標と作業を開く';
  const memoToggleLabel = panes.memoOpen ? 'メモを閉じる' : 'メモを開く';
  const expandLabel = memoExpanded ? '元の表示に戻す' : 'メモを広げる';
  const [editor, setEditor] = useState<'add' | 'rename' | null>(null);
  const [editValue, setEditValue] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const deleteDialog = useRef<HTMLDialogElement>(null);
  const editInput = useRef<HTMLInputElement>(null);
  const breadcrumb = useRef<HTMLElement>(null);
  const dayRef = useRef(localDay());
  const selectedTask = findTask(workspace.root, selected) || workspace.root;
  const selectedPath = getTaskPath(workspace.root, selectedTask.id);
  const pathIds = new Set(selectedPath.map((task) => task.id));
  const nearIds = new Set([selectedTask.id, ...selectedTask.children.map((task) => task.id), ...selectedPath.slice(-2).map((task) => task.id)]);
  const completedIds = new Set<string>();
  function collectCompleted(task: Task) {
    if (task.completed) completedIds.add(task.id);
    task.children.forEach(collectCompleted);
  }
  collectCompleted(workspace.root);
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
    links.current.forEach((link, index) => edgeElements.current.get(index)?.setAttribute('d', linkCurve(link)));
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
      setScheduleMessage(`${formatHour(hour)}は「${conflicts.map((rule) => rule.label).join('・')}」のため選べません。`);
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
    document.title = 'Plana';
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
      if (!next.width || !next.height) return;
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
    if (panes.treeDocked) setDrawerOpen(false);
  }, [panes.treeDocked]);
  useEffect(() => {
    if (!drawerVisible) return;
    function dismissDrawer(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setDrawerOpen(false);
        treeToggle.current?.focus();
      }
    }
    window.addEventListener('keydown', dismissDrawer);
    return () => window.removeEventListener('keydown', dismissDrawer);
  }, [drawerVisible]);
  useEffect(() => {
    const trail = breadcrumb.current;
    if (trail) trail.scrollLeft = trail.scrollWidth;
  }, [selected, selectedTask.title]);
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
    panes.setMemoOpen(true);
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
    const bounds = layer.current?.getBBox();
    if (!bounds || !bounds.width || !bounds.height) return;
    const top = height < 450 ? 25 : 76, bottom = height < 450 ? 62 : 74;
    const availableHeight = Math.max(1, height - top - bottom);
    const k = Math.min(maxScale, (width - 32) / bounds.width, availableHeight / bounds.height);
    paintViewport({
      x: width / 2 - (bounds.x + bounds.width / 2) * k,
      y: top + availableHeight / 2 - (bounds.y + bounds.height / 2) * k,
      k,
    });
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

  function clearHour(id: string) {
    const hours = { ...savedRef.current.hours };
    delete hours[id];
    persist({ ...savedRef.current, hours });
    setScheduleMessage('時刻を解除しました。');
  }

  function submitHour(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const hour = Number(manualHour);
    if (assignHour(selectedTask.id, hour)) setScheduleMessage(`${formatHour(hour)}を割り当てました。`);
  }

  const schedule = Object.entries(saved.hours)
    .flatMap(([id, hour]) => {
      const task = findTask(workspace.root, id);
      return task ? [{ task, hour }] : [];
    })
    .sort((a, b) => a.hour - b.hour);

  return <div className="interaction-app mvp-app">
    <header className="interaction-header">
      <button ref={treeToggle} type="button" className="mvp-panel-toggle" aria-label={treeToggleLabel} title={treeToggleLabel} aria-expanded={treeVisible} aria-controls="mvp-sidebar"
        onClick={() => {
          setMemoExpanded(false);
          if (panes.treeDocked) panes.setTreeOpen(!treeVisible);
          else setDrawerOpen(!treeVisible);
        }}><PanelLeft size={18} aria-hidden="true" /></button>
      <nav ref={breadcrumb} className="mvp-stage-context" aria-label="選択中の作業の道筋">
        {selectedPath.map((task, index) => <span key={task.id}>
          {index > 0 && <ChevronRight size={14} aria-hidden="true" />}
          <button type="button" onClick={() => focusNode(task.id)} aria-current={task.id === selectedTask.id ? 'page' : undefined} title={task.title}>
            <span>{task.title}</span>
          </button>
        </span>)}
      </nav>
      <button type="button" className="mvp-panel-toggle mvp-memo-toggle" aria-label={memoToggleLabel} title={memoToggleLabel} aria-expanded={panes.memoOpen} aria-controls="mvp-memo"
        onClick={() => {
          panes.setMemoOpen(!panes.memoOpen);
          setMemoExpanded(false);
          setDrawerOpen(false);
        }}><PanelRight size={18} aria-hidden="true" /></button>
      <button type="button" className="mvp-timer" aria-label="今日の時間" title="今日の時間" popoverTarget="mvp-today" onClick={() => setDrawerOpen(false)}>
        <Timer size={18} aria-hidden="true" />
      </button>
      <section id="mvp-today" className="mvp-today" aria-label="今日の時間" popover="auto"
        onToggle={(event) => { if (event.target === event.currentTarget && event.newState === 'closed') setScheduleMessage(''); }}>
        <header>
          <h2>今日の時間</h2>
          <small>{new Date().toLocaleDateString('ja-JP', { month: 'long', day: 'numeric' })}</small>
        </header>
        {schedule.length ? <ul>{schedule.map(({ task, hour }) => <li key={task.id}>
          <button type="button" onClick={() => { focusNode(task.id); setScheduleMessage(''); }}>
            <time dateTime={formatHour(hour)}>{formatHour(hour)}</time>
            <span>{task.title}</span>
            {unavailableToday.has(hour) && <small className="today-time-conflict">使えない時間と重なっています</small>}
          </button>
          <button type="button" className="today-remove" aria-label={`${task.title}の時刻を解除`} onClick={() => clearHour(task.id)}><X size={14} aria-hidden="true" /></button>
        </li>)}</ul> : <p>予定はまだありません。</p>}
        <details className="mvp-assign-hour">
          <summary>時刻を選んで割り当てる<ChevronRight size={17} aria-hidden="true" /></summary>
          <p>{selectedTask.title}</p>
          <form onSubmit={submitHour}>
            <select aria-label="割り当てる時刻" value={manualHour} disabled={unavailableToday.size === 24}
              onChange={(event) => { setManualHour(event.target.value); setScheduleMessage(''); }}>
              {Array.from({ length: 24 }, (_, hour) => <option key={hour} value={hour} disabled={unavailableToday.has(hour)}>{formatHour(hour)}{unavailableToday.has(hour) ? '（使えない時間）' : ''}</option>)}
            </select>
            <button type="submit" disabled={unavailableToday.has(Number(manualHour))}>割り当てる</button>
          </form>
          {unavailableToday.size === 24 && <p>今日は選べる時刻がありません。</p>}
        </details>
        <button type="button" className="mvp-unavailable-button" aria-label="使えない時間を設定" onClick={() => { cancelGesture(); setUnavailableOpen(true); }}>
          <SlidersHorizontal size={14} aria-hidden="true" />使えない時間
          {unavailableRules.some((rule) => rule.enabled) && <small>{unavailableToday.size}時間</small>}
        </button>
        <div className="mvp-schedule-message" role="status">{scheduleMessage}</div>
        <UnavailableTimeSettings open={unavailableOpen} rules={unavailableRules} onChange={saveUnavailableRules} onClose={() => setUnavailableOpen(false)} />
      </section>
    </header>
    <div ref={panes.layoutRef} className="mvp-layout" data-memo-expanded={memoExpanded} data-memo-open={panes.memoOpen}
      style={{ '--tree-width': `${panes.treeWidth}px`, '--memo-width': `${panes.memoWidth}px` } as React.CSSProperties}>
      {drawerVisible && <button className="mvp-sidebar-backdrop" tabIndex={-1} aria-label="ツリーの外側を閉じる" onClick={() => { setDrawerOpen(false); treeToggle.current?.focus(); }} />}
      <aside id="mvp-sidebar" className="mvp-sidebar" hidden={!treeVisible}>
        <GoalExplorer root={workspace.root} selectedId={selectedTask.id} onSelect={focusNode} onAdd={startAdd} />
      </aside>
      {treeVisible && panes.treeDocked && <PaneDivider {...panes.treeDivider} controls="mvp-sidebar" />}
      <div ref={surface} className={`interaction-surface${draggedId ? ' is-dragging' : ''}`} hidden={memoExpanded} inert={drawerVisible}>
        <svg ref={svg} className={`interaction-svg${nodes.current.length > 30 || zoom < 65 ? ' compact-labels' : ''}`} width="100%" height="100%" aria-label="ノードを動かすグラフ"
          style={{ '--compact-type': `${Math.min(36, Math.max(14, 1100 / zoom))}px` } as React.CSSProperties}
          onPointerDown={(event) => {
            if (event.button !== 0 || dragState.current || panState.current) return;
            panState.current = { pointerId: event.pointerId, cursor: localPoint(event.clientX, event.clientY), viewport: { ...viewport.current } };
            svg.current!.setPointerCapture(event.pointerId);
          }} onPointerMove={pointerMove} onPointerUp={pointerUp}
          onPointerCancel={(event) => { if (dragState.current?.pointerId === event.pointerId || panState.current?.pointerId === event.pointerId) cancelGesture(); }}
          onLostPointerCapture={(event) => { if (dragState.current?.pointerId === event.pointerId || panState.current?.pointerId === event.pointerId) cancelGesture(); }}>
          <defs>
            <pattern id="interaction-grid" width="20" height="20" patternUnits="userSpaceOnUse">
              <circle className="graph-paper-dot" cx="2" cy="2" r=".8" />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill="url(#interaction-grid)" />
          <g ref={layer} className="interaction-viewport" transform={`translate(${viewport.current.x},${viewport.current.y}) scale(${viewport.current.k})`}>
            <g className="interaction-links">{links.current.map((link, index) => {
              const sourceId = String(endId(link.source)), targetId = String(endId(link.target));
              const onPath = pathIds.has(sourceId) && pathIds.has(targetId);
              return <path key={targetId} className={onPath ? 'on-path' : sourceId === selected ? 'from-selection' : undefined}
                d={linkCurve(link)} ref={(element) => { if (element) edgeElements.current.set(index, element); }} />;
            })}</g>
            {nodes.current.map((node) => <g key={node.id} ref={(element) => { if (element) nodeElements.current.set(node.id, element); }} className={`interaction-node${selected === node.id ? ' selected' : ''}${pathIds.has(node.id) ? ' ancestor' : ''}${nearIds.has(node.id) ? ' near' : ' distant'}${draggedId === node.id ? ' dragged' : ''}${completedIds.has(node.id) ? ' completed' : ''}`} data-node-id={node.id} data-label-left={labelOnLeft(node)} aria-pressed={selected === node.id} role="button" tabIndex={0} aria-label={`${node.title}を動かす`} transform={`translate(${node.x || 0},${node.y || 0})`}
              onPointerDown={(event) => beginNodeDrag(event, node)} onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); focusNode(node.id); } }}>
              <title>{node.title}</title>
              <circle className="node-touch-area" r="26" />
              <circle className="node-halo" r="16.5" />
              <NodeMark selected={selected === node.id} root={node.depth === 0} completed={completedIds.has(node.id)} />
              <text className="interaction-node-label" y="5">{graphCaption(node.title)}</text>
            </g>)}
          </g>
        </svg>

        <div className="interaction-zoom"><button aria-label="縮小" onClick={() => zoomBy(.85)}><Minus size={15} /></button><span>{zoom}%</span><button aria-label="拡大" onClick={() => zoomBy(1.15)}><Plus size={15} /></button><button aria-label="選択中を表示" title="選択中を表示" onClick={() => focusNode(selectedTask.id)}><Crosshair size={15} /></button><button aria-label="全体を見る" title="全体を見る" onClick={fitAll}><Expand size={15} /></button></div>
        <div className={`interaction-message${message ? ' shown' : ''}`} role="status" aria-live="polite">{message && <Check size={14} />}{message}</div>
      </div>
      {panes.memoOpen && !memoExpanded && !panes.stacked && <PaneDivider {...panes.memoDivider} controls="mvp-memo" />}
      <aside id="mvp-memo" className="interaction-inspector" aria-label="選択中のノード" hidden={!panes.memoOpen} inert={drawerVisible}>
        <div className="mvp-note-tab">
          <span><FileText size={15} aria-hidden="true" />メモ</span>
          <button type="button" aria-label={expandLabel} title={expandLabel} aria-pressed={memoExpanded}
            onClick={() => setMemoExpanded(!memoExpanded)}>
            {memoExpanded ? <Minimize2 size={15} aria-hidden="true" /> : <Maximize2 size={15} aria-hidden="true" />}
          </button>
        </div>
        <div className="mvp-document">
          <header className="mvp-note-heading">
            <h2>{selectedTask.title}</h2>
            <div className="mvp-node-actions">
              <button type="button" aria-label="名前を変える" title="名前を変える" onClick={() => { setEditValue(selectedTask.title); setEditor('rename'); }}><Pencil size={16} aria-hidden="true" /></button>
              {selectedTask.id !== workspace.root.id && <button type="button" className="mvp-remove-task" aria-label="削除する" title="削除する" onClick={() => setConfirmDelete(true)}><Trash2 size={16} aria-hidden="true" /></button>}
            </div>
          </header>
          {editor && <form className="mvp-edit-form" onSubmit={submitEdit}><label htmlFor="mvp-edit-title">{editor === 'add' ? 'この作業を、どんな一歩に分けますか？' : '作業の名前'}</label><input ref={editInput} id="mvp-edit-title" aria-label={editor === 'add' ? '新しい作業名' : '作業名'} value={editValue} onChange={(event) => setEditValue(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter' && (event.nativeEvent.isComposing || event.keyCode === 229)) event.preventDefault(); }} maxLength={160} placeholder="例：必要な資料を3つ開く" autoComplete="off" /><div><button type="button" onClick={() => setEditor(null)}>キャンセル</button><button type="submit" disabled={!editValue.trim()}>{editor === 'add' ? '追加する' : '変更する'}</button></div></form>}
          <TaskNotes task={selectedTask}
            onNoteChange={(note) => saveRoot(updateTask(rootRef.current, selectedTask.id, (task) => ({ ...task, note })))}
            onToggleChild={(id) => saveRoot(toggleTask(rootRef.current, id))}
            onSelectChild={focusNode} onAddChild={addSelectedChild} />
        </div>
      </aside>
      {storageError && <div className="interaction-storage-error" role="alert">このブラウザに保存できません。閉じる前に保存設定と空き容量を確認してください。</div>}
    </div>
    <dialog ref={deleteDialog} className="mvp-delete-dialog" aria-labelledby="delete-heading" onCancel={() => setConfirmDelete(false)}><h2 id="delete-heading">この作業を削除しますか？</h2><p>「{selectedTask.title}」{selectedTask.children.length > 0 ? 'と、その下のすべての作業' : ''}を削除します。位置と時刻も削除されます。</p><div><button onClick={() => setConfirmDelete(false)}>キャンセル</button><button className="confirm-remove" onClick={removeSelected}>削除する</button></div></dialog>
  </div>;
}
