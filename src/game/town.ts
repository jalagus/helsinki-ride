// The one world and all that stands in it. It is loaded block by block round the player (`Stream`); beyond the blocks there is the rough world, which gives way where they come.
import * as THREE from 'three';
import { areaBy } from '../areas';
import { around, HALF, middleFor, STRAY } from '../world/around';
import { BLOCK, Blocks, type Everywhere, type Place } from '../world/blocks';
import { BlockScene, type Stuff } from '../world/blockDraw';
import { Boulders } from '../world/boulders';
import { Bounce } from '../world/bounce';
import { facadeMaterial } from '../world/buildings';
import { Grass } from '../world/grass';
import { GroundMap } from '../world/groundMap';
import { hangAs } from '../world/hung';
import { type Bore4, Lamplight } from '../world/lamplight';
import { Walls } from '../world/obstacles';
import type { Parts } from '../world/parts';
import { GroundCrew, unpackAll } from '../world/groundCrew';
import type { Packed } from '../world/packed';
import { loadBlock } from '../world/worldFiles';
import { emptyPool } from '../world/pool';
import { type Flora, Plants } from '../world/plants';
import type { Sketch } from '../world/sketch';
import { RoughWorld } from '../world/sketchDraw';
import type { Sky } from '../world/sky';
import { SkyView } from '../world/skyView';
import { sending, slim } from '../world/slim';
import { obstaclesOf } from '../world/standing';
import { nameOf, type Spot, Stream } from '../world/stream';
import { groundMaterial, type SurfaceUniforms } from '../world/surfaces';
import type { Terrain } from '../world/terrain';
import { Tracks } from '../world/tracks';
import { MIRRORED } from '../world/waterMirror';
import type { World } from '../world/data';
import { type Crown, crowns } from './cinema';
import type { Settings } from './settings';
import { groveOf } from './sound';
import type { PostQuality } from '../world/post';
import { gated } from '../world/gate';
import { type Facts } from '../world/facts';
import { FarShore, knownEdge } from '../world/farShore';
import type { Signals } from '../world/signals';

/** Where things are drawn finely and how far they show, by the quality of the picture. */
export interface Detail { quality: Settings['quality']; life: boolean; near: number; far: number; grass: Parameters<Grass['setRings']>[0]; post: PostQuality }

export interface Kit { renderer: THREE.WebGLRenderer; sky: Sky; noise: THREE.Texture; surfaces: SurfaceUniforms }

/** One block with its trees, its stones and what stops people there. */
class Quarter {
  /** Its materials are ready for a picture. Until they are, the rough world stands in for it. */
  ready = false; shown = false;
  /** Its trees, in the world's metres, and their crowns once somebody has asked for them. */
  crowns: Crown[] | null = null;
  constructor(readonly scene: BlockScene, private town: Town, private name: string, readonly trees: World['trees']) {}
  dispose() { const { town, name } = this; town.plants?.remove(name); town.boulders.remove(name); town.walls.remove(name); this.scene.classes.removeFromParent(); this.scene.roofs.removeFromParent(); this.scene.dispose(); }
}

export class Town {
  readonly scene = new THREE.Scene();
  readonly blocks: Blocks; readonly terrain: Terrain; readonly walls = new Walls(); readonly rough: RoughWorld; readonly stream: Stream<Quarter>;
  readonly tracks: Tracks; readonly around: GroundMap; readonly facade: THREE.MeshStandardMaterial; readonly boulders: Boulders; readonly open: SkyView; readonly time = { value: 0 };
  plants: Plants | null = null; grass!: Grass; lamplight!: Lamplight; bounce!: Bounce;
  private stuff: Stuff; private classes = new THREE.Group(); private roofs = new THREE.Group(); private roofScene = new THREE.Scene(); private detail?: Detail; private sky: Sky;

