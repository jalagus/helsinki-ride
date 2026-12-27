// Owns the 3D scene and the ride. The interface talks to it through methods and `snapshot()`.
import { sportsMats } from '../world/mats';
import { railLines } from '../world/steps';
import * as THREE from 'three';
import { buildBuildings, facadeMaterial } from '../world/buildings';
import { askAhead, dropAhead, type MapData } from '../world/data';
import { GroundAhead } from '../world/groundAhead';
import { Brook } from '../world/brook';
import { buildBridges, buildGround, buildShore } from '../world/ground';
import { Grass } from '../world/grass';
import { GroundMap } from '../world/groundMap';
import { Tracks } from '../world/tracks';
import { Plants } from '../world/plants';
import { TreesAhead } from '../world/treesAhead';
import { Post } from '../world/post';
import { padelGlow, padelLines } from '../world/padel';
import { padelCourts } from '../world/padelDraw';
import { pitchCovers, pitches } from '../world/pitchDraw';
import { Props } from '../world/props';
import { skateLines } from '../world/skate';
import { parkCovers, skatePlaces } from '../world/skateDraw';
import { cabinLines, wcCovers, wcGlow } from '../world/toilets';
import { Sky, SKY_LOOKUP } from '../world/sky';
import { SkyView } from '../world/skyView';
import { clockText, HOURS, pace, type TimeOfDay } from '../world/daylight';
import { FarShore } from '../world/farShore';
import { Reeds } from '../world/reeds';
import { Boulders, scatterBoulders } from '../world/boulders';
import { send, Sender, slim } from '../world/slim';
import { carLines, dropLines, ParkedCars } from '../world/cars';
import { type AreaId, crossed, nearing } from '../world/crossings';
import { Lamplight } from '../world/lamplight';
import { groundMaterial, noiseTexture, surfaceUniforms, WATER, type SurfaceUniforms } from '../world/surfaces';
import { Obstacles } from '../world/obstacles';
import { eavesOf } from '../world/roofs';
import { inRing, Terrain } from '../world/terrain';
import { surfaceTextures } from '../world/textures';
import { Bounce } from '../world/bounce';
import { shelter, Waves } from '../world/waves';
import { Passengers } from './passengers';
import { mirrored, MIRRORED, WaterMirror, waterInView } from '../world/waterMirror';
import { Sailing } from '../world/sailing';
import { Trams } from '../world/trams';
import { BikeModel } from './bikeModel';
import { shapesAhead } from './shapesAhead';
import { Life, STEP } from './life';
import { Sound } from './sound';
import { type Area, areaBy, areaHere, type Scene, type Sight, startIn } from '../areas';
import { restock } from './sculpt';
import { mapImage } from './mapImage';
import { Cinema, crowns, LASTS } from './cinema';
import type { Pedestrian } from './pedestrian';
import { HEAD, undress } from './person';
import { ASIDE, FOOT_DOWN, MOUNT_TIME } from './mount';
import { PACE, Stroll } from './stroll';
import { Rider } from './rider';
import { RoadGraph, Route, type Offer, type Turn } from './roads';
import { EYE, Walker, type Pace } from './walker';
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
const STEEPER = 4; // percent of slope by which the trainer's gradient may change at a time, twice a second
const LEAVING = 0.4, NEAR = 400; // seconds of fading out at a crossing, and metres from it at which the other map is fetched

const ROADS_ONLY = (e: { k: string }) => e.k !== 'service' && e.k !== 'path' && e.k !== 'footway' && e.k !== 'track';
const bearing = (deg: number) => Math.PI - (deg * Math.PI) / 180; // compass to game heading

/** What is built at start, in this order. `share` is about how long each takes. */
export const STEPS = [
  { id: 'land', share: 0.3 }, { id: 'sky', share: 0.3 }, { id: 'streets', share: 0.5 }, { id: 'houses', share: 0.8 }, { id: 'trees', share: 0.5 }, { id: 'ground', share: 1.5 }, { id: 'bike', share: 0.2 }, { id: 'people', share: 0.4 }, { id: 'light', share: 0.9 }, { id: 'look', share: 0.7 },
] as const;
export type Step = (typeof STEPS)[number]['id'] | 'ready';

