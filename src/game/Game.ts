// Owns the 3D scene and the ride. The interface talks to it through methods and `snapshot()`.
import * as THREE from 'three';
import { dropAhead, type MapData } from '../world/data';
import { Post } from '../world/post';
import { Sky, SKY_LOOKUP } from '../world/sky';
import { clockText, HOURS, pace, type TimeOfDay } from '../world/daylight';
import { dropLines } from '../world/cars';
import { FogBank, type Spot } from './fogBank';
import type { AreaId } from '../world/crossings';
import { crossed } from '../world/plane';
import { Company } from '../world/company';
import { draws, whole } from '../world/seams';
import { NextDoor, WANT } from './nextDoor';
import { shared } from '../world/shared';
import { idOf, type Spot as Report, viewOf } from '../report/spot';
import { noiseTexture, surfaceUniforms, type SurfaceUniforms } from '../world/surfaces';
import { eavesOf } from '../world/roofs';
import { inRing } from '../world/terrain';
import { surfaceTextures } from '../world/textures';
import { Waves } from '../world/waves';
import { WaterMirror, waterInView } from '../world/waterMirror';
import { BikeModel } from './bikeModel';
import { shapesAhead } from './shapesAhead';
import { STEP } from './life';
import { Sound } from './sound';
import { type Sight, startIn } from '../areas';
import { type Detail, type Kit, Land, type Step, STEPS, type Stop } from './land';
import { Borrowed } from '../world/lamplight';
import { restock } from './sculpt';
import { LASTS } from './cinema';
import type { Pedestrian } from './pedestrian';
import { HEAD, undress } from './person';
import { ASIDE, FOOT_DOWN, MOUNT_TIME } from './mount';
import { PACE, Stroll } from './stroll';
import { Route, type Offer, type Turn } from './roads';
import { EYE, type Pace } from './walker';
import { CAMERAS, type Camera, type Settings } from './settings';

/** What the game needs from the real bike. */
export interface BikeLink { connected: () => boolean; power: () => number; cadence: () => number; setGrade: (pct: number) => void }

export interface Snapshot {
  x: number; z: number; heading: number; speedKmh: number; powerW: number; cadence: number; grade: number; altitude: number;
  sight: Sight | null; distance: number; climb: number; seconds: number; joules: number; street?: string; follow: boolean; hour: string; dark: boolean; walking: boolean; bike: { x: number; z: number; near: boolean }; turn: Turn; turnIn: number | null; turnTo: Omit<Offer, 'distance'> | null; left: Offer | null; right: Offer | null; camera: Camera; fps: number;
}

/** Someone on their way over a bridge into another area: all that goes on there as if nothing had happened. Places are in the metres of the area that is left. */
export interface Carry {
  from: AreaId; to: AreaId; x: number; y: number; z: number; heading: number; speed: number; walking: boolean; tilt: number; bike: { x: number; z: number; heading: number };
  trip: { distance: number; climb: number; seconds: number; joules: number }; hour: number; lamp: boolean; cruise: boolean; power: number; cadence: number; pixels: number; grade: number;
}
const BUILDING = 0.3; // share of a frame's time for building the next area, 5 ms at least
const STEEPER = 4; // percent of slope by which the trainer's gradient may change at a time, twice a second
const TOLL = 900, STAY = 6000; // metres of detour that the way into the next area is worth avoiding for who only pedals, and to ride before being led back into the last one
const HURRY = 250, GIVE_UP = 3; // metres from a crossing at which the area behind it is built faster, and how often that may fail before the loading screen says why
const WIDEST = 1920; // pixels across the picture of a report
const LEAVING = 0.4; // seconds of fading out at a crossing behind which nothing is ready yet

const ROADS_ONLY = (e: { k: string }) => e.k !== 'service' && e.k !== 'path' && e.k !== 'footway' && e.k !== 'track';
const bearing = (deg: number) => Math.PI - (deg * Math.PI) / 180; // compass to game heading


/** Everything that hangs on `v` belongs to the game as a whole, not to one area. */
function keep(v: unknown, deep = 0) {
  if (!v || typeof v !== 'object' || shared.has(v) || deep > 4 || ArrayBuffer.isView(v) || v instanceof THREE.WebGLRenderer || v instanceof THREE.Scene) return; shared.add(v); for (const q of Object.values(v)) keep(q, deep + 1);
}

export class Game {
  /** The area the player is in, and all that stands there. */
  land!: Land;
  get area() { return this.land.area; }
  get data() { return this.land.data; }
  get map() { return this.land.map; }
  get rider() { return this.land.rider; }
  get walker() { return this.land.walker; }
  get terrain() { return this.land.terrain; }
  private get graph() { return this.land.graph; }
  private get obstacles() { return this.land.obstacles; }
  private get cinema() { return this.land.cinema; }
  private get life() { return this.land.life; }
  private get tracks() { return this.land.tracks; }
  /** Off the bike and on foot. */
  walking = false;
  mode: 'menu' | 'ride' | 'paused' = 'menu';
  private sound!: Sound;
  /** On-rails or free, as chosen; the rider in the menu always follows the road. */
  private roads = false;
  private veil = 0; // seconds of fading in still to go
  private reach = 1; // how much of the camera's usual distance has room
  private link: BikeLink | null = null;
  private renderer!: THREE.WebGLRenderer;
  private camera = new THREE.PerspectiveCamera(58, 1, 0.2, 9000);
  private sky!: Sky;
  private post!: Post;
  private waves!: Waves;
  private surfaces!: SurfaceUniforms;
  private bike!: BikeModel;
  private player!: Pedestrian; private stroller!: Pedestrian;
  /** Whoever is on foot in the picture: the player, or the one strolling behind the menu. */
  private get afoot() { return this.stroll ? this.stroller : this.player; }
  private view: Camera = 'behind';
  private eye = new THREE.Vector3();
  private look = new THREE.Vector3();
  private cut = true; // jump the camera instead of gliding
  private frame = 0;
  private last = 0;
  private clock = 0;
  private maxPixels = 2;
  private pixels = 1;
  private frames = { n: 0, t: 0, fps: 60 };
  private power = 0;
  private cadence = 0;
  private standing = false;
  private sentAt = 0; private felt = 0; // when the trainer last got a gradient, and which
  /** Set by the interface: keys and controller. */
  readonly keys = { pedal: false, sprint: false, cruise: false, left: false, right: false, brake: false };

  /** The same, for walking. */
  readonly pace: Pace = { ahead: 0, side: 0, run: false, turn: 0, tilt: 0 };

  private constructor(private canvas: HTMLCanvasElement, data: MapData) { this.land = new Land(data); this.wanted = this.land.area.starts[0].id; }

  /** Build the world step by step, so that the page can draw in between. `onStep` hears what is being made and how much of everything is done, 0 to 1. */
  static async create(canvas: HTMLCanvasElement, data: MapData, settings: Settings, onStep: (step: Step, done: number) => void, wanted = () => true): Promise<Game | null> {
    const g = new Game(canvas, data), all = STEPS.reduce((n, q) => n + q.share, 0);
    let rested = performance.now();
    try { for (const at of g.build(settings)) {
      if (at instanceof Promise) await at;
      else if (!at) { if (performance.now() - rested < 40) continue; await new Promise((r) => setTimeout(r, 0)); rested = performance.now(); }
      else { performance.mark(`step ${at[0]}`); const k = STEPS.findIndex((q) => q.id === at[0]); onStep(at[0], (STEPS.slice(0, k).reduce((n, q) => n + q.share, 0) + at[1] * STEPS[k].share) / all); await new Promise((r) => setTimeout(r, 0)); }
      if (!wanted()) { g.dispose(); return null; }
    } } catch (e) { g.dispose(); throw e; }
    g.sound.prepare();
    onStep('ready', 1);
    g.last = performance.now(); g.frame = requestAnimationFrame(g.tick);
    return g;
  }

