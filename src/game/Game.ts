// Owns the 3D scene and the ride. The interface talks to it through methods and `snapshot()`.
import * as THREE from 'three';
import { Post } from '../world/post';
import { Sky, SKY_LOOKUP } from '../world/sky';
import { clockText, HOURS, pace, type TimeOfDay } from '../world/daylight';
import type { Everywhere } from '../world/blocks';
import { carModels, dropCars, ParkedCars } from '../world/cars';
import { carsAhead } from '../world/carStock';
import { sending, sendingBodies } from '../world/slim';
import type { World } from '../world/data';
import { type Facts } from '../world/facts';
import { finish, type Parts } from '../world/parts';
import { Plants } from '../world/plants';
import { Sailing } from '../world/sailing';
import type { Sketch } from '../world/sketch';
import { Stage } from '../world/stage';
import { Trams } from '../world/trams';
import { TreesAhead } from '../world/treesAhead';
import { idOf, type Spot as Report, viewOf } from '../report/spot';
import { noiseTexture, surfaceUniforms, type SurfaceUniforms } from '../world/surfaces';
import { inRing, type Terrain } from '../world/terrain';
import { surfaceTextures } from '../world/textures';
import { Waves } from '../world/waves';
import { ChosenWater, MIRRORED, mirrored, WaterMirror, levelAt, waterInView } from '../world/waterMirror';
import type { Shelter } from '../world/waves';
import { ROAM, worldShore } from '../world/worldShore';
import { BikeModel } from './bikeModel';
import { shapesAhead, takeShapes } from './shapesAhead';
import { birdModels, dropBirds } from './waterfowl';
import { which, wrong } from '../draw/which';
import { below, Fitting, type Machine, size } from './fit';
import { COUNT, Life, STEP, type Viewer } from './life';
import { Sound } from './sound';
import { BELLS, LOOPS, type Sight, SIGHTS, type Start, startBy, SWANS, TRAMS } from '../areas';
import { type Detail, Town } from './town';
import { clearStock } from './sculpt';
import { Cinema, LASTS } from './cinema';
import type { Pedestrian } from './pedestrian';
import { HEAD, redress, undress } from './person';
import { originOf } from '../world/shared';
import { FEW, kit, passer, strolling, TOWNIES } from './passers';
import { ASIDE, FOOT_DOWN, MOUNT_TIME } from './mount';
import { PACE, Stroll } from './stroll';
import { lanesAs } from './lane';
import { Passengers } from './passengers';
import { Rider } from './rider';
import { RoadGraph, Route, type Offer, type Turn } from './roads';
import { EYE, type Pace, Walker } from './walker';
import { CAMERAS, type Camera, DEFAULTS, type Settings } from './settings';
import type { Drawing } from '../draw/drawing';
import { type Frame, TREADS, type Wake } from '../draw/frame';

/** What the game needs from the real bike. */
export interface BikeLink { connected: () => boolean; power: () => number; cadence: () => number; setGrade: (pct: number) => void }

export interface Snapshot {
  x: number; z: number; heading: number; speedKmh: number; powerW: number; cadence: number; grade: number; altitude: number;
  sight: Sight | null; distance: number; climb: number; seconds: number; joules: number; street?: string; follow: boolean; hour: string; dark: boolean; walking: boolean; bike: { x: number; z: number; near: boolean }; turn: Turn; turnIn: number | null; turnTo: Omit<Offer, 'distance'> | null; left: Offer | null; right: Offer | null; camera: Camera; fps: number;
  /** The place the player asked for is still being made. */ arriving: boolean; /** Pieces of the world do not come, though they were asked for again and again. */ stuck: boolean;
}

/** What all of the world needs before anything of it can be shown. */
export interface Files { head: Everywhere; sketch: Sketch; facts: Facts }
/** Milliseconds of each picture for what is still to be made: during a ride, and while nobody would notice a slower picture. */
const BUDGET = { ride: [0.3, 5, 14], hurry: [0.6, 9, 24], still: [1, 16, 30] } as const;
/** Metres round the player that must be real before they are let down there, and round which people are about. */
const FOOTING = 70, STREETS = 260;
const PATIENCE = 2.5; // seconds to wait for fences and doors once the ground is there
const AHEAD = 1.6; // seconds of riding that must be on real ground
const STEEPER = 4; // percent of slope by which the trainer's gradient may change at a time, twice a second
const WIDEST = 1920; // pixels across the picture of a report
const FADE = 0.4; // seconds of fading in after a jump

const ROADS_ONLY = (e: { k: string }) => e.k !== 'service' && e.k !== 'path' && e.k !== 'footway' && e.k !== 'track';
const bearing = (deg: number) => Math.PI - (deg * Math.PI) / 180; // compass to game heading


/** Nothing is wrong that another try would not mend, at once and without a word to the player. */
export class Again extends Error {}
export interface Left { x: number; z: number; heading: number; hour: number; trip: { distance: number; climb: number; seconds: number; joules: number } }
export class Game {
  /** The world and all that stands in it, as far as it is loaded. */
  readonly town: Town;
  readonly terrain: Terrain; readonly graph: RoadGraph; readonly rider: Rider; readonly walker: Walker;
  private readonly cinema: Cinema;
  /** Everyone and everything that moves by itself. They come one after the other once the world can be seen. */
  life: Life | null = null; trams: Trams | null = null; sailing: Sailing | null = null; private parked: ParkedCars | null = null;
  /** Who is about, if there are any people in the streets at all. */
  private get folk() { return this.life && this.life.amount && this.life.group.visible ? this.life : null; }
  private get obstacles() { return this.town.walls; }
  private get tracks() { return this.town.tracks; }
  get sketch() { return this.files.sketch; }
  get world() { return this.files.head; }
  /** Off the bike and on foot. */
  walking = false;
  mode: 'menu' | 'ride' | 'paused' = 'menu';
  private sound = new Sound();
  /** On-rails or free, as chosen; the rider in the menu always follows the road. */
  private roads = false;
  private veil = 0; // seconds of fading in still to go
  private reach = 1; // how much of the camera's usual distance has room
  private link: BikeLink | null = null;
  private renderer: THREE.WebGLRenderer;
  private camera = new THREE.PerspectiveCamera(58, 1, 0.2, 9000);
  private sky: Sky;
  private post: Post;
  private waves = new Waves();
  private surfaces: SurfaceUniforms;
  private stage: Stage;
  /** The player's own shape is made while the world can be seen already. Until it is there, the place is shown from the air. */
  private bike?: BikeModel; private player?: Pedestrian; private stroller?: Pedestrian;
  /** Whoever is on foot in the picture: the player, or the one strolling behind the menu. */
  private get afoot() { return this.stroll ? this.stroller! : this.player!; }
  private view: Camera = 'behind';
  private eye = new THREE.Vector3();
  private look = new THREE.Vector3();
  private cut = true; // jump the camera instead of gliding
  private frame = 0;
  private last = 0;
  private clock = 0;
  private maxPixels = 2;
  /** Looks for the quality that this machine can draw; null once it is found or chosen. */ private fitting: Fitting | null = null; private asking = false; private cardTook: number | null = null; private patience = 60;
  /** Hears of a quality that is tried, and of the one that is found. */ onFit?: (quality: Settings['quality'], fitted: boolean) => void;
  /** Does the renderer of our own draw (src/gpu), not Three? */
  get modern() { return !!this.drawing; }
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

