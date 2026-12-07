import { Background, Controls, Handle, Position, ReactFlow, type Node, type NodeProps } from '@xyflow/react';
import { Check, Flag } from 'lucide-react';
import { createFocusLayout } from './focus-layout';
import { groupStepsByParent, type WorkspaceGoal, type WorkspaceStep } from './goal-workspace';
import type { Task } from './model';
import '@xyflow/react/dist/style.css';

type GraphNode = Node<{ title: string; done: boolean; open?: () => void }, 'workspaceStep'>;

function GraphStep({ data }: NodeProps<GraphNode>) {
  return <div className="gw-graph-node" data-done={data.done}>
    <Handle type="target" position={Position.Left} />
    {data.open ? <button type="button" className="nodrag nopan" onClick={data.open} title={data.title}>
      {data.done && <Check size={14} />}<span>{data.title}</span>
    </button> : <div><Flag size={15} /><span>{data.title}</span></div>}
    <Handle type="source" position={Position.Right} />
  </div>;
}

const nodeTypes = { workspaceStep: GraphStep };
const graphStepId = (id: string) => 'step-' + id;

export default function GoalWorkspaceGraph({ goal, openSource }: {
  goal: WorkspaceGoal;
  openSource: (step: WorkspaceStep, goalId: string) => void;
}) {
  const stepsById = new Map(goal.steps.map(step => [graphStepId(step.id), step]));
  const childrenByParent = groupStepsByParent(goal.steps);

  function graphChildren(parent: string | null): Task[] {
    return (childrenByParent.get(parent) ?? []).map(step => ({
      id: graphStepId(step.id), title: step.source.text, note: '', completed: !!step.completedOn, children: graphChildren(step.id),
    }));
  }

  const root = { id: 'goal', title: goal.title, note: '', completed: false, children: graphChildren(null) };
  const layout = createFocusLayout(root, root.id, Infinity);
  const nodes: GraphNode[] = layout.nodes.map(({ task, x, y }) => {
    const step = stepsById.get(task.id);
    return {
      id: task.id, type: 'workspaceStep', position: { x: x * 0.77, y: y * 0.48 },
      data: { title: task.title, done: task.completed, open: step ? () => openSource(step, goal.id) : undefined },
    };
  });
  const edges = layout.edges.map(({ source, target }) => ({
    id: JSON.stringify([source, target]), source, target, type: 'straight', style: { stroke: '#aab4b1' },
  }));

  return <section className="gw-graph" aria-label={goal.title + 'のグラフ'}>
    <h2>{goal.title}のグラフ</h2>
    {goal.steps.length ? <div className="gw-graph-canvas">
      <ReactFlow nodes={nodes} edges={edges} nodeTypes={nodeTypes} fitView fitViewOptions={{ maxZoom: 1, padding: 0.16 }}
        minZoom={0.1} maxZoom={1.65} nodesDraggable={false} nodesConnectable={false} nodesFocusable={false}
        edgesFocusable={false} elementsSelectable={false} deleteKeyCode={null} zoomOnScroll={false} preventScrolling={false}>
        <Background color="#e0e4e2" gap={21} />
        <Controls showInteractive={false} />
      </ReactFlow>
    </div> : <p className="gw-empty">メモから取り出したタスクがここに表示されます。</p>}
  </section>;
}
