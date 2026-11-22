import { useEffect, useMemo, useRef, useState, type FormEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { forceLink, type Simulation } from 'd3-force';
import { createInteractionSimulation } from './interaction-layout';
import TaskNotes from './TaskNotes';
import TaskTitle from './TaskTitle';
import TodayTimeline, { scheduleHourAtPoint } from './TodayTimeline';
import { Check, ChevronRight, Crosshair, Expand, Maximize2, Minimize2, Minus, PanelLeft, PanelRight, Plus, Timer, Trash2 } from 'lucide-react';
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
  id: string; pointerId: number; origin: Point; moved: boolean;
} & ({ mode: 'layout'; offset: Point; snapshots: Snapshot[] } | { mode: 'schedule' });
type Viewport = { x: number; y: number; k: number };

function initialState() {
  let workspaceRaw: string | null = null, interactionRaw: string | null = null, day: string | null = null, unavailableRaw: string | null = null;
  try { workspaceRaw = localStorage.getItem(STORAGE_KEY); interactionRaw = localStorage.getItem(INTERACTION_STORAGE_KEY); day = localStorage.getItem(SCHEDULE_DAY_KEY); unavailableRaw = localStorage.getItem(UNAVAILABILITY_STORAGE_KEY); } catch { /* Save errors are reported below. */ }
  const workspace = readWorkspace(workspaceRaw);
  return { workspace, graph: makePhysicsGraph(workspace.root, workspace.root.id, 'all'), saved: forToday(readInteraction(interactionRaw), day), unavailable: readUnavailability(unavailableRaw) };
}

function endId(value: PhysicsLink['source']) { return typeof value === 'object' ? value.id : value; }

function linkPath({ source, target }: PhysicsLink) {
  if (typeof source !== 'object' || typeof target !== 'object') return '';
  return `M ${source.x ?? 0} ${source.y ?? 0} L ${target.x ?? 0} ${target.y ?? 0}`;
}

const graphemes = new Intl.Segmenter('ja', { granularity: 'grapheme' });
const branchColors = ['#768e79', '#728da0', '#a18a72', '#92849e'] as const;

function graphCaption(title: string) {
  if (title.length <= 18) return title;
  const characters = Array.from(graphemes.segment(title), ({ segment }) => segment);
  return characters.length > 18 ? characters.slice(0, 17).join('') + '…' : title;
}

function NodeMark({ root, completed, color }: { root: boolean; completed: boolean; color: string }) {
  return <g className="node-mark" aria-hidden="true">
    <circle className="node-dot" r={root ? 11 : 9} fill={color} />
    {completed && <path className="node-check" d="m-3.5 0 2.3 2.4 4.7-5" />}
  </g>;
}