  private wanted: string;
  private constructor(private canvas: HTMLCanvasElement, private files: Files, settings: Settings, /** Draws the picture instead of `post`: `?gpu=1`. */ private drawing: Drawing | null) {
    const { head, facts, sketch } = files, begin = startBy(settings.start); this.wanted = begin.id; undress();
    this.renderer = drawing?.instead ?? new THREE.WebGLRenderer({ canvas, antialias: false, reversedDepthBuffer: true, powerPreference: 'high-performance' });
    this.canvas.addEventListener('webglcontextlost', this.lost);
    // Values that are the same for a whole triangle come from its first corner. From the last, as is usual, a Mac's driver has to write every list of corners anew for each picture: gigabytes of it.
    { const first = this.renderer.getContext().getExtension('WEBGL_provoking_vertex'); first?.provokingVertexWEBGL(first.FIRST_VERTEX_CONVENTION_WEBGL); }
    this.renderer.toneMapping = THREE.NoToneMapping; // done at the end, in Post
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    const sky = this.sky = new Sky(new THREE.Scene(), this.renderer, !drawing), noise = noiseTexture();
    this.surfaces = surfaceUniforms(surfaceTextures(this.renderer), sky.dir);
    this.post = new Post(this.renderer, sky, noise, this.waves);
    const town = this.town = new Town(head, sketch, facts, { renderer: this.renderer, sky, noise, surfaces: this.surfaces, waves: this.waves, fields: drawing?.fields, alone: drawing?.alone, ahead: drawing?.ahead && ((o) => drawing.ahead!(o)) }), terrain = this.terrain = town.terrain; if (drawing?.full) town.stream.tight = () => drawing.full!();
    this.graph = new RoadGraph(head, undefined, facts.ways); lanesAs(this.graph, terrain, facts.lanes);
    this.rider = new Rider(terrain, this.graph, town.walls); this.walker = new Walker(terrain, town.walls, facts.piers); this.cinema = new Cinema(terrain, town.walls, (x, z) => town.crowns(x, z));
    this.stage = new Stage(sky, town.scene, this.headlight); town.scene.add(this.headlight, this.headlight.target);
  }

  /** Show the world as soon as there is a rough picture of it. The real one, block by block, and all who live there come while it is seen already. */
  static async create(canvas: HTMLCanvasElement, files: Files, settings: Settings, wanted = () => true): Promise<Game | null> {
    carsAhead(); const bodies = shapesAhead(settings.fitted && settings.quality === 'low'), trees = new TreesAhead(), rest = () => new Promise((r) => setTimeout(r, 0)), drawing = which(location.search, wrong) === 'webgpu' ? await (await import('../gpu')).open(canvas, settings.fitted ? settings.quality : undefined).catch((e: unknown) => { console.error('Shader Error: the new graphics did not start', e); wrong.failed = true; throw new Again(); /* the next try is on a canvas of its own, for one canvas knows only one kind */ }) : null; if (!wanted()) { drawing?.dispose(); return null; }
    const g = new Game(canvas, files, settings, drawing); if (drawing) drawing.onLost = g.lost;
    if (!settings.fitted) { g.fitting = new Fitting(g.machine()); settings = { ...settings, quality: g.fitting.at }; }
    try {
      await rest(); if (!wanted()) { g.dispose(); return null; }
      const at = startBy(settings.start); finish(g.town.begin(at.x, at.z)); await rest(); if (!wanted()) { g.dispose(); return null; }
      g.coast(finish(worldShore(files.sketch, files.head.shore, at.x, at.z)));
      g.mirrorAll(); g.apply(settings); g.resize(); g.preview(settings.start); window.addEventListener('resize', g.resize);
      g.making = g.cast(bodies, trees); g.step(0.016); g.draw();
    } catch (e) { g.dispose(); throw e; }
    g.last = performance.now(); if (!g.without) g.frame = requestAnimationFrame(g.tick); return g;
  }

  /** Is there real ground at a place? */
  has(x: number, z: number) { return !!this.town.blocks.placeOf(x, z); }
  private known?: Sight[];
  /** The sights that lie in this world. */
  get sights(): Sight[] { return (this.known ??= SIGHTS.filter((s) => this.has(s.x, s.z))); }
  /** How the sea lies here: for some kilometres round, so there comes another one when the player has gone far. */
  private coast(s: Shelter) { this.town.tell((f) => f.shore(s)); this.post.enter(this.waves.map.image.width * 2, [0, 0], this.town.open.uniforms, this.town.lamplight); }
  private shores: Parts<Shelter> | null = null;
  private roam(until: number) {
    const { x, z } = this.camera.position, [a, b] = this.waves.middle; if (!this.shores && Math.max(Math.abs(x - a), Math.abs(z - b)) > ROAM) this.shores = worldShore(this.files.sketch, this.files.head.shore, x, z);
    while (this.shores && performance.now() < until) { const s = this.shores.next(); if (s.done) { this.shores = null; this.coast(s.value); } }
  }

