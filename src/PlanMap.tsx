import { useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import { Gauge, Focus, GitBranch, GripVertical, Minus, Plus, Flag } from 'lucide-react';
import { createFocusLayout } from './focus-layout';
import { getTaskPath, type Task } from './model';
import { effortLabel, type OrderedPlan } from './ordered-plan';

const colors = ['#53889b', '#698473', '#9b805a', '#83709f', '#b57575', '#597faa'];
export function taskColor(root: Task, id: string) {
  const branch = getTaskPath(root, id)[1];
  return branch ? colors[root.children.findIndex(child => child.id === branch.id) % colors.length]! : '#415d70';
}
function mapLayout(root: Task, selected: string) {
  const { nodes: visibleNodes, edges } = createFocusLayout(root, selected);
  if (root.children.length <= 7) {
    const center = { x: 380, y: 222 };
    const visible = new Set(visibleNodes.map(n => n.task.id));
    const nodes = [{ task: root, ...center }];
    function branch(task: Task, x: number, y: number, angle: number) {
      nodes.push({ task, x, y });
      const children = task.children.filter(child => visible.has(child.id));
      children.forEach((child, i) => {
        const across = (i - (children.length - 1) / 2) * 188;
        branch(child, x + 238 * Math.cos(angle) - across * Math.sin(angle),
          y + 176 * Math.sin(angle) + across * Math.cos(angle), angle);
      });
    }
    root.children.forEach((task, i) => {
      const a = (-142 + 360 * i / root.children.length) * Math.PI / 180;
      branch(task, center.x + 260 * Math.cos(a), center.y + 163 * Math.sin(a), a);
    });
    return { nodes, edges };
  }
  return { nodes: visibleNodes.map(n => ({ ...n, x: n.x * .73, y: n.y * .55 })), edges };
}

type Props = { plan: Pick<OrderedPlan, 'root' | 'efforts'>; selected: string; focus: number; onSelect: (id: string) => void;
  onGrab: (event: PointerEvent<HTMLElement>, id: string) => void };
export default function PlanMap({ plan, selected, focus, onSelect, onGrab }: Props) {
  const viewport = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 760, height: 520 });
  const [zoom, setZoom] = useState(1);
  useLayoutEffect(() => {
    const el = viewport.current!;
    const obs = new ResizeObserver(() => setSize({ width: el.clientWidth, height: el.clientHeight }));
    obs.observe(el);
    return () => obs.disconnect();
  }, []);
  const { nodes, edges } = useMemo(() => mapLayout(plan.root, selected), [plan.root, selected]);
  const minX = Math.min(...nodes.map(n => n.x)) - 102, minY = Math.min(...nodes.map(n => n.y)) - 50;
  const width = Math.max(...nodes.map(n => n.x)) - minX + 102, height = Math.max(...nodes.map(n => n.y)) - minY + 50;
  const scale = Math.min(1.1, Math.max(.78, Math.min((size.width - 40) / width, (size.height - 34) / height))) * zoom;
  const points = new Map(nodes.map(n => [n.task.id, { x: n.x - minX, y: n.y - minY }]));
  const previousFocus = useRef(0);
  useLayoutEffect(() => {
    const el = viewport.current;
    const p = points.get(selected);
    if (!el || !p || !focus || previousFocus.current === focus) return;
    previousFocus.current = focus;
    el.scrollTo({ left: p.x * scale - el.clientWidth / 2, top: p.y * scale - el.clientHeight / 2,
      behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
  }, [focus, selected, scale, points]);
  return <div className="plan-map">
    <div className="map-scroll" ref={viewport} aria-label="目標マップ">
      <div className="map-area" style={{ width: Math.max(size.width, width * scale), height: Math.max(size.height, height * scale) }}>
        <div className="map-world" style={{ width, height, transform: 'translate(-50%, -50%) scale(' + scale + ')' }}>
          <svg width={width} height={height} aria-hidden="true">{edges.map(e => {
            const a = points.get(e.source)!, b = points.get(e.target)!;
            return <line key={e.target} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={e.target === selected ? '#7698ae' : '#c1cbd1'} strokeWidth={e.target === selected ? 1.8 : 1.25} />;
          })}</svg>
          {nodes.map(({ task }) => {
            const p = points.get(task.id)!, root = task.id === plan.root.id;
            return <button key={task.id} type="button" className={'map-node' + (root ? ' goal-node' : '')}
              style={{ left: p.x, top: p.y, '--branch': taskColor(plan.root, task.id) } as CSSProperties}
              data-map-id={task.id} aria-label={task.title} aria-pressed={selected === task.id} onClick={() => onSelect(task.id)}
              onPointerDown={event => onGrab(event, task.id)}>
              <span className="map-node-name">{root ? <Flag size={15} /> : <i className="branch-dot" />}{task.title}</span>
              <span className="map-node-meta">{root ? <><GitBranch size={12} />目標</> : <><Gauge size={12} />負担・{effortLabel(plan.efforts[task.id] ?? 'medium')}</>}</span>
              <GripVertical size={13} className="map-grip" />
            </button>;
          })}
        </div>
      </div>
    </div>
    <div className="map-tools"><button aria-label="縮小" disabled={zoom <= .7} onClick={() => setZoom(z => Math.max(.7, z - .15))}><Minus size={15}/></button>
      <button aria-label="マップの倍率を戻す" title="倍率を戻す" onClick={() => setZoom(1)}>{Math.round(scale * 100)}%</button>
      <button aria-label="拡大" disabled={zoom >= 1.9} onClick={() => setZoom(z => Math.min(1.9, z + .15))}><Plus size={15}/></button>
      <button aria-label="マップ全体を表示" title="全体を表示" onClick={() => setZoom(Math.min(1,(size.width - 18) / (width * (scale / zoom)),(size.height - 18) / (height * (scale / zoom))))}><Focus size={15}/></button></div>
  </div>;
}