  constructor(readonly head: Everywhere, readonly sketch: Sketch, private facts: Facts, private kit: Kit) {
    emptyPool(); const { noise, surfaces, sky } = kit; this.sky = sky; this.blocks = new Blocks(head, sketch); this.terrain = this.blocks.ground; this.rough = new RoughWorld(sketch, noise);
    this.tracks = new Tracks(this.terrain); this.around = new GroundMap(this.classes); this.roofScene.add(this.roofs);
    const ground = groundMaterial(noise, surfaces, this.around.uniforms, this.tracks.uniforms); this.facade = facadeMaterial(noise, surfaces);
    this.stuff = { ground, facade: this.facade, rail: new THREE.MeshStandardMaterial({ color: '#59666b', roughness: 0.5, metalness: 0.4, side: THREE.DoubleSide }), noise, time: this.time };
    this.boulders = new Boulders([], this.terrain, ground); this.open = new SkyView(kit.renderer, { world: { half: HALF } } as never, this.roofs, () => 0, {});
    this.stream = new Stream<Quarter>(this.blocks, { fetch: (p) => loadBlock(p, head.stamp), ahead: (l) => this.ahead(l), ready: (p) => this.land.has(nameOf(p)), build: (p) => this.build(p), onCome: (p, q) => { this.waiting.push({ p, q }); }, onGo: (p, q) => this.gone(p, q) });
    this.scene.add(this.rough.group, this.boulders.group);
  }
  /** The light and the grass for a first picture; until then nothing of `scene` can be drawn. */
  *begin(x: number, z: number): Parts {
    const { renderer, noise } = this.kit, mid = middleFor(x, z), a = yield* around(this.blocks, this.sketch, mid), world = { ...a.data.world, lamps: [] } as unknown as World; hangAs(world, []);
    (yield* this.open.renew(renderer, a.data, this.roofs, (u, v) => this.terrain.ground(u, v), mid))(); yield; this.lamplight = new Lamplight(world, a.ground, this.open); this.lamplight.renew([], HALF, mid);
    this.bounce = new Bounce(renderer, a.data, this.sky, this.open); this.bounce.lamps = this.lamplight.map; yield;
    this.grass = new Grass({ ...a.data, world }, a.ground, this.around.uniforms, noise, this.terrain); this.grass.renew(a.data, a.ground, mid); this.mid = mid; this.scene.add(this.grass.group);
  }
  /** The trees need models and pictures of all kinds first, which take a while: they come when those are there. */
  set flora(f: Flora) {
    this.plants = new Plants(null, this.terrain, this.kit.surfaces, f); this.scene.add(this.plants.group); if (this.detail) this.show(this.detail);
    for (const { p } of this.stream.built.values()) this.planting.push(p);
  }
  private planting: Place[] = [];

  /** Ground that workers have made for blocks still to be built. */
  private land = new Map<string, Packed[] | null>(); private crew = new GroundCrew();
  private asked = new Set<string>();
  private ahead(near: readonly Place[]) {
    if (this.land.size > near.length) { const want = new Set(near.map(nameOf)); for (const k of this.land.keys()) if (!want.has(k)) this.land.delete(k); }
    for (const p of near) { const name = nameOf(p); if (this.asked.size >= 8) return; if (this.land.has(name) || this.asked.has(name)) continue; this.asked.add(name); void this.crew.ask(p).then((m) => { this.asked.delete(name); this.land.set(name, m); }); }
  }
  private *build(p: Place): Parts<Quarter> {
    const name = nameOf(p), made = this.land.get(name); this.land.delete(name); // now, as it is not kept for a block that is begun
    const { renderer } = this.kit, hand = areaBy(p.sheet.head.area).hand, [dx, dz] = p.sheet.head.at; this.blocks.plot(p); yield;
    this.walls.add(name, obstaclesOf(this.blocks.worldOf(p), p.sheet.blocks.get(p.key)!.things, this.blocks.of(p), hand), dx, dz); yield;
    const scene = yield* BlockScene.build(this.blocks, p, hand, this.stuff, made && unpackAll(made, this.stuff.ground)); yield* sending(renderer, scene.group); slim(scene.classes);
    yield* this.boulders.add(name, (p.sheet.blocks.get(p.key)!.things.stones ?? []).map(([x, z, r, turn, shape]) => ({ x, z, r, turn, shape })), this.blocks.of(p), dx, dz);
    if (this.plants) yield* this.plant(p);
    this.lamplight.reach(scene.group); this.reached(scene); yield; const q = new Quarter(scene, this, name, this.treesOf(p)); void (yield* this.compiled(scene.group)).then(() => { q.ready = true; }); return q;
  }
  private treesOf(p: Place) { const [dx, dz] = p.sheet.head.at; return (p.sheet.blocks.get(p.key)?.things.trees ?? []).map((t) => [t[0] + dx, t[1] + dz, ...t.slice(2)] as unknown as World['trees'][number]); }
  /** The far shore with its woods and houses, which takes the place of a rough one. */
  far: FarShore | null = null;
  *shore(): Parts {
    const { far, rim } = this.facts, rest: { rest?: Parts } = {}, f = new FarShore(far, knownEdge(rim), this.head.nodes, this.facade, this.plants!, this.kit.noise, rest); yield* rest.rest!; yield* sending(this.kit.renderer, f.group);
    f.group.traverse((o) => { if (o.layers.mask === 1) o.layers.enable(MIRRORED); }); this.lamplight.reach(f.group); yield; (yield* this.compiled(f.group)).then(() => { this.scene.add(f.group); this.rough.beyond.visible = false; this.far = f; if (this.detail) this.show(this.detail); this.light(this.sky); }, () => {});
  }