  /** What is still to be made besides the blocks, in the order in which it is missed. */
  private making: Parts | null = null;
  private *until(p: Promise<unknown>): Parts { let there = false; void p.then(() => { there = true; }, () => { there = true; }); while (!there) yield true; }
  private *cast(bodies: ReturnType<typeof shapesAhead>, trees: TreesAhead): Parts {
    const { town, terrain, renderer } = this, { head, facts } = this.files, all = { ...head, half: Infinity, bridges: head.sheets.flatMap((s) => s.bridges), piers: facts.piers } as unknown as World, small = (o: THREE.Object3D) => o.traverse((q) => { q.userData.small = true; });
    const join = (...groups: THREE.Object3D[]) => { for (const o of groups) { mirrored(o); town.lamplight.reach(o); town.scene.add(o); } };
    const walks = (p: Pedestrian) => { p.onStep = (x, z, h, side, v) => this.tracks.foot(x, z, h, side, v); p.group.visible = false; small(p.group); return p; };
    yield* this.until(bodies.me); takeShapes(); const bike = new BikeModel(); yield; const player = walks(bike.afoot()); yield; small(bike.group);
    yield* this.until(renderer.compileAsync(bike.group, this.camera, town.scene)); this.bike = bike; this.player = player; join(bike.group, player.group); bike.setJersey(this.settings!.jersey); this.bike.showRider(!this.walking); yield* sendingBodies(renderer, bike.group, player.group);
    yield* this.until(trees.ready); town.flora = yield* Plants.flora(renderer, trees); yield;
    yield* this.until(bodies.all); const stroller = walks(bike.stroller()); yield; join(stroller.group); this.stroller = stroller; yield* sendingBodies(renderer, stroller.group);
    yield* sending(renderer, carModels()); const parked = new ParkedCars(all, terrain, (x, z) => town.real(x, z)); yield; join(parked.set.group); town.onGround = () => { parked.stale = true; }; this.parked = parked; yield;
    const rest: { rest?: Parts } = {}, life = new Life(all, terrain, town.walls, { homes: facts.homes, swans: SWANS, loops: LOOPS }, rest, { ...facts, few: bodies.few }); yield* rest.rest!; undress(); clearStock(); yield* sendingBodies(renderer, life.group); yield* sending(renderer, birdModels()); life.marks = this.tracks; small(life.group); life.group.traverse((o) => { if (o instanceof THREE.InstancedMesh) o.userData.small = false; }); // cars
    life.group.visible = false; join(life.group); life.signals = town.signals; this.life = life; yield;
    const sailing = new Sailing(this.waves, this.sky, LOOPS); small(sailing.group); join(sailing.group); this.sailing = sailing; yield* sending(renderer, sailing.group);
    if (all.rails?.length) { const trams = new Trams(all, terrain, TRAMS); yield; trams.board(new Passengers(trams.most())); yield; trams.group.visible = false; trams.signals = town.signals; life.heavy = trams.list.flatMap((t) => t.parts); join(trams.group); this.trams = trams; }
    this.show(); this.light(); yield; this.sound.enter(all, terrain, BELLS, town.groves); yield; this.sound.prepare(); yield* town.shore(); if (this.missing) yield* this.more();
  }
  /** Is the quality above Low by now, and half of the people were left out? */
  private get missing() { return !!this.life?.few && this.detail.quality !== 'low'; }
  /** Make them as well. Nothing is left of the shapes of the others, so all are sculpted again, by the workers. */
  private *more(): Parts {
    const { life, town, renderer } = this, bodies = shapesAhead(); if (!life) return; yield* this.until(bodies.all); takeShapes(); yield* redress([kit('#ffffff'), strolling, ...Array.from({ length: COUNT.foot }, (_, k) => passer(k)[0]), ...TOWNIES]);
    const had = new Set(life.group.children); yield* life.fill(); undress(); clearStock();
    for (const o of life.group.children) if (!had.has(o)) { o.traverse((q) => { q.userData.small = true; }); mirrored(o); town.lamplight.reach(o); yield* sendingBodies(renderer, o); }
  }
  /** Since when the quality has been Low, in milliseconds; 0 if it is not. */ private lowSince = 0;
  /** Down to Low with everybody made: after a while, for the player may only be trying, half of them go, and their shapes with them (some 55 MB). */
  private thin() {
    const { life, town } = this, shapes = (o: THREE.Object3D, to: (g: THREE.BufferGeometry) => void) => { o.traverse((q) => { if (q instanceof THREE.Mesh) to(q.geometry as THREE.BufferGeometry); }); }; if (!life || life.few || !this.drawing || !this.lowSince || this.fitting || performance.now() - this.lowSince < 10_000) return;
    const gone = life.thin(), worn = new Set<THREE.BufferGeometry>(); shapes(town.scene, (g) => { worn.add(originOf(g)); });
    for (const o of gone) shapes(o, (g) => { const from = originOf(g); if (!worn.has(from)) { g.dispose(); from.dispose(); } });
  }
  /** All who move, by the quality of the picture. */
  private show() {
    if (this.missing && !this.making) this.making = this.more();
    const d = this.detail, low = d.quality === 'low'; this.lowSince = low ? this.lowSince || performance.now() : 0; if (this.life) this.life.amount = !d.life ? 0 : low ? FEW : 1; if (this.parked) this.parked.reach = low ? 160 : 330; if (this.trams) this.trams.reach = low ? 0 : d.quality === 'medium' ? 40 : 62;
  }
  /** What burns by the clock. */
  private light() {
    const { sky } = this, on = sky.look.lamps; this.town.light(sky); if (this.life) { this.life.night = on; this.life.mist = sky.weather.mist; } if (this.sailing) this.sailing.night = on; if (this.trams) this.trams.night = on;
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
    const l = this.headlight, r = this.rider, at = l.position, to = l.target.position; l.intensity = this.lit * 230; this.bike?.shine(this.lit); if (!this.lit || !this.bike) return;
    if (this.walking && !this.mounting) { this.camera.getWorldDirection(to); at.copy(this.camera.position); at.y += 0.12; to.y -= 0.05; to.multiplyScalar(10).add(at); }
    else { this.bike.group.updateMatrixWorld(); this.bike.lamp?.getWorldPosition(at); to.set(at.x + Math.sin(r.heading) * 10, at.y - 1.35 + Math.tan(Math.atan(r.grade / 100)) * 10, at.z + Math.cos(r.heading) * 10); at.x += Math.sin(r.heading) * 0.06; at.z += Math.cos(r.heading) * 0.06; }
    l.target.updateMatrixWorld();
  }

