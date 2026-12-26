// Neptune in the solar system model of Pajamäki: a small globe on a post with its board, beside the shore path of Lehtisaari.
// The place is from OpenStreetMap and the planet's size from Ursa's page; post and board are guessed after an ordinary information board.
import * as THREE from 'three';
import type { Thing } from '../kasinonranta';
import type { Cover } from '../groundMap';
import { dress, join, painted, rod, soft } from '../propKit';
import { SURFACES } from '../surfaces';

/** Where it stands and which way it faces: the path. */
export const NEPTUNE = { x: -658.4, z: -32.7, turn: 1.4 };

export function neptune(): Thing {
  const post = painted('#4a5054', 0.5), plate = painted('#23364f', 0.4), print = painted('#cfd6db', 0.6);
  const line = (w: number, up: number) => soft(w, 0.012, 0.004, -0.22 + w / 2, up, 0.014, print, 0.001);
  const board = join([soft(0.56, 0.4, 0.022, 0, 0, 0, plate, 0.006), soft(0.2, 0.035, 0.004, -0.12, 0.13, 0.014, print, 0.001), ...[0.42, 0.38, 0.43, 0.3, 0.4, 0.22].map((w, i) => line(w, 0.06 - i * 0.04))]).rotateX(-0.35).translate(0, 1.16, 0.05);
  const globe = dress(new THREE.SphereGeometry(0.025, 20, 14).translate(0, 1.5, -0.03), painted('#3f6fc4', 0.3));
  return { geometry: join([rod([[0, -0.4, -0.03], [0, 1.44, -0.03]], 0.03, post), rod([[0, 1.43, -0.03], [0, 1.48, -0.03]], 0.006, post), board, globe]), spots: [[NEPTUNE.x, NEPTUNE.z, NEPTUNE.turn]], solid: [[NEPTUNE.x, NEPTUNE.z, 0.12]], lines: [], range: 120 };
}

/** Ground trodden bare in front of it, or the grass of the meadow hides the board from the path. */
export function neptuneCover(): Cover {
  const n = 12, at = (k: number) => { const a = (k / n) * 2 * Math.PI, r = 0.95 + 0.12 * Math.sin(3 * a + 1), s = Math.sin(NEPTUNE.turn), c = Math.cos(NEPTUNE.turn), u = Math.cos(a) * r * 2.0 + 1.5, v = Math.sin(a) * r; return [NEPTUNE.x + s * u + c * v, NEPTUNE.z + c * u - s * v]; };
  return { k: SURFACES.indexOf('gravel'), p: Array.from({ length: n - 2 }, (_, k) => [...at(0), ...at(k + 1), ...at(k + 2)]).flat() };
}
