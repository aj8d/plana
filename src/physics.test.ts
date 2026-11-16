import { expect, test } from 'bun:test';
import { forceLink, forceManyBody, forceSimulation } from 'd3-force';
import { addChild, createInitialWorkspace } from './model';
import { makePhysicsGraph, originGravity, type PhysicsLink, type PhysicsNode } from './physics';

test('both renderers can receive identical independent data without mutating saved tasks', () => {
  const workspace = createInitialWorkspace();
  const before = JSON.stringify(workspace);
  const first = makePhysicsGraph(workspace.root, 'wbs', 'local');
  const second = makePhysicsGraph(workspace.root, 'wbs', 'local');
  expect(first).toEqual(second);
  const sim = forceSimulation<PhysicsNode>(first.nodes).stop().force('link', forceLink<PhysicsNode, PhysicsLink>(first.links).id((node) => node.id));
  sim.tick(5);
  expect(first).not.toEqual(second);
  expect(JSON.stringify(workspace)).toBe(before);
});

test('the centre pull, repulsion and springs produce finite moving positions', () => {
  const data = makePhysicsGraph(createInitialWorkspace().root, 'wbs', 'all');
  const initial = data.nodes.map((node) => [node.x, node.y]);
  const sim = forceSimulation<PhysicsNode>(data.nodes).stop()
    .force('link', forceLink<PhysicsNode, PhysicsLink>(data.links).id((node) => node.id).distance(85))
    .force('charge', forceManyBody().strength(-160)).force('gravity', originGravity(.025));
  sim.tick(60);
  expect(data.nodes.every((node) => Number.isFinite(node.x) && Number.isFinite(node.y))).toBe(true);
  expect(data.nodes.map((node) => [node.x, node.y])).not.toEqual(initial);
});

test('local scope omits distant descendants while whole scope includes them', () => {
  let root = createInitialWorkspace().root;
  root = addChild(root, 'wbs-tests', '手順', 'steps');
  root = addChild(root, 'steps', '入力する', 'enter');
  const local = makePhysicsGraph(root, root.id, 'local');
  expect(local.nodes.some((node) => node.id === 'enter')).toBe(false);
  expect(makePhysicsGraph(root, root.id, 'all').nodes.some((node) => node.id === 'enter')).toBe(true);
});