  setHour(hour: number, atOnce = true) {
    this.hour = ((hour % 24) + 24) % 24;
    this.sky.aim(this.hour);
    const dark = this.sky.look.lamps > 0.5; if (dark !== this.dark) { this.dark = dark; this.lampOn = dark; }
    this.light();
    if (atOnce) { this.sky.repaint(); this.relit = true; } else this.sky.follow();
  }
  /** The mirror in the water, and the level of the water in view. */
  private mirrorAll() {
    const mirror = new WaterMirror(this.sky, SKY_LOOKUP);
    // The player's own head, or all of them on the saddle, is kept out of their eyes' way, not out of the water.
    mirror.around = (on) => {
      this.town.plants?.onlyPictures(on); if (this.mounting || this.mode === 'menu' || !this.bike) return;
      if (this.walking) this.afoot.showHead(on || this.headSeen); else if (this.view === 'saddle') this.bike.showRider(on);
    };
    this.post.water = mirror;
  }
  private way = new THREE.Vector3();
  private water = new ChosenWater();
  private waterHere = () => waterInView(this.camera.position, this.camera.getWorldDirection(this.way), Math.atan(Math.tan((this.camera.fov * Math.PI) / 360) * this.camera.aspect), levelAt(this.terrain, (x, z) => this.waves.at(x, z)[0] > 0));
  private headSeen = true;
  private quality?: Settings['quality']; private detail!: Detail;
  private settings?: Settings;
  apply(s: Settings) {
    this.settings = s; if (s.fitted) this.fitting = null;
    const q = {
      low: { px: 0.8, shadow: 1024, reach: 160, near: 35, far: 800, grass: [], post: { samples: 2, occlusion: false, reflections: false, bounce: false, steady: false, mirror: false } },
      medium: { px: 1, shadow: 2048, reach: 260, near: 55, far: 1200, grass: [{ step: 0.14, from: 0, to: 14, blades: 3 }, { step: 0.34, from: 10, to: 34, blades: 4 }], post: { samples: 0, occlusion: true, reflections: true, bounce: false, steady: true, mirror: false } },
      high: { px: 1.2, shadow: 3072, reach: 420, near: 75, far: 2400, grass: [{ step: 0.09, from: 0, to: 13, blades: 3 }, { step: 0.22, from: 9.5, to: 30, blades: 4 }, { step: 0.5, from: 22, to: 60, blades: 5 }], post: { samples: 0, occlusion: true, reflections: true, bounce: true, steady: true, mirror: true } },
      ultra: { px: 1.5, shadow: 4096, reach: 420, near: 110, far: 3200, grass: [{ step: 0.075, from: 0, to: 15, blades: 4 }, { step: 0.17, from: 11, to: 36, blades: 4 }, { step: 0.40, from: 28, to: 85, blades: 5 }], post: { samples: 0, occlusion: true, reflections: true, bounce: true, steady: true, mirror: true } },
    }[s.quality];
    this.surfaces.uDeep.value = s.quality === 'low' ? 0 : 1;
    // The size that was found to suit this machine stays until something else is asked for.
    const most = Math.min(window.devicePixelRatio, q.px); if (s.quality !== this.quality || most !== this.maxPixels) this.pixels = this.fitting ? Math.min(1, most) : most; // tried at a middling size, for `size` can give or take from there
    this.maxPixels = most;
    // The new graphics gather the frames at the screen's size on Low as well, or what moves turns soft; one point for each of the page is enough there.
    this.renderer.setPixelRatio(q.post.steady ? Math.min(window.devicePixelRatio, 2) : this.drawing ? Math.min(window.devicePixelRatio, 1) : this.pixels);
    this.surfaces.uFine.value = q.post.steady ? 0.6 : 1;
    this.sky.shadows(q.shadow, q.reach);
    this.post.setQuality(q.post); this.detail = { ...q, quality: s.quality, life: s.life }; this.town.show(this.detail); this.show();
    this.quality = s.quality;
    this.bike?.setJersey(s.jersey);
    this.rider.riderKg = s.riderKg;
    this.roads = s.mode === 'road'; if (this.mode !== 'menu' && !this.arriving && this.rider.setFollow(this.roads)) this.cutTo();
    this.sound.setVolume(s.sound);
    this.setCamera(s.camera);
    this.sky.wantAurora(s.aurora);
    if (s.daylight !== this.daylight) { this.daylight = s.daylight; this.setHour(HOURS[s.daylight]); }
    this.resize();
  }

  start(id: string) {
    this.onBike(true); const s = startBy(id); this.moveTo(s.x, s.z, bearing(s.heading), s.path ? () => true : ROADS_ONLY, () => { this.rider.setFollow(this.roads); this.rider.resetTrip(); });
  }
  private shown = ''; private next: string | null = null;
  /** Show a starting place behind the menu. If another one is on, that fades out first. */
  preview(id: string) {
    this.wanted = id;
    if (this.shown === id && !this.next) return;
    if (!this.shown || this.arriving) this.film(id, true); else { this.next = id; this.cinema.leave(); }
  }
  private stroll: Stroll | null = null;
  private film(id: string, first: boolean) {
    const same = this.shown === id && !first; this.shown = id; this.next = null; const s = startBy(id); this.go(s.walk ? s.walk.bike[0] : s.x, s.walk ? s.walk.bike[1] : s.z, () => this.roll(s, same, first), !!s.walk);
  }
  private roll(s: Start, same: boolean, first: boolean) {
    if (s.walk) {
      // On along the same way, or from its beginning when little of it is left.
      if (!same || !this.stroll || this.stroll.left < PACE * LASTS + 6) this.stroll = new Stroll(s.walk, (x, z, y) => this.terrain.stand(x, z, y));
      const [x, z, h] = s.walk.bike, r = this.rider; this.onBike(false); r.setFollow(false); r.x = x; r.z = z; r.y = this.terrain.ground(x, z); r.heading = h; r.lean = 0; this.cutTo();
      this.cinema.cut(this.stroll, this.sky.dir, !same, true, this.about()); return;
    }
    this.stroll = null; this.onBike(true);
    this.rider.place(s.x, s.z, bearing(s.heading), s.path ? () => true : ROADS_ONLY); this.bike?.settle(false); this.cutTo(); this.rider.setFollow(true); this.rider.speed = Math.min(6.5, this.rider.calm); this.power = 165; this.cadence = 84;
    this.cinema.cut(this.rider, this.sky.dir, first, false, this.about());
  }
  private about() { return this.folk?.about() ?? []; }

  /** Somewhere the player is to be let down as soon as there is something to stand on. Until then the place is seen from the air, coming nearer. */
  private arriving: { x: number; z: number; y: number; t: number; there: number; put: () => void; walk: boolean } | null = null;
  /** Take the player to a place: at once if all is there, or else once it has come. `put` sets them down. */
  private go(x: number, z: number, put: () => void, walk = false) {
    // What counts is where they really are set down: the nearest road may lie some way from the place asked for.
    this.arriving = null; put(); ({ x, z } = this.rider); if (this.here(walk) && this.town.arrived(x, z, FOOTING)) return;
    this.arriving = { x, z, y: Math.max(0, this.terrain.ground(x, z)), t: 0, there: 0, put, walk }; this.cutTo();
  }
  /** Is whoever will be seen there made, and are there trees to be seen? */
  private here(walk: boolean) { return !!this.bike && !!this.town.plants && (!walk || !!this.stroller); }
  private approach(dt: number) {
    const a = this.arriving!, c = this.camera, ground = this.terrain.ground(a.x, a.z); a.t += dt; a.y += (Math.max(0, ground) - a.y) * (1 - Math.exp(-dt * 2));
    // From high up in a slow turn, ever closer.
    const near = Math.exp(-a.t / 14), far = 75 + 130 * near, turn = this.rider.heading + Math.PI + 0.5 + a.t * 0.018, x = a.x + Math.sin(turn) * far, z = a.z + Math.cos(turn) * far, up = a.y + 26 + 62 * near; if (c.fov !== 46) { c.fov = 46; c.updateProjectionMatrix(); }
    c.up.set(0, 1, 0); c.position.set(x, Math.max(up, this.terrain.ground(x, z) + 12), z); c.lookAt(a.x, a.y + 1, a.z); this.cut = true; this.focus.blur = 0;
    if (!this.here(a.walk) || !this.town.arrived(a.x, a.z, FOOTING)) return; a.there += dt; if (!this.town.calm && a.there < PATIENCE) return;
    this.arriving = null; a.put(); this.cutTo();
  }
  /** After a jump: the camera goes straight there, and the picture fades in. */
  private cutTo() { this.cut = true; this.veil = FADE + 0.1; }

