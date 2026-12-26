// The square before Lehtisaari's chapel: benches at its edge, young trees behind iron, a post against cars, and stands for bicycles down the way to the tower beside it.
// Places are read from the city's aerial photo of 2026; setts, slope and trees are in tools/map/lehtisaari.py and must match.
import type { Thing } from '../kasinonranta';
import { join, painted, rod, soft, wood, ZINC } from '../propKit';

const IRON = painted('#23272a', 0.55), SLAT = wood('#5b4a3a', 1);
/** Where the three trees stand, as `TREES` in lehtisaari.py. */
export const GRIDS: [number, number][] = [[-215.4, 7.7], [-211.8, 7.3], [-213.7, 9.3]];
/** x, z and the way the seat faces. */
const BENCHES = [[-208.1, 7.6, -2.28], [-211.6, 11.4, -2.19], [-214.6, 12.1, 2.21], [-218.1, 9, 2.52]];
/** The stands: from the top of the way to its foot. */
const FROM = [-203.5, 9.3], TO = [-206.4, 15.8], STANDS = 9;

const bench = () => join([
  ...[-0.17, -0.06, 0.05, 0.16].map((z) => soft(1.9, 0.035, 0.09, 0, 0.45, z, SLAT)), ...[0.6, 0.72, 0.84].map((y, i) => soft(1.9, 0.09, 0.03, 0, y, -0.25 - i * 0.03, SLAT)),
  ...[-0.8, 0.8].flatMap((x) => [rod([[x, -0.1, 0.2], [x, 0.43, 0.2], [x, 0.43, -0.2], [x, 0.9, -0.34]], 0.022, IRON), rod([[x, -0.1, -0.26], [x, 0.43, -0.18]], 0.022, IRON)]),
]);
/** A grate of iron bars level with the setts, and three hoops round the trunk. */
const guard = () => join([
  ...[-1, 1].flatMap((s) => [soft(1.4, 0.03, 0.05, 0, 0.015, s * 0.675, IRON, 0.004), soft(0.05, 0.03, 1.4, s * 0.675, 0.015, 0, IRON, 0.004)]),
  ...Array.from({ length: 15 }, (_, k) => k * 0.085 - 0.595).flatMap((x) => Math.abs(x) < 0.2 ? [-1, 1].map((s) => soft(0.045, 0.025, 0.44, x, 0.014, s * 0.43, IRON, 0.004)) : [soft(0.045, 0.025, 1.3, x, 0.014, 0, IRON, 0.004)]),
  ...[0, 1, 2].map((k) => { const a = (k / 3) * Math.PI * 2, x = Math.sin(a) * 0.32, z = Math.cos(a) * 0.32, u = Math.cos(a) * 0.17, v = -Math.sin(a) * 0.17; return rod([[x - u, -0.1, z - v], [x - u, 1.35, z - v], [x, 1.5, z], [x + u, 1.35, z + v], [x + u, -0.1, z + v]], 0.012, IRON, 6); }),
]);
const stand = () => rod([[0, -0.2, -0.38], [0, 0.74, -0.38], [0, 0.8, -0.3], [0, 0.8, 0.3], [0, 0.74, 0.38], [0, -0.2, 0.38]], 0.024, ZINC);
const post = () => join([rod([[0, -0.2, 0], [0, 0.95, 0]], 0.045, IRON, 12), soft(0.1, 0.03, 0.1, 0, 0.96, 0, IRON)]);

export function squareThings(): Thing[] {
  const turned = (x: number, z: number, a: number, u: number) => [x + Math.cos(a) * u, z - Math.sin(a) * u], along = Math.atan2(TO[0] - FROM[0], TO[1] - FROM[1]);
  const stands = Array.from({ length: STANDS }, (_, k) => [FROM[0] + ((TO[0] - FROM[0]) * k) / (STANDS - 1), FROM[1] + ((TO[1] - FROM[1]) * k) / (STANDS - 1), along - 0.75 + Math.PI / 2]);
  return [
    { geometry: bench(), spots: BENCHES, solid: BENCHES.flatMap(([x, z, a]) => [-0.7, 0, 0.7].map((u) => [...turned(x, z, a, u), 0.3])), lines: [], range: 240 },
    { geometry: guard(), spots: GRIDS.map(([x, z]) => [x, z, Math.PI / 4 + 0.05]), solid: GRIDS.map(([x, z]) => [x, z, 0.36]), lines: [], range: 240 },
    { geometry: stand(), spots: stands, solid: stands.map(([x, z]) => [x, z, 0.3]), lines: [], range: 200 },
    { geometry: post(), spots: [[-209.9, 9.5, 0]], solid: [[-209.9, 9.5, 0.08]], lines: [], range: 200 },
  ];
}
