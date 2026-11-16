import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { forceCollide, forceLink, forceManyBody, forceSimulation, type Simulation } from 'd3-force';
import { ArrowLeft, Check, Clock3, LocateFixed, Minus, Plus, Unlock } from 'lucide-react';
import { readWorkspace, STORAGE_KEY } from './model';
import { makePhysicsGraph, originGravity, type PhysicsLink, type PhysicsNode } from './physics';
import { clockGeometry, formatHour, hourAtPoint, INTERACTION_STORAGE_KEY, readInteraction, shouldShowClock, type Point, type SavedInteraction } from './clock-interaction';
import './interaction.css';

type Snapshot = { node: PhysicsNode; x: number; y: number; fx?: number; fy?: number };
type NodeDrag = {
  id: string; pointerId: number; origin: Point; offset: Point; snapshots: Snapshot[];
  moved: boolean; visible: boolean; inside: boolean; cursor: Point;
};
type Viewport = { x: number; y: number; k: number };
type DragDisplay = { id: string; visible: boolean; inside: boolean; cursor: Point; hour: number | null };

function initialState() {
  let workspaceRaw: string | null = null, interactionRaw: string | null = null;
  try { workspaceRaw = localStorage.getItem(STORAGE_KEY); interactionRaw = localStorage.getItem(INTERACTION_STORAGE_KEY); } catch { /* Save errors are reported below. */ }
  const root = readWorkspace(workspaceRaw).root;
  return { graph: makePhysicsGraph(root, 'wbs', 'local'), saved: readInteraction(interactionRaw) };
}

function endId(value: PhysicsLink['source']) { return typeof value === 'object' ? value.id : value; }
function coordinate(value: PhysicsLink['source'], axis: 'x' | 'y') { return typeof value === 'object' ? value[axis] || 0 : 0; }

