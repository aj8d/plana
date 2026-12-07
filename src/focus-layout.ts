import { getTaskPath, type Task } from './model';

export type VisibleTask = {
  task: Task;
  x: number;
  y: number;
  inPath: boolean;
  directChild: boolean;
  hiddenCount: number;
};

// Visibility follows the focus; coordinates always come from the complete tree.
// Changing focus therefore never rearranges existing task anchors.
export function createFocusLayout(root: Task, selectedId: string, visibleDepth = 2) {
  const path = getTaskPath(root, selectedId);
  const focus = path.at(-1) || root;
  const ancestors = new Set((path.length ? path : [root]).map((task) => task.id));
  const directChildren = new Set(focus.children.map((task) => task.id));
  const visible = new Set<string>([root.id]);
  for (const task of path) {
    visible.add(task.id);
    for (const child of task.children) visible.add(child.id);
  }
  function reveal(task: Task, remaining: number) {
    visible.add(task.id);
    if (remaining > 0) for (const child of task.children) reveal(child, remaining - 1);
  }
  reveal(focus, visibleDepth);

  const counts = new Map<string, number>();
  function countHidden(task: Task): number {
    let count = 0;
    for (const child of task.children) count += (visible.has(child.id) ? 0 : 1) + countHidden(child);
    counts.set(task.id, count);
    return count;
  }
  countHidden(root);

  const nodes: VisibleTask[] = [];
  const edges: { source: string; target: string; inPath: boolean }[] = [];
  let leaf = 0;
  function place(task: Task, depth: number): number {
    const positions = task.children.map((child) => {
      if (visible.has(task.id) && visible.has(child.id)) edges.push({ source: task.id, target: child.id, inPath: ancestors.has(child.id) });
      return place(child, depth + 1);
    });
    const y = positions.length ? (positions[0]! + positions.at(-1)!) / 2 : leaf++ * 184;
    if (visible.has(task.id)) nodes.push({ task, x: depth * 352, y, inPath: ancestors.has(task.id), directChild: directChildren.has(task.id), hiddenCount: counts.get(task.id) || 0 });
    return y;
  }
  place(root, 0);
  return { nodes, edges };
}
