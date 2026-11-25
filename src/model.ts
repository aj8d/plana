export type Task = {
  id: string;
  title: string;
  note: string;
  completed: boolean;
  children: Task[];
};

export type Workspace = {
  version: 1;
  root: Task;
};

export const STORAGE_KEY = 'plana.workspace.v1';

const task = (id: string, title: string, note = '', children: Task[] = []): Task => ({
  id,
  title,
  note,
  completed: false,
  children,
});

export function createInitialWorkspace(): Workspace {
  return {
    version: 1,
    root: task('graduation', '卒業制作', 'Planaを、使ってもらえるかたちにする。', [
      task('wbs', 'WBSの修正', '先生のレビューに向けて、作業の内容と進め方を具体的にする。', [
        task('wbs-assignees', '担当者ごとに色を付ける'),
        task('wbs-tests', 'テスト内容を具体化する'),
        task('wbs-documents', '必要なドキュメントを洗い出す'),
        task('wbs-dates', '日時を見直す'),
      ]),
      task('screen-flow', '画面遷移図の修正', '先生のレビューに向けて、画面のつながりを見直す。'),
    ]),
  };
}

export function findTask(root: Task, id: string): Task | undefined {
  if (root.id === id) return root;
  for (const child of root.children) {
    const found = findTask(child, id);
    if (found) return found;
  }
  return undefined;
}

export function getTaskPath(root: Task, id: string): Task[] {
  if (root.id === id) return [root];
  for (const child of root.children) {
    const path = getTaskPath(child, id);
    if (path.length) return [root, ...path];
  }
  return [];
}

export function updateTask(root: Task, id: string, updater: (task: Task) => Task): Task {
  if (root.id === id) return updater(root);
  let changed = false;
  const children = root.children.map((child) => {
    const next = updateTask(child, id, updater);
    if (next !== child) changed = true;
    return next;
  });
  return changed ? { ...root, children } : root;
}

export function addChild(
  root: Task,
  parentId: string,
  title: string,
  id: string = crypto.randomUUID(),
): Task {
  const trimmed = title.trim();
  if (!trimmed || !id.trim() || findTask(root, id)) return root;
  return updateTask(root, parentId, (parent) => ({
    ...parent,
    children: [...parent.children, task(id, trimmed)],
  }));
}

// Completing a child never decides whether its parent or siblings are complete.
export function toggleTask(root: Task, id: string): Task {
  return updateTask(root, id, (current) => ({ ...current, completed: !current.completed }));
}

export function isWorkspace(value: unknown): value is Workspace {
  if (typeof value !== 'object' || value === null) return false;
  const workspace = value as Record<string, unknown>;
  if (workspace.version !== 1) return false;

  const remaining: unknown[] = [workspace.root];
  const ids = new Set<string>();
  while (remaining.length) {
    const value = remaining.pop();
    if (typeof value !== 'object' || value === null) return false;
    const node = value as Record<string, unknown>;
    if (
      typeof node.id !== 'string' || !node.id.trim() || ids.has(node.id) ||
      typeof node.title !== 'string' || !node.title.trim() ||
      typeof node.note !== 'string' || typeof node.completed !== 'boolean' ||
      !Array.isArray(node.children)
    ) return false;
    ids.add(node.id);
    remaining.push(...node.children);
  }
  return true;
}

export function readWorkspace(raw: string | null): Workspace {
  if (raw !== null) {
    try {
      const parsed: unknown = JSON.parse(raw);
      if (isWorkspace(parsed)) return parsed;
    } catch {
      // Invalid or old data must not prevent opening the workspace.
    }
  }
  return createInitialWorkspace();
}
