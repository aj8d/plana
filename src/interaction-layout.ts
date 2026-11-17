import { forceCollide, forceLink, forceManyBody, forceSimulation } from 'd3-force';
import type { PhysicsLink, PhysicsNode } from './physics';

// Connections and nearby collisions move the graph without pulling the whole
// layout toward a screen centre. Coordinates and temporary drag constraints
// belong to the interaction lifecycle, rather than this force configuration.
export function createInteractionSimulation(nodes: PhysicsNode[], links: PhysicsLink[]) {
  return forceSimulation<PhysicsNode>(nodes).stop()
    .force('link', forceLink<PhysicsNode, PhysicsLink>(links).id((node) => node.id).distance(154).strength(.13))
    .force('charge', forceManyBody<PhysicsNode>().strength(-780).distanceMax(420))
    .force('collide', forceCollide<PhysicsNode>(37).strength(.7))
    .velocityDecay(.42).alphaDecay(.06);
}
