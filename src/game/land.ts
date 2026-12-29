// One area and all that stands and moves there, in its own metres and with a scene of its own. The game keeps what goes along with the player: the bike, the sky, the picture and the sound.
import { Brink } from '../world/brink';
import * as THREE from 'three';
import { type Area, areaHere, type Scene } from '../areas';
import { Boulders, scatterBoulders } from '../world/boulders';
import { Bounce } from '../world/bounce';
import { Brook } from '../world/brook';
import { facadeMaterial, raiseBuildings } from '../world/buildings';
import { carLines, ParkedCars } from '../world/cars';
import type { MapData } from '../world/data';
import { FarShore } from '../world/farShore';
import { Grass } from '../world/grass';
import { buildBridges, buildGround, raiseShore } from '../world/ground';
import { GroundTiles } from '../world/groundTiles';
import type { SmallParts } from '../world/smallParts';
import { GroundMap } from '../world/groundMap';
import { Lamplight } from '../world/lamplight';
import { sportsMats } from '../world/mats';
import { Obstacles } from '../world/obstacles';
import { padelGlow, padelLines } from '../world/padel';
import { padelCourts } from '../world/padelDraw';
import { platformGlow, platformLines, platformPosts } from '../world/platforms';
import { tramStops } from '../world/platformDraw';
import { rackLines } from '../world/racks';
import { parkedBikes, rackCovers } from './parkedBikes';
import { pitchCovers, pitches } from '../world/pitchDraw';
import { toWorld } from '../world/plane';
import { type Flora, Plants } from '../world/plants';
import { type Later } from '../world/parts';
import { SeaBed } from '../world/seabed';
import { Props } from '../world/props';
import { Reeds } from '../world/reeds';
import { Sailing } from '../world/sailing';
import { skateLines } from '../world/skate';
import { parkCovers, skatePlaces } from '../world/skateDraw';
import type { Sky } from '../world/sky';
import { SkyView } from '../world/skyView';
import { whole } from '../world/seams';
import { Sender, sending } from '../world/slim';
import { railLines } from '../world/steps';
import { groundMaterial, type SurfaceUniforms, WATER } from '../world/surfaces';
import { terraces } from '../world/terraces';
import { Terrain } from '../world/terrain';
import { treePits } from '../world/treePits';
import { cabinLines, wcCovers, wcGlow } from '../world/toilets';
import { Tracks } from '../world/tracks';
import { Trams } from '../world/trams';
import { TreesAhead } from '../world/treesAhead';
import { mirrored, MIRRORED } from '../world/waterMirror';
import { type Shelter, shelterParts, type Waves } from '../world/waves';
import { Cinema, crowns } from './cinema';
import { letGo } from './letGo';
import { Life, type Viewer } from './life';
import { mapImage } from './mapImage';
import { Passengers } from './passengers';
import type { PostQuality } from '../world/post';
import { Rider } from './rider';
import { RoadGraph } from './roads';
import { bookmark, turnTo } from './sculpt';
import type { Settings } from './settings';
import { Walker } from './walker';

/** What every area is built with. */
export interface Kit { renderer: THREE.WebGLRenderer; sky: Sky; noise: THREE.Texture; surfaces: SurfaceUniforms; waves: Waves; /** Settles when the workers have sculpted the people. */ bodies: Promise<void>; /** Where in the stock of sculpted shapes the people of a town begin. */ people?: ReturnType<typeof bookmark>; /** Trees as shapes and pictures, once the first area has made them. */ flora?: Flora }

/** What is built at start, in this order. `share` is about how long each takes. */
export const STEPS = [
  { id: 'land', share: 0.3 }, { id: 'sky', share: 0.3 }, { id: 'streets', share: 0.5 }, { id: 'houses', share: 0.8 }, { id: 'trees', share: 0.5 }, { id: 'ground', share: 1.5 }, { id: 'bike', share: 0.2 }, { id: 'people', share: 0.4 }, { id: 'light', share: 0.9 }, { id: 'look', share: 0.7 },
] as const;
export type Step = (typeof STEPS)[number]['id'] | 'ready';
/** A place where building may stop for a moment: how far it is, or something to wait for. */
export type Stop = [Exclude<Step, 'ready'>, number] | Promise<unknown> | undefined;

/** Where things are drawn finely and how far they show, by the quality of the picture. */
export interface Detail { quality: Settings['quality']; life: boolean; near: number; far: number; grass: Parameters<Grass['setRings']>[0]; post: PostQuality }