export default function InteractionPrototype() {
  const [initial] = useState(initialState);
  const [workspace, setWorkspace] = useState(initial.workspace);
  const rootRef = useRef(workspace.root);
  rootRef.current = workspace.root;
  const nodes = useRef(initial.graph.nodes);
  const links = useRef(initial.graph.links);
  const [saved, setSaved] = useState(initial.saved);
  const savedRef = useRef(saved);
  const [selected, setSelected] = useState(() => initial.graph.nodes.find((node) => node.id === 'wbs')?.id || initial.graph.nodes[0]!.id);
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
  const focusFrame = useRef<number | null>(null);
  const [zoom, setZoom] = useState(100);
  const [message, setMessage] = useState('');
  const [storageErrors, setStorageErrors] = useState({ workspace: false, interaction: false, unavailability: false });
  const storageError = Object.values(storageErrors).some(Boolean);
  const [plannerOpen, setPlannerOpen] = useState(false);
  const [scheduleDrag, setScheduleDrag] = useState<({ id: string } & Point) | null>(null);
  const timerToggle = useRef<HTMLButtonElement>(null);
  const [scheduleMessage, setScheduleMessage] = useState('');
  const [unavailableRules, setUnavailableRules] = useState(initial.unavailable.rules);
  const unavailableRef = useRef(unavailableRules);
  const [unavailableOpen, setUnavailableOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const panes = useWorkspacePanes(plannerOpen);
  const [memoExpanded, setMemoExpanded] = useState(false);
  const memoVisible = panes.memoOpen && !plannerOpen;
  const memoOnly = memoExpanded && memoVisible;
  const treeToggle = useRef<HTMLButtonElement>(null);
  const treeVisible = !memoOnly && (panes.treeDocked ? panes.treeOpen : drawerOpen);
  const drawerVisible = treeVisible && !panes.treeDocked;
  const treeToggleLabel = treeVisible ? '目標と作業を閉じる' : '目標と作業を開く';
  const memoToggleLabel = memoVisible ? 'メモを閉じる' : 'メモを開く';
  const expandLabel = memoExpanded ? '元の表示に戻す' : 'メモを広げる';
  const [addingTask, setAddingTask] = useState(false);
  const [newTaskName, setNewTaskName] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const deleteDialog = useRef<HTMLDialogElement>(null);
  const addInput = useRef<HTMLInputElement>(null);
  const noteInput = useRef<HTMLTextAreaElement>(null);
  const breadcrumb = useRef<HTMLElement>(null);
  const dayRef = useRef(localDay());
  const selectedTask = findTask(workspace.root, selected) || workspace.root;
  const selectedPath = getTaskPath(workspace.root, selectedTask.id);
  const pathIds = new Set(selectedPath.map((task) => task.id));
  const nearIds = new Set([selectedTask.id, ...selectedTask.children.map((task) => task.id), ...selectedPath.slice(-2).map((task) => task.id)]);
  const graphTasks = useMemo(() => {
    const tasks = new Map<string, { completed: boolean; color: string }>();
    function visit(task: Task, color: string) {
      tasks.set(task.id, { completed: task.completed, color });
      task.children.forEach(child => visit(child, color));
    }
    tasks.set(workspace.root.id, { completed: workspace.root.completed, color: '#64748b' });
    workspace.root.children.forEach((child, index) => visit(child, branchColors[index % branchColors.length]!));
    return tasks;
  }, [workspace.root]);
  const unavailableToday = blockedHours(unavailableRules, new Date());

  function saveUnavailableRules(rules: UnavailableRule[]) {
    unavailableRef.current = rules; setUnavailableRules(rules);
    try { localStorage.setItem(UNAVAILABILITY_STORAGE_KEY, JSON.stringify({ version: 1, rules })); reportStorage('unavailability', false); }
    catch { reportStorage('unavailability', true); }
  }

  function reportStorage(key: keyof typeof storageErrors, failed: boolean) {
    setStorageErrors((current) => current[key] === failed ? current : { ...current, [key]: failed });
  }

  function draw() {
    for (const node of nodes.current) {
      nodeElements.current.get(node.id)?.setAttribute('transform', `translate(${node.x || 0},${node.y || 0})`);
    }
    links.current.forEach((link, index) => edgeElements.current.get(index)?.setAttribute('d', linkPath(link)));
  }

  function sizeLabels(scale: number) {
    svg.current?.style.setProperty('--graph-label-size', `${Math.max(14, 11 / scale)}px`);
  }

  function paintViewport(value: Viewport) {
    if (value.k !== viewport.current.k) {
      sizeLabels(value.k);
      setZoom(Math.round(value.k * 100));
    }
    viewport.current = value;
    layer.current?.setAttribute('transform', `translate(${value.x},${value.y}) scale(${value.k})`);
  }

  function stopFocusPan() {
    if (focusFrame.current !== null) cancelAnimationFrame(focusFrame.current);
    focusFrame.current = null;
  }

  function panToNode(node: PhysicsNode) {
    const start = viewport.current;
    const destination = () => ({
      x: sizeRef.current.width * .5 - (node.x ?? 0) * start.k,
      y: sizeRef.current.height * .46 - (node.y ?? 0) * start.k,
      k: start.k,
    });
    const target = destination();
    const distance = Math.hypot(target.x - start.x, target.y - start.y);
    if (distance < 1 || surface.current?.hidden || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      paintViewport(target);
      return;
    }
    const duration = Math.min(720, 240 + distance * .55);
    let started: number | undefined;
    function advance(time: number) {
      started ??= time;
      const t = Math.min(1, (time - started) / duration);
      const eased = t * t * (3 - 2 * t);
      // A newly added node can still be settling as the camera approaches it.
      const target = destination();
      paintViewport({ x: start.x + (target.x - start.x) * eased, y: start.y + (target.y - start.y) * eased, k: start.k });
      focusFrame.current = t < 1 ? requestAnimationFrame(advance) : null;
    }
    focusFrame.current = requestAnimationFrame(advance);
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
    const task = findTask(rootRef.current, id);
    if (!task || !Number.isInteger(hour) || hour < 0 || hour > 23) return;
    const conflicts = blockingRules(unavailableRef.current, new Date(), hour);
    if (conflicts.length) {
      setScheduleMessage(`${formatHour(hour)}は「${conflicts.map((rule) => rule.label).join('・')}」のため選べません。`);
      return;
    }
    const today = localDay();
    const current = forToday(savedRef.current, dayRef.current, today);
    dayRef.current = today;
    persist({ ...current, hours: { ...current.hours, [id]: hour } });
    setScheduleMessage(`「${task.title}」を${formatHour(hour)}に割り当てました。`);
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
    stopFocusPan();
    const active = dragState.current;
    dragState.current = null;
    if (active) {
      if (active.mode === 'layout') restore(active.snapshots);
      else setScheduleDrag(null);
      setDraggedId(null); releaseCapture(active.pointerId);
    }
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
      if (dragState.current?.mode !== 'layout') { releaseTemporary(); persistLayout(); }
    });

    let firstSize = true;
    const observer = new ResizeObserver(([entry]) => {
      const next = { width: entry!.contentRect.width, height: entry!.contentRect.height };
      if (!next.width || !next.height) return;
      const previous = sizeRef.current;
      if (!firstSize && next.width === previous.width && next.height === previous.height) return;
      if (dragState.current || panState.current) cancelRef.current();
      sizeRef.current = next; setSize(next);
      if (firstSize) {
        frameGraph(1);
        firstSize = false;
      } else if (focusFrame.current === null) {
        paintViewport({ ...viewport.current, x: viewport.current.x + (next.width - previous.width) / 2, y: viewport.current.y + (next.height - previous.height) * .4 });
      }
    });
    observer.observe(surface.current!);
    const keydown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && (dragState.current || panState.current || focusFrame.current !== null)) {
        event.preventDefault();
        cancelRef.current();
      }
    };
    const blur = () => cancelRef.current();
    window.addEventListener('keydown', keydown); window.addEventListener('blur', blur);
    const element = surface.current!;
    const wheel = (event: WheelEvent) => {
      event.preventDefault();
      if (dragState.current || panState.current) return;
      stopFocusPan();
      const point = localPoint(event.clientX, event.clientY), world = worldPoint(point);
      const k = Math.max(.45, Math.min(2, viewport.current.k * Math.exp(-event.deltaY * .0015)));
      paintViewport({ x: point.x - world.x * k, y: point.y - world.y * k, k });
    };
    element.addEventListener('wheel', wheel, { passive: false });
    return () => {
      stopFocusPan(); clearInterval(interval); observer.disconnect(); simulation.stop(); sim.current = null;
      window.removeEventListener('keydown', keydown); window.removeEventListener('blur', blur); element.removeEventListener('wheel', wheel);
    };
  }, []);

  useEffect(() => { if (addingTask) addInput.current?.focus(); }, [addingTask]);
  useEffect(() => {
    if (!plannerOpen || unavailableOpen || drawerVisible) return;
    function dismissPlanner(event: KeyboardEvent) {
      if (event.key === 'Escape' && !event.defaultPrevented) closePlanner();
    }
    window.addEventListener('keydown', dismissPlanner);
    return () => window.removeEventListener('keydown', dismissPlanner);
  }, [plannerOpen, unavailableOpen, drawerVisible]);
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
    cancelGesture(); setSelected(id); setAddingTask(false); setDrawerOpen(false);
    const node = nodes.current.find((item) => item.id === id);
    if (node) panToNode(node);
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
    setPlannerOpen(false);
    panes.setMemoOpen(true);
    focusNode(parentId); setAddingTask(true); setNewTaskName('');
  }

  function submitAdd(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = newTaskName.trim();
    if (!value) return;
    cancelGesture();
    const id = crypto.randomUUID();
    saveRoot(addChild(rootRef.current, selectedTask.id, value, id));
    focusNode(id);
    setMessage('作業を追加しました。');
  }

  function removeSelected() {
    const parent = selectedPath.at(-2);
    if (!parent) return;
    cancelGesture();
    const root = updateTask(rootRef.current, parent.id, (task) => ({ ...task, children: task.children.filter((child) => child.id !== selectedTask.id) }));
    const alive = new Set(makePhysicsGraph(root, root.id, 'all').nodes.map((node) => node.id));
    persist({ ...savedRef.current, positions: Object.fromEntries(Object.entries(savedRef.current.positions).filter(([id]) => alive.has(id))), hours: Object.fromEntries(Object.entries(savedRef.current.hours).filter(([id]) => alive.has(id))) });
    saveRoot(root); setConfirmDelete(false); focusNode(parent.id);
    setMessage('作業と、その下の作業を削除しました。');
  }

  // Frame coordinates wherever they were saved; moving the camera never moves tasks.
  function frameGraph(maxScale: number) {
    const { width, height } = sizeRef.current;
    const graph = layer.current;
    if (!graph) return;
    const top = height < 450 ? 25 : 76, bottom = height < 450 ? 62 : 74;
    const availableHeight = Math.max(1, height - top - bottom);
    const availableWidth = Math.max(1, width - 32);
    // Labels keep a minimum screen size. Measure them at the candidate zoom,
    // so framing large or widely spaced graphs also includes their right edges.
    const measure = (scale: number) => {
      sizeLabels(scale);
      return graph.getBBox();
    };
    let k = maxScale;
    let bounds = measure(k);
    if (!bounds.width || !bounds.height) return;
    for (let pass = 0; pass < 8; pass++) {
      if (bounds.width * k <= availableWidth + 1 && bounds.height * k <= availableHeight + 1) break;
      k = Math.min(availableWidth / bounds.width, availableHeight / bounds.height);
      bounds = measure(k);
    }
    paintViewport({
      x: width / 2 - (bounds.x + bounds.width / 2) * k,
      y: top + availableHeight / 2 - (bounds.y + bounds.height / 2) * k,
      k,
    });
  }

  function fitAll() {
    stopFocusPan();
    if (!dragState.current) frameGraph(1.1);
  }

  function beginNodeDrag(event: ReactPointerEvent<SVGGElement>, node: PhysicsNode) {
    if (event.button !== 0 || dragState.current || panState.current) return;
    stopFocusPan();
    event.preventDefault(); event.stopPropagation();
    const origin = localPoint(event.clientX, event.clientY);
    const gesture = { id: node.id, pointerId: event.pointerId, origin, moved: false };
    if (plannerOpen) {
      dragState.current = { ...gesture, mode: 'schedule' };
    } else {
      sim.current?.stop(); releaseTemporary(); persistLayout();
      const world = worldPoint(origin);
      const offset = { x: (node.x || 0) - world.x, y: (node.y || 0) - world.y };
      const snapshots = nodes.current.map((item) => ({ node: item, x: item.x || 0, y: item.y || 0 }));
      dragState.current = { ...gesture, mode: 'layout', offset, snapshots };
    }
    svg.current!.setPointerCapture(event.pointerId);
  }

  function pointerMove(event: ReactPointerEvent<SVGSVGElement>) {
    const cursor = localPoint(event.clientX, event.clientY);
    const active = dragState.current;
    if (active && active.pointerId === event.pointerId) {
      if (!active.moved) {
        if (Math.hypot(cursor.x - active.origin.x, cursor.y - active.origin.y) <= 5) return;
        active.moved = true; setDraggedId(active.id); setMessage('');
        if (active.mode === 'layout') {
          holdDistant([active.id]);
          sim.current?.alpha(.18).alphaTarget(.06).restart();
        }
      }
      if (active.mode === 'schedule') {
        setScheduleDrag({ id: active.id, x: event.clientX, y: event.clientY });
        return;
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
      if (active.mode === 'schedule') {
        setScheduleDrag(null);
        if (!active.moved) {
          setSelected(active.id);
          setAddingTask(false);
          setScheduleMessage('');
        } else {
          const hour = scheduleHourAtPoint(event.clientX, event.clientY);
          if (hour !== null) assignHour(active.id, hour);
        }
        return;
      }
      if (cursor.x < 0 || cursor.x > bounds.width || cursor.y < 0 || cursor.y > bounds.height) {
        restore(active.snapshots); return;
      }
      if (!active.moved) {
        restore(active.snapshots);
        // A click changes the memo without recentering the graph.
        setSelected(active.id); setAddingTask(false); setMessage('');
        return;
      }
      const node = nodes.current.find((item) => item.id === active.id)!;
      const world = worldPoint(cursor);
      node.x = world.x + active.offset.x; node.y = world.y + active.offset.y;
      node.fx = undefined; node.fy = undefined; node.vx = 0; node.vy = 0;
      persistLayout();
      // Let attached nodes settle gently; no node remains permanently fixed.
      sim.current?.alphaTarget(0).alpha(.035).restart(); draw();
    } else if (panState.current?.pointerId === event.pointerId) { panState.current = null; releaseCapture(event.pointerId); }
  }

  function zoomBy(factor: number) {
    if (dragState.current) return;
    stopFocusPan();
    const { width, height } = sizeRef.current, view = viewport.current;
    const point = { x: width / 2, y: height / 2 }, world = worldPoint(point);
    const k = Math.max(.45, Math.min(2, view.k * factor));
    paintViewport({ x: point.x - world.x * k, y: point.y - world.y * k, k });
  }

  function clearHour(id: string) {
    const today = localDay();
    const current = forToday(savedRef.current, dayRef.current, today);
    dayRef.current = today;
    const hours = { ...current.hours };
    delete hours[id];
    persist({ ...current, hours });
    setScheduleMessage('時刻を解除しました。');
  }

  function closePlanner() {
    cancelGesture();
    setPlannerOpen(false);
    timerToggle.current?.focus({ preventScroll: true });
  }

  const schedule = useMemo(() => Object.entries(saved.hours)
    .flatMap(([id, hour]) => {
      const task = findTask(workspace.root, id);
      return task ? [{ task, hour }] : [];
    })
    .sort((a, b) => a.hour - b.hour), [saved.hours, workspace.root]);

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
      <button type="button" className="mvp-panel-toggle mvp-memo-toggle" aria-label={memoToggleLabel} title={memoToggleLabel} aria-expanded={memoVisible} aria-controls="mvp-memo"
        onClick={() => {
          cancelGesture();
          setPlannerOpen(false);
          panes.setMemoOpen(!memoVisible);
          setMemoExpanded(false);
          setDrawerOpen(false);
        }}><PanelRight size={18} aria-hidden="true" /></button>
      {memoVisible && !drawerVisible && <button type="button" className="mvp-panel-toggle" aria-label={expandLabel} title={expandLabel}
        aria-pressed={memoExpanded} aria-controls="mvp-memo" onClick={() => setMemoExpanded(!memoExpanded)}>
        {memoExpanded ? <Minimize2 size={16} aria-hidden="true" /> : <Maximize2 size={16} aria-hidden="true" />}
      </button>}
      <button ref={timerToggle} type="button" className="mvp-timer" aria-label="今日の時間" title="今日の時間"
        aria-expanded={plannerOpen} aria-controls="mvp-today" onClick={() => {
          cancelGesture();
          setScheduleMessage('');
          setDrawerOpen(false);
          setPlannerOpen(!plannerOpen);
        }}><Timer size={18} aria-hidden="true" /></button>
    </header>
    <div ref={panes.layoutRef} className="mvp-layout" data-memo-expanded={memoOnly} data-memo-open={memoVisible || plannerOpen}
      style={{ '--tree-width': `${panes.treeWidth}px`, '--memo-width': `${panes.memoWidth}px` } as React.CSSProperties}>
      {drawerVisible && <button className="mvp-sidebar-backdrop" tabIndex={-1} aria-label="ツリーの外側を閉じる" onClick={() => { setDrawerOpen(false); treeToggle.current?.focus(); }} />}
      <aside id="mvp-sidebar" className="mvp-sidebar" hidden={!treeVisible}>
        <GoalExplorer root={workspace.root} selectedId={selectedTask.id} onSelect={focusNode} onAdd={startAdd} />
      </aside>
      {treeVisible && panes.treeDocked && <PaneDivider {...panes.treeDivider} controls="mvp-sidebar" />}
      <div ref={surface} className={`interaction-surface${draggedId ? ' is-dragging' : ''}`} hidden={memoOnly} inert={drawerVisible}>
        <svg ref={svg} className={`interaction-svg${nodes.current.length > 30 || zoom < 65 ? ' compact-labels' : ''}`} width="100%" height="100%" aria-label="ノードを動かすグラフ"
          onPointerDown={(event) => {
            if (event.button !== 0 || dragState.current || panState.current) return;
            stopFocusPan();
            panState.current = { pointerId: event.pointerId, cursor: localPoint(event.clientX, event.clientY), viewport: { ...viewport.current } };
            svg.current!.setPointerCapture(event.pointerId);
          }} onPointerMove={pointerMove} onPointerUp={pointerUp}
          onPointerCancel={(event) => { if (dragState.current?.pointerId === event.pointerId || panState.current?.pointerId === event.pointerId) cancelGesture(); }}
          onLostPointerCapture={(event) => { if (dragState.current?.pointerId === event.pointerId || panState.current?.pointerId === event.pointerId) cancelGesture(); }}>
          <g ref={layer} className="interaction-viewport" transform={`translate(${viewport.current.x},${viewport.current.y}) scale(${viewport.current.k})`}>
            <g className="interaction-links">{links.current.map((link, index) => {
              const sourceId = String(endId(link.source)), targetId = String(endId(link.target));
              const onPath = pathIds.has(sourceId) && pathIds.has(targetId);
              return <path key={targetId} className={onPath ? 'on-path' : sourceId === selected ? 'from-selection' : undefined}
                d={linkPath(link)} ref={(element) => { if (element) edgeElements.current.set(index, element); }} />;
            })}</g>
            {nodes.current.map((node) => {
              const { color, completed } = graphTasks.get(node.id)!;
              return <g key={node.id} ref={(element) => { if (element) nodeElements.current.set(node.id, element); }} className={`interaction-node${selected === node.id ? ' selected' : ''}${pathIds.has(node.id) ? ' ancestor' : ''}${nearIds.has(node.id) ? ' near' : ' distant'}${draggedId === node.id ? ' dragged' : ''}${completed ? ' completed' : ''}`} data-node-id={node.id} aria-pressed={selected === node.id} role="button" tabIndex={0} aria-label={`${node.title}を動かす`} transform={`translate(${node.x || 0},${node.y || 0})`}
                onPointerDown={(event) => beginNodeDrag(event, node)} onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); focusNode(node.id); } }}>
                <circle className="node-touch-area" r="26" />
                <circle className="node-halo" r="16.5" />
                <NodeMark root={node.depth === 0} color={color} completed={completed} />
                <text className="interaction-node-label" x="24" y="0" dominantBaseline="central">{graphCaption(node.title)}</text>
              </g>;
            })}
          </g>
        </svg>

        <div className="interaction-zoom"><button aria-label="縮小" onClick={() => zoomBy(.85)}><Minus size={15} /></button><span>{zoom}%</span><button aria-label="拡大" onClick={() => zoomBy(1.15)}><Plus size={15} /></button><button aria-label="選択中を表示" title="選択中を表示" onClick={() => focusNode(selectedTask.id)}><Crosshair size={15} /></button><button aria-label="全体を見る" title="全体を見る" onClick={fitAll}><Expand size={15} /></button></div>
        <div className={`interaction-message${message ? ' shown' : ''}`} role="status" aria-live="polite">{message && <Check size={14} />}{message}</div>
      </div>
      {(plannerOpen || memoVisible) && !memoOnly && !panes.stacked && <PaneDivider {...panes.memoDivider}
        controls={plannerOpen ? 'mvp-today' : 'mvp-memo'} label={plannerOpen ? '今日の時間の幅' : undefined} />}
      {plannerOpen && <aside className="interaction-inspector mvp-planner" inert={drawerVisible}>
        <TodayTimeline selectedTask={selectedTask} schedule={schedule} unavailableToday={unavailableToday}
          onAssign={assignHour} onClear={clearHour} onSelect={(id) => { focusNode(id); setScheduleMessage(''); }}
          onSettings={() => { cancelGesture(); setUnavailableOpen(true); }} onClose={closePlanner}
          message={scheduleMessage} draggingGraph={scheduleDrag} />
      </aside>}
      <aside id="mvp-memo" className="interaction-inspector" aria-label="選択中のノード" hidden={!memoVisible} inert={drawerVisible}>
        <div className="mvp-document">
          <header className="mvp-note-heading">
            <TaskTitle key={selectedTask.id} title={selectedTask.title}
              onChange={(title) => saveRoot(updateTask(rootRef.current, selectedTask.id, (task) => ({ ...task, title })))}
              onEnter={() => noteInput.current?.focus()} />
            {selectedTask.id !== workspace.root.id && <button type="button" className="mvp-remove-task" aria-label="削除する" title="削除する"
              onClick={() => setConfirmDelete(true)}><Trash2 size={16} aria-hidden="true" /></button>}
          </header>
          {addingTask && <form className="mvp-edit-form" onSubmit={submitAdd}>
            <label htmlFor="mvp-add-title">この作業を、どんな一歩に分けますか？</label>
            <input ref={addInput} id="mvp-add-title" aria-label="新しい作業名" value={newTaskName}
              onChange={(event) => setNewTaskName(event.target.value)}
              onKeyDown={(event) => { if (event.key === 'Enter' && (event.nativeEvent.isComposing || event.keyCode === 229)) event.preventDefault(); }}
              maxLength={160} placeholder="例：必要な資料を3つ開く" autoComplete="off" />
            <div>
              <button type="button" onClick={() => setAddingTask(false)}>キャンセル</button>
              <button type="submit" disabled={!newTaskName.trim()}>追加する</button>
            </div>
          </form>}
          <TaskNotes task={selectedTask} noteInput={noteInput}
            onNoteChange={(note) => saveRoot(updateTask(rootRef.current, selectedTask.id, (task) => ({ ...task, note })))}
            onToggleChild={(id) => saveRoot(toggleTask(rootRef.current, id))}
            onSelectChild={focusNode} onAddChild={addSelectedChild} />
        </div>
      </aside>
      {storageError && <div className="interaction-storage-error" role="alert">このブラウザに保存できません。閉じる前に保存設定と空き容量を確認してください。</div>}
    </div>
    {scheduleDrag && <div className="mvp-schedule-ghost" aria-hidden="true"
      style={{ left: scheduleDrag.x, top: scheduleDrag.y }}>
      {findTask(workspace.root, scheduleDrag.id)?.title}
    </div>}
    <UnavailableTimeSettings open={unavailableOpen} rules={unavailableRules} onChange={saveUnavailableRules} onClose={() => setUnavailableOpen(false)} />
    <dialog ref={deleteDialog} className="mvp-delete-dialog" aria-labelledby="delete-heading" onCancel={() => setConfirmDelete(false)}><h2 id="delete-heading">この作業を削除しますか？</h2><p>「{selectedTask.title}」{selectedTask.children.length > 0 ? 'と、その下のすべての作業' : ''}を削除します。位置と時刻も削除されます。</p><div><button onClick={() => setConfirmDelete(false)}>キャンセル</button><button className="confirm-remove" onClick={removeSelected}>削除する</button></div></dialog>
  </div>;
}
