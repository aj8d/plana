import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { forceLink, forceManyBody, forceSimulation, type Simulation } from 'd3-force';
import { select } from 'd3-selection';
import { zoom, zoomIdentity } from 'd3-zoom';
import { drag } from 'd3-drag';
import ForceGraph2D, { type ForceGraphMethods } from 'react-force-graph-2d';
import { Pause, Play, RotateCcw } from 'lucide-react';
import { findTask, type Task } from './model';
import { DEFAULT_PHYSICS, makePhysicsGraph, originGravity, type PhysicsGraph, type PhysicsLink, type PhysicsNode, type PhysicsSettings } from './physics';
import './force-lab.css';

type StageProps = {
  graph: PhysicsGraph;
  selectedId: string;
  settings: PhysicsSettings;
  paused: boolean;
  restart: number;
  onSelect: (id: string) => void;
  onHover: (id: string | null) => void;
};

function useStageSize() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(500);
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(Math.max(200, Math.floor(entry!.contentRect.width))));
    observer.observe(ref.current!);
    return () => observer.disconnect();
  }, []);
  return { ref, width, height: 430 };
}

function endpoint(node: string | number | PhysicsNode | undefined, axis: 'x' | 'y') {
  return typeof node === 'object' ? node[axis] || 0 : 0;
}

function SvgStage(props: StageProps) {
  const { ref, width, height } = useStageSize();
  const svgRef = useRef<SVGSVGElement>(null);
  const simulation = useRef<Simulation<PhysicsNode, PhysicsLink> | null>(null);
  const latest = useRef(props);
  latest.current = props;
  const [hovered, setHovered] = useState<string | null>(null);

  useEffect(() => {
    const graph = structuredClone(props.graph);
    const svg = select(svgRef.current!);
    svg.selectAll('*').remove();
    const viewport = svg.append('g');
    const lines = viewport.append('g').selectAll('line').data(graph.links).join('line').attr('stroke', '#becdb3').attr('stroke-width', 1.2);
    const groups = viewport.append('g').selectAll<SVGGElement, PhysicsNode>('g').data(graph.nodes).join('g')
      .attr('class', 'physics-node').attr('data-id', (node) => node.id).attr('role', 'button').attr('tabindex', 0)
      .attr('aria-label', (node) => `${node.title}に注目（D3）`);
    groups.append('circle').attr('r', 7);
    groups.append('text').attr('x', 12).attr('y', 4).attr('font-size', 11).text((node) => node.title);
    function onHover(id: string | null) { setHovered(id); latest.current.onHover(id); }
    groups.on('mouseenter', (_, node) => onHover(node.id)).on('mouseleave', () => onHover(null))
      .on('focus', (_, node) => onHover(node.id)).on('blur', () => onHover(null))
      .on('click', (event, node) => { if (!event.defaultPrevented) latest.current.onSelect(node.id); })
      .on('keydown', (event: KeyboardEvent, node) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); latest.current.onSelect(node.id); } });

    let ticks = 0;
    const render = () => {
      groups.attr('transform', (node) => `translate(${node.x},${node.y})`);
      lines.attr('x1', (link) => endpoint(link.source, 'x')).attr('y1', (link) => endpoint(link.source, 'y')).attr('x2', (link) => endpoint(link.target, 'x')).attr('y2', (link) => endpoint(link.target, 'y'));
      svg.attr('data-ticks', ++ticks);
    };
    const sim = forceSimulation<PhysicsNode>(graph.nodes).force('link', forceLink<PhysicsNode, PhysicsLink>(graph.links).id((node) => node.id).strength(.12))
      .force('charge', forceManyBody<PhysicsNode>()).force('gravity', originGravity(latest.current.settings.gravity)).alphaDecay(.0228).on('tick', render);
    simulation.current = sim;
    sim.force<ReturnType<typeof forceManyBody<PhysicsNode>>>('charge')!.strength(-latest.current.settings.repulsion);
    sim.force<ReturnType<typeof forceLink<PhysicsNode, PhysicsLink>>>('link')!.distance(latest.current.settings.distance);
    sim.velocityDecay(latest.current.settings.damping);
    if (latest.current.paused) sim.stop();
    groups.call(drag<SVGGElement, PhysicsNode>()
      .on('start', (event, node) => { if (!latest.current.paused && !event.active) sim.alphaTarget(.15).restart(); node.fx = node.x; node.fy = node.y; })
      .on('drag', (event, node) => { node.fx = node.x = event.x; node.fy = node.y = event.y; render(); })
      .on('end', (event, node) => { if (!event.active) sim.alphaTarget(0); node.fx = undefined; node.fy = undefined; if (!latest.current.paused) sim.alpha(.6).restart(); }));
    const zoomer = zoom<SVGSVGElement, unknown>().scaleExtent([.25, 3]).on('zoom', (event) => viewport.attr('transform', event.transform));
    svg.call(zoomer).call(zoomer.transform, zoomIdentity.translate(width / 2, height / 2).scale(.9));
    render();
    return () => { sim.stop(); simulation.current = null; svg.on('.zoom', null); };
  }, [props.graph, width, height]);

  useEffect(() => {
    const sim = simulation.current;
    if (!sim) return;
    sim.force<ReturnType<typeof forceManyBody<PhysicsNode>>>('charge')!.strength(-props.settings.repulsion);
    sim.force<ReturnType<typeof forceLink<PhysicsNode, PhysicsLink>>>('link')!.distance(props.settings.distance);
    sim.force('gravity', originGravity(props.settings.gravity)).velocityDecay(props.settings.damping).alpha(.85);
    if (props.paused) sim.stop(); else sim.restart();
  }, [props.settings, props.paused, props.restart]);

  useEffect(() => {
    const groups = select(svgRef.current).selectAll<SVGGElement, PhysicsNode>('.physics-node');
    groups.select('circle').attr('fill', (node) => node.id === props.selectedId ? '#50723f' : ['#a4b891', '#91aab0', '#b6a58d'][node.depth % 3]!)
      .attr('r', (node) => node.id === hovered || node.id === props.selectedId ? 9 : 6);
    groups.select('text').attr('fill', '#43583a').attr('opacity', (node) => node.id === hovered || node.id === props.selectedId ? 1 : .55);
  }, [hovered, props.selectedId, props.graph, width]);

  return <div ref={ref} className="physics-stage" aria-label="D3の比較画面"><svg ref={svgRef} width={width} height={height} aria-label="D3の動くグラフ" /></div>;
}