export class Land {
  readonly area: Area;
  readonly scene = new THREE.Scene();
  /** Its origin in the world's metres (`plane.ts`). */
  readonly at: readonly [number, number];
  map!: HTMLCanvasElement;
  terrain!: Terrain;
  graph!: RoadGraph;
  /** Where one gets into the areas next door. */
  brink!: Brink;
  obstacles!: Obstacles;
  rider!: Rider;
  walker!: Walker;
  cinema!: Cinema;
  life!: Life;
  tracks!: Tracks;
  shelter!: Shelter;
  facade!: THREE.MeshStandardMaterial;
  around!: GroundMap;
  props!: Props;
  plants!: Plants;
  grass!: Grass;
  boulders!: Boulders;
  /** What this area has by hand and moves by itself. */
  scenes: Scene[] = [];
  parked!: ParkedCars;
  sailing!: Sailing;
  trams: Trams | null = null;
  farShore!: FarShore;
  reeds!: Reeds;
  open!: SkyView;
  lamplight!: Lamplight;
  bounce!: Bounce;
  /** The ground, finely near the viewer. */
  tiles!: GroundTiles;
  /** Door frames, gutters and such near the viewer. */
  parts!: SmallParts; private ground!: THREE.Material; private trees?: TreesAhead;

  constructor(readonly data: MapData) { this.area = areaHere(data.world); this.at = toWorld(this.area.id, 0, 0); }

