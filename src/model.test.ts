import { describe, expect, test } from 'bun:test';
import {
  addChild,
  createInitialWorkspace,
  findTask,
  getTaskPath,
  readWorkspace,
  toggleTask,
  updateTask,
} from './model';

describe('working with a task hierarchy', () => {
  test('provides fresh sample data without sharing mutable children', () => {
    const first = createInitialWorkspace();
    first.root.children[0]!.children.pop();
    expect(createInitialWorkspace().root.children[0]!.children).toHaveLength(4);
  });

  test('finds the complete context of a nested task', () => {
    const root = createInitialWorkspace().root;
    expect(getTaskPath(root, 'wbs-tests').map((node) => node.title)).toEqual([
      '卒業制作', 'WBSの修正', 'テスト内容を具体化する',
    ]);
    expect(getTaskPath(root, 'missing')).toEqual([]);
    expect(findTask(root, 'missing')).toBeUndefined();
  });

  test('adds a trimmed child to the intended task without changing the original', () => {
    const root = createInitialWorkspace().root;
    const next = addChild(root, 'wbs-tests', '  保存と復元の確認手順を書く  ', 'new-test');
    expect(findTask(next, 'wbs-tests')!.children).toEqual([
      { id: 'new-test', title: '保存と復元の確認手順を書く', note: '', completed: false, children: [] },
    ]);
    expect(findTask(root, 'wbs-tests')!.children).toEqual([]);
    expect(next.children[1]).toBe(root.children[1]);
  });

  test('does not add blank titles, duplicate IDs, or children to a missing parent', () => {
    const root = createInitialWorkspace().root;
    expect(addChild(root, 'wbs', '   ', 'new')).toBe(root);
    expect(addChild(root, 'wbs', '重複', 'wbs-tests')).toBe(root);
    expect(addChild(root, 'wbs', '空ID', '')).toBe(root);
    expect(addChild(root, 'missing', '作業', 'new')).toBe(root);
  });

  test('updates a note without changing other branches', () => {
    const root = createInitialWorkspace().root;
    const next = updateTask(root, 'wbs-tests', (current) => ({ ...current, note: '次回は保存の確認から。' }));
    expect(findTask(next, 'wbs-tests')!.note).toBe('次回は保存の確認から。');
    expect(findTask(root, 'wbs-tests')!.note).toBe('');
    expect(next.children[1]).toBe(root.children[1]);
    expect(updateTask(root, 'missing', (current) => ({ ...current, note: 'test' }))).toBe(root);
  });

  test('finishing every child does not automatically finish the parent', () => {
    let root = createInitialWorkspace().root;
    for (const child of findTask(root, 'wbs')!.children) root = toggleTask(root, child.id);
    expect(findTask(root, 'wbs')!.children.every((child) => child.completed)).toBe(true);
    expect(findTask(root, 'wbs')!.completed).toBe(false);
    expect(root.completed).toBe(false);
  });

  test('finishing a parent leaves its children unchanged and can be undone', () => {
    const root = createInitialWorkspace().root;
    const done = toggleTask(root, 'wbs');
    expect(findTask(done, 'wbs')!.completed).toBe(true);
    expect(findTask(done, 'wbs')!.children).toBe(findTask(root, 'wbs')!.children);
    expect(findTask(done, 'wbs')!.children.every((child) => !child.completed)).toBe(true);
    expect(findTask(toggleTask(done, 'wbs'), 'wbs')!.completed).toBe(false);
  });
});

describe('restoring local data', () => {
  test('restores user edits and nested completion state', () => {
    const workspace = createInitialWorkspace();
    workspace.root = toggleTask(addChild(workspace.root, 'wbs', 'レビューを依頼する', 'review'), 'wbs-tests');
    expect(readWorkspace(JSON.stringify(workspace))).toEqual(workspace);
  });

  test('falls back to initial data for missing, malformed, or unsupported storage', () => {
    for (const value of [null, '', '{', 'null', '{}', '{"version":2}', '[]']) {
      expect(readWorkspace(value)).toEqual(createInitialWorkspace());
    }
  });

  test('rejects invalid fields anywhere in the saved tree', () => {
    const invalid = createInitialWorkspace();
    (invalid.root.children[0]!.children[0] as unknown as Record<string, unknown>).completed = 'yes';
    expect(readWorkspace(JSON.stringify(invalid))).toEqual(createInitialWorkspace());
  });

  test('rejects duplicate IDs so edits cannot affect the wrong task', () => {
    const invalid = createInitialWorkspace();
    invalid.root.children[0]!.children[0]!.id = 'graduation';
    expect(readWorkspace(JSON.stringify(invalid))).toEqual(createInitialWorkspace());
  });
});
