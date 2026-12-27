// Grounds for games that the map knows by place alone: lanes of miniature golf, small pitches with turf, rings for the shot, a pitch for pétanque. Read from the cities' aerial photos;
// the lanes at Tapiola are as mapped in OpenStreetMap. What stands on them is put there by `furnish` in yards.ts. No Three here: `pitchDraw.ts` draws them.
import type { P2 } from './shapes';

/** A lane by its outline, or by its middle line from the start to the hole, with or without a round end. */
export type Lane = P2[] | { from: P2[]; round?: number; with?: 'cone' | 'loop' };
export interface Pitches {
  lanes?: Lane[];
  /** Mats on the ground: artificial turf unless `loose`, which is stone dust. */
  mats?: { o: P2[]; c: string; loose?: boolean }[];
  lines?: P2[][];
  /** Rings of concrete for the shot, with the turn towards the sector. */
  rings?: [x: number, z: number, a: number][];
  /** Timber laid round a pitch. */
  edging?: P2[][];
  /** Kinds of yards.ts with place and turn. */
  things?: [kind: string, x: number, z: number, a: number][];
}
const GREEN = '#4b7a50', PALE = '#6f8a5e', DUST = '#91877a', WIDE = 0.45;

const PITCHES: Record<string, Pitches> = {
  lauttasaari: { rings: [[-709.2, -716.7, -1.95]] }, // the photo does not show the ring: it lies where the mapped sector has its point
  munkkiniemi: {
    lanes: [
      { from: [[316.4, -892.4], [308.4, -890.6]] }, { from: [[309.9, -885.9], [319, -887.9]], round: 1 }, { from: [[313.3, -872.8], [311.5, -880]], round: 1 }, { from: [[321.9, -870.3], [315.05, -868.6]] },
      { from: [[327.5, -878.4], [329.4, -870.2]], round: 0.95 }, { from: [[315.6, -863.9], [323.5, -865.8]], round: 1 }, { from: [[326.7, -856.4], [320.4, -859], [318, -858.8]], round: 1 }, { from: [[317.9, -854.1], [326.1, -851.3]] },
      { from: [[328.4, -845.3], [322.4, -847.2]], with: 'cone' }, { from: [[321.2, -838.9], [327.5, -839.9]], round: 1 }, { from: [[330.4, -865], [331.8, -858]] }, { from: [[333.3, -850.4], [335.3, -841.3]], with: 'loop' },
      { from: [[323.2, -830.8], [325, -823.6]] }, { from: [[335.7, -829.5], [335.9, -821.7]] }, { from: [[332.8, -817.5], [327.1, -816.1], [326.4, -819.1]], round: 0.95 },
    ],
    mats: [
      { o: [[275.2, -388.6], [291.6, -377.4], [277.1, -356.6], [261.4, -367.3]], c: PALE },
      { o: [[1010.8, -344.9], [1036.3, -352.4], [1040.3, -338.6], [1014.9, -331.1]], c: GREEN },
      { o: [[-74.4, 192.8], [-78.2, 194.6], [-81.5, 198], [-80.2, 199.2], [-70.6, 205], [-69.8, 204.9]], c: DUST, loose: true },
      { o: [[-74.4, 192.8], [-72.2, 191.8], [-71, 198], [-68.6, 203.6], [-66, 208.4], [-69.8, 204.9]], c: GREEN }, { o: [[-80.2, 199.2], [-83.2, 200.4], [-75.4, 204.4], [-66.2, 209], [-66, 208.4], [-69.8, 204.9], [-70.6, 205]], c: GREEN },
    ],
    lines: [[[1023.3, -348.2], [1027.8, -335.1]]],
    rings: [[-69.5, 205.8, -2.44]],
    edging: [[[1009.9, 85.9], [995.9, 77.2], [997.8, 74.1], [997.3, 71.9], [991, 68.1], [994.1, 63], [1008.8, 72], [1006.7, 75.4], [1007.1, 77.3], [1013, 80.9], [1009.9, 85.9]]],
    things: [['middle', 283.5, -383.4, -0.61], ['middle', 268.9, -361.6, 2.53], ['small', 1023.2, -348, -0.29], ['small', 1027.9, -335.4, 2.85], ['hoop', 1037.2, -345.9, -1.86], ['hoop', 1013.7, -338, 1.28]],
  },
  otaniemi: {
    // Some 30 m beyond the edge of what can be ridden: seen over the fence only.
    lanes: [
      [[-717.2, 762.6], [-713.5, 759.1], [-713.5, 758.7], [-713.2, 758.3], [-712.6, 758.3], [-712.2, 758.7], [-712.2, 759.2], [-712.5, 759.5], [-713, 759.6], [-716.7, 763.2]],
      [[-709.6, 757.7], [-711.9, 751.1], [-712.6, 751.3], [-710.3, 758]],
      [[-715.3, 751.2], [-719, 749.2], [-719.4, 749.3], [-719.9, 749.1], [-720.1, 748.6], [-719.8, 748.1], [-719.3, 747.9], [-718.9, 748.1], [-718.7, 748.6], [-715, 750.7]],
      [[-718.7, 754.5], [-717.5, 754.6], [-717.8, 758.5], [-719, 758.4]],
      [[-719.9, 761.2], [-728.3, 761.7], [-728.3, 762.7], [-719.9, 762.1]],
      [[-725.5, 755.2], [-724.6, 755.7], [-726.3, 758.6], [-727.1, 758.1]],
      [[-723.8, 750.5], [-727.7, 749], [-728.1, 749.1], [-728.6, 749], [-728.9, 748.5], [-728.6, 748], [-728.2, 747.8], [-727.8, 747.9], [-727.5, 748.3], [-723.6, 749.9]],
      [[-728, 752.7], [-731.9, 759.8], [-731.8, 760.2], [-731.9, 760.6], [-732.5, 760.9], [-732.9, 760.6], [-733.1, 760.1], [-732.9, 759.7], [-732.5, 759.5], [-728.6, 752.4]],
      [[-734.6, 757.4], [-732.2, 753], [-732.3, 752.5], [-732.2, 752.1], [-731.7, 751.9], [-731.2, 752.2], [-731, 752.6], [-731.2, 753], [-731.6, 753.3], [-734, 757.8]],
      [[-733.5, 750], [-737.7, 750.5], [-738, 750.8], [-738.4, 750.9], [-738.9, 750.6], [-738.9, 750], [-738.6, 749.6], [-738.2, 749.6], [-737.8, 749.8], [-733.6, 749.4]],
      [[-740.6, 758], [-742.5, 758], [-742.8, 758.3], [-743.3, 758.3], [-743.7, 758], [-743.7, 757.4], [-743.4, 757], [-742.9, 757], [-742.5, 757.3], [-740.6, 757.3], [-740.5, 753.9], [-739.9, 753.9], [-739.8, 760.3], [-740.4, 760.4]],
      [[-738.9, 764.8], [-739.7, 765.6], [-744.3, 761.3], [-743.5, 760.5]],
      [[-737.2, 763.4], [-736.1, 764.3], [-735.3, 763.3], [-734.6, 764], [-735.3, 764.9], [-733.3, 766.6], [-734, 767.4], [-736, 765.6], [-736.8, 766.7], [-737.6, 766.1], [-736.7, 765], [-737.8, 764]],
      [[-733.8, 769.2], [-730.4, 772.1], [-731.1, 772.9], [-734.5, 770]],
      [[-726.1, 772.2], [-728.5, 770], [-727.5, 768.9], [-728.6, 767.8], [-730.4, 769.7], [-726.7, 772.9]],
      [[-730.1, 765.4], [-723.9, 765], [-723.6, 764.7], [-723.1, 764.6], [-722.7, 764.9], [-722.7, 765.5], [-723, 765.9], [-723.4, 765.9], [-723.8, 765.7], [-730.1, 766.1]],
      [[-722.9, 768.2], [-719.9, 768.1], [-719.9, 765.7], [-716.1, 765.5], [-716.1, 766.4], [-719, 766.6], [-718.9, 769], [-722.9, 769.1]],
      [[-715.7, 768.1], [-711.6, 766.5], [-711.2, 767.5], [-715.4, 769.1]],
    ],
  },
};
export const pitchesOf = (world: { area?: string }): Pitches => PITCHES[world.area ?? 'lauttasaari'] ?? {};