export class Game {
  map!: HTMLCanvasElement;
  rider!: Rider;
  terrain!: Terrain;
  walker!: Walker;
  /** Off the bike and on foot. */
  walking = false;
  mode: 'menu' | 'ride' | 'paused' = 'menu';
  private graph!: RoadGraph;
  private obstacles!: Obstacles;
  private boulders!: Boulders;
  /** What this area has by hand and moves by itself. */
  private scenes: Scene[] = [];
  private parked!: ParkedCars;
  private life!: Life;
  private sound!: Sound;
  private cinema!: Cinema;
  /** On-rails or free, as chosen; the rider in the menu always follows the road. */
  private roads = false;
  private veil = 0; // seconds of fading in still to go
  private reach = 1; // how much of the camera's usual distance has room
  private link: BikeLink | null = null;
  private renderer!: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(58, 1, 0.2, 9000);
  private sky!: Sky;
  private post!: Post;
  private waves!: Waves;
  private sailing!: Sailing; private trams: Trams | null = null;
  private plants!: Plants;
  private grass!: Grass;
  private around!: GroundMap;
  private tracks!: Tracks;
  private props!: Props;
  private facade!: THREE.MeshStandardMaterial;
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

  readonly area: Area;
  private constructor(private canvas: HTMLCanvasElement, readonly data: MapData) { this.area = areaHere(data.world); this.wanted = this.area.starts[0].id; }

  /** Build the world step by step, so that the page can draw in between. `onStep` hears what is being made and how much of everything is done, 0 to 1. */
  static async create(canvas: HTMLCanvasElement, data: MapData, settings: Settings, onStep: (step: Step, done: number) => void, wanted = () => true): Promise<Game | null> {
    const g = new Game(canvas, data), all = STEPS.reduce((n, q) => n + q.share, 0);
    try { for (const at of g.build(settings)) {
      if (at instanceof Promise) await at;
      else { performance.mark(`step ${at[0]}`); const k = STEPS.findIndex((q) => q.id === at[0]); onStep(at[0], (STEPS.slice(0, k).reduce((n, q) => n + q.share, 0) + at[1] * STEPS[k].share) / all); await new Promise((r) => setTimeout(r, 0)); }
      if (!wanted()) { g.dispose(); return null; }
    } } catch (e) { g.dispose(); throw e; }
    g.sound.prepare();
    onStep('ready', 1);
    g.last = performance.now(); g.frame = requestAnimationFrame(g.tick);
    return g;
  }

