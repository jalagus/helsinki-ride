import { describe, expect, it } from 'vitest';
import { Mesher } from '../src/world/buildings';
import { landmark } from '../src/world/landmarks';
import { DRESS } from '../src/world/otaniemi/campus';
import { MEASURED } from '../src/world/otaniemi/measured';
import { OTANIEMI } from '../src/world/otaniemi/names';
import { Rider } from '../src/game/rider';
import { RoadGraph } from '../src/game/roads';
import { Obstacles } from '../src/world/obstacles';
import { otaniemiThings, STANDING } from '../src/world/otaniemi/things';
import { TOWER } from '../src/world/otaniemi/tower';
import { inRing, Terrain } from '../src/world/terrain';
import { SIGHTS, STARTS } from '../src/areas/otaniemi';
import { isBuilt, isNew, mapOf } from './maps';

/** Houses with a model of their own on the measured walls, and the parts over a way that those draw. */
const OWN = ['Otakaari 5', 'Otakaari 7', 'Otakaari 15', 'Urdsgjallar'], HUNG = 'Kulkuaukko', MODELS = Object.keys(OTANIEMI).filter((n) => n !== HUNG);

it('every measured building of the campus has a dress and a name', () => { expect([...Object.keys(DRESS), ...OWN].sort()).toEqual(Object.keys(MEASURED).sort()); for (const n of Object.keys(MEASURED)) expect(OTANIEMI[n], n).toBeTypeOf('function'); });