export default function InteractionPrototype() {
  const [initial] = useState(initialState);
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
  const selectedNode = nodes.current.find((node) => node.id === selected)!;
  const clock = clockGeometry(size.width, size.height);

  function draw() {
    for (const node of nodes.current) nodeElements.current.get(node.id)?.setAttribute('transform', `translate(${node.x || 0},${node.y || 0})`);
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
    try { localStorage.setItem(INTERACTION_STORAGE_KEY, JSON.stringify(next)); setStorageError(false); }
    catch { setStorageError(true); }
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
    document.title = 'Plana — 動かして、時刻に置く';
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
    return () => { observer.disconnect(); simulation.stop(); sim.current = null; window.removeEventListener('keydown', keydown); window.removeEventListener('blur', blur); element.removeEventListener('wheel', wheel); };
  }, []);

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
    setSelected(node.id); setMessage('');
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
        persist({ ...savedRef.current, hours: { ...savedRef.current.hours, [active.id]: hour } });
        setMessage(`「${nodes.current.find((node) => node.id === active.id)!.title}」に ${formatHour(hour)} を割り当てました。`);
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

  return <div className="interaction-app">
    <header className="interaction-header"><a href="/" className="interaction-back" aria-label="ほかの試作へ戻る"><ArrowLeft size={16} /><span>plana.</span></a><div className="interaction-title"><span>INTERACTION STUDY</span><h1>動かして、時刻に置く。</h1></div><span className="interaction-local">このブラウザに保存</span></header>
    <div ref={surface} className={`interaction-surface${dragDisplay ? ' is-dragging' : ''}`}>
      <div className="interaction-instructions"><span className="study-number">01 — 02</span><p>ノードを動かす。<br />下へ運んで、時計に落とす。</p><span>置いた場所はそのままに、<br />まわりのノードがなじみます。</span></div>
      <svg ref={svg} className="interaction-svg" width="100%" height="100%" aria-label="ノードを動かすグラフ"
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
          <g className="interaction-links">{links.current.map((link, index) => <line key={index} ref={(element) => { if (element) edgeElements.current.set(index, element); }} x1={coordinate(link.source, 'x')} y1={coordinate(link.source, 'y')} x2={coordinate(link.target, 'x')} y2={coordinate(link.target, 'y')} />)}</g>
          {nodes.current.map((node) => <g key={node.id} ref={(element) => { if (element) nodeElements.current.set(node.id, element); }} className={`interaction-node${selected === node.id ? ' selected' : ''}${saved.positions[node.id] ? ' pinned' : ''}${dragDisplay?.id === node.id ? ' dragged' : ''}${dragDisplay?.id === node.id && dragDisplay.inside ? ' at-clock' : ''}`} data-node-id={node.id} data-pinned={!!saved.positions[node.id]} role="button" tabIndex={0} aria-label={`${node.title}を動かす`} transform={`translate(${node.x || 0},${node.y || 0})`}
            onPointerDown={(event) => beginNodeDrag(event, node)} onFocus={() => setSelected(node.id)} onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); setSelected(node.id); } }}>
            <title>{node.title}</title><circle className="node-touch-area" r="24" /><circle className="node-halo" r="21" /><circle className="node-dot" r={node.depth === 0 ? 11 : 9} />
            <text className="interaction-node-label" x="27" y={saved.hours[node.id] === undefined ? 4 : -4}>{node.title}</text>
            {saved.hours[node.id] !== undefined && <text className="interaction-node-hour" x="27" y="17">{formatHour(saved.hours[node.id]!)}</text>}
            {saved.positions[node.id] && <circle className="pin-mark" cx="-13" cy="-13" r="3.5" />}
          </g>)}
        </g>
      </svg>

      <div className={`clock-approach${dragDisplay && !dragDisplay.visible ? ' active' : ''}`} aria-hidden="true"><Clock3 size={18} /><span>このあたりまで運ぶと、時計が現れます</span></div>
      {dragDisplay?.visible && <div className={`drop-clock${dragDisplay.inside ? ' over' : ''}`} role="group" aria-label="時刻を割り当てる時計" style={{ width: clock.radius * 2, height: clock.radius * 2, left: clock.cx - clock.radius, top: clock.cy - clock.radius }}>
        <svg viewBox="0 0 288 288" aria-hidden="true"><circle className="clock-face" cx="144" cy="144" r="140" /><circle className="clock-inner" cx="144" cy="144" r="103" />
          {Array.from({ length: 24 }, (_, hour) => {
            const a = hour / 24 * Math.PI * 2 - Math.PI / 2, active = dragDisplay.hour === hour;
            return <g key={hour} className={`${hour % 6 === 0 ? 'major ' : ''}${active ? 'active' : ''}`}><line x1={144 + Math.cos(a) * 125} y1={144 + Math.sin(a) * 125} x2={144 + Math.cos(a) * (hour % 6 === 0 ? 132 : 130)} y2={144 + Math.sin(a) * (hour % 6 === 0 ? 132 : 130)} /><text x={144 + Math.cos(a) * 112} y={144 + Math.sin(a) * 112 + 3.5}>{String(hour).padStart(2, '0')}</text></g>;
          })}
          {dragDisplay.hour !== null && <><line className="clock-hand" x1={144 + Math.cos(angle) * 71} y1={144 + Math.sin(angle) * 71} x2={144 + Math.cos(angle) * 98} y2={144 + Math.sin(angle) * 98} /><circle className="clock-knob" cx={144 + Math.cos(angle) * 95} cy={144 + Math.sin(angle) * 95} r="4" /></>}
        </svg><div className="clock-readout"><span>{dragDisplay.hour !== null ? formatHour(dragDisplay.hour) : '— : —'}</span><small>{dragDisplay.hour !== null ? 'ここで離して割り当て' : '外周で時刻を選ぶ'}</small></div>
      </div>}
    {dragDisplay?.visible && clockNode && <div className={`drag-chip${dragDisplay.inside ? ' targeting' : ''}`} style={{ left: dragDisplay.inside ? clock.cx : Math.max(12, Math.min(dragDisplay.cursor.x + 17, size.width - 272)), top: dragDisplay.inside ? clock.cy - clock.radius - 47 : Math.max(12, dragDisplay.cursor.y - 38) }}><span className="chip-dot" /><span className="chip-title">{clockNode.title}</span>{dragDisplay.hour !== null && <b>{formatHour(dragDisplay.hour)}</b>}</div>}

      <div className="interaction-zoom"><button aria-label="縮小" onClick={() => zoomBy(.85)}><Minus size={15} /></button><span>{zoom}%</span><button aria-label="拡大" onClick={() => zoomBy(1.15)}><Plus size={15} /></button><button aria-label="中央に戻す" onClick={() => { if (!dragState.current) paintViewport({ x: size.width / 2, y: size.height * .4, k: 1 }); }}><LocateFixed size={15} /></button></div>
      <aside className="interaction-inspector" aria-label="選択中のノード"><span className="inspector-caption">SELECTED</span><strong>{selectedNode.title}</strong><div className="inspector-state"><span>{assigned === undefined ? '時刻は未設定' : <><Clock3 size={12} />{formatHour(assigned)}</>}</span>{saved.positions[selected] && <button onClick={unpin}><Unlock size={11} />固定を解除</button>}{assigned !== undefined && <button onClick={() => { const hours = { ...savedRef.current.hours }; delete hours[selected]; persist({ ...savedRef.current, hours }); setMessage('時刻を解除しました。'); }}>時刻を解除</button>}</div><details><summary>キーボードで時刻を付ける</summary><form onSubmit={(event) => { event.preventDefault(); persist({ ...savedRef.current, hours: { ...savedRef.current.hours, [selected]: Number(manualHour) } }); setMessage(`${formatHour(Number(manualHour))} を割り当てました。`); }}><select aria-label="割り当てる時刻" value={manualHour} onChange={(event) => setManualHour(event.target.value)}>{Array.from({ length: 24 }, (_, hour) => <option key={hour} value={hour}>{formatHour(hour)}</option>)}</select><button type="submit">割り当てる</button></form></details></aside>
      <div className={`interaction-message${message ? ' shown' : ''}`} role="status" aria-live="polite">{message && <Check size={14} />}{message}</div>
      <div className="interaction-footer-hint">{dragDisplay?.visible ? 'Escで取り消し' : dragDisplay ? 'グラフで離すと位置を固定 · Escで取り消し' : '余白をドラッグして移動 · ホイールで拡大・縮小'}</div>
      {storageError && <div className="interaction-storage-error" role="alert">このブラウザに保存できません。閉じる前に保存設定と空き容量を確認してください。</div>}
    </div>
  </div>;
}