  /** `guests` makes what goes along with the player, for the area where a game begins: at a set point, because all people come from one stock. */
  *build(kit: Kit, near: readonly [number, number], guests?: () => THREE.Object3D[]): Generator<Stop, void> {
    const { data } = this, { world } = data, { hand } = this.area, { renderer, noise, surfaces, sky } = kit;
    this.renderer = renderer; const tiles = this.tiles = new GroundTiles(data, () => this.terrain, near), trees = this.trees = kit.flora ? undefined : new TreesAhead(), later: Later = {}, rest = () => later.rest!;
    const terrain = this.terrain = new Terrain(data); yield;
    yield* SeaBed.make(terrain, world); const stones = scatterBoulders(world, terrain); yield;
    this.obstacles = new Obstacles({ ...world, block: [...(world.block ?? []), ...(hand.lines ?? []), ...cabinLines(hand.toilets), ...(hand.rails?.(terrain) ?? []), ...railLines(terrain.laid), ...skateLines(world, terrain.parks), ...padelLines(world), ...platformLines(world), ...rackLines(world), ...carLines(world)] }, [...stones, ...platformPosts(world), ...(hand.solid ?? [])], terrain.bores, terrain.perch, terrain.rails(), [...terrain.laid, ...terrain.flights]);
    yield ['sky', 0];
    const land = new THREE.Group();
    yield; this.around = new GroundMap(land, [...terrain.deckCovers(), ...terrain.stepCovers(), ...parkCovers(terrain), ...pitchCovers(world), ...rackCovers(world), ...wcCovers(hand.toilets, world.buildings), ...(hand.covers?.(world, terrain) ?? [])], this.at); this.tracks = new Tracks(terrain);
    yield; const ground = this.ground = groundMaterial(noise, surfaces, this.around.uniforms, this.tracks.uniforms);
    this.facade = facadeMaterial(noise, surfaces);
    yield; this.shelter = yield* shelterParts(data.surface, world.half, WATER);
    yield ['streets', 0];
    this.graph = new RoadGraph(world); yield; this.brink = new Brink(this.area.id, terrain, world.edges); yield;
    this.rider = new Rider(terrain, this.graph, this.obstacles);
    yield; this.cinema = new Cinema(terrain, this.obstacles, crowns(world, terrain));
    this.walker = new Walker(terrain, this.obstacles, world.piers); yield;
    this.props = new Props(world, terrain, noise, ground, hand, later); yield* rest(); yield* sending(renderer, this.props.group); while (this.props.fences.update(near[0], near[1], renderer)) yield;
    const rail = new THREE.MeshStandardMaterial({ color: '#59666b', roughness: 0.5, metalness: 0.4, side: THREE.DoubleSide });
    const shore = yield* raiseShore(data, terrain, ground), bridges = buildBridges(data, terrain, ground, rail); yield; yield* sending(renderer, shore, bridges);
    yield ['houses', 0];
    const sender = new Sender(renderer), { group: houses, parts } = yield* raiseBuildings(world, terrain, this.facade, hand, sender.add); sender.end(); this.parts = parts;
    while (parts.update(near[0], near[1], renderer)) yield;
    yield ['trees', 0];
    if (trees) { yield trees.ready; kit.flora = yield* Plants.flora(renderer, trees); }
    this.plants = new Plants(world, terrain, surfaces, kit.flora!, later); yield* rest(); while (this.plants.woods.update(near[0], near[1])) yield;
    this.boulders = new Boulders(stones, terrain, ground, later); yield* rest();
    for (const make of hand.scenes ?? []) { const s = make({ world, terrain, facade: this.facade, ground, time: this.plants.time }); this.scenes.push('next' in s ? yield* s : s); yield; }
    for (const make of [() => sportsMats(world, terrain, hand.floods), () => skatePlaces(world, terrain), () => padelCourts(world, terrain), () => pitches(world, terrain), () => tramStops(world, terrain), () => parkedBikes(world, terrain, this.props.fences), () => treePits(world, terrain, ground), () => terraces(world, terrain, ground, this.facade)]) { const s = make(); if (s) this.scenes.push(s); yield; }
    this.grass = new Grass(data, terrain, this.around.uniforms, noise); yield;
    for (let from = performance.now(); ; ) {
      const done = tiles.done(); yield ['ground', done]; if (done === 1) break;
      let made = tiles.alone; if (made) while (performance.now() - from < 30 && made) made = tiles.make(); if (!made) yield new Promise((r) => setTimeout(r, 30));
      from = performance.now();
    }
    while (tiles.put(ground, renderer)) yield;
    const rest_ = buildGround(data, terrain, ground); land.add(rest_, tiles.group); yield; yield* sending(renderer, rest_);
    yield ['bike', 0]; yield kit.bodies;
    const along = guests?.() ?? []; if (guests) kit.people = bookmark();
    yield ['people', 0];
    this.parked = new ParkedCars(world, terrain); yield;
    if (!guests && kit.people) turnTo(kit.people);
    this.life = new Life(world, terrain, this.obstacles, hand, later); yield* rest(); this.life.marks = this.tracks; whole(this.life.gulls);
    this.sailing = new Sailing(kit.waves, sky, hand.loops ?? []); yield;
    if (world.rails?.length) { this.trams = new Trams(world, terrain, hand.trams); this.scene.add(this.trams.group); this.life.heavy = this.trams.list.flatMap((t) => t.parts); this.trams.signals = this.props.signals; yield; this.trams.board(new Passengers(this.trams.most())); yield; }
    this.life.signals = this.props.signals;
    this.scene.add(
      land, this.boulders.group, ...this.scenes.map((s) => s.group), this.parked.set.group, this.life.group, this.sailing.group, this.grass.group, shore, bridges,
      houses, this.plants.group, this.props.group, ...along,
    );
    for (const o of [...along, ...this.scenes.filter((s) => s.small).map((s) => s.group), this.life.group, this.sailing.group]) o.traverse((q) => { q.userData.small = true; });
    this.life.group.traverse((o) => { if (o instanceof THREE.InstancedMesh) o.userData.small = false; }); // cars
    // These never move, so their thousands of parts need no care from frame to frame.
    this.scene.updateMatrixWorld(true);
    for (const o of [land, this.boulders.group, ...this.scenes.map((s) => s.group), this.parked.set.group, this.plants.group, this.props.group]) o.updateMatrixWorld = () => {};
    yield; this.farShore = new FarShore(world, terrain, this.facade, this.plants, noise, later); yield* rest(); this.reeds = new Reeds(world, terrain); yield; this.scene.add(this.farShore.group, this.reeds.group, new Brook(world, terrain, this.props.time).group);
    for (const g of [land, shore, bridges, houses, this.props.group, this.plants.group, this.boulders.group, this.farShore.group, ...this.scenes.map((s) => s.group)]) yield* sending(renderer, g); // before anything of it is drawn
    yield ['light', 0];
    const high = (x: number, z: number) => terrain.ground(x, z);
    this.open = new SkyView(renderer, data, houses, high, later); yield* rest(); yield;
    this.lamplight = new Lamplight(world, terrain, this.open, [...(hand.glow?.(terrain) ?? []), ...padelGlow(world, high), ...platformGlow(world, high), ...wcGlow(hand.toilets, world.buildings, terrain)]);
    yield; this.bounce = new Bounce(renderer, data, sky, this.open); this.bounce.lamps = this.lamplight.map; yield;
    // What stands or moves by the water is drawn once more for its mirror image.
    for (const g of [land, shore, bridges, houses, ...this.scenes.map((s) => s.group), this.props.group, this.boulders.group, this.reeds.group, this.farShore.group, this.sailing.group, ...this.plants.pictures]) g.traverse((o) => { if (o.layers.mask === 1 && !o.userData.pond) o.layers.enable(MIRRORED); });
    tiles.onFine = (x, z, side) => this.around.changed(x, z, side);
    tiles.shown((m) => m.layers.enable(MIRRORED)); for (const l of [parts, this.props.fences]) l.onAdd = (o) => o.traverse((m) => { if (m.layers.mask === 1) m.layers.enable(MIRRORED); });
    // Everyone who is about, but not the light and the shade that cars throw on the road.
    for (const g of [this.life.group, this.parked.set.group, ...along, ...(this.trams ? [this.trams.group] : [])]) mirrored(g);
    yield; this.map = mapImage(data);
  }

