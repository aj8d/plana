import { expect, test } from 'bun:test';
import { createInteractionSimulation } from './interaction-layout';
import type { PhysicsNode } from './physics';

const node = (id: string, x: number, y: number): PhysicsNode => ({ id, title: id, depth: 0, x, y });

test('an isolated saved position stays where it was placed instead of drifting toward the origin', () => {
  const nodes = [node('task', 700, -350)];
  const simulation = createInteractionSimulation(nodes, []);
  simulation.tick(60);
  expect(nodes[0]!.x).toBe(700);
  expect(nodes[0]!.y).toBe(-350);
  expect(nodes[0]!.fx).toBeUndefined();
  expect(nodes[0]!.fy).toBeUndefined();
});

test('moving a connected layout elsewhere preserves the same relative response', () => {
  const nodes = [node('parent', 10, 20), node('child', 120, 85), node('sibling', 220, 200)];
  const offset = { x: 2048, y: -1024 };
  const translated = nodes.map((item) => ({ ...item, x: item.x! + offset.x, y: item.y! + offset.y }));
  const links = [{ source: 'parent', target: 'child' }, { source: 'parent', target: 'sibling' }];
  const first = createInteractionSimulation(nodes, structuredClone(links));
  const second = createInteractionSimulation(translated, structuredClone(links));
  first.tick(40); second.tick(40);
  nodes.forEach((item, index) => {
    expect(translated[index]!.x! - offset.x).toBeCloseTo(item.x!, 5);
    expect(translated[index]!.y! - offset.y).toBeCloseTo(item.y!, 5);
  });
});

test('a connected task follows a dragged neighbour and remains free after release', () => {
  const parent = node('parent', 0, 0), child = node('child', 180, 0);
  const simulation = createInteractionSimulation([parent, child], [{ source: 'parent', target: 'child' }]);
  simulation.tick(80);
  const before = child.x!;
  parent.fx = parent.x! + 120; parent.fy = parent.y;
  simulation.alpha(.3).tick(30);
  expect(child.x!).toBeGreaterThan(before + 25);
  parent.fx = undefined; parent.fy = undefined;
  const releasedAt = parent.x!;
  simulation.alpha(.15).tick(30);
  expect(parent.x).not.toBe(releasedAt);
  expect([parent, child].every((item) => item.fx === undefined && item.fy === undefined)).toBe(true);
  expect([parent, child].every((item) => Number.isFinite(item.x) && Number.isFinite(item.y))).toBe(true);
});

test('nearby unconnected tasks separate without disturbing a task beyond the local force range', () => {
  const first = node('first', 0, 0), second = node('second', 20, 10), distant = node('distant', 5000, 5000);
  const simulation = createInteractionSimulation([first, second, distant], []);
  simulation.tick(60);
  expect(Math.hypot(first.x! - second.x!, first.y! - second.y!)).toBeGreaterThan(74);
  expect(distant.x).toBe(5000);
  expect(distant.y).toBe(5000);
  expect([first, second, distant].every((item) => Number.isFinite(item.x) && Number.isFinite(item.y))).toBe(true);
});
