// From where a sight looks its best: a little way off, on a street that leads towards it, with nothing in between.
import type { Obstacles } from '../world/obstacles';
import type { RoadGraph } from './roads';

export function viewOf(s: { x: number; z: number }, graph: RoadGraph, all: readonly (readonly [number, number, string, ...unknown[]])[], obstacles: Pick<Obstacles, 'sight'>): [number, number, number] {
  const trees = all.filter((t) => t[2] !== 'bush' && Math.hypot(t[0] - s.x, t[1] - s.z) < 90); let best = { x: s.x, z: s.z, heading: 0, score: -9 };
  graph.edges.forEach((e, i) => {
    if (e.k === 'service' || e.t || !e.p.some(([x, z]) => Math.hypot(x - s.x, z - s.z) < 250)) return;
    for (let d = 2; d < graph.length[i]; d += 6) for (const dir of e.o ? [1] as const : [1, -1] as const) {
      const p = graph.pose({ edge: i, dir }, d), dx = s.x - p.x, dz = s.z - p.z, far = Math.hypot(dx, dz); if (far < 14 || far > 90) continue;
      const ahead = (dx * p.dx + dz * p.dz) / far; if (ahead < 0.5) continue;
      // The last metres to a building are its own walls.
      const hidden = trees.filter(([x, z]) => { const u = ((x - p.x) * dx + (z - p.z) * dz) / far; return u > 0 && u < far - 4 && Math.abs((x - p.x) * dz - (z - p.z) * dx) / far < 1 + u * 0.06; }).length;
      const score = ahead - Math.min(1.6, hidden * 0.4) + Math.min(1, (obstacles.sight(p.x, p.z, s.x, s.z, 0.1) * far + 12) / far) * 2.2 - Math.abs(far - 38) / 60; if (score > best.score) best = { x: p.x, z: p.z, heading: Math.atan2(p.dx, p.dz), score };
    }
  });
  return [best.x, best.z, best.heading];
}