  /** Stops before each of STEPS, and in the middle of long ones. */
  private *build(settings: Settings): Generator<Stop, void> {
    const { canvas, land } = this; restock(); undress(); const bodies = shapesAhead();
    yield ['land', 0];
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, reversedDepthBuffer: true, powerPreference: 'high-performance' });
    this.canvas.addEventListener('webglcontextlost', this.lost);
    // Values that are the same for a whole triangle come from its first corner. From the last, as is usual, a Mac's driver has to write every list of corners anew for each picture: gigabytes of it.
    { const first = this.renderer.getContext().getExtension('WEBGL_provoking_vertex'); first?.provokingVertexWEBGL(first.FIRST_VERTEX_CONVENTION_WEBGL); }
    this.renderer.toneMapping = THREE.NoToneMapping; // done at the end, in Post
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    const sky = this.sky = new Sky(land.scene, this.renderer), noise = noiseTexture();
    this.surfaces = surfaceUniforms(surfaceTextures(this.renderer), sky.dir);
    this.waves = new Waves();
    this.kit = { renderer: this.renderer, sky, noise, surfaces: this.surfaces, waves: this.waves, bodies };
    this.post = new Post(this.renderer, sky, noise, this.waves);
    const begin = land.area.starts.find((s) => s.id === settings.start) ?? land.area.starts[0];
    const making = land.build(this.kit, [begin.x, begin.z], () => { this.bike = new BikeModel(); this.player = this.bike.afoot(); this.stroller = this.bike.stroller(); return [this.bike.group, this.player.group, this.stroller.group]; });
    for (const at of making) yield at;
    this.player.onStep = this.stroller.onStep = (x, z, h, side, v) => this.tracks.foot(x, z, h, side, v);
    this.sound = new Sound(); this.sound.enter(land.data.world, land.terrain, land.area.hand.bells);
    land.scene.add(this.headlight, this.headlight.target);
    whole(...this.companions); for (const v of [this.kit, this.surfaces, noise, sky, this.waves]) keep(v);
    this.company = new Company(sky, this.headlight); this.doors = new NextDoor(this.kit, (come, go) => this.changed(come, go));
    this.mirrorAll(); this.enter(); this.guests = new Borrowed(land.lamplight, land.open);
    this.preview(settings.start);
    this.apply(settings);
    this.resize();
    window.addEventListener('resize', this.resize);
    yield ['look', 0]; // the graphics card gets its programs ready
    this.step(0.016); this.draw();
  }
  private company!: Company; private doors!: NextDoor;
  /** All areas that are there, the player's own first, and the others with what to add to a place here to have it there. */
  private get lands() { return [this.land, ...(this.doors?.ready ?? [])]; }
  private get besides() { return this.doors.ready.map((land) => ({ land, by: new THREE.Vector3(this.land.at[0] - land.at[0], 0, this.land.at[1] - land.at[1]) })); }
  /** What goes along with the player from area to area. */
  private get companions() { return [this.bike.group, this.player.group, this.stroller.group]; }

  /** A neighbour is there, or is about to go. */
  private changed(come: Land | null, go: Land | null) {
    if (come) { come.show(this.detail); come.light(this.sky); }
    this.enter(); if (go) { this.waves.forget(go.shelter); go.life.join({ mine: () => true, others: [] }); }
  }

  /** Over into an area next door that is already there. All goes on where it is; only the numbers change by which places are told. */
  private over(to: Land) {
    const from = this.land, by = [from.at[0] - to.at[0], from.at[1] - to.at[1]] as const, d = new THREE.Vector3(by[0], 0, by[1]), a = from.rider, r = to.rider, w = to.walker, v = from.walker, x = a.x + d.x, z = a.z + d.z;
    this.doors.swap(from, to); this.land = to; r.riderKg = a.riderKg;
    if (this.roads && !this.walking) { r.place(x, z, a.heading); r.carryOn(x, z, a.y); }
    else if (r.put(x, z, a.y, a.heading)) r.heading = a.heading; else { r.setFollow(false); Object.assign(r, { x, y: this.walking ? -60 : a.y, z, heading: a.heading }); }
    r.setFollow(this.roads); Object.assign(r, { speed: a.speed, grade: a.grade, lean: a.lean, distance: a.distance, climb: a.climb, seconds: a.seconds, joules: a.joules });
    if (this.walking) { w.place(v.x + d.x, v.z + d.z, v.y, v.heading); Object.assign(w, { tilt: v.tilt, vx: v.vx, vz: v.vz }); }
    for (const p of [this.camera.position, this.eye, this.look, this.was, this.headlight.position, this.headlight.target.position]) p.add(d); this.from?.at.add(d); this.afoot.shift(d.x, d.z); this.camera.updateMatrixWorld();
    this.guide = null; this.roofed = null; this.asked = -1; to.life.takeBirds(from.life, d.x, d.z); this.left.set(from.area.id, a.distance);
    to.scene.add(...this.companions, this.headlight, this.headlight.target); this.sound.enter(to.data.world, to.terrain, to.area.hand.bells);
    this.enter(by); this.onArea?.(to.area.id);
  }
  /** When the player left each area, by the metres ridden until then. */
  private picture = 0;
  private left = new Map<AreaId, number>();
  /** Share of a frame's time for the next area when the player is almost there; 0 if not. */
  private hurry = 0;
  /** The overview maps of the areas next door, with where their middle lies from here. */
  get maps() { return this.besides.map(({ land, by }) => ({ map: land.map, half: land.data.world.half, x: -by.x, z: -by.z })); }
  /** Called when the player has gone on into another area. */
  onArea?: (id: AreaId) => void;

  /** What all areas are built with. */
  private kit!: Kit;
  /** Light for the bike, the player and their lamp. */
  private guests!: Borrowed;

  /** Have the picture, the sea and the sound go by the area the player is in. */
  private enter(by?: readonly [number, number]) {
    const { land, post } = this; this.company.set(land, this.doors.ready);
    // One town: each area has its side of the seams, and someone who only pedals may be led on into the next.
    const all = this.lands; for (const l of all) {
      const ids = all.filter((o) => o !== l).map((o) => o.area.id); l.life.gulls.visible = l === land;
      l.life.join({ mine: (x, z) => draws(l.area.id, ids, x + l.at[0], z + l.at[1]), others: all.filter((o) => o !== l).map((o) => ({ life: o.life, dx: l.at[0] - o.at[0], dz: l.at[1] - o.at[1] })) });
    }
    land.graph.beyond = (to) => { const was = this.left.get(to); return this.doors.ready.some((l) => l.area.id === to) && (was === undefined || this.rider.distance - was > STAY) ? TOLL : null; };
    this.waves.enter(land.shelter, land.at, this.doors.ready.map((l) => ({ around: l.shelter, at: l.at }))); post.enter(land.data.world.half, land.at, land.open.uniforms, land.lamplight.map, this.waterHere(land), by);
  }

  setLink(link: BikeLink) { this.link = link; }

  private daylight?: TimeOfDay;
  /** On the rider's helmet. It comes on by itself when it gets dark and goes out in the morning; in between it is as the player leaves it. */
  private headlight = new THREE.SpotLight('#fff1dc', 0, 80, 0.66, 1, 1.5);
  private lampOn = false; private dark = false; private lit = 0;
  toggleLamp() { this.lampOn = !this.lampOn; }
  /** Time on the clock, in hours. */
  hour = HOURS.cycle;

  /** Set the clock, and everything that shines by it. */
  /** The lamp points where the head does: on foot where the player looks, on the bike down the road ahead. */
  private wear(dt: number) {
    const want = this.lampOn && this.mode !== 'menu' ? 1 : 0; this.lit += (want - this.lit) * (1 - Math.exp(-dt * 14)); if (Math.abs(want - this.lit) < 0.004) this.lit = want;
    const l = this.headlight, r = this.rider, at = l.position, to = l.target.position; l.intensity = this.lit * 230; this.bike.shine(this.lit); if (!this.lit) return;
    if (this.walking && !this.mounting) { this.camera.getWorldDirection(to); at.copy(this.camera.position); at.y += 0.12; to.y -= 0.05; to.multiplyScalar(10).add(at); }
    else { this.bike.group.updateMatrixWorld(); this.bike.lamp?.getWorldPosition(at); to.set(at.x + Math.sin(r.heading) * 10, at.y - 1.35 + Math.tan(Math.atan(r.grade / 100)) * 10, at.z + Math.cos(r.heading) * 10); at.x += Math.sin(r.heading) * 0.06; at.z += Math.cos(r.heading) * 0.06; }
    l.target.updateMatrixWorld();
  }

  setHour(hour: number, atOnce = true) {
    this.hour = ((hour % 24) + 24) % 24;
    this.sky.aim(this.hour);
    const on = this.sky.look.lamps, dark = on > 0.5; if (dark !== this.dark) { this.dark = dark; this.lampOn = dark; }
    this.post.lamps.power = on; for (const l of this.lands) l.light(this.sky);
    if (atOnce) { this.sky.repaint(); this.post.air.restart(); } else this.sky.follow();
  }
  /** The mirror in the water, and the level of the water in view. */
  private mirrorAll() {
    const mirror = new WaterMirror(this.sky, SKY_LOOKUP);
    // The player's own head, or all of them on the saddle, is kept out of their eyes' way, not out of the water.
    mirror.around = (on) => {
      for (const l of this.lands) l.plants.onlyPictures(on); if (this.mounting || this.mode === 'menu') return;
      if (this.walking) this.afoot.showHead(on || this.headSeen); else if (this.view === 'saddle') this.bike.showRider(on);
    };
    this.post.water = { mirror, level: () => null };
  }
  private waterHere = ({ terrain }: Land) => { const way = new THREE.Vector3(); return () => waterInView(this.camera.position, this.camera.getWorldDirection(way), Math.atan(Math.tan((this.camera.fov * Math.PI) / 360) * this.camera.aspect), (x, z) => (this.waves.at(x, z)[0] > 0 ? terrain.pond(x, z) ?? 0.02 : null)); };
  private headSeen = true;
  private quality?: Settings['quality']; private detail!: Detail;
  apply(s: Settings) {
    const q = {
      low: { px: 0.8, shadow: 1024, reach: 160, near: 35, far: 800, grass: [], post: { samples: 2, occlusion: false, reflections: false, bounce: false, steady: false, mirror: false } },
      medium: { px: 1, shadow: 2048, reach: 260, near: 55, far: 1200, grass: [{ step: 0.14, from: 0, to: 14, blades: 3 }, { step: 0.34, from: 10, to: 34, blades: 4 }], post: { samples: 0, occlusion: true, reflections: true, bounce: false, steady: true, mirror: false } },
      high: { px: 1.2, shadow: 3072, reach: 420, near: 75, far: 2400, grass: [{ step: 0.09, from: 0, to: 13, blades: 3 }, { step: 0.22, from: 9.5, to: 30, blades: 4 }, { step: 0.5, from: 22, to: 60, blades: 5 }], post: { samples: 0, occlusion: true, reflections: true, bounce: true, steady: true, mirror: true } },
      ultra: { px: 1.5, shadow: 4096, reach: 420, near: 110, far: 3200, grass: [{ step: 0.075, from: 0, to: 15, blades: 4 }, { step: 0.17, from: 11, to: 36, blades: 4 }, { step: 0.40, from: 28, to: 85, blades: 5 }], post: { samples: 0, occlusion: true, reflections: true, bounce: true, steady: true, mirror: true } },
    }[s.quality];
    this.surfaces.uDeep.value = s.quality === 'low' ? 0 : 1;
    // The size that was found to suit this machine stays until something else is asked for.
    const most = Math.min(window.devicePixelRatio, q.px); if (s.quality !== this.quality || most !== this.maxPixels) this.pixels = most;
    this.maxPixels = most;
    this.renderer.setPixelRatio(q.post.steady ? Math.min(window.devicePixelRatio, 2) : this.pixels);
    this.surfaces.uFine.value = q.post.steady ? 0.6 : 1;
    this.sky.shadows(q.shadow, q.reach);
    this.post.setQuality(q.post); this.detail = { ...q, quality: s.quality, life: s.life }; this.guests.reach(this.bike.group, this.player.group, this.stroller.group); for (const l of this.lands) l.show(this.detail);
    this.quality = s.quality;
    this.bike.setJersey(s.jersey);
    this.rider.riderKg = s.riderKg;
    this.roads = s.mode === 'road'; if (this.mode !== 'menu' && this.rider.setFollow(this.roads)) this.cutTo();
    this.sound.setVolume(s.sound);
    this.setCamera(s.camera);
    this.sky.wantAurora(s.aurora);
    if (s.daylight !== this.daylight) { this.daylight = s.daylight; this.setHour(HOURS[s.daylight]); }
    this.resize();
  }

  start(id: string) {
    this.onBike(true);
    this.goto(id);
    this.rider.setFollow(this.roads);
    this.rider.resetTrip();
  }
  private goto(id: string) { const s = startIn(this.area, id); this.moveTo(s.x, s.z, bearing(s.heading), s.path ? () => true : ROADS_ONLY); }

  private shown = ''; private next: string | null = null; private wanted: string;
  /** Show a starting place behind the menu. If another one is on, that fades out first. */
  preview(id: string) {
    this.wanted = id;
    if (this.shown === id && !this.next) return;
    if (!this.shown) this.film(id, true); else { this.next = id; this.cinema.leave(); }
  }
  private stroll: Stroll | null = null;
  private film(id: string, first: boolean) {
    const same = this.shown === id && !first; this.shown = id; this.next = null;
    const s = startIn(this.area, id);
    if (s.walk) {
      // On along the same way, or from its beginning when little of it is left.
      if (!same || !this.stroll || this.stroll.left < PACE * LASTS + 6) this.stroll = new Stroll(s.walk, (x, z, y) => this.terrain.stand(x, z, y));
      const [x, z, h] = s.walk.bike, r = this.rider; this.onBike(false); r.setFollow(false); r.x = x; r.z = z; r.y = this.terrain.ground(x, z); r.heading = h; r.lean = 0; this.cutTo();
      this.cinema.cut(this.stroll, this.sky.dir, !same, true, this.life.about()); return;
    }
    this.stroll = null; this.onBike(true);
    this.goto(id); this.rider.setFollow(true); this.rider.speed = Math.min(6.5, this.rider.calm); this.power = 165; this.cadence = 84;
    this.cinema.cut(this.rider, this.sky.dir, first, false, this.life.about());
  }
  /** The picture comes back after a jump, once the ground, fences and small parts of houses there have been made: it does not wait longer than two seconds for them. */
  private lift(dt: number) {
    const me = this.walking ? this.walker : this.rider; this.waited = this.veil > 0 ? this.waited + dt : 0;
    if (this.veil >= LEAVING && this.veil - dt < LEAVING && this.waited < 2.5 && !this.land.settled(me.x, me.z)) return;
    this.veil = Math.max(0, this.veil - dt);
  }
  private waited = 0;
  /** After a jump: the camera goes straight there, and the picture fades in. */
  private cutTo() { this.cut = true; this.veil = 0.5; }

  /** Go a little way from a sight, riding towards it with nothing in between. A ride goes on with its distance and time; from the main menu a new one begins. */
  visit(id: string) {
    const s = this.area.sights.find((q) => q.id === id)!, ways = (e: { k: string }) => e.k !== 'service';
    const trees = this.data.world.trees.filter((t) => t[2] !== 'bush' && Math.hypot(t[0] - s.x, t[1] - s.z) < 90);
    let best = { x: s.x, z: s.z, heading: 0, score: -9 };
    this.graph.edges.forEach((e, i) => {
      if (!ways(e) || e.t || !e.p.some(([x, z]) => Math.hypot(x - s.x, z - s.z) < 250)) return;
      for (let d = 2; d < this.graph.length[i]; d += 6) for (const dir of e.o ? [1] as const : [1, -1] as const) {
        const p = this.graph.pose({ edge: i, dir }, d), dx = s.x - p.x, dz = s.z - p.z, far = Math.hypot(dx, dz); if (far < 14 || far > 90) continue;
        const ahead = (dx * p.dx + dz * p.dz) / far; if (ahead < 0.5) continue;
        // The last metres to a building are its own walls.
        const hidden = trees.filter(([x, z]) => { const u = ((x - p.x) * dx + (z - p.z) * dz) / far; return u > 0 && u < far - 4 && Math.abs((x - p.x) * dz - (z - p.z) * dx) / far < 1 + u * 0.06; }).length;
        const score = ahead - Math.min(1.6, hidden * 0.4) + Math.min(1, (this.obstacles.sight(p.x, p.z, s.x, s.z, 0.1) * far + 12) / far) * 2.2 - Math.abs(far - 38) / 60; if (score > best.score) best = { x: p.x, z: p.z, heading: Math.atan2(p.dx, p.dz), score };
      }
    });
    this.onBike(true); this.rider.place(best.x, best.z, best.heading, ways); this.rider.setFollow(this.roads); this.cutTo(); if (this.mode === 'menu') this.rider.resetTrip();
  }

  /** The sight someone is at, if any: the closest one within its own distance. */
  private sightHere(x: number, z: number): Sight | null {
    let best: Sight | null = null, near = 1; for (const s of this.area.sights) { const d = Math.hypot(s.x - x, s.z - z) / s.near; if (d < near) { near = d; best = s; } } return best;
  }

  /** Sound may start only after a key or a click. */
  wake() { this.sound.start(); }

  /** Put the rider on the road nearest to a point on the map. */
  moveTo(x: number, z: number, heading = this.rider.heading, ways: (e: { k: string }) => boolean = ROADS_ONLY) {
    this.rider.place(x, z, heading, ways);
    this.power = this.cadence = 0; this.bike.settle(!this.walking && this.mode !== 'menu');
    this.cutTo();
    if (this.walking) this.beside();
  }

  /** Called when the player goes over into an area that could not be made ready, once the picture is dark. */
  onCross?: (c: Carry) => void;
  private leaving: { to: AreaId; t: number } | null = null; private asking = 0;
  /** Has the player gone over a seam? The other map is on its way long before that, so that there is less to wait for. */
  private border(dt: number) {
    const at = this.walking ? this.walker : this.rider;
    if (this.leaving) {
      const q = this.leaving, was = q.t; q.t += dt; if (was >= LEAVING || q.t < LEAVING) return;
      const r = this.rider, { distance, climb, seconds, joules } = r;
      this.onCross?.({ from: this.area.id, to: q.to, x: at.x, y: at.y, z: at.z, heading: at.heading, speed: r.speed, walking: this.walking, tilt: this.walker.tilt, bike: { x: r.x, z: r.z, heading: r.heading }, trip: { distance, climb, seconds, joules }, hour: this.hour, lamp: this.lampOn, cruise: this.keys.cruise, power: this.power, cadence: this.cadence, pixels: this.pixels, grade: r.grade }); return;
    }
    const over = this.mounting ? undefined : crossed(this.area.id, at.x, at.z), there = over && this.doors.ready.find((l) => l.area.id === over);
    if (there) { this.over(there); return; }
    if (over && this.doors.failures >= GIVE_UP) { this.leaving = { to: over, t: 0 }; return; }
    // The far side is not there yet: go on through fog until it is.
    const next = this.land.brink.nearest(at.x, at.z, HURRY)?.gate, missing = next && !this.doors.ready.some((l) => l.area.id === next.to);
    const back = this.mode === 'ride' && !this.mounting ? this.bank.update(dt, { x: at.x, y: at.y, z: at.z, heading: at.heading, speed: this.walking ? Math.hypot(this.walker.vx, this.walker.vz) : this.rider.speed }, missing ? next : null) : null; if (back) this.setBack(back);
    this.hurry = missing && this.doors.coming(next.to) ? (this.bank.thick > 0.9 ? 1 : 0.6) : 0;
    if ((this.asking -= dt) > 0) return; this.asking = 1;
    this.doors.mind(this.land, at.x, at.z); if (!this.land.brink.nearest(at.x, at.z, WANT * 1.5)) dropAhead();
  }
  /** Fog where two areas meet, on land or on a bridge, while the far side is not there yet. */
  private bank = new FogBank();
  /** Unseen in the fog: the same ride goes on a little further back. */
  private setBack(to: Spot) {
    const r = this.rider, w = this.walker;
    if (this.walking) { const { vx, vz, tilt } = w; w.place(to.x, to.z, to.y, w.heading); Object.assign(w, { vx, vz, tilt }); }
    else { const { speed, seconds, distance } = r; if (this.roads) { r.place(to.x, to.z, to.heading); r.carryOn(to.x, to.z, to.y); } else { Object.assign(r, to); r.lean = 0; } Object.assign(r, { speed, seconds, distance }); }
    this.cut = true;
  }
  /** Go on where someone came over a crossing; the places are in this area's metres by now. */
  arrive(c: Carry) {
    const r = this.rider, w = this.walker, y = this.terrain.deck(c.x, c.z) ?? c.y;
    this.setMode('ride'); this.setHour(c.hour); this.lampOn = c.lamp; this.lit = c.lamp ? 1 : 0; this.pixels = Math.min(this.maxPixels, c.pixels); this.resize();
    this.onBike(!c.walking);
    if (c.walking) {
      // The bike stays where it was left. If that is not on this map, it waits out of sight until it is called for.
      if (!r.put(c.bike.x, c.bike.z, this.terrain.deck(c.bike.x, c.bike.z) ?? this.terrain.ground(c.bike.x, c.bike.z), c.bike.heading)) { r.setFollow(false); Object.assign(r, { x: c.bike.x, y: -60, z: c.bike.z, heading: c.bike.heading }); }
      w.place(c.x, c.z, y, c.heading); w.tilt = c.tilt;
    } else {
      if (this.roads || !r.put(c.x, c.z, y, c.heading)) r.place(c.x, c.z, c.heading); else r.heading = c.heading;
      r.setFollow(this.roads); r.speed = c.speed; r.grade = this.felt = c.grade; this.power = c.power; this.cadence = c.cadence; this.keys.cruise = c.cruise; this.bike.settle(c.speed < 0.3);
    }
    Object.assign(r, c.trip); this.cutTo();
  }

  /** Back onto the nearest road or path, from anywhere. */
  toRoad() { if (this.walking) this.rider.place(this.walker.x, this.walker.z); else this.rider.place(this.rider.x, this.rider.z);
    this.cutTo();
    if (this.walking) this.beside();
  }

  /** Getting off (1) or on (-1), and how far off the bike the rider is by now, 0 to 1. */
  private mounting: { way: 1 | -1; t: number } | null = null;

  /** Step off, or get back on: where the bike stands if it is close, or else with the bike brought here. Returns whether now on foot. */
  hop(): boolean {
    const p = this.camera, resting = this.bike.resting;
    this.from = { at: p.position.clone(), turn: p.quaternion.clone(), fov: p.fov, left: 1 };
    if (this.walking) {
      const w = this.walker;
      // Riding freely, the bike comes to where the player stands.
      if (!this.nearBike()) { if (this.roads || !this.rider.put(w.x, w.z, w.y, w.heading)) this.rider.place(w.x, w.z, w.heading); }
      this.onBike(true);
      this.cut = true;
    } else {
      this.onBike(false);
      this.beside();
    }
    this.mount(resting);
    return this.walking;
  }

  /** Let the change just made be seen, unless the view is from the saddle or there is no room beside the bike. */
  private mount(resting: boolean) {
    const r = this.rider, w = this.walker, s = Math.sin(r.heading), c = Math.cos(r.heading), dx = w.x - r.x, dz = w.z - r.z, off = this.walking;
    if (this.view === 'saddle' || (off && Math.hypot(dx * c - dz * s - ASIDE.left, dx * s + dz * c - ASIDE.ahead) > 0.1)) return;
    this.mounting = { way: off ? 1 : -1, t: off ? (resting ? FOOT_DOWN : 0) : 1 };
    // Off the bike, the view stays behind until the leg is over.
    if (off) { this.player.showHead(true); this.from!.left = 1.75; } else { this.bike.showRider(false); this.player.group.visible = true; this.player.showHead(true); }
  }

  /** Done getting on or off. */
  private mounted() {
    if (!this.mounting) return;
    this.mounting = null; this.bike.park(this.walking); this.player.group.visible = this.walking && !this.stroll; this.bike.showRider(!this.walking && (this.view !== 'saddle' || this.mode === 'menu'));
  }

  private onBike(on: boolean) {
    this.mounting = null;
    this.walking = !on;
    this.rider.speed = this.power = this.cadence = 0;
    Object.assign(this.keys, { pedal: false, sprint: false, cruise: false, left: false, right: false, brake: false });
    if (!on) { this.felt = 0; this.link?.setGrade(0); }
    this.bike.park(!on); this.bike.settle(on);
    this.player.group.visible = !on && !this.stroll; this.stroller.group.visible = !on && !!this.stroll;
    this.bike.showRider(on && (this.view !== 'saddle' || this.mode === 'menu'));
  }

  /** Stand to the left of the bike, or to the right where there is no room. */
  private beside() {
    const r = this.rider, s = Math.sin(r.heading), c = Math.cos(r.heading), w = this.walker;
    w.place(r.x, r.z, r.y, r.heading);
    const free = [1, -1].map((k) => [r.x + c * ASIDE.left * k + s * ASIDE.ahead, r.z - s * ASIDE.left * k + c * ASIDE.ahead]).find(([x, z]) => w.fits(x, z));
    if (free) w.place(free[0], free[1], r.y, r.heading);
  }

  private nearBike() { return Math.hypot(this.walker.x - this.rider.x, this.walker.z - this.rider.z) < 6; }

  /** Look round from the bike with the mouse, in radians; the view swings back by itself. */
  peek(right: number, up: number) { const p = this.peeked; p.turn = Math.max(-2.6, Math.min(2.6, p.turn - right)); p.tilt = Math.max(-0.25, Math.min(0.7, p.tilt + up)); p.wait = 1.2; }
  private peeked = { turn: 0, tilt: 0, wait: 0 };

  steer(turn: Turn) { if (this.rider.follow) this.rider.route.ask(turn); }
  turnBack() { this.rider.turnBack(); }
  setCamera(c: Camera) { if (c !== this.view) this.cut = true; this.view = c; this.mounted(); this.bike.showRider((c !== 'saddle' || this.mode === 'menu') && !this.walking); }
  nextCamera(): Camera { this.setCamera(CAMERAS[(CAMERAS.indexOf(this.view) + 1) % CAMERAS.length]); return this.view; }

  setMode(m: Game['mode']) {
    if (m === this.mode) return;
    this.mounted();
    if (m === 'menu' && this.walking) this.onBike(true);
    if (this.mode === 'menu' || m === 'menu') { this.cutTo(); this.shown = ''; this.next = null; this.post.focus.blur = 0; }
    if (this.mode === 'menu') { this.stroll = null; if (this.walking) this.onBike(true); this.rider.setFollow(this.roads); }
    Object.assign(this.pace, { ahead: 0, side: 0, run: false, turn: 0, tilt: 0 });
    if (m !== 'paused' && this.mode !== 'paused') this.cut = true;
    this.mode = m; this.bike.showRider(!this.walking && (m === 'menu' || this.view !== 'saddle'));
    Object.assign(this.keys, { pedal: false, sprint: false, left: false, right: false, brake: false, ...(m === 'menu' ? { cruise: false } : {}) });
    if (m !== 'ride') { this.felt = 0; this.link?.setGrade(0); }
  }

  snapshot(): Snapshot {
    const r = this.rider, on = this.walking, at = on ? this.walker : r; if (!on && !r.follow) this.signs();
    const road = r.follow ? r.route : this.guide;
    return {
      x: at.x, z: at.z, heading: at.heading, speedKmh: at.speed * 3.6, hour: clockText(this.hour), dark: this.dark, walking: on, bike: { x: r.x, z: r.z, near: this.nearBike() }, powerW: this.power, cadence: this.cadence, grade: r.grade, altitude: r.y,
      sight: this.sightHere(at.x, at.z), distance: r.distance, climb: r.climb, seconds: r.seconds, joules: r.joules, street: on ? this.streetAt(this.walker.x, this.walker.z) : r.follow ? r.street : this.along, follow: r.follow,
      turn: r.follow ? r.route.turn : null, turnIn: r.follow ? r.route.turnIn : null,
      turnTo: r.follow ? r.route.turnTo : null, left: road?.offer('left') ?? null, right: road?.offer('right') ?? null, camera: this.view, fps: this.frames.fps,
    };
  }

  /** The named street at a place, or next to it. */
  private streetAt(x: number, z: number) {
    const n = this.graph.nearest(x, z, (e) => !!e.n);
    return n.distance < 18 ? this.graph.edges[n.edge].n : undefined;
  }

  dispose() {
    cancelAnimationFrame(this.frame);
    window.removeEventListener('resize', this.resize);
    // Left in the middle of being built, some of it may not be there yet.
    this.land.dismiss(); this.doors?.dispose(); this.company?.dispose(); this.sound?.dispose();
    this.post?.dispose(); this.sky?.aurora.dispose();
    this.land.scene.traverse((o) => {
      if (o instanceof THREE.InstancedMesh || o instanceof THREE.SkinnedMesh) o.dispose();
      if (!(o instanceof THREE.Mesh || o instanceof THREE.Points || o instanceof THREE.LineSegments)) return;
      o.geometry.dispose(); for (const m of [o.material].flat() as THREE.Material[]) { for (const v of Object.values(m)) if (v instanceof THREE.Texture) v.dispose(); m.dispose(); }
    });
    // Dropping the whole context frees what nobody keeps a list of: painted textures, shadow maps, programs. The canvas cannot be used again.
    dropLines(); this.canvas.removeEventListener('webglcontextlost', this.lost); this.renderer?.dispose(); this.renderer?.forceContextLoss();
    // The page's own functions may remember a game for a while after it is over. A map is a gigabyte, so nothing of it may hang on that.
    for (const k of Object.keys(this)) delete (this as Record<string, unknown>)[k];
  }

  /** Called when the graphics card has dropped everything, as after a crash of its driver. Much is painted only once at start, so the page has to be loaded again. */
  onLost?: () => void;
  private lost = () => { cancelAnimationFrame(this.frame); this.frame = 0; this.sound?.dispose(); this.onLost?.(); };

  private resize = () => {
    const w = this.canvas.clientWidth || window.innerWidth, h = this.canvas.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h, false);
    const px = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    const k = Math.min(1, this.pixels / this.renderer.getPixelRatio());
    this.post.setSize(Math.round(px.x * k), Math.round(px.y * k), px.x, px.y);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  };

  private tick = (now: number) => {
    this.frame = requestAnimationFrame(this.tick);
    const dt = Math.max(0, Math.min(0.1, (now - this.last) / 1000 || 0.016)); // the first frame can be stamped earlier than the end of loading
    const took = now - this.last; this.measure(took);
    this.last = now;
    this.step(dt);
    this.draw();
    this.doors.work(this.hurry ? Math.max(12, Math.min(120, took * this.hurry)) : Math.max(5, Math.min(30, took * BUILDING)));
  };

  /** Someone waits for the next picture: it can be read only right after it was drawn. */
  private taker: ((c: HTMLCanvasElement) => void) | null = null;
  /** What is seen now, as a report: where it is and its picture, at most `WIDEST` pixels wide. */
  async report(now = new Date()): Promise<{ spot: Report; picture: Blob }> {
    const me = this.walking ? this.walker : this.rider, s = this.snapshot(), quality = this.quality ?? '', c = this.camera;
    const spot: Report = { id: idOf(now), area: this.area.id, street: s.street ?? null, walking: this.walking, x: +me.x.toFixed(2), y: +me.y.toFixed(2), z: +me.z.toFixed(2), heading: +me.heading.toFixed(4), hour: +this.hour.toFixed(2), quality, screen: [this.canvas.width, this.canvas.height], version: __VERSION__,
      ...viewOf(c.position, c.getWorldDirection(new THREE.Vector3()), c.fov, this.hour, (x, z) => this.terrain.ground(x, z)) };
    const picture = await new Promise<Blob>((ok, no) => {
      const late = setTimeout(() => { this.taker = null; no(new Error('no picture was drawn')); }, 5000);
      this.taker = (from) => { clearTimeout(late); const k = Math.min(1, WIDEST / from.width), to = document.createElement('canvas'); to.width = Math.round(from.width * k); to.height = Math.round(from.height * k); to.getContext('2d')!.drawImage(from, 0, 0, to.width, to.height); 
        // Packed at once: `toBlob` waits until the page has nothing else to do, which takes seconds during a ride.
        const [, packed] = to.toDataURL('image/jpeg', 0.9).split(';base64,'); if (packed) ok(new Blob([Uint8Array.from(atob(packed), (c) => c.charCodeAt(0))], { type: 'image/jpeg' })); else no(new Error('the picture could not be packed')); };
    });
    return { spot, picture };
  }

  private draw() { this.post.bank = this.mode === 'menu' ? 0 : 0.10 * this.bank.thick ** 2 + 0.9 * this.bank.wisp ** 2; this.post.dark = this.mode === 'menu' ? this.cinema.dark : Math.min(1, Math.max(this.veil, this.leaving?.t ?? 0) / LEAVING); this.post.render(this.company, this.camera, this.clock, this.walking || this.mounting ? this.afoot.group : this.bike.tilt); if (this.taker) { const take = this.taker; this.taker = null; take(this.canvas); } }

  /** Advance the ride and the view. Public so a test can run it without waiting for frames. */
  step(dt: number) {
    this.clock += dt; this.lift(dt);
    if (this.daylight === 'cycle' && this.mode !== 'paused') this.setHour(this.hour + dt * pace(this.hour), false);
    const r = this.rider, film = this.mode === 'menu', moving = (film || this.mode === 'ride') && !this.walking;
    if (film) this.perform(dt); else if (this.mounting) {
      // For about a second nobody rides or walks; setting off cuts the last step short.
      const m = this.mounting; if (this.mode === 'ride') m.t += (m.way * dt) / MOUNT_TIME; this.bike.park(m.t > 0.6);
      if (m.t >= 1 || (m.way < 0 && m.t <= FOOT_DOWN) || (m.way > 0 && m.t > 0.85 && (this.pace.ahead || this.pace.side))) this.mounted();
    } else if (moving) this.pedal(dt); else if (this.mode === 'ride') this.walker.update(dt, this.pace);
    if (this.mode === 'ride') this.border(dt);
    this.bike.group.position.set(r.x, r.y, r.z);
    this.bike.group.rotation.y = r.heading;
    if (this.mode !== 'paused') {
      // Riders stand up to sprint, and sit down again a little below the power they stood up at.
      const perKg = moving ? this.power / this.rider.riderKg : 0;
      this.standing = moving && this.cadence > 30 && perKg > (this.standing ? 4.2 : 5.2);
      this.bike.update(dt, { hard: Math.max(0, Math.min(1, (perKg - 1.2) / 4)), stand: this.standing, rest: !this.walking, ground: (left, on) => { const s = Math.sin(r.heading), c = Math.cos(r.heading); return this.terrain.ride(r.x + c * left + s * on, r.z - s * left + c * on, r.y) - r.y; }, speed: moving ? r.pace : 0, cadence: moving ? this.cadence : 0, lean: this.walking ? 0.16 * Math.min(1, (this.mounting?.t ?? 1) / FOOT_DOWN) : r.lean, pitch: Math.atan(r.grade / 100), steer: this.walking ? (this.mounting && this.mounting.t < 0.7 ? 0 : 0.25) : Math.max(-0.5, Math.min(0.5, r.lean * 0.35 - (r.follow ? 0 : r.steer * 0.25))) });
      if (this.mounting) this.player.mount(dt, this.mounting.t, r, ASIDE.left, ASIDE.ahead - 0.12, (x, z) => this.terrain.foot(x, z, r.y));
      else if (this.walking) this.afoot.update(dt, this.walker, (x, z) => this.terrain.foot(x, z, this.walker.y));
      this.place(dt);
    }
    this.land.plants.room.value = this.walking || this.mode === 'menu' ? 0.7 : 4; // the camera rides 4.6 m behind
    this.land.follow(this.camera.position, this.clock, this.renderer);
    for (const { land: l, by } of this.besides) { l.plants.room.value = 4; l.follow(this.moved.copy(this.camera.position).add(by), this.clock, this.renderer); }
    if (moving) { const s = Math.sin(r.heading) * 0.5, c = Math.cos(r.heading) * 0.5; this.tracks.wheel(1, r.x + s, r.z + c); this.tracks.wheel(2, r.x - s, r.z - c); }
    this.tracks.update(this.mode === 'paused' ? 0 : dt, this.walking ? this.walker : r, this.renderer);
    const me = this.walking ? this.walker : r;
    const left = this.walking ? { x: r.x, z: r.z, heading: r.heading } : null, to = this.camera.getWorldDirection(this.moved), look = Math.atan2(to.x, to.z);
    const seen = { frame: ++this.picture, x: me.x, z: me.z, speed: me.speed, heading: me.heading, walking: this.walking, eye: this.camera.position, look, bike: left, path: this.walking ? undefined : this.path() }; this.land.live(this.mode === 'paused' ? 0 : dt, seen);
    const wakes: ReturnType<Land['sailing']['update']> = [], paddlers: (readonly number[])[] = [], facing = this.camera.getWorldDirection(new THREE.Vector3());
    for (const { land: l, by } of this.besides) { this.waves.from = [-by.x, -by.z]; const on = <T extends { x: number; z: number }>(p: T): T => ({ ...p, x: p.x + by.x, z: p.z + by.z }), eye = this.camera.position.clone().add(by); l.live(this.mode === 'paused' ? 0 : dt, { ...on(seen), eye, bike: left && on(left), path: seen.path?.map(on) }); wakes.push(...l.sailing.update(this.clock, eye, facing).map((w) => ({ ...w, x: w.x - by.x, z: w.z - by.z }))); if (l.life.amount) paddlers.push(...l.life.fowl.swimmers.map(([x, z, ...rest]) => [x - by.x, z - by.z, ...rest])); l.bounce.update(eye, this.post.lamps.power); }
    this.waves.from = [0, 0];
    if (this.life.amount && this.mode === 'ride') this.keepOff();
    this.sound.update(dt, { x: me.x, y: me.y, z: me.z, heading: me.heading, speed: me.speed, cadence: this.cadence, power: this.power, walking: this.walking, braking: this.keys.brake, strides: this.afoot.strides, hour: this.hour, duck: this.life.amount ? this.life.fowl.nearest : null, cars: this.life.heard(me.x, me.z), paused: this.mode === 'paused' });
    this.camera.updateMatrixWorld(); this.wear(dt);
    this.company.update(dt); const eye = this.camera.position; this.post.paddlers = this.life.amount ? [...this.life.fowl.swimmers, ...paddlers].sort((a, b) => Math.hypot(a[0] - eye.x, a[1] - eye.z) - Math.hypot(b[0] - eye.x, b[1] - eye.z)) : [];
    this.post.rollers = [...(this.life.amount ? this.life.bodies().filter((b) => b.half[0] > 0.5) : []), ...this.life.heavy].map((b) => ({ x: b.x, z: b.z, heading: b.heading, half: b.half, y: this.terrain.deck(b.x, b.z) ?? this.terrain.street(b.x, b.z), tall: b.half[0] > 3 ? 4 : 1.8 }));
    this.post.wakes = [...this.land.sailing.update(this.clock, this.camera.position, facing), ...wakes].sort((a, b) => a.far - b.far);
    this.sky.update(this.camera.position, dt);
    this.land.bounce.update(this.camera.position, this.post.lamps.power); this.guests.follow(this.land.lamplight);
  }

  /** Moving cars are solid for someone walking or riding freely. On the road the cars see to it themselves. */
  private keepOff() {
    const r = this.rider, p = this.moved;
    if (this.walking) { if (this.life.bump(this.walker.x, this.walker.z, 0.28, p) && this.walker.fits(this.walker.x + p.x, this.walker.z + p.z)) { this.walker.x += p.x; this.walker.z += p.z; } return; }
    if (r.follow) return;
    const s = Math.sin(r.heading), c = Math.cos(r.heading);
    for (const at of [0.7, 0, -0.7]) if (this.life.bump(r.x + s * at, r.z + c * at, 0.25, p)) {
      if (!this.obstacles.push(r.x + p.x, r.z + p.z, 0.25, { x: 0, z: 0 }, r.y)) { r.x += p.x; r.z += p.z; }
      if (p.x * s + p.z * c < 0) r.speed *= 0.6;
    }
  }

  /** The rider in the menu rides by themselves. */
  private perform(dt: number) {
    if (this.cinema.over || !this.shown) this.film(this.next ?? (this.shown || this.wanted), !!this.next || !this.shown);
    const s = this.stroll, w = this.walker; if (s) { s.update(dt); w.x = s.x; w.y = s.y; w.z = s.z; w.heading = s.heading; w.tilt = 0; w.vx = Math.sin(s.heading) * s.speed; w.vz = Math.cos(s.heading) * s.speed; return; }
    // Slow for corners, as anyone out for a pleasant ride would.
    const calm = this.rider.calm, n = Math.ceil(dt / 0.034); for (let i = 0; i < n; i++) this.rider.update(dt / n, { powerW: this.power, steer: 0, brake: this.rider.speed > 7.5 ? 0.15 : this.rider.speed > calm ? 0.4 : 0 });
  }

  /** Riding freely, the signs still tell where the next streets lead: as they would for someone following the road here. */
  private guide: Route | null = null; private along?: string; private asked = -1;
  private signs() {
    const r = this.rider; if (Math.abs(this.clock - this.asked) < 0.4) return; this.asked = this.clock;
    const n = this.graph.nearest(r.x, r.z), e = this.graph.edges[n.edge], p = this.graph.pose({ edge: n.edge, dir: 1 }, n.s), with_ = p.dx * Math.sin(r.heading) + p.dz * Math.cos(r.heading);
    this.guide = n.distance < e.w / 2 + 3 && Math.abs(with_) > 0.75 && !(e.o && with_ < 0 && r.speed < 1) ? new Route(this.graph, r.x, r.z, r.heading) : null;
    this.along = this.streetAt(r.x, r.z);
  }

  private pedal(dt: number) {
    const k = this.keys, real = this.link?.connected() ?? false;
    if (real) {
      this.power = this.link!.power();
      this.cadence = this.link!.cadence();
    } else {
      const want = k.sprint ? 520 : k.pedal || k.cruise ? 190 : 0;
      this.power += (want - this.power) * Math.min(1, dt * 2.5);
      if (!want && this.power < 3) this.power = 0;
      this.cadence += ((want ? (k.sprint ? 108 : 86) : 0) - this.cadence) * Math.min(1, dt * 3);
    }
    const steer = (k.right ? 1 : 0) - (k.left ? 1 : 0);
    // Small steps keep steering and collisions honest when frames are slow.
    const n = Math.ceil(dt / 0.034), r = this.rider, me = { x: r.x, z: r.z, speed: r.speed, heading: r.heading, walking: false };
    r.dodge = this.life.amount ? this.life.dodge(me, r.swung) : 0;
    // On the road the bike eases off by itself behind whoever cannot be passed.
    const hold = this.life.amount && r.follow ? this.life.hold({ ...me, path: this.path() }) : Infinity;
    for (let i = 0; i < n; i++) { const over = r.speed - hold; if (hold < 0.1 && r.speed < 1) r.speed = Math.max(0, r.speed - (6 * dt) / n); r.update(dt / n, { powerW: over > 0 || hold < 0.1 ? 0 : this.power, steer, brake: k.brake ? 1 : over > 0 ? Math.min(1, 0.3 + 0.5 * over) : 0 }); }
    if (real && this.clock - this.sentAt > 0.5) {
      this.sentAt = this.clock;
      // In small steps, also after a jump to another place: pedals must never lock up or give way.
      this.felt += Math.max(-STEEPER, Math.min(STEEPER, r.grade - this.felt)); this.link!.setGrade(Math.round(this.felt * 5) / 5);
    }
  }
  /** Where the rider will be in the next seconds. */
  private path() { return Array.from({ length: 11 }, (_, k) => this.rider.foresee(k * STEP)); }

  /** Where the picture came from when stepping on or off, and how much of the way is left. */
  private from: { at: THREE.Vector3; turn: THREE.Quaternion; fov: number; left: number } | null = null;

  private place(dt: number) {
    const c = this.camera, f = this.from, eyes = new THREE.Vector3();
    let fov = 58;
    if (this.walking && this.mode !== 'menu') {
      const w = this.walker, flat = Math.cos(w.tilt);
      fov = 66;
      // Bending the neck moves the eyes forwards and down.
      const s = Math.sin(w.heading), k = Math.cos(w.heading), on = 0.17 * Math.max(0, -Math.sin(w.tilt)), b = this.afoot.bob, x = w.x + s * on + k * b.x * 0.6, z = w.z + k * on - s * b.x * 0.6, y = w.y + EYE - on * 0.3 + Math.max(-0.05, Math.min(0.05, b.y * 0.7)); // the eyes even out part of the step
      eyes.set(x, y, z); c.position.copy(eyes);
      c.up.set(0, 1, 0);
      c.lookAt(x + s * flat, y + Math.sin(w.tilt), z + k * flat);
    } else if (this.mode === 'menu') {
      this.cinema.mind(this.life.about()); const q = this.cinema.shot(dt, this.stroll ?? this.rider); fov = q.fov; this.from = null;
      c.up.set(0, 1, 0); c.position.set(...q.eye); c.lookAt(...q.look); this.post.focus = { at: q.focus, blur: q.blur }; this.cut = true;
    } else this.chase(dt);
    if (f) {
      f.left -= dt / 0.7;
      if (f.left <= 0 || f.at.distanceTo(c.position) > 25) this.from = null;
      else {
        const l = Math.min(1, f.left), k = l * l * (3 - 2 * l);
        // Down over the shoulder and helmet, not through them.
        const over = this.walking ? Math.min(0.9, 0.17 * f.at.distanceTo(c.position)) * Math.sin(Math.PI * l) ** 2 : 0;
        c.position.lerp(f.at, k); c.position.y += over; c.quaternion.slerp(f.turn, k); fov += (f.fov - fov) * k;
      }
    }
    if (this.mounting && !this.walking) this.player.showHead(this.player.body.bones[HEAD].getWorldPosition(eyes).distanceTo(c.position) > 0.5);
    if (this.walking) this.afoot.showHead((this.headSeen = this.mode === 'menu' || c.position.distanceTo(eyes) > 0.42));
    if (Math.abs(c.fov - fov) > 0.01) { c.fov = fov; c.updateProjectionMatrix(); }
  }

  private get canopies() { return (this.roofed ??= (this.data.world.roofs ?? []).map((q) => { const low = eavesOf(q, this.terrain); return { low, high: low + (q.r === 'gabled' ? 1.6 : 0.8), p: q.p }; })); }
  private roofed: { low: number; high: number; p: [number, number][] }[] | null = null;
  private chase(dt: number) {
    const r = this.rider, s = Math.sin(r.heading), c = Math.cos(r.heading);
    const eye = new THREE.Vector3(), look = new THREE.Vector3();
    let quick = 6;
    const p = this.peeked; if ((p.wait -= dt) < 0) { const k = Math.exp(-dt * 3); p.turn *= k; p.tilt *= k; }
    const ps = Math.sin(r.heading + p.turn), pc = Math.cos(r.heading + p.turn);
    if (this.view === 'saddle') {
      eye.set(r.x + s * 0.12, r.y + 1.62, r.z + c * 0.12);
      look.set(r.x + ps * 12, r.y + 0.9 + r.grade * 0.1 - p.tilt * 12, r.z + pc * 12);
      quick = 100;
    } else if (this.view === 'side') {
      eye.set(r.x + c * 4.2 + s * 1.2, r.y + 1.3, r.z - s * 4.2 + c * 1.2);
      look.set(r.x, r.y + 0.95, r.z);
      quick = 9;
    } else {
      const [back, up] = this.view === 'far' ? [9.5, 4.2] : [4.6, 2.25];
      eye.set(r.x - ps * back, r.y + up - (r.grade / 100) * back * 0.6 + p.tilt * back, r.z - pc * back);
      look.set(r.x + ps * 5, r.y + 1.05 + r.grade * 0.03 - p.tilt * 3, r.z + pc * 5);
      if (Math.abs(p.turn) > 0.02) quick = 14;
    }
    {
      eye.y = Math.max(eye.y, this.terrain.ride(eye.x, eye.z, r.y) + 0.5);
      const bore = this.terrain.bore(eye.x, eye.z, r.y);
      if (bore) eye.y = Math.min(eye.y, bore.u.c - 0.25);
    }
    // Follow the position tightly but let the direction trail, which reads as smooth steering.
    const k = this.cut ? 1 : 1 - Math.exp(-dt * quick);
    this.moved.set(r.x, r.y, r.z).sub(this.was);
    if (!this.cut && this.mode === 'ride') { this.eye.add(this.moved); this.look.add(this.moved); }
    this.was.set(r.x, r.y, r.z);
    this.eye.lerp(eye, k); this.look.lerp(look, k);
    this.camera.position.copy(this.eye);
    if (this.view !== 'saddle' && !this.terrain.onDeck(r.x, r.z, r.y)) {
      // Never look out from inside a house: come closer at once, move back gently.
      // With a wall right behind, that is straight above the helmet.
      const room = Math.max(0.02, this.obstacles.sight(r.x, r.z, this.eye.x, this.eye.z, 0.35));
      this.reach = room < this.reach || this.cut ? room : this.reach + (room - this.reach) * (1 - Math.exp(-dt * 2.5));
      this.camera.position.set(r.x + (this.eye.x - r.x) * this.reach, this.eye.y, r.z + (this.eye.z - r.z) * this.reach);
    }
    if (this.view !== 'saddle') {
      const at = this.camera.position, inside = this.terrain.bore(r.x, r.z, r.y);
      if (inside) {
        // Below an embankment, stay between its walls and under its ceiling.
        const [q, t] = inside.local(at.x, at.z), h = inside.u.w / 2 - 0.4;
        if (q > -1 && q < inside.len + 1) { if (Math.abs(t) > h) [at.x, at.z] = inside.at(q, Math.max(-h, Math.min(h, t))); at.y = Math.min(at.y, inside.u.c - 0.25); }
      } else {
        // Pass beside trunks and posts, not through them.
        const by = this.obstacles.round(at.x, at.z, s, c, 0.45, 2.4), x = at.x + c * by, z = at.z - s * by;
        if (by && (this.terrain.onDeck(r.x, r.z, r.y) || !this.obstacles.push(x, z, 0.3, { x: 0, z: 0 }))) { at.x = x; at.z = z; }
      }
      // Nor inside the roof of a carport or a canopy: under it, as the rider is.
      for (const { low, high, p } of this.canopies) if (at.y > low - 0.3 && at.y < high + 0.2 && r.y < low && inRing(at.x, at.z, p)) at.y = low - 0.3;
      at.y = Math.max(at.y, this.terrain.ride(at.x, at.z, r.y) + 0.35);
    }
    this.cut = false;
    this.camera.up.set(0, 1, 0);
    if (this.mode === 'ride' && this.view === 'saddle') this.camera.up.set(c * r.lean * 0.6, 1, -s * r.lean * 0.6).normalize();
    this.camera.lookAt(this.look);
  }
  private was = new THREE.Vector3();
  private moved = new THREE.Vector3();

  /** Lower the resolution when frames take too long, and raise it again when there is room. */
  private measure(ms: number) {
    if (ms > 250) return; // a hidden tab or a hitch, not a slow scene
    const f = this.frames;
    f.n++; f.t += ms;
    if (f.t < 1500) return;
    f.fps = Math.round((f.n * 1000) / f.t);
    f.n = f.t = 0;
    const [slow, fast] = this.quality === 'ultra' ? [27, 40] : [45, 57], next = f.fps < slow ? this.pixels * 0.85 : f.fps > fast ? this.pixels * 1.08 : this.pixels;
    const px = Math.max(Math.min(0.75, this.maxPixels), Math.min(this.maxPixels, next));
    if (Math.abs(px - this.pixels) < 0.02) return;
    this.pixels = px;
    if (this.quality === 'low') this.renderer.setPixelRatio(px);
    this.resize();
  }
}