  /** Stops before each of STEPS, and in the middle of long ones. */
  private *build(settings: Settings): Generator<[Exclude<Step, 'ready'>, number] | Promise<unknown>, void> {
    const { canvas, data } = this, { hand } = this.area; restock(); undress();
    const bodies = shapesAhead(), tiles = this.tiles = new GroundAhead(data, () => this.terrain), trees = this.trees = new TreesAhead();
    yield ['land', 0];
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, reversedDepthBuffer: true, powerPreference: 'high-performance' });
    this.canvas.addEventListener('webglcontextlost', this.lost);
    // Values that are the same for a whole triangle come from its first corner. From the last, as is usual, a Mac's driver has to write every list of corners anew for each picture: gigabytes of it.
    { const first = this.renderer.getContext().getExtension('WEBGL_provoking_vertex'); first?.provokingVertexWEBGL(first.FIRST_VERTEX_CONVENTION_WEBGL); }
    this.renderer.toneMapping = THREE.NoToneMapping; // done at the end, in Post
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.terrain = new Terrain(data);
    const stones = scatterBoulders(data.world, this.terrain);
    this.obstacles = new Obstacles({ ...data.world, block: [...(data.world.block ?? []), ...(hand.lines ?? []), ...cabinLines(hand.toilets), ...(hand.rails?.(this.terrain) ?? []), ...railLines(this.terrain.laid), ...skateLines(data.world, this.terrain.parks), ...padelLines(data.world), ...carLines(data.world)] }, [...stones, ...(hand.solid ?? [])], this.terrain.bores, this.terrain.perch, this.terrain.rails());
    yield ['sky', 0];
    this.sky = new Sky(this.scene, this.renderer);
    const noise = noiseTexture();
    this.surfaces = surfaceUniforms(surfaceTextures(this.renderer), this.sky.dir);
    const land = new THREE.Group();
    this.around = new GroundMap(land, [...this.terrain.deckCovers(), ...this.terrain.stepCovers(), ...parkCovers(this.terrain), ...pitchCovers(data.world), ...wcCovers(hand.toilets, data.world.buildings), ...(hand.covers?.(data.world, this.terrain) ?? [])]); this.tracks = new Tracks(this.terrain);
    const ground = groundMaterial(noise, this.surfaces, this.around.uniforms, this.tracks.uniforms);
    this.facade = facadeMaterial(noise, this.surfaces);
    this.waves = new Waves(shelter(data.surface, data.world.half, WATER));
    this.post = new Post(this.renderer, this.sky, noise, this.waves, data.world.half);
    yield ['streets', 0];
    this.graph = new RoadGraph(data.world);
    this.rider = new Rider(this.terrain, this.graph, this.obstacles);
    this.cinema = new Cinema(this.terrain, this.obstacles, crowns(data.world, this.terrain));
    this.walker = new Walker(this.terrain, this.obstacles, data.world.piers);
    this.props = new Props(data.world, this.terrain, noise, ground, hand); send(this.renderer, this.props.group);
    const rail = new THREE.MeshStandardMaterial({ color: '#59666b', roughness: 0.5, metalness: 0.4, side: THREE.DoubleSide });
    const shore = buildShore(data, this.terrain, ground), bridges = buildBridges(data, this.terrain, ground, rail); send(this.renderer, shore, bridges);
    yield ['houses', 0];
    const sender = new Sender(this.renderer), houses = buildBuildings(data.world, this.terrain, this.facade, hand, sender.add); sender.end();
    yield ['trees', 0];
    yield trees.ready;
    this.plants = new Plants(data.world, this.terrain, this.renderer, this.surfaces, trees);
    this.boulders = new Boulders(stones, this.terrain, ground);
    this.scenes = (hand.scenes ?? []).map((make) => make({ world: data.world, terrain: this.terrain, facade: this.facade, ground, time: this.plants.time }));
    const mats = sportsMats(data.world, this.terrain, hand.floods); for (const s of [mats, skatePlaces(data.world, this.terrain), padelCourts(data.world, this.terrain), pitches(data.world, this.terrain)]) if (s) this.scenes.push(s);
    this.grass = new Grass(data, this.terrain, this.around.uniforms, noise);
    for (let from = performance.now(); ; ) {
      const done = tiles.done(); yield ['ground', done]; if (done === 1) break;
      if (tiles.alone) while (performance.now() - from < 30 && tiles.done() < 1) tiles.make(); else yield new Promise((r) => setTimeout(r, 30));
      from = performance.now();
    }
    land.add(buildGround(data, this.terrain, ground, tiles.meshes(ground))); send(this.renderer, land);
    yield ['bike', 0]; yield bodies;
    this.bike = new BikeModel(); this.player = this.bike.afoot(); this.stroller = this.bike.stroller();
    yield ['people', 0];
    this.parked = new ParkedCars(data.world, this.terrain);
    this.life = new Life(data.world, this.terrain, this.obstacles, hand); this.life.marks = this.tracks; this.player.onStep = this.stroller.onStep = (x, z, h, side, v) => this.tracks.foot(x, z, h, side, v);
    this.sound = new Sound(data.world, this.terrain, hand.bells);
    this.sailing = new Sailing(this.waves, this.sky, hand.loops ?? []);
    if (data.world.rails?.length) { this.trams = new Trams(data.world, this.terrain, hand.trams); this.scene.add(this.trams.group); this.life.heavy = this.trams.list.flatMap((t) => t.parts); this.trams.signals = this.props.signals; this.trams.board(new Passengers(this.trams.most())); }
    this.life.signals = this.props.signals;
    this.scene.add(
      land, this.boulders.group, ...this.scenes.map((s) => s.group), this.parked.set.group, this.life.group, this.sailing.group, this.grass.group, shore, bridges,
      houses, this.plants.group, this.props.group, this.bike.group, this.player.group, this.stroller.group,
    );
    for (const o of [this.bike.group, this.player.group, this.stroller.group, ...this.scenes.filter((s) => s.small).map((s) => s.group), this.life.group, this.sailing.group]) o.traverse((q) => { q.userData.small = true; });
    this.life.group.traverse((o) => { if (o instanceof THREE.InstancedMesh) o.userData.small = false; }); // cars
    // These never move, so their thousands of parts need no care from frame to frame.
    this.scene.updateMatrixWorld(true);
    for (const o of [land, this.boulders.group, ...this.scenes.map((s) => s.group), this.parked.set.group, this.plants.group, this.props.group]) o.updateMatrixWorld = () => {};
    this.farShore = new FarShore(data.world, this.terrain, this.facade, this.plants, noise); this.reeds = new Reeds(data.world, this.terrain); this.scene.add(this.farShore.group, this.reeds.group, new Brook(data.world, this.terrain, this.props.time).group);
    slim(land, shore, bridges, houses, this.props.group, this.plants.group, this.boulders.group, this.farShore.group, ...this.scenes.map((s) => s.group)); // before anything of it is drawn
    yield ['light', 0];
    const open = new SkyView(this.renderer, data, houses, (x, z) => this.terrain.ground(x, z));
    this.lamplight = new Lamplight(data.world, this.terrain, open, [...(hand.glow?.(this.terrain) ?? []), ...padelGlow(data.world, (x, z) => this.terrain.ground(x, z)), ...wcGlow(hand.toilets, data.world.buildings, this.terrain)]); this.bounce = new Bounce(this.renderer, data, this.sky, open); this.post.mirror = open.uniforms; this.mirrorAll(land, shore, bridges, houses); this.bounce.lamps = this.post.lamps.map = this.lamplight.map;
    this.scene.add(this.headlight, this.headlight.target);
    this.map = mapImage(data);
    this.preview(settings.start);
    this.apply(settings);
    this.resize();
    window.addEventListener('resize', this.resize);
    yield ['look', 0]; // the graphics card gets its programs ready
    this.step(0.016); this.draw();
  }

  setLink(link: BikeLink) { this.link = link; }

  private daylight?: TimeOfDay;
  private farShore!: FarShore;
  private reeds!: Reeds;
  private lamplight!: Lamplight;
  private bounce!: Bounce;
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
    this.sky.aim(this.hour, this.facade);
    const on = this.sky.look.lamps, dark = on > 0.5; if (dark !== this.dark) { this.dark = dark; this.lampOn = dark; }
    this.props.light(on); this.lamplight.power = this.post.lamps.power = on; this.life.night = this.sailing.night = this.farShore.night = on; this.life.mist = this.sky.weather.mist; if (this.trams) this.trams.night = on;
    if (atOnce) { this.sky.repaint(); this.post.air.restart(); } else this.sky.follow();
  }
  /** What stands or moves by the water is drawn once more for its mirror image. */
  private mirrorAll(...still: THREE.Object3D[]) {
    const mirror = new WaterMirror(this.sky, SKY_LOOKUP), way = new THREE.Vector3();
    for (const g of [...still, ...this.scenes.map((s) => s.group), this.props.group, this.boulders.group, this.reeds.group, this.farShore.group, this.sailing.group, ...this.plants.pictures]) g.traverse((o) => { if (o.layers.mask === 1 && !o.userData.pond) o.layers.enable(MIRRORED); });
    // Everyone who is about, but not the light and the shade that cars throw on the road.
    for (const g of [this.life.group, this.parked.set.group, this.bike.group, this.player.group, this.stroller.group, ...(this.trams ? [this.trams.group] : [])]) mirrored(g);
    // The player's own head, or all of them on the saddle, is kept out of their eyes' way, not out of the water.
    mirror.around = (on) => {
      this.plants.onlyPictures(on); if (this.mounting || this.mode === 'menu') return;
      if (this.walking) this.afoot.showHead(on || this.headSeen); else if (this.view === 'saddle') this.bike.showRider(on);
    };
    this.post.water = { mirror, level: () => waterInView(this.camera.position, this.camera.getWorldDirection(way), Math.atan(Math.tan((this.camera.fov * Math.PI) / 360) * this.camera.aspect), (x, z) => (this.waves.at(x, z)[0] > 0 ? this.terrain.pond(x, z) ?? 0.02 : null)) };
  }
  private headSeen = true;
  private quality?: Settings['quality'];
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
    this.post.setQuality(q.post); this.plants.grain = q.post.samples === 0;
    this.plants.nearDistance = q.near; this.plants.farDistance = q.far; this.props.leaves = q.far * 0.2; this.boulders.reach = Math.min(420, q.far * 0.18); for (const s of this.scenes) if (s.reach !== undefined) s.reach = Math.min(150, q.near * 1.6);
    if (s.quality !== this.quality) { this.quality = s.quality; this.grass.setRings(q.grass, q.near >= 70); }
    this.bike.setJersey(s.jersey);
    this.rider.riderKg = s.riderKg;
    this.roads = s.mode === 'road'; if (this.mode !== 'menu' && this.rider.setFollow(this.roads)) this.cutTo();
    this.life.amount = !s.life ? 0 : s.quality === 'low' ? 0.5 : 1; this.life.group.visible = s.life; this.parked.reach = s.quality === 'low' ? 160 : 330; this.sound.setVolume(s.sound);
    this.setCamera(s.camera);
    if (this.trams) this.trams.reach = s.quality === 'low' ? 0 : s.quality === 'medium' ? 40 : 62;
    this.lamplight.reach(this.scene); this.bounce.on = s.quality !== 'low'; this.reeds.reach = q.grass.length ? 260 : 0; this.farShore.share = s.quality === 'low' ? 0.4 : s.quality === 'medium' ? 0.7 : 1;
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

  /** Called when the player rides or walks over a crossing, once the picture is dark. */
  onCross?: (c: Carry) => void;
  private leaving: { to: AreaId; t: number } | null = null; private asking = 0;
  /** Is the player at a crossing? The other map is on its way long before that, so that there is less to wait for. */
  private border(dt: number) {
    const at = this.walking ? this.walker : this.rider;
    if (this.leaving) {
      const q = this.leaving, was = q.t; q.t += dt; if (was >= LEAVING || q.t < LEAVING) return;
      const r = this.rider, { distance, climb, seconds, joules } = r;
      this.onCross?.({ from: this.area.id, to: q.to, x: at.x, y: at.y, z: at.z, heading: at.heading, speed: r.speed, walking: this.walking, tilt: this.walker.tilt, bike: { x: r.x, z: r.z, heading: r.heading }, trip: { distance, climb, seconds, joules }, hour: this.hour, lamp: this.lampOn, cruise: this.keys.cruise, power: this.power, cadence: this.cadence, pixels: this.pixels, grade: r.grade }); return;
    }
    const over = this.mounting ? undefined : crossed(this.area.id, at.x, at.z); if (over) { this.leaving = { to: over.to, t: 0 }; return; }
    if ((this.asking -= dt) > 0) return; this.asking = 1;
    const near = nearing(this.area.id, at.x, at.z, NEAR); if (near) askAhead(areaBy(near.to).path); else if (!nearing(this.area.id, at.x, at.z, NEAR * 1.5)) dropAhead();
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

  private tiles?: GroundAhead; private trees?: TreesAhead;
  dispose() {
    cancelAnimationFrame(this.frame);
    window.removeEventListener('resize', this.resize);
    // Left in the middle of being built, some of it may not be there yet.
    this.tiles?.dismiss(); this.trees?.dismiss(); this.sound?.dispose();
    this.post?.dispose(); this.sky?.aurora.dispose();
    this.scene?.traverse((o) => {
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
    this.measure(now - this.last);
    this.last = now;
    this.step(dt);
    this.draw();
  };

  private draw() { this.post.dark = this.mode === 'menu' ? this.cinema.dark : Math.min(1, Math.max(this.veil, this.leaving?.t ?? 0) / 0.4); this.post.render(this.scene, this.camera, this.clock, this.walking || this.mounting ? this.afoot.group : this.bike.tilt); }

  /** Advance the ride and the view. Public so a test can run it without waiting for frames. */
  step(dt: number) {
    this.clock += dt; this.veil = Math.max(0, this.veil - dt);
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
    this.plants.time.value = this.reeds.time.value = this.grass.time.value = this.props.time.value = this.clock;
    this.plants.room.value = this.walking || this.mode === 'menu' ? 0.7 : 4; this.plants.update(this.camera.position); // the camera rides 4.6 m behind
    this.around.update(this.camera.position, this.renderer);
    if (moving) { const s = Math.sin(r.heading) * 0.5, c = Math.cos(r.heading) * 0.5; this.tracks.wheel(1, r.x + s, r.z + c); this.tracks.wheel(2, r.x - s, r.z - c); }
    this.tracks.update(this.mode === 'paused' ? 0 : dt, this.walking ? this.walker : r, this.renderer);
    this.grass.update(this.camera.position);
    this.props.update(this.camera.position.x, this.camera.position.z);
    this.boulders.update(this.camera.position.x, this.camera.position.z); this.reeds.update(this.camera.position.x, this.camera.position.z);
    for (const s of this.scenes) s.update?.(this.camera.position.x, this.camera.position.z);
    this.parked.update(this.camera.position.x, this.camera.position.z);
    const me = this.walking ? this.walker : r;
    const left = this.walking ? { x: r.x, z: r.z, heading: r.heading } : null, to = this.camera.getWorldDirection(this.moved), look = Math.atan2(to.x, to.z);
    this.props.signals.update(this.mode === 'paused' ? 0 : dt, this.camera.position.x, this.camera.position.z);
    if (this.life.amount) this.life.update(this.mode === 'paused' ? 0 : dt, { x: me.x, z: me.z, speed: me.speed, heading: me.heading, walking: this.walking, eye: this.camera.position, look, bike: left, path: this.walking ? undefined : this.path() });
    if (this.trams) { this.trams.group.visible = !!this.life.amount; if (this.life.amount) this.trams.update(this.mode === 'paused' ? 0 : Math.min(dt, 0.1), [...this.life.bodies(), { x: me.x, z: me.z, r: 0.9 }, ...(left ? [{ ...left, r: 0.9, half: [0.9, 0.35] as const }] : [])], this.camera.position); }
    if (this.life.amount && this.mode === 'ride') this.keepOff();
    this.sound.update(dt, { x: me.x, y: me.y, z: me.z, heading: me.heading, speed: me.speed, cadence: this.cadence, power: this.power, walking: this.walking, braking: this.keys.brake, strides: this.afoot.strides, hour: this.hour, duck: this.life.amount ? this.life.fowl.nearest : null, cars: this.life.heard(me.x, me.z), paused: this.mode === 'paused' });
    this.camera.updateMatrixWorld(); this.wear(dt);
    this.post.paddlers = this.life.amount ? this.life.fowl.swimmers : [];
    this.post.rollers = [...(this.life.amount ? this.life.bodies().filter((b) => b.half[0] > 0.5) : []), ...this.life.heavy].map((b) => ({ x: b.x, z: b.z, heading: b.heading, half: b.half, y: this.terrain.deck(b.x, b.z) ?? this.terrain.street(b.x, b.z), tall: b.half[0] > 3 ? 4 : 1.8 }));
    this.post.wakes = this.sailing.update(this.clock, this.camera.position, this.camera.getWorldDirection(this.moved));
    this.sky.update(this.camera.position, dt);
    this.bounce.update(this.camera.position, this.lamplight.power);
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