  /** Go a little way from a sight, riding towards it with nothing in between. A ride goes on with its distance and time; from the main menu a new one begins. */
  visit(id: string) {
    const s = SIGHTS.find((q) => q.id === id)!, [x, z, heading] = this.files.facts.views[id] ?? [s.x, s.z, 0], fresh = this.mode === 'menu';
    this.onBike(true); this.moveTo(x, z, heading, (e) => e.k !== 'service', () => { this.rider.setFollow(this.roads); if (fresh) this.rider.resetTrip(); });
  }

  /** Begin a new ride at a place on the map. */
  startAt(x: number, z: number) { this.onBike(true); this.moveTo(x, z, this.rider.heading, ROADS_ONLY, () => { this.rider.setFollow(this.roads); this.rider.resetTrip(); }); }

  /** A ride taken over whose place is still on its way: if this game has to be left as well, it is handed on as it came. */ owed: Left | null = null;
  /** Where the ride is and what it has come to, for a game that takes over from this one. */
  leave(): Left { if (this.owed) return this.owed; const { x, z, heading, distance, climb, seconds, joules } = this.rider; return { x, z, heading, hour: this.hour, trip: { distance, climb, seconds, joules } }; }
  /** Go on with a ride that another game had to leave: on the bike, on the road nearest to where it was. */
  goOn(left: Left) {
    const { x, z, heading, hour, trip } = left; let there = false; if (this.daylight === 'cycle') this.setHour(hour); this.onBike(true);
    this.moveTo(x, z, heading, ROADS_ONLY, () => { this.rider.setFollow(this.roads); this.rider.resetTrip(); Object.assign(this.rider, trip); this.owed = null; there = true; }); if (!there) this.owed = left;
  }

  /** The sight someone is at, if any: the closest one within its own distance. */
  private sightHere(x: number, z: number): Sight | null {
    let best: Sight | null = null, near = 1; for (const s of SIGHTS) { const d = Math.hypot(s.x - x, s.z - z) / s.near; if (d < near) { near = d; best = s; } } return best;
  }

  /** Sound may start only after a key or a click. */
  wake() { this.sound.start(); }

  /** Put the rider on the road nearest to a point on the map. */
  moveTo(x: number, z: number, heading = this.rider.heading, ways: (e: { k: string }) => boolean = ROADS_ONLY, then?: () => void) {
    this.owed = null;
    this.stroll = null; const foot = this.walking;
    this.go(x, z, () => {
      this.rider.place(x, z, heading, ways); this.power = this.cadence = 0; this.bike?.settle(!foot && this.mode !== 'menu'); this.cutTo();
      if (foot) this.beside(); then?.();
    });
  }

  /** Back onto the nearest road or path, from anywhere. */
  toRoad() { const { x, z } = this.walking ? this.walker : this.rider; this.moveTo(x, z, this.rider.heading, () => true); }

  /** Getting off (1) or on (-1), and how far off the bike the rider is by now, 0 to 1. */
  private mounting: { way: 1 | -1; t: number } | null = null;

  /** Step off, or get back on: where the bike stands if it is close, or else with the bike brought here. Returns whether now on foot. */
  hop(): boolean {
    if (!this.bike || this.arriving) return this.walking;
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
    if (off) { this.player!.showHead(true); this.from!.left = 1.75; } else { this.bike!.showRider(false); this.player!.group.visible = true; this.player!.showHead(true); }
  }

  /** Done getting on or off. */
  private mounted() {
    if (!this.mounting) return;
    this.mounting = null; if (!this.bike) return; this.bike.park(this.walking); this.player!.group.visible = this.walking && !this.stroll; this.bike.showRider(!this.walking && (this.view !== 'saddle' || this.mode === 'menu'));
  }