  /** How much of it is drawn, and how finely. */
  show(d: Detail) {
    const { plants, boulders, life, parked, trams } = this, low = d.quality === 'low';
    plants.grain = d.post.samples === 0; plants.nearDistance = d.near; plants.farDistance = d.far; this.props.leaves = d.far * 0.2; boulders.reach = Math.min(420, d.far * 0.18); for (const s of this.scenes) if (s.reach !== undefined) s.reach = Math.min(150, d.near * 1.6);
    if (d.quality !== this.quality) { this.quality = d.quality; this.grass.setRings(d.grass, d.near >= 70); }
    life.amount = !d.life ? 0 : low ? 0.5 : 1; life.group.visible = d.life; parked.reach = low ? 160 : 330;
    if (trams) trams.reach = low ? 0 : d.quality === 'medium' ? 40 : 62;
    this.lamplight.reach(this.scene); this.bounce.on = !low; this.reeds.reach = d.grass.length ? 260 : 0; this.farShore.share = low ? 0.4 : d.quality === 'medium' ? 0.7 : 1;
  }
  private quality?: Detail['quality'];

  /** What burns by the clock. */
  light({ look, weather }: Sky) {
    const on = look.lamps; this.facade.emissive.setScalar(look.windows);
    this.props.light(on); this.lamplight.power = on; this.life.night = this.sailing.night = this.farShore.night = on; this.life.mist = weather.mist; if (this.trams) this.trams.night = on;
  }

  /** Get ready to be seen from a place: near and far trees, grass, the ground's classes and the like. */
  follow(eye: THREE.Vector3, clock: number, renderer: THREE.WebGLRenderer) {
    this.plants.time.value = this.reeds.time.value = this.grass.time.value = this.props.time.value = clock;
    this.tiles.update(eye.x, eye.z, this.ground, renderer); /* one at a time, what is missed most first */ if (!this.plants.woods.update(eye.x, eye.z) && !this.parts.update(eye.x, eye.z, renderer)) this.props.fences.update(eye.x, eye.z, renderer); this.plants.update(eye); this.around.update(eye, renderer); this.grass.update(eye); this.props.update(eye.x, eye.z); this.boulders.update(eye.x, eye.z); this.reeds.update(eye.x, eye.z);
    for (const s of this.scenes) s.update?.(eye.x, eye.z);
    this.parked.update(eye.x, eye.z);
  }

  /** Everyone who is about, for `dt` seconds. */
  live(dt: number, v: Viewer & { eye: THREE.Vector3 }) {
    const { life, trams } = this; this.props.signals.update(dt, v.eye.x, v.eye.z);
    if (life.amount) life.update(dt, v);
    if (trams) { trams.group.visible = !!life.amount; if (life.amount) trams.update(Math.min(dt, 0.1), [...life.bodies(), { x: v.x, z: v.z, r: 0.9 }, ...(v.bike ? [{ ...v.bike, r: 0.9, half: [0.9, 0.35] as const }] : [])], v.eye); }
  }

  /** Stop the workers of a land that is no longer wanted. */
  /** Is everything here that is made where the viewer is? */
  settled(x: number, z: number) { return this.tiles.settled(x, z) && this.plants.woods.settled(x, z) && this.parts.settled(x, z) && this.props.fences.settled(x, z); }
  dismiss() { this.tiles?.dismiss(); this.trees?.dismiss(); }
  /** Gone for good, while others are still drawn: give back what only this area has on the graphics card. */
  dispose() { this.dismiss(); if (this.renderer) letGo(this, this.renderer); }
  private renderer?: THREE.WebGLRenderer;
}
