import { expect, test } from 'bun:test';
import { createFocusLayout } from './focus-layout';
import { addChild, createInitialWorkspace } from './model';

test('a deep focus retains its ancestors and their siblings, with no disconnected edges', () => {
  let root = createInitialWorkspace().root;
  root = addChild(root, 'wbs-tests', '操作を書き出す', 'operations');
  root = addChild(root, 'operations', '追加を確認する', 'add-check');
  const layout = createFocusLayout(root, 'operations');
  const ids = new Set(layout.nodes.map((node) => node.task.id));
  for (const id of ['graduation', 'wbs', 'screen-flow', 'wbs-assignees', 'wbs-tests', 'operations', 'add-check']) expect(ids.has(id)).toBe(true);
  for (const edge of layout.edges) {
    expect(ids.has(edge.source)).toBe(true);
    expect(ids.has(edge.target)).toBe(true);
  }
  expect(layout.nodes.find((node) => node.task.id === 'operations')?.inPath).toBe(true);
});

test('hidden descendants have an accurate count and become visible when focused', () => {
  let root = createInitialWorkspace().root;
  root = addChild(root, 'wbs-tests', '操作を書き出す', 'operations');
  root = addChild(root, 'operations', '追加を確認する', 'add-check');
  root = addChild(root, 'add-check', '空の入力を試す', 'empty-input');
  const wide = createFocusLayout(root, 'graduation');
  expect(wide.nodes.some((node) => node.task.id === 'operations')).toBe(false);
  expect(wide.nodes.find((node) => node.task.id === 'wbs-tests')?.hiddenCount).toBe(3);
  const focused = createFocusLayout(root, 'operations');
  expect(focused.nodes.some((node) => node.task.id === 'empty-input')).toBe(true);
});

test('wide branches use separate vertical slots and an unknown focus falls back to the root', () => {
  let root = createInitialWorkspace().root;
  for (let i = 0; i < 30; i++) root = addChild(root, 'wbs-tests', `確認${i}`, `check-${i}`);
  const layout = createFocusLayout(root, 'wbs-tests');
  const leaves = layout.nodes.filter((node) => node.task.id.startsWith('check-'));
  expect(new Set(leaves.map((node) => node.y)).size).toBe(30);
  expect(createFocusLayout(root, 'missing').nodes.some((node) => node.task.id === root.id)).toBe(true);
});

test('switching focus never rearranges the anchors of tasks that remain visible', () => {
  let root = createInitialWorkspace().root;
  for (let i = 0; i < 12; i++) root = addChild(root, 'wbs-tests', `確認${i}`, `check-${i}`);
  root = addChild(root, 'screen-flow', '戻り先を整理', 'return-targets');
  const first = createFocusLayout(root, 'graduation');
  const second = createFocusLayout(root, 'wbs-tests');
  for (const node of first.nodes) {
    const sameTask = second.nodes.find((other) => other.task.id === node.task.id);
    if (sameTask) expect([sameTask.x, sameTask.y]).toEqual([node.x, node.y]);
  }
  expect(second.nodes.find((node) => node.task.id === 'check-0')?.directChild).toBe(true);
  expect(second.nodes.find((node) => node.task.id === 'screen-flow')?.directChild).toBe(false);
});