function CanvasStage(props: StageProps) {
  const { ref, width, height } = useStageSize();
  const graphRef = useRef<ForceGraphMethods<PhysicsNode, PhysicsLink> | undefined>(undefined);
  const graph = useMemo(() => structuredClone(props.graph), [props.graph]);
  const latest = useRef(props);
  latest.current = props;
  const ticks = useRef(0);
  const [hovered, setHovered] = useState<string | null>(null);

  useEffect(() => {
    const fg = graphRef.current;
    if (!fg) return;
    fg.d3Force('charge')?.strength(-props.settings.repulsion);
    fg.d3Force('link')?.distance(props.settings.distance).strength(.12);
    fg.d3Force('center', null);
    fg.d3Force('gravity', originGravity(props.settings.gravity));
    fg.d3ReheatSimulation();
    if (props.paused) fg.pauseAnimation(); else fg.resumeAnimation();
  }, [props.settings, props.paused, props.restart, graph]);
  useEffect(() => {
    graphRef.current?.centerAt(0, 0, 0);
    graphRef.current?.zoom(.9, 0);
  }, [graph, width]);
  useEffect(() => () => { graphRef.current?.pauseAnimation(); }, []);

  return <div ref={ref} className="physics-stage" aria-label="React Force Graphの比較画面">
    <ForceGraph2D<PhysicsNode, PhysicsLink> ref={graphRef} width={width} height={height} graphData={graph} backgroundColor="#f5f7f0" nodeLabel={() => ''}
      d3VelocityDecay={props.settings.damping} d3AlphaMin={.001} d3AlphaDecay={.0228} cooldownTicks={300} cooldownTime={15000}
      linkColor={() => '#becdb3'} linkWidth={1.2} nodeRelSize={6} minZoom={.25} maxZoom={3}
      onNodeClick={(node) => props.onSelect(node.id)}
      onNodeHover={(node) => { setHovered(node?.id || null); props.onHover(node?.id || null); }}
      onNodeDragEnd={(node) => { node.fx = undefined; node.fy = undefined; if (ref.current) ref.current.dataset.lastDragged = node.id; }}
      onEngineTick={() => { if (ref.current) ref.current.dataset.ticks = String(++ticks.current); }}
      nodeCanvasObject={(node, context) => {
        const active = node.id === latest.current.selectedId || node.id === hovered;
        context.beginPath(); context.arc(node.x || 0, node.y || 0, active ? 9 : 6, 0, Math.PI * 2);
        context.fillStyle = node.id === latest.current.selectedId ? '#50723f' : ['#a4b891', '#91aab0', '#b6a58d'][node.depth % 3]!;
        context.fill(); context.font = '11px system-ui'; context.textBaseline = 'middle';
        context.fillStyle = active ? '#43583a' : '#83917a'; context.fillText(node.title, (node.x || 0) + 12, node.y || 0);
      }}
      nodePointerAreaPaint={(node, color, context) => { context.fillStyle = color; context.beginPath(); context.arc(node.x || 0, node.y || 0, 12, 0, Math.PI * 2); context.fill(); }}
    />
  </div>;
}

