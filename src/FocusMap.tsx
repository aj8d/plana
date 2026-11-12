import { useCallback, useEffect, useMemo } from 'react';
import { Background, Controls, Handle, Panel, Position, ReactFlow, ReactFlowProvider, useReactFlow, useStore, type Node, type NodeProps } from '@xyflow/react';
import { Bookmark, Check, CornerDownRight, LocateFixed, Plus } from 'lucide-react';
import { createFocusLayout } from './focus-layout';
import type { Task } from './model';
import '@xyflow/react/dist/style.css';

type Props = {
  root: Task;
  selectedId: string;
  nextId: string | null;
  onSelect: (id: string) => void;
  onAdd: (id: string) => void;
  onToggle: (task: Task) => void;
};

type TaskNode = Node<{
  task: Task;
  focused: boolean;
  inPath: boolean;
  directChild: boolean;
  next: boolean;
  hiddenCount: number;
  onSelect: Props['onSelect'];
  onAdd: Props['onAdd'];
  onToggle: Props['onToggle'];
}, 'task'>;

function MapTask({ data }: NodeProps<TaskNode>) {
  const { task } = data;
  return <div className={`map-task${data.focused ? ' focused' : data.directChild ? ' branch-detail' : ' surrounding'}${task.completed ? ' done' : ''}`}>
    <Handle type="target" position={Position.Left} isConnectable={false} />
    <div className="map-task-label"><span>{data.focused ? '注目している作業' : data.directChild ? 'いま考えている枝' : data.inPath ? '目標へのつながり' : '周辺の作業'}</span>{data.next && !task.completed && <Bookmark size={12} />}</div>
    <div className="map-task-title-row"><button className={`board-check nodrag nopan${task.completed ? ' checked' : ''}`} role="checkbox" aria-checked={task.completed} aria-label={`${task.title}を${task.completed ? '未完了に戻す' : '完了にする'}`} onClick={() => data.onToggle(task)}>{task.completed && <Check size={12} />}</button><button className="map-task-title nodrag nopan" aria-label={`${task.title}に注目`} aria-pressed={data.focused} title={task.title} onClick={() => data.onSelect(task.id)}>{task.title}</button></div>
    {task.children.length > 0 && <ul className="map-preview" aria-label={`${task.title}の子作業のプレビュー`}>{task.children.slice(0, 2).map((child) => <li key={child.id}><button className="nodrag nopan" aria-label={`${child.title}の続きを見る`} title={child.title} onClick={() => data.onSelect(child.id)}><CornerDownRight size={11} aria-hidden="true" /><span>{child.title}</span></button></li>)}</ul>}
    <div className="map-task-footer"><span>{data.hiddenCount ? `続き ${data.hiddenCount}件 · 選んで表示` : task.children.length ? `下に ${task.children.length}つの作業` : 'ここから分けられます'}</span><button className="icon-button nodrag nopan" aria-label={`${task.title}の下に追加`} onClick={() => data.onAdd(task.id)}><Plus size={14} /></button></div>
    <Handle type="source" position={Position.Right} isConnectable={false} />
  </div>;
}

const nodeTypes = { task: MapTask };

function FocusCamera({ id, x, y }: { id: string; x: number; y: number }) {
  const width = useStore((state) => state.width);
  const height = useStore((state) => state.height);
  const { setViewport } = useReactFlow();
  const returnToFocus = useCallback(() => {
    if (width && height) void setViewport({ x: (width >= 700 ? width * .45 : width / 2) - x, y: height / 2 - y, zoom: 1 }, { duration: 0 });
  }, [width, height, x, y, setViewport]);
  useEffect(() => returnToFocus(), [id, returnToFocus]);
  return <>
    <Panel position="top-left" className="map-pan-hint">ドラッグして周辺を見る</Panel>
    <Panel position="top-right"><button className="map-return" onClick={returnToFocus}><LocateFixed size={14} />注目に戻る</button></Panel>
  </>;
}

function MapContent(props: Props) {
  const layout = useMemo(() => createFocusLayout(props.root, props.selectedId), [props.root, props.selectedId]);
  const nodes: TaskNode[] = layout.nodes.map(({ task, x, y, inPath, directChild, hiddenCount }) => ({
    id: task.id,
    type: 'task',
    position: { x: x - (task.id === props.selectedId ? 270 : directChild ? 248 : 196) / 2, y: y - (task.id === props.selectedId ? 174 : directChild ? 164 : 136) / 2 },
    data: { task, focused: task.id === props.selectedId, inPath, directChild, hiddenCount, next: task.id === props.nextId, onSelect: props.onSelect, onAdd: props.onAdd, onToggle: props.onToggle },
  }));
  const edges = layout.edges.map((edge) => ({
    id: JSON.stringify([edge.source, edge.target]),
    source: edge.source,
    target: edge.target,
    type: 'smoothstep',
    style: { stroke: edge.inPath ? '#91a77e' : '#cbd3c2', strokeWidth: edge.inPath ? 2 : 1.3 },
  }));
  const focused = layout.nodes.find((node) => node.task.id === props.selectedId) || layout.nodes.at(-1)!;

  return <ReactFlow<TaskNode> nodes={nodes} edges={edges} nodeTypes={nodeTypes} onNodeClick={(event, node) => {
    if (!(event.target as HTMLElement).closest('button')) props.onSelect(node.id);
  }} minZoom={.15} maxZoom={1.5} nodesDraggable={false} nodesConnectable={false} nodesFocusable={false} edgesFocusable={false} elementsSelectable={false} deleteKeyCode={null} panOnScroll zoomOnScroll={false} preventScrolling={false} aria-label="焦点と周辺のマップ">
    <Background color="#d9dfd1" gap={22} size={1} />
    <Controls showInteractive={false} position="bottom-left" />
    <FocusCamera id={focused.task.id} x={focused.x} y={focused.y} />
  </ReactFlow>;
}

export default function FocusMap(props: Props) {
  return <section className="map-view" aria-label="焦点と周辺のマップ表示"><ReactFlowProvider><MapContent {...props} /></ReactFlowProvider></section>;
}