/** The outline of a lane, from its middle line if that is what is known. */
export function outline(lane: Lane): P2[] {
  if (Array.isArray(lane)) return lane;
  const p = lane.from, n = p.length, dir = (i: number): P2 => { const l = Math.hypot(p[i + 1][0] - p[i][0], p[i + 1][1] - p[i][1]); return [(p[i + 1][0] - p[i][0]) / l, (p[i + 1][1] - p[i][1]) / l]; }, left: P2[] = [], right: P2[] = [];
  p.forEach(([x, z], i) => { const a = dir(Math.max(0, i - 1)), b = dir(Math.min(n - 2, i)), k = WIDE / (1 + a[0] * b[0] + a[1] * b[1]), nx = -(a[1] + b[1]) * k, nz = (a[0] + b[0]) * k; left.push([x + nx, z + nz]); right.push([x - nx, z - nz]); });
  const end: P2[] = [];
  if (lane.round) { // eight-sided, the lane coming in through its first side
    const r = lane.round, [dx, dz] = dir(n - 2), [x, z] = p[n - 1], out = Math.sqrt(r * r - WIDE * WIDE); left.pop(); right.pop();
    left.push([x - dx * out - dz * WIDE, z - dz * out + dx * WIDE]); right.push([x - dx * out + dz * WIDE, z - dz * out - dx * WIDE]);
    for (let k = 1; k < 8; k++) { const a = Math.PI - (k / 8) * Math.PI * 2; end.push([x + dx * r * Math.cos(a) - dz * r * Math.sin(a), z + dz * r * Math.cos(a) + dx * r * Math.sin(a)]); }
  }
  return [...left, ...end, ...right.reverse()];
}