  /** Trees by squares of 40 m, for the sound of their leaves. */
  readonly groves = new Map<number, number>();
  private count(q: Quarter, by: 1 | -1) { for (const [x, z, kind] of q.trees) if (kind !== 'bush') { const k = groveOf(x, z); this.groves.set(k, (this.groves.get(k) ?? 0) + by); } }
  /** The crowns within 130 m of a place. */
  crowns(x: number, z: number): Crown[] {
    return [...this.stream.built.values()].filter(({ p, t }) => t.shown && Math.max(Math.abs(p.mx - x), Math.abs(p.mz - z)) < BLOCK / 2 + 130).flatMap(({ t }) => (t.crowns ??= crowns(t, this.terrain))).filter((c) => Math.hypot(c[0] - x, c[1] - z) < 130);
  }

  /** The traffic lights of all blocks that are here, as if they were one set. */
  readonly signals = {
    hold: (...[kind, at, reach, v]: Parameters<Signals['hold']>): number => {
      const here = at(0); let least = Infinity; for (const { p, t } of this.stream.built.values()) {
        if (!t.scene.props.signals.list.length || Math.max(Math.abs(p.mx - here.x), Math.abs(p.mz - here.z)) > BLOCK / 2 + reach + 40) continue; const [dx, dz] = p.sheet.head.at;
        least = Math.min(least, t.scene.props.signals.hold(kind, (s) => { const q = at(s); return { ...q, x: q.x - dx, z: q.z - dz }; }, reach, v));
      } return least;
    },
    update: (dt: number, x: number, z: number) => { for (const { p, t } of this.stream.built.values()) if (t.scene.props.signals.list.length) t.scene.props.signals.update(dt, x - p.sheet.head.at[0], z - p.sheet.head.at[1]); },
  };