export default function ForceLab({ root, selectedId, onSelect }: { root: Task; selectedId: string; onSelect: (id: string) => void }) {
  const [settings, setSettings] = useState(DEFAULT_PHYSICS);
  const [paused, setPaused] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [restart, setRestart] = useState(0);
  const [scope, setScope] = useState<'local' | 'all'>('local');
  const [hoverA, setHoverA] = useState<string | null>(null);
  const [hoverB, setHoverB] = useState<string | null>(null);
  const input = makePhysicsGraph(root, selectedId, scope);
  const key = JSON.stringify(input);
  const graph = useMemo(() => input, [key]);
  const chooseA = useCallback((id: string | null) => setHoverA(id), []);
  const chooseB = useCallback((id: string | null) => setHoverB(id), []);
  const common = { graph, selectedId, settings, paused, restart, onSelect };
  const sliders = [
    ['repulsion', '点同士の反発', 20, 500, 10], ['distance', '線の長さ', 30, 180, 5],
    ['gravity', '中心へ引く力', 0, .1, .005], ['damping', '減衰（高いほど止まりやすい）', .1, .8, .05],
  ] as const;

  function preview(id: string | null) {
    const task = id ? findTask(root, id) : undefined;
    return <div className="physics-preview" aria-live="polite">{task ? <><strong>{task.title}</strong><span>{task.children.length ? task.children.slice(0, 2).map((child) => child.title).join(' ／ ') : task.note || 'まだ子作業はありません。'}</span></> : <span>点をドラッグすると周りも動きます。ホバーで内容を確認できます。</span>}</div>;
  }

  return <section className="force-lab" aria-label="フォースレイアウトの比較">
    <div className="lab-intro"><h2>動かして、手触りを比べる</h2><p>同じ作業・初期位置・設定値で比較します。React Force GraphもD3系の計算を使うため、主に描画方式と操作の組み立て方の比較です。</p></div>
    <div className="lab-actions"><label>表示範囲<select aria-label="動き比較の表示範囲" value={scope} onChange={(event) => setScope(event.target.value as 'local' | 'all')}><option value="local">注目の近く</option><option value="all">全体</option></select></label><span>{graph.nodes.length}つの作業</span><div className="lab-playback"><button className="button button-soft" onClick={() => setPaused((value) => !value)}>{paused ? <Play size={14} /> : <Pause size={14} />}{paused ? '再開' : '一時停止'}</button><button className="button button-soft" onClick={() => { setPaused(false); setRestart((value) => value + 1); }}><RotateCcw size={14} />もう一度動かす</button></div></div>
    <div className="lab-settings">{sliders.map(([name, label, min, max, step]) => <label key={name}>{label}<span>{Number(settings[name].toFixed(3))}</span><input type="range" aria-label={label} min={min} max={max} step={step} value={settings[name]} onChange={(event) => setSettings((previous) => ({ ...previous, [name]: Number(event.target.value) }))} /></label>)}</div>
    <div className="physics-grid"><article><header><h3>D3 + SVG</h3><span>計算と操作を個別に組む</span></header><SvgStage {...common} onHover={chooseA} />{preview(hoverA)}</article><article><header><h3>React Force Graph</h3><span>Canvas・ドラッグ・ズームをまとめて利用</span></header><CanvasStage {...common} onHover={chooseB} />{preview(hoverB)}</article></div>
    <label className="lab-select">キーボードで注目先を選ぶ<select aria-label="動き比較の注目先" value={selectedId} onChange={(event) => onSelect(event.target.value)}>{graph.nodes.map((node) => <option key={node.id} value={node.id}>{node.title}</option>)}</select></label>
    <p className="lab-footnote">ドラッグで点を動かし、余白のドラッグで移動、ホイールで拡大・縮小できます。一定時間で動きは収まります。点の位置は保存せず、作業の親子関係も変更しません。同じ設定値でも完全に同じ軌跡になるとは限りません。</p>
    <details className="layout-alternatives"><summary>フォース配置以外には、どんな見せ方がある？</summary><table><thead><tr><th>手法</th><th>見え方と用途</th><th>Planaで見るなら</th></tr></thead><tbody><tr><td>階層型（レイヤー）</td><td>向き・順序を段で示す。作業手順や依存関係。</td><td>親子・順序を読み取りやすい。</td></tr><tr><td>放射状（ラジアル）</td><td>注目先を中心に、近さや階層を同心円で表す。</td><td>目標からの広がり、近所の探索。</td></tr><tr><td>円環型</td><td>点を円周に並べ、間を線で結ぶ。</td><td>並びは安定するが、関係が増えると線が交差。</td></tr><tr><td>隣接行列</td><td>縦横に対象を並べ、関係を交点で示す。</td><td>複雑な依存の確認に向くが、思考の地図の印象は弱い。</td></tr><tr><td>入れ子・ツリーマップ</td><td>領域の囲みで階層を示す。</td><td>ボードの整理感に近い。別の枝への関連は別途表現が必要。</td></tr></tbody></table><p>辺の束ね（エッジバンドリング）は線の混雑を減らす補助表現で、配置法そのものとは別です。これらの手法は今回の2画面には実装していません。</p></details>
    <p className="lab-sources"><a href="https://github.com/d3/d3-force" target="_blank" rel="noopener">D3公式資料 ↗</a><a href="https://github.com/vasturiano/react-force-graph" target="_blank" rel="noopener">React Force Graph公式資料 ↗</a></p>
  </section>;
}