  private onBike(on: boolean) {
    this.mounting = null;
    this.walking = !on;
    this.rider.speed = this.power = this.cadence = 0;
    Object.assign(this.keys, { pedal: false, sprint: false, cruise: false, left: false, right: false, brake: false });
    if (!on) { this.felt = 0; this.link?.setGrade(0); }
    if (!this.bike) return; this.bike.park(!on); this.bike.settle(on);
    this.player!.group.visible = !on && !this.stroll; if (this.stroller) this.stroller.group.visible = !on && !!this.stroll;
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
  setCamera(c: Camera) { if (c !== this.view) this.cut = true; this.view = c; this.mounted(); this.bike?.showRider((c !== 'saddle' || this.mode === 'menu') && !this.walking); }
  nextCamera(): Camera { this.setCamera(CAMERAS[(CAMERAS.indexOf(this.view) + 1) % CAMERAS.length]); return this.view; }

  setMode(m: Game['mode']) {
    if (m === this.mode) return;
    this.mounted();
    if (m === 'menu' && this.walking) this.onBike(true);
    if (this.mode === 'menu' || m === 'menu') { this.cutTo(); this.shown = ''; this.next = null; this.focus.blur = 0; }
    if (this.mode === 'menu') { this.stroll = null; if (this.walking) this.onBike(true); if (!this.arriving) this.rider.setFollow(this.roads); }
    Object.assign(this.pace, { ahead: 0, side: 0, run: false, turn: 0, tilt: 0 });
    if (m !== 'paused' && this.mode !== 'paused') this.cut = true;
    this.mode = m; this.bike?.showRider(!this.walking && (m === 'menu' || this.view !== 'saddle'));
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
      turnTo: r.follow ? r.route.turnTo : null, left: road?.offer('left') ?? null, right: road?.offer('right') ?? null, camera: this.view, fps: this.frames.fps, arriving: !!this.arriving || this.waiting, stuck: this.town.stream.stuck,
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
    this.town?.dispose(); this.sound?.dispose();
    this.post?.dispose(); this.sky?.aurora.dispose(); this.drawing?.dispose();
    this.town?.scene.traverse((o) => {
      if (o instanceof THREE.InstancedMesh || o instanceof THREE.SkinnedMesh) o.dispose();
      if (!(o instanceof THREE.Mesh || o instanceof THREE.Points || o instanceof THREE.LineSegments)) return;
      o.geometry.dispose(); for (const m of [o.material].flat() as THREE.Material[]) { for (const v of Object.values(m)) if (v instanceof THREE.Texture) v.dispose(); m.dispose(); }
    });
    // Dropping the whole context frees what nobody keeps a list of: painted textures, shadow maps, programs. The canvas cannot be used again.
    if (this.parked) { dropCars(); dropBirds(); } /* else they may be those of the next game already */ this.canvas.removeEventListener('webglcontextlost', this.lost); this.renderer?.dispose(); this.renderer?.forceContextLoss();
    // The page's own functions may remember a game for a while after it is over. A map is a gigabyte, so nothing of it may hang on that.
    for (const k of Object.keys(this)) delete (this as Record<string, unknown>)[k];
  }

  private without = false; private hears?: () => void;
  /** Called when the graphics card has dropped everything, as after a crash of its driver, and at once if it already has. Much is painted only once at start, so the page has to be loaded again. */
  set onLost(f: (() => void) | undefined) { this.hears = f; if (this.without) f?.(); } get onLost() { return this.hears; }
  private lost = () => { this.without = true; if (this.fitting) { this.onFit?.(below(this.fitting.at), true); this.fitting = null; } /* a card that gives up while a quality is tried has said what it thinks of it */ cancelAnimationFrame(this.frame); this.frame = 0; this.sound?.dispose(); this.hears?.(); };

  private resize = () => {
    const w = this.canvas.clientWidth || window.innerWidth, h = this.canvas.clientHeight || window.innerHeight;
    if (!this.drawing) this.renderer.setSize(w, h, false);
    const px = this.drawing ? new THREE.Vector2(w, h).multiplyScalar(this.renderer.getPixelRatio()).floor() : this.renderer.getDrawingBufferSize(new THREE.Vector2());
    const k = Math.min(1, this.pixels / this.renderer.getPixelRatio());
    (this.drawing ? this.drawing.resize.bind(this.drawing) : this.post.setSize.bind(this.post))(Math.round(px.x * k), Math.round(px.y * k), px.x, px.y);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  };

  private tick = (now: number) => {
    this.frame = requestAnimationFrame(this.tick);
    const dt = Math.max(0, Math.min(0.1, (now - this.last) / 1000 || 0.016)); // the first frame can be stamped earlier than the end of loading
    const took = now - this.last; if (!this.fitting) this.measure(took);
    this.last = now; const from = performance.now();
    this.step(dt);
    this.draw();
    if (this.fitting) this.fit(took, performance.now() - from);
    this.spare = this.budget(dt); this.work(this.spare);
  };

  /** Milliseconds that this picture leaves for making things. Where the player only looks on, there may be more. */
  /** As a share of the time between pictures, with the least and the most: nobody sees a hitch from the air or in a menu, and what is close by must not be missing. */
  private budget(dt: number) {
    const { x, z } = this.camera.position, [share, least, most] = BUDGET[this.arriving || this.mode !== 'ride' ? 'still' : this.town.stream.settledAt(x, z, 350) ? 'ride' : 'hurry']; return Math.max(least, Math.min(most, dt * 1000 * share));
  }
  private spare = 5;
  private work(budget: number) {
    // `true` is what waits for something done elsewhere: no use in asking again before the next picture.
    const until = performance.now() + budget; this.roam(performance.now() + budget / 2); if (!this.making) this.thin(); while (this.making && performance.now() < until) { const s = this.making.next(); if (s.done) this.making = null; else if (s.value) return; }
  }

  /** Someone waits for the next picture: it can be read only right after it was drawn. */
  private taker: ((c: HTMLCanvasElement) => void) | null = null;
  /** What is seen now, as a report: where it is and its picture, at most `WIDEST` pixels wide. */
  async report(now = new Date()): Promise<{ spot: Report; picture: Blob }> {
    const me = this.walking ? this.walker : this.rider, s = this.snapshot(), quality = this.quality ?? '', c = this.camera;
    const spot: Report = { id: idOf(now), area: 'world', street: s.street ?? null, walking: this.walking, x: +me.x.toFixed(2), y: +me.y.toFixed(2), z: +me.z.toFixed(2), heading: +me.heading.toFixed(4), hour: +this.hour.toFixed(2), quality, screen: [this.canvas.width, this.canvas.height], version: __VERSION__,
      ...viewOf(c.position, c.getWorldDirection(new THREE.Vector3()), c.fov, this.hour, (x, z) => this.terrain.ground(x, z)) };
    const picture = await new Promise<Blob>((ok, no) => {
      const late = setTimeout(() => { this.taker = null; no(new Error('no picture was drawn')); }, 5000);
      this.taker = (from) => { clearTimeout(late); const k = Math.min(1, WIDEST / from.width), to = document.createElement('canvas'); to.width = Math.round(from.width * k); to.height = Math.round(from.height * k); to.getContext('2d')!.drawImage(from, 0, 0, to.width, to.height); 
        // Packed at once: `toBlob` waits until the page has nothing else to do, which takes seconds during a ride.
        const [, packed] = to.toDataURL('image/jpeg', 0.9).split(';base64,'); if (packed) ok(new Blob([Uint8Array.from(atob(packed), (c) => c.charCodeAt(0))], { type: 'image/jpeg' })); else no(new Error('the picture could not be packed')); };
    });
    return { spot, picture };
  }

  private wakes: readonly Wake[] = []; private focus: Frame['focus'] = { at: 5, blur: 0 }; private relit = false; private passed = 0; private seenFrom = new THREE.Vector3();
  /** All that whoever draws has to know this time. The only place where it is put together. */
  private picture(): Frame {
    const { camera, town, sky, terrain, folk, headlight: l } = this, eye = camera.position, cut = this.seenFrom.distanceTo(eye) > 6, { relit } = this; this.seenFrom.copy(eye); this.relit = false; const bodies = folk?.bodies() ?? [], water = this.water.see(this.detail.post.mirror ? this.waterHere() : null, eye.y, this.passed, cut);
    return {
      scene: town.scene, camera, quality: (this.settings ?? DEFAULTS).quality, cut, relit, time: this.clock, dt: this.passed, hour: this.hour, look: sky.look, weather: sky.weather, sun: sky.dir, aurora: sky.aurora.uniforms.uAuroraOn.value, plants: town.plants,
      waterLevel: water.level, waterShare: water.share, wakes: this.wakes, paddlers: folk?.fowl.swimmers ?? [],
      rollers: folk ? [...bodies.filter((b) => b.half[0] > 0.5), ...folk.heavy].map((b) => ({ x: b.x, z: b.z, heading: b.heading, half: b.half, y: terrain.deck(b.x, b.z) ?? terrain.street(b.x, b.z), tall: b.half[0] > 3 ? 4 : 1.8 })) : [],
      grass: this.detail.grass, treads: this.drawing ? this.treads(bodies) : [],
      bike: !this.bike ? null : this.walking || this.mounting ? this.afoot.group : this.bike.tilt, headlight: { at: l.position, to: l.target.position, power: l.intensity },
      focus: this.focus, dark: this.mode === 'menu' && !this.arriving ? this.cinema.dark : Math.min(1, this.veil / FADE), bank: 0,
    };
  }
  /** Who presses the grass down round the viewer: the player, then others from near to far. */
  private treads(bodies: ReturnType<Life['bodies']>): number[][] {
    const { rider: r, walker: w, terrain: t } = this, { x, z } = this.camera.position, out: number[][] = [], wheels = (b: { x: number; z: number; heading: number }, half: number, side: number, wide: number, y?: number) => {
      const s = Math.sin(b.heading), c = Math.cos(b.heading); for (const f of [half, -half]) for (const o of side ? [side, -side] : [0]) { const px = b.x + s * f + c * o, pz = b.z + c * f - s * o, g = t.ground(px, pz); /* On a slope each wheel has a height of its own; on a bridge none is near the ground. */ out.push([px, y !== undefined && Math.abs(g - y) > 1 ? y : g, pz, wide]); }
    };
    if (this.bike) { wheels(r, 0.5, 0, 0.16, r.y); if (this.walking) out.push([w.x, w.y, w.z, 0.3]); }
    for (const b of bodies.filter((q) => Math.hypot(q.x - x, q.z - z) < 25).sort((p, q) => Math.hypot(p.x - x, p.z - z) - Math.hypot(q.x - x, q.z - z))) {
      if (out.length >= TREADS) break; const y = t.deck(b.x, b.z) ?? undefined; if (b.half[0] > 1.5) wheels(b, b.half[0] * 0.62, b.half[1] * 0.85, 0.3, y); else if (b.half[0] > 0.5) wheels(b, 0.5, 0, 0.16, y); else out.push([b.x, y ?? t.ground(b.x, b.z), b.z, 0.3]);
    }
    return out.slice(0, TREADS);
  }
  private draw() { const f = this.picture(); if (this.drawing) { this.bike?.onlyMirrored(this.view === 'saddle' && this.mode !== 'menu' && !this.walking && !this.mounting, MIRRORED); this.drawing.frame(f); } else this.post.render(this.stage, f); if (this.taker) { const take = this.taker; this.taker = null; take(this.canvas); } }

  /** Advance the ride and the view. Public so a test can run it without waiting for frames. */
  step(dt: number) {
    this.clock += dt; this.passed = dt; this.veil = Math.max(0, this.veil - dt);
    if (this.daylight === 'cycle' && this.mode !== 'paused') this.setHour(this.hour + dt * pace(this.hour), false);
    const r = this.rider, film = this.mode === 'menu', bike = this.bike, away = !!this.arriving, moving = !away && (film || this.mode === 'ride') && !this.walking;
    if (away) this.approach(dt); else if (film) this.perform(dt); else if (this.mounting) {
      // For about a second nobody rides or walks; setting off cuts the last step short.
      const m = this.mounting; if (this.mode === 'ride') m.t += (m.way * dt) / MOUNT_TIME; bike?.park(m.t > 0.6);
      if (m.t >= 1 || (m.way < 0 && m.t <= FOOT_DOWN) || (m.way > 0 && m.t > 0.85 && (this.pace.ahead || this.pace.side))) this.mounted();
    } else if (moving) this.pedal(dt); else if (this.mode === 'ride' && !this.wait(this.walker)) this.walker.update(dt, this.pace);
    if (bike) { bike.group.position.set(r.x, r.y, r.z); bike.group.rotation.y = r.heading; }
    if (bike && this.mode !== 'paused') {
      // Riders stand up to sprint, and sit down again a little below the power they stood up at.
      const perKg = moving ? this.power / this.rider.riderKg : 0;
      this.standing = moving && this.cadence > 30 && perKg > (this.standing ? 4.2 : 5.2);
      bike.update(dt, { hard: Math.max(0, Math.min(1, (perKg - 1.2) / 4)), stand: this.standing, rest: !this.walking, ground: (left, on) => { const s = Math.sin(r.heading), c = Math.cos(r.heading); return this.terrain.ride(r.x + c * left + s * on, r.z - s * left + c * on, r.y) - r.y; }, speed: moving ? r.pace : 0, cadence: moving ? this.cadence : 0, lean: this.walking ? 0.16 * Math.min(1, (this.mounting?.t ?? 1) / FOOT_DOWN) : r.lean, pitch: Math.atan(r.grade / 100), steer: this.walking ? (this.mounting && this.mounting.t < 0.7 ? 0 : 0.25) : Math.max(-0.5, Math.min(0.5, r.lean * 0.35 - (r.follow ? 0 : r.steer * 0.25))) });
      if (this.mounting) this.player!.mount(dt, this.mounting.t, r, ASIDE.left, ASIDE.ahead - 0.12, (x, z) => this.terrain.foot(x, z, r.y));
      else if (this.walking) this.afoot.update(dt, this.walker, (x, z) => this.terrain.foot(x, z, this.walker.y));
      if (!away) this.place(dt);
    }
    const { town } = this; if (town.plants) town.plants.room.value = away || this.walking || film ? 0.7 : 4; // the camera rides 4.6 m behind
    if (this.fixed) this.hang(); this.camera.updateMatrixWorld(); town.follow(this.camera.position, this.clock, dt, this.spare); this.parked?.update(this.camera.position.x, this.camera.position.z);
    if (moving) { const s = Math.sin(r.heading) * 0.5, c = Math.cos(r.heading) * 0.5; this.tracks.wheel(1, r.x + s, r.z + c); this.tracks.wheel(2, r.x - s, r.z - c); }
    const pressed = this.tracks.update(this.mode === 'paused' ? 0 : dt, this.walking ? this.walker : r); town.tell((f) => f.press(pressed));
    const me = this.walking ? this.walker : r;
    const left = this.walking ? { x: r.x, z: r.z, heading: r.heading } : null, to = this.camera.getWorldDirection(this.moved), look = Math.atan2(to.x, to.z);
    const seen = { x: me.x, z: me.z, speed: me.speed, heading: me.heading, walking: this.walking, eye: this.camera.position, look, bike: left, path: this.walking ? undefined : this.path() }; this.live(this.mode === 'paused' ? 0 : dt, seen);
    const facing = this.camera.getWorldDirection(new THREE.Vector3()), folk = this.folk;
    if (folk && this.mode === 'ride' && !away) this.keepOff(folk);
    if (bike) this.sound.update(dt, { x: me.x, y: me.y, z: me.z, heading: me.heading, speed: me.speed, cadence: this.cadence, power: this.power, walking: this.walking, braking: this.keys.brake, strides: bike ? this.afoot.strides : 0, hour: this.hour, duck: folk?.fowl.nearest ?? null, cars: folk?.heard(me.x, me.z) ?? [], paused: this.mode === 'paused' });
    this.camera.updateMatrixWorld(); this.wear(dt);
    if (this.drawing) this.waves.time = this.clock; this.wakes = this.sailing?.update(this.clock, this.camera.position, facing) ?? [];
    this.sky.update(this.camera.position, dt);
    town.bounce.update(this.camera.position, this.sky.look.lamps);
  }

  /** Everyone who is about, for `dt` seconds. They wait until the streets round the player are real. */
  private live(dt: number, v: Viewer & { eye: THREE.Vector3 }) {
    const { life, trams } = this, there = this.town.arrived(v.x, v.z, STREETS); this.town.signals.update(dt, v.eye.x, v.eye.z); if (!life) return;
    life.group.visible = there && life.amount > 0; if (trams) trams.group.visible = life.group.visible; if (!life.group.visible) return;
    life.update(dt, v); trams?.update(Math.min(dt, 0.1), [...life.bodies(), { x: v.x, z: v.z, r: 0.9 }, ...(v.bike ? [{ ...v.bike, r: 0.9, half: [0.9, 0.35] as const }] : [])], v.eye);
  }
  /** Is the ground ahead not there yet? Then one stops, which takes a very slow connection. */
  private waiting = false;
  private wait(m: { x: number; z: number; heading: number; speed: number }) { const s = 4 + m.speed * AHEAD; return (this.waiting = !this.town.real(m.x + Math.sin(m.heading) * s, m.z + Math.cos(m.heading) * s)); }

  /** Moving cars are solid for someone walking or riding freely. On the road the cars see to it themselves. */
  private keepOff(life: Life) {
    const r = this.rider, p = this.moved;
    if (this.walking) { if (life.bump(this.walker.x, this.walker.z, 0.28, p) && this.walker.fits(this.walker.x + p.x, this.walker.z + p.z)) { this.walker.x += p.x; this.walker.z += p.z; } return; }
    if (r.follow) return;
    const s = Math.sin(r.heading), c = Math.cos(r.heading);
    for (const at of [0.7, 0, -0.7]) if (life.bump(r.x + s * at, r.z + c * at, 0.25, p)) {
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
    const { folk } = this, stop = this.wait(r); r.dodge = folk ? folk.dodge(me, r.swung) : 0;
    // On the road the bike eases off by itself behind whoever cannot be passed.
    const hold = stop ? 0 : folk && r.follow ? folk.hold({ ...me, path: this.path() }) : Infinity;
    // Where the street is jammed for good, round and back: nobody pedals on the spot for minutes.
    if (hold < 0.1 && r.speed < 0.3 && folk && r.follow && this.power > 30 && folk.jammed(me)) r.turnHere();
    for (let i = 0; i < n; i++) { const over = r.speed - hold; if (hold < 0.1 && r.speed < 1) r.speed = Math.max(0, r.speed - (2 * dt) / n); r.update(dt / n, { powerW: over > 0 || hold < 0.1 ? 0 : this.power, steer, brake: k.brake ? 1 : over > 0 ? Math.min(1, 0.3 + 0.5 * over) : 0 }); }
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

  /** A view for tools that take pictures: eye and what it looks at, in heights above the ground, and the field of view. While it is set, the camera stays there. */
  fixed: { eye: [number, number, number]; look: [number, number, number]; fov: number } | null = null;
  private hang() {
    const { eye, look, fov } = this.fixed!, c = this.camera, h = (x: number, z: number) => this.terrain.ground(x, z); if (this.bike) this.bike.group.visible = false; c.up.set(0, 1, 0); c.fov = fov; c.updateProjectionMatrix();
    c.position.set(eye[0], h(eye[0], eye[2]) + eye[1], eye[2]); c.lookAt(look[0], h(look[0], look[2]) + look[1], look[2]);
  }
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
      this.cinema.mind(this.about()); const q = this.cinema.shot(dt, this.stroll ?? this.rider); fov = q.fov; this.from = null;
      c.up.set(0, 1, 0); c.position.set(...q.eye); c.lookAt(...q.look); this.focus = { at: q.focus, blur: q.blur }; this.cut = true;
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
    if (this.mounting && !this.walking) this.player!.showHead(this.player!.body.bones[HEAD].getWorldPosition(eyes).distanceTo(c.position) > 0.5);
    if (this.walking) this.afoot.showHead((this.headSeen = this.mode === 'menu' || c.position.distanceTo(eyes) > 0.42));
    if (Math.abs(c.fov - fov) > 0.01) { c.fov = fov; c.updateProjectionMatrix(); }
  }

  private get canopies() { return this.files.facts.canopies; }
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

  /** What the browser tells of the machine. */
  private machine(): Machine {
    const { deviceMemory: memory, hardwareConcurrency: cores } = navigator as Navigator & { deviceMemory?: number }, own = this.drawing?.card; if (own) return { memory, cores, card: own.name, software: own.slow };
    const gl = this.renderer.getContext(), more = gl.getExtension('WEBGL_debug_renderer_info'), card = String(gl.getParameter(more ? more.UNMASKED_RENDERER_WEBGL : gl.RENDERER)); return { memory, cores, card, software: /swiftshader|llvmpipe|software|basic render/i.test(card) };
  }
  /** The quality tried now, for as long as none is found. */
  get tries() { return this.fitting?.at ?? null; }
  /** Behind the menu, or on the way if the player is quicker, the time of each picture goes to `Fitting`: without what is spent on making the place (`work`). */
  private fit(every: number, page: number) {
    const f = this.fitting!, { x, z } = this.camera.position; if (document.hidden || this.mode === 'paused') return; this.patience -= every / 1000;
    const ready = this.patience < 0 || (!this.making && !this.arriving && this.town.settled(x, z, 300) && this.town.calm);
    if (!this.asking) { this.asking = true; const from = performance.now(); void this.drawn().then(() => { this.cardTook = performance.now() - from; }, () => {}).then(() => { this.asking = false; }); }
    const card = this.cardTook; this.cardTook = null; if (f.add({ every, page, card }, ready)) this.onFit?.(f.at, f.done);
  }
  /** Resolves when the card is done with this picture. */
  private async drawn(): Promise<unknown> {
    if (this.drawing) return this.drawing.done(); const gl = this.renderer.getContext() as WebGL2RenderingContext, s = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); if (!s) return; gl.flush();
    for (let i = 0; i < 1000 && gl.getSyncParameter(s, gl.SYNC_STATUS) === gl.UNSIGNALED; i++) await new Promise((r) => setTimeout(r, 1)); gl.deleteSync(s);
  }

  /** Lower the resolution when frames take too long, and raise it again when there is room. */
  private measure(ms: number) {
    if (ms > 250) return; // a hidden tab or a hitch, not a slow scene
    const f = this.frames;
    f.n++; f.t += ms;
    if (f.t < 1500) return;
    f.fps = Math.round((f.n * 1000) / f.t);
    f.n = f.t = 0;
    const px = size(f.fps, this.pixels, this.quality ?? 'ultra', this.maxPixels); if (px === this.pixels) return;
    this.pixels = px;
    if (this.quality === 'low' && !this.drawing) this.renderer.setPixelRatio(px);
    this.resize();
  }
}