  /** Is what stands at a place the real thing, and not the rough one? At sea there is nothing to wait for. */
  real(x: number, z: number) { const p = this.blocks.placeOf(x, z); return !p || !!this.stream.built.get(nameOf(p))?.t.shown; }
  /** The same for all within so many metres. */
  arrived(x: number, z: number, r: number): boolean { for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) if (!this.real(x + a * r, z + b * r)) return false; return r <= BLOCK || this.arrived(x, z, r / 2); }
  /** Is nothing small left to be made round the viewer? */
  calm = false;
  /** Hears when ground has come or gone. */
  onGround?: () => void;

  private *plant(p: Place): Parts {
    const { barriers = [] } = p.sheet.blocks.get(p.key)?.things ?? {}, [dx, dz] = p.sheet.head.at;
    yield* this.plants!.add(nameOf(p), { trees: this.treesOf(p), barriers: barriers.filter((b) => b.k === 'hedge').map((b) => ({ ...b, p: b.p.map(([x, z]): [number, number] => [x + dx, z + dz]) })) }, this.terrain);
  }
  /** Has the graphics card get ready for materials it does not know yet, beside the pictures. */
  private eye = new THREE.PerspectiveCamera(); private nowhere = new THREE.WebGLRenderTarget(1, 1);
  private *compiled(group: THREE.Object3D): Parts<Promise<unknown>> {
    const { renderer } = this.kit, made = new Set<unknown>(), all: THREE.Mesh[] = [], jobs: Promise<unknown>[] = []; this.eye.layers.enableAll();
    group.traverse((o) => { const m = o as THREE.Mesh; if (m.geometry) all.push(m); }); let from = performance.now();
    for (const m of all) {
      const kinds = [m.material].flat().map((k) => `${k.uuid} ${m instanceof THREE.InstancedMesh} ${m.receiveShadow}`); if (kinds.every((k) => made.has(k))) continue; kinds.forEach((k) => made.add(k));
      const was = renderer.getRenderTarget(), hung = m.parent, own = m.children; renderer.setRenderTarget(this.nowhere); m.children = []; try { jobs.push(renderer.compileAsync(m, this.eye, this.scene)); } finally { m.children = own; m.parent = hung; renderer.setRenderTarget(was); }
      if (performance.now() - from > 4) { yield; from = performance.now(); }
    }
    return Promise.all(jobs).catch(() => {}); // what cannot be made ready ahead is made with the picture
  }
  private waiting: { p: Spot; q: Quarter }[] = []; private moved = new THREE.Vector3();
  private unveil(p: Spot, q: Quarter) {
    const { scene } = q, { group } = scene; q.shown = true; group.traverse((o) => { if (o.layers.mask === 1 && !o.userData.pond) o.layers.enable(MIRRORED); }); for (const l of [scene.parts, scene.props.fences]) l.onAdd = (o) => o.traverse((m) => { if (m.layers.mask === 1) m.layers.enable(MIRRORED); });
    for (const s of scene.scenes) if (s.small) s.group.traverse((o) => { o.userData.small = true; });
    const reach = new THREE.Box3().setFromCenterAndSize(this.moved.set(p.mx, 50, p.mz), new THREE.Vector3(BLOCK + 80, 160, BLOCK + 80)), part = new THREE.Box3(), ball = new THREE.Sphere();
    group.traverse((o) => { const m = o as THREE.InstancedMesh, s = m.boundingSphere ?? m.geometry?.boundingSphere; if (s && s.radius > 0) reach.union(ball.copy(s).applyMatrix4(o.matrixWorld).getBoundingBox(part)); }); gated(group, () => reach);
    group.updateMatrixWorld = () => {}; this.classes.add(scene.classes); this.roofs.add(scene.roofs); this.scene.add(group); scene.props.light(this.sky.look.lamps); this.count(q, 1); this.swap(p);
  }
  private gone(p: Spot, q: Quarter) { this.waiting = this.waiting.filter((w) => w.q !== q); if (q.shown) { q.shown = false; this.count(q, -1); this.swap(p); } }
  /** Another stretch of ground is real, or is not any more. */
  private swap(p: Spot) {
    const x = p.x + p.sheet.head.at[0], z = p.z + p.sheet.head.at[1]; this.around.changed(x, z, BLOCK); this.stale = true; if (Math.max(Math.abs(p.mx - this.at.x), Math.abs(p.mz - this.at.z)) < 400) this.staleHere = true;
    this.rough.changed((u, v) => { const q = this.blocks.placeOf(u, v); return !!q && !!this.stream.built.get(nameOf(q))?.t.shown; }, x, z, x + BLOCK, z + BLOCK); this.onGround?.();
  }

  private mid: [number, number] = [0, 0]; private stale = false; private staleHere = false; private at = { x: 0, z: 0 }; private renewing: Parts | null = null; private rested = 0;
  /** Make light, lamps and grass ground anew for where the viewer is now; all of it changes in one frame. */
  private *renew(x: number, z: number): Parts {
    this.stale = this.staleHere = false; const mid = middleFor(x, z), a = yield* around(this.blocks, this.sketch, mid), put = yield* this.open.renew(this.kit.renderer, a.data, this.roofs, (u, v) => this.terrain.ground(u, v), mid); yield;
    const all = [...this.stream.built.values()].map((q) => q.t.scene), near = (b: Bore4) => Math.hypot(b[0].x - x, b[0].y - z), bores = all.flatMap((s) => s.bores).sort((p, q) => near(p) - near(q));
    put(); this.lamplight.renew(all.flatMap((s) => s.lamps), HALF, mid); this.lamplight.bores(bores); this.bounce.renew(a.data); this.bounce.lamps = this.lamplight.map; this.grass.renew(a.data, a.ground, mid); this.grass.bores(bores); this.mid = mid;
  }

  /** How much of it is drawn, and how finely. */
  show(d: Detail) {
    this.detail = d; const { plants, boulders } = this, low = d.quality === 'low';
    if (plants) { plants.grain = d.post.samples === 0; plants.nearDistance = d.near; plants.farDistance = d.far; } boulders.reach = Math.min(420, d.far * 0.18);
    if (this.far) this.far.share = low ? 0.4 : d.quality === 'medium' ? 0.7 : 1; this.grass.setRings(d.grass, d.near >= 70); for (const q of this.stream.built.values()) this.reached(q.t.scene); this.lamplight.reach(this.scene); this.bounce.on = !low;
  }
  private reached(s: BlockScene) { const d = this.detail; if (!d) return; s.props.leaves = d.far * 0.2; s.reeds.reach = d.grass.length ? 260 : 0; for (const q of s.scenes) if (q.reach !== undefined) q.reach = Math.min(150, d.near * 1.6); }
  /** What burns by the clock. */
  light({ look }: Sky) { this.facade.emissive.setScalar(look.windows); this.lamplight.power = look.lamps; if (this.far) this.far.night = look.lamps; for (const q of this.stream.built.values()) q.t.scene.props.light(look.lamps); }

  /** Before each picture: `budget` milliseconds may go into what is still to be made. */
  follow(eye: THREE.Vector3, clock: number, dt: number, budget: number) {
    const { renderer } = this.kit, { x, z } = eye, from = performance.now(); this.at = { x, z }; this.time.value = this.grass.time.value = clock;
    if (this.plants) { this.plants.time.value = clock; if (this.planting.length) { const p = this.planting.shift()!; if (this.stream.built.has(nameOf(p))) for (const w = this.plant(p); !w.next().done;); } }
    this.stream.update(x, z, clock, budget); { const i = this.waiting.findIndex((w) => w.q.ready); if (i >= 0) { const [{ p, q }] = this.waiting.splice(i, 1); this.unveil(p, q); } } let busy = !!this.plants?.woods.update(x, z);
    for (const { t: { scene } } of this.stream.built.values()) { scene.props.time.value = scene.reeds.time.value = clock; if (Math.hypot(scene.group.position.x + scene.place.x + BLOCK / 2 - x, scene.group.position.z + scene.place.z + BLOCK / 2 - z) < 700) busy = scene.update(x, z, busy ? undefined : renderer) || busy; }
    this.calm = !busy;
    // The light goes by what has come: now and then while more is coming, more often close by, and at once when the last of it is there.
    const settled = this.stream.settled(), strayed = Math.max(Math.abs(x - this.mid[0]), Math.abs(z - this.mid[1])) > STRAY;
    if (!this.renewing && (strayed || (this.stale && (settled || clock - this.rested > (this.staleHere ? 3 : 15))))) { this.renewing = this.renew(x, z); this.rested = clock; }
    while (this.renewing && performance.now() - from < budget * 1.5) if (this.renewing.next().done) this.renewing = null;
    this.plants?.update(eye); this.around.update(eye, renderer); this.grass.update(eye); this.boulders.update(x, z); this.rough.update(dt);
  }
  dispose() { this.crew.dispose(); this.stream.dismiss(); this.rough.group.removeFromParent(); }
  settled(x: number, z: number, within = 300) { return this.stream.settledAt(x, z, within) && !this.waiting.length && !this.renewing && !this.stale; }
}
