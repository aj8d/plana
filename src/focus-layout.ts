import { getTaskPath, type Task } from './model';

export type VisibleTask = {
  task: Task;
  x: number;
  y: number;
  inPath: boolean;
  hiddenCount: number;
};

// Keep the entire ancestor path and its siblings, then two levels below the focus.
// A tree layout reserves a separate vertical slot for each visible leaf.
export function createFocusLayout(root: Task, selectedId: string) {
  const path = getTaskPath(root, selectedId);
  const focus = path.at(-1) || root;
  const ancestors = new Set(path.map((task) => task.id));
  const visible = new Set<string>([root.id]);
  for (const task of path) {
    visible.add(task.id);
    for (const child of task.children) visible.add(child.id);
  }
  function reveal(task: Task, remaining: number) {
    visible.add(task.id);
    if (remaining > 0) for (const child of task.children) reveal(child, remaining - 1);
  }
  reveal(focus, 2);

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
    const children = task.children.filter((child) => visible.has(child.id));
    const positions = children.map((child) => {
      edges.push({ source: task.id, target: child.id, inPath: ancestors.has(child.id) });
      return place(child, depth + 1);
    });
    const y = positions.length ? (positions[0]! + positions.at(-1)!) / 2 : leaf++ * 126;
    nodes.push({ task, x: depth * 300, y, inPath: ancestors.has(task.id), hiddenCount: counts.get(task.id) || 0 });
    return y;
  }
  place(root, 0);
  return { nodes, edges };
}
