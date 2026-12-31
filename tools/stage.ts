// Puts people, riders and cars where a picture is to be taken, the same in both renderers: for tools/both.mjs and tools/kinds.mjs (CAST).
import type * as THREE from 'three';

/** Who, by number (as many as there are, then from the first again), and how: `turn` in degrees from the way the camera looks (0 shows their backs), `gap` metres between them, `away` metres from the eye, `for_` seconds on the move before the picture. `tram`: how far its doors are open; it stands on the rails nearest to the place looked at. */
export interface Cast { foot?: number[]; bike?: number[]; town?: number[]; car?: number[]; gull?: number; tram?: number; turn?: number; gap?: number; away?: number; for_?: number; speed?: number }
const pick = <T>(l: T[], i: number) => l[i % l.length];
type Ground = (x: number, z: number, y?: number) => number;
interface Mover { kind: string; number: number; walker?: { group: THREE.Group; update(dt: number, w: object, ground: Ground): void; distance(d: number): void }; bike?: { group: THREE.Group; update(dt: number, s: object): void; distance?(d: number): void } }
interface Putter { begin(): void; put(...a: unknown[]): void; end(): void }
interface Tram { s: number; doors: number; track: { length: number; pose(s: number): { x: number; z: number } } }
interface Running { trams: { group: THREE.Group; list: Tram[]; eye: { x: number; z: number }; place(dt: number): void } | null; town: { scene: THREE.Scene }; terrain: { foot: Ground; ride: Ground }; sky: { look: { lamps: number } }; life: { night: number; lamps: THREE.InstancedMesh; beams: Putter & { mesh: THREE.Mesh; halos: THREE.Mesh }; shine(m: { x: number; y: number; z: number; heading: number; number: number }, y: number, v: { x: number; z: number; speed: number; heading: number; walking: boolean }, d: number, n: number): number; movers: Mover[]; cars: Putter & { group: THREE.Group }; drivers: Putter & { mesh: THREE.Mesh }; birds: { group: THREE.Group; gulls: THREE.InstancedMesh; flap: THREE.InstancedBufferAttribute } } }

/** `v` is a place of the tools: x, z, height, towards x, towards z. */
export function stage(cast: Cast, v: number[]) {
  const { life, town, terrain, trams, sky } = (window as unknown as { game: Running }).game, { turn = 0, gap = 1, away = 3, for_ = 2.3, speed = 1.35 } = cast, look = Math.atan2(v[3] - v[0], v[4] - v[1]), h = look + (turn * Math.PI) / 180, s = Math.sin(h), c = Math.cos(h);
  const movers = (kind: string, town_: boolean) => life.movers.filter((m) => m.kind === kind && (kind !== 'bike' || !!m.bike!.distance === town_)), all = [...(cast.foot ?? []).map((i) => pick(movers('foot', false), i)), ...(cast.bike ?? []).map((i) => pick(movers('bike', false), i)), ...(cast.town ?? []).map((i) => pick(movers('bike', true), i))], n = all.length + (cast.car?.length ?? 0) + (cast.gull ?? 0);
  // Whoever stood for another picture goes. Where nobody is about, the game hides its trams in every frame.
  if (trams) Object.defineProperty(trams.group, 'visible', { value: false, writable: true, configurable: true });
  for (const m of life.movers) (m.walker ?? m.bike)?.group.removeFromParent(); life.cars.begin(); life.cars.end(); life.drivers.begin(); life.drivers.end(); life.birds.gulls.count = 0; life.beams.begin(); life.beams.end(); life.lamps.count = 0;
  // Side by side across the view, whichever way they look.
  const place = (k: number, near = away) => { const off = (k - (n - 1) / 2) * gap; return [v[0] + Math.sin(look) * near - Math.cos(look) * off, v[1] + Math.cos(look) * near + Math.sin(look) * off]; }; let k = 0;
  for (const m of all) {
    const [x, z] = place(k++), own = (m.walker ?? m.bike)!.group, steps = Math.round(for_ * 60), v_ = m.walker ? speed : speed * 4; town.scene.add(own); own.visible = true;
    for (let i = steps; i >= 0; i--) {
      const x1 = x - (s * v_ * i) / 60, z1 = z - (c * v_ * i) / 60, y = terrain.ride(x1, z1, 60);
      if (m.walker) { m.walker.distance(away); m.walker.update(1 / 60, { x: x1, y, z: z1, heading: h, tilt: 0, speed: v_, vx: s * v_, vz: c * v_ }, (a, b) => terrain.foot(a, b, y)); }
      else { m.bike!.distance?.(away); own.position.set(x1, y, z1); own.rotation.y = h; m.bike!.update(1 / 60, { speed: v_, rest: true, ground: () => 0, cadence: 70, lean: 0, pitch: 0, steer: 0, hard: 0, stand: false }); }
    }
  }
  if (cast.car) {
    // Their lamps are lit by the clock, as in the ride.
    let lit = 0; life.night = sky.look.lamps; life.beams.begin(); town.scene.add(life.cars.group, life.drivers.mesh, life.lamps, life.beams.mesh, life.beams.halos);
    for (const number of cast.car) { const [x, z] = place(k++), y = terrain.ride(x, z, 60); life.cars.put(x, z, h, number, away, y, [0, 0]); life.drivers.put(x, y, z, h, 0, number); lit = life.shine({ x, y, z, heading: h, number }, y, { x: v[0], z: v[1], speed: 0, heading: look, walking: true }, away, lit); }
    life.cars.end(); life.drivers.end(); life.beams.end(); life.lamps.count = lit; life.lamps.instanceMatrix.needsUpdate = true; if (life.lamps.instanceColor) life.lamps.instanceColor.needsUpdate = true;
  }
  if (cast.tram !== undefined && trams) {
    // The middle of the tram comes to the point of the rails nearest to where the camera looks.
    let near = Infinity, best = trams.list[0], at = 0; for (const t of trams.list) for (let s = 14; s < t.track.length - 14; s += 0.5) { const p = t.track.pose(s), d = Math.hypot(p.x - v[3], p.z - v[4]); if (d < near) { near = d; best = t; at = s; } }
    for (const t of trams.list) { t.s = t === best ? at + 14 : -100; t.doors = t === best ? cast.tram : 0; } trams.eye = { x: v[0], z: v[1] }; Object.defineProperty(trams.group, 'visible', { get: () => true, set() {}, configurable: true }); town.scene.add(trams.group); trams.place(0);
  }
  if (cast.gull) { const { group, gulls, flap } = life.birds, q = gulls.matrix.clone(); town.scene.add(group); for (let i = 0; i < cast.gull; i++) { const [x, z] = place(k++); q.makeRotationY(h).setPosition(x, terrain.ride(x, z, 60) + 1.6, z); gulls.setMatrixAt(i, q); flap.setX(i, 0.7 * Math.sin(i * 1.3)); } gulls.count = cast.gull; gulls.instanceMatrix.needsUpdate = flap.needsUpdate = true; }
}