describe.runIf(isBuilt('otaniemi'))('Otaniemi', () => {
  const data = mapOf('otaniemi'), { world } = data, terrain = new Terrain(data), named = (n: string) => world.buildings.filter((b) => b.n === n);

  // Two houses of VTT share an address, and the metro's hall is mapped in two parts.
  it.runIf(isNew('otaniemi'))('has one building for each model', () => { for (const n of MODELS) expect(named(n), n).toHaveLength(n === 'VTT Tietotie 4' || n === 'Aalto-yliopiston metroasema' ? 2 : 1); });

  it('draws each without broken triangles, near its own outline', () => {
    for (const n of MODELS) for (const b of named(n)) {
      const m = new Mesher(); m.fine = new Mesher(); expect(landmark(m, b, terrain), n).toBe(true); expect(m.pos.length, n).toBeGreaterThan(300);
      const far = n === 'Otaniemen kappeli' || n === 'Otakaari 7' ? 24 : 12, all = [...b.p, ...(MEASURED[n] ?? []).flatMap((p) => p.r.flat())], xs = all.map((p) => p[0]), zs = all.map((p) => p[1]), [x0, x1, z0, z1] = [Math.min(...xs) - far, Math.max(...xs) + far, Math.min(...zs) - far, Math.max(...zs) + far]; // the chapel comes with its yard, Otakaari 7 with the bridge
      const roof = Math.max(...(MEASURED[n] ?? []).flatMap((p) => p.r.flat().map((q) => q[2]))) + 2.5;
      let bad = 0, out = 0, over = 0; for (const { pos, nor } of [m, m.fine]) for (let i = 0; i < pos.length; i += 3) { if (!(Math.abs(Math.hypot(nor[i], nor[i + 1], nor[i + 2]) - 1) < 0.01) || !Number.isFinite(pos[i] + pos[i + 1] + pos[i + 2])) bad++; if (pos[i] < x0 || pos[i] > x1 || pos[i + 2] < z0 || pos[i + 2] > z1) out++; if (MEASURED[n] && pos[i + 1] > roof) over++; }
      expect(bad, n).toBe(0); expect(out, `${n} outside its outline`).toBe(0); expect(over, `${n} above its own roof`).toBe(0);
    }
  });

  // `(z0 - z1, x1 - x0)` leads into a measured building. Taken for the way out, it once hid every door, post and blade of the campus inside the walls.
  it('has the insides of the measured walls where the code takes them to be', () => {
    for (const n of Object.keys(MEASURED)) {
      let into = 0, out = 0; const inside = (x: number, z: number) => named(n).some((b) => inRing(x, z, b.p));
      for (const p of MEASURED[n]) for (const [x0, z0, , x1, z1, , on] of p.w) {
        const l = Math.hypot(x1 - x0, z1 - z0); if (on != null || l < 3) continue;
        const x = (x0 + x1) / 2, z = (z0 + z1) / 2, dx = ((z0 - z1) / l) * 1.5, dz = ((x1 - x0) / l) * 1.5, a = inside(x + dx, z + dz), b = inside(x - dx, z - dz); if (a && !b) into += l; else if (b && !a) out += l;
      }
      expect(out, n).toBeLessThan(into * 0.2 + 1);
    }
  });

  // The survey was flown while a trench lay along the tram: its two sides must be ground that was whole.
  it('has no trench left beside the tram on Otaniementie', () => {
    const line: [number, number][] = [[157, -261], [167, -260], [176, -255], [184, -250], [192, -244], [199, -238]];
    for (const [x, z] of line) for (let k = -6; k <= 6; k++) { const at = (o: number) => terrain.ground(x + 0.5 * o, z + 0.87 * o); expect(Math.abs(at(k) - at(k + 1)), `${x}, ${z}, ${k} m across`).toBeLessThan(0.45); }
  });

  it('has the water tower as high as it is and in its place', () => {
    const m = new Mesher(); m.fine = new Mesher(); landmark(m, named('Otaniemen vesitorni')[0], terrain); let high = -Infinity; for (let i = 1; i < m.pos.length; i += 3) high = Math.max(high, m.pos[i]);
    expect(inRing(TOWER.x, TOWER.z, named('Otaniemen vesitorni')[0].p)).toBe(true); expect(high - terrain.ground(TOWER.x, TOWER.z)).toBeGreaterThan(48); expect(high - terrain.ground(TOWER.x, TOWER.z)).toBeLessThan(54);
  });

  it('keeps starts, sights and what stands outside clear of houses, trees and water', () => {
    const at: [string, number, number][] = [...STARTS.map((s): [string, number, number] => [s.id, s.x, s.z]), ...STARTS.flatMap((s) => (s.walk?.way ?? []).map(([x, z]): [string, number, number] => [`walk ${s.id}`, x, z])), ...STANDING.map(({ at: [x, z] }): [string, number, number] => ['thing', x, z])];
    for (const [n, x, z] of at) { expect(world.buildings.filter((b) => inRing(x, z, b.p)).map((b) => b.n ?? b.u), `${n} ${x} ${z}`).toEqual([]); expect(terrain.wet(x, z, terrain.ground(x, z)), `${n} ${x} ${z} in the sea`).toBe(false); }
    for (const { at: [x, z], r } of STANDING) expect(world.trees.filter((t) => Math.hypot(t[0] - x, t[1] - z) < r), `trees in ${x} ${z}`).toEqual([]);
    for (const s of SIGHTS) expect(s.from).toMatch(/^https:/);
  });

  it('keeps Otaniementie level where a trench lay when the ground was surveyed', () => { for (const [x, z] of [[166, -252], [174, -247], [182, -241], [187, -236]]) expect(Math.abs(terrain.ground(x, z) - 8.45), `${x} ${z}`).toBeLessThan(0.4); });

  // The bridge to the A Grid was once drawn down to the ground, and the street beneath it ended at a wall.
  it.runIf(isNew('otaniemi'))('is open below what hangs between and before its houses', () => {
    const posts = otaniemiThings().flatMap((t) => t.solid).map(([x, z, r]) => ({ x, z, r })), o = new Obstacles(world, posts), out = { x: 0, z: 0 };
    const ways: [string, [number, number][], number][] = [
      ['bridge of the A Grid', [[327, -900], [327, -882]], 5.5], ['corridor of the A Grid', [[299.2, -918], [299.2, -905]], 2.3], ['hotel', [[548.5, -285], [548.5, -254]], 3], ['bridge at Maarintie', [[-373, -612], [-374, -630]], 3.6]];
    const all = new Mesher(); all.fine = new Mesher(); for (const n of ['Otakaari 5', 'Otakaari 7', 'Radisson Otaniemi', 'TUAS-talo']) for (const b of named(n)) landmark(all, b, terrain);
    for (const [n, [a, b], high] of ways) for (let k = 0; k <= 1; k += 0.02) {
      const x = a[0] + (b[0] - a[0]) * k, z = a[1] + (b[1] - a[1]) * k, g = terrain.ground(x, z); expect(o.push(x, z, 0.45, out, g), `${n} at ${x.toFixed(1)}, ${z.toFixed(1)}`).toBe(false);
      for (const m of [all, all.fine]) for (let i = 1; i < m.pos.length; i += 3) if (m.pos[i] > g + 0.3 && m.pos[i] < g + high && Math.hypot(m.pos[i - 1] - x, m.pos[i + 1] - z) < 0.9) throw new Error(`${n}: something hangs ${(m.pos[i] - g).toFixed(1)} m above the way at ${x.toFixed(1)}, ${z.toFixed(1)}`);
    }
  });
  it.runIf(isNew('otaniemi'))('can be ridden beneath the bridge of the A Grid, both ways, along the road and freely', () => {
    const posts = otaniemiThings().flatMap((t) => t.solid).map(([x, z, r]) => ({ x, z, r })), graph = new RoadGraph(world), o = new Obstacles(world, posts, terrain.bores, terrain.perch, terrain.rails());
    for (const follow of [true, false]) for (const [z0, heading, z1] of [[-905, 0, -878], [-878, Math.PI, -905]]) {
      const r = new Rider(terrain, graph, o); r.place(327, z0, heading, () => true); r.setFollow(follow); r.speed = 5;
      let i = 0; for (; i < 900 && (z1 - r.z) * (z1 - z0) > 0; i++) r.update(1 / 60, { powerW: 170, steer: 0, brake: 0 });
      expect(i, `${follow ? 'road' : 'free'} from ${z0}: stopped at ${r.x.toFixed(1)}, ${r.z.toFixed(1)}`).toBeLessThan(900); expect(Math.abs(r.x - 327)).toBeLessThan(6);
    }
  });
});
