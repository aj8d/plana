import type { Force, SimulationLinkDatum, SimulationNodeDatum } from 'd3-force';
import { createFocusLayout } from './focus-layout';
import type { Task } from './model';

export type PhysicsNode = Omit<SimulationNodeDatum, 'fx' | 'fy'> & { id: string; title: string; depth: number; fx?: number; fy?: number };
export type PhysicsLink = SimulationLinkDatum<PhysicsNode>;
export type PhysicsGraph = { nodes: PhysicsNode[]; links: PhysicsLink[] };
export type PhysicsSettings = { repulsion: number; distance: number; gravity: number; damping: number };
export const DEFAULT_PHYSICS: PhysicsSettings = { repulsion: 160, distance: 85, gravity: .025, damping: .4 };

export function makePhysicsGraph(root: Task, selectedId: string, scope: 'local' | 'all'): PhysicsGraph {
  const visible = scope === 'local' ? new Set(createFocusLayout(root, selectedId).nodes.map((node) => node.task.id)) : null;
  const nodes: PhysicsNode[] = [];
  const links: PhysicsLink[] = [];
  function walk(task: Task, depth: number) {
    if (!visible || visible.has(task.id)) {
      const angle = nodes.length * 2.399963;
      const radius = 22 * Math.sqrt(nodes.length);
      nodes.push({ id: task.id, title: task.title, depth, x: Math.cos(angle) * radius, y: Math.sin(angle) * radius });
      for (const child of task.children) if (!visible || visible.has(child.id)) links.push({ source: task.id, target: child.id });
    }
    for (const child of task.children) walk(child, depth + 1);
  }
  walk(root, 0);
  return { nodes, links };
}

// Both D3 engines support this force API. It pulls toward the origin;
// it is a positioning force, not an inverse-square simulation of gravity.
export function originGravity(strength: number): Force<PhysicsNode, PhysicsLink> {
  let nodes: PhysicsNode[] = [];
  const force = (alpha: number) => {
    for (const node of nodes) {
      node.vx = (node.vx || 0) - (node.x || 0) * strength * alpha;
      node.vy = (node.vy || 0) - (node.y || 0) * strength * alpha;
    }
  };
  force.initialize = (value: PhysicsNode[]) => { nodes = value; };
  return force;
}
