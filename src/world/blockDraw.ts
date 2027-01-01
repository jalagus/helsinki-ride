// Everything that stands on one block and is drawn by the block: houses, bridges, shore, street furniture and what is made by hand there.
// It is built from the block's own list of things, a few milliseconds at a time, hung into the world as one group, and thrown away with the block.
import * as THREE from 'three';
import { isPooled } from './pool';
import { shared } from './shared';
import { coverMesh } from './groundMap';
import type { Hand, Scene } from '../areas/area';
import { parkedBikes, rackCovers } from '../game/parkedBikes';
import { BLOCK, type Blocks, type Place } from './blocks';
import { DRAFT } from './crossings';
import { groundOf } from './groundCrew';
import { raiseBuildings } from './buildings';
import { buildGround, raiseBridges, raiseShore } from './ground';
import { keepHeld } from './held';
import type { Thing } from './kasinonranta';
import { hangAs } from './hung';
import { type Bore4, boreOf, type Spot, spotsOf } from './lamplight';
import { shopCovers, shopGlow } from './shopFront';
import { sportsMats } from './mats';
import { padelGlow } from './padel';
import { padelCourts } from './padelDraw';
import type { Later, Parts } from './parts';
import { pitchCovers, pitches } from './pitchDraw';
import { tramStops } from './platformDraw';
import { platformGlow } from './platforms';
import { Props, settledAs } from './props';
import { overheadAs } from './rails';
import { junctionsAs } from './signals';
import { polesAs } from './signs';
import { parkCovers, skatePlaces } from './skateDraw';
import type { SmallParts } from './smallParts';
import { Brook } from './brook';
import { Reeds } from './reeds';
import { Ponds } from './ponds';
import { clipped } from './squares';
import { terraces } from './terraces';
import { wcCovers, wcGlow } from './toilets';
import { treePits } from './treePits';

/** What every block is built with. */
export interface Stuff { ground: THREE.Material; facade: THREE.Material; rail: THREE.Material; noise: THREE.Texture; time: { value: number } }

/** Things made by hand for one place are made once; each block that has any gets copies, as what a block has is freed with it. */
const stock = new WeakMap<Hand, Thing[]>();
function* thingsOf(hand: Hand): Parts<() => Iterable<Thing>> {
  let l = stock.get(hand); if (!l) { l = []; for (const k of hand.things?.() ?? []) { l.push(k); yield; } stock.set(hand, l); }
  return () => l.map((k) => ({ ...k, get geometry() { return k.geometry.clone(); } }));
}

export class BlockScene {
  /** In the world's metres: the block's own are those of its sheet. */
  readonly group = new THREE.Group();
  props!: Props; parts!: SmallParts; /** What people keep on balconies, and downpipes: how far off these show is set by quality. */ lived!: SmallParts; reeds!: Reeds;
  /** What moves or changes with the distance by itself. */
  scenes: Scene[] = [];
  /** Copies that share the shapes: the ground as the map of classes sees it, and the houses as the light does. */
  readonly classes = new THREE.Group(); readonly roofs = new THREE.Group();
  /** Lamps and underpasses, in the world's metres. */
  lamps: Spot[] = []; bores: Bore4[] = [];
  private dx: number; private dz: number;
  private constructor(readonly place: Place) { [this.dx, this.dz] = place.sheet.head.at; this.group.position.set(this.dx, 0, this.dz); this.group.name = `${place.sheet.head.area} ${place.key}`; }

  static *build(blocks: Blocks, place: Place, hand: Hand, stuff: Stuff, made?: THREE.Mesh[] | null): Parts<BlockScene> {
    const s = new BlockScene(place), world = blocks.worldOf(place), t = blocks.of(place), { things: own } = place.sheet.blocks.get(place.key)!, data = { ...blocks.window(place), world }, later: Later = {}; yield;
    // Worked out over the whole sheet when the map was made.
    settledAs(world); hangAs(world, own.hung ?? []); overheadAs(world, own.masts ?? []); junctionsAs(world, own.lights ?? []); polesAs(world, own.signs ?? []);
    const land = made ?? groundOf(blocks, place, stuff.ground); yield;
    const shore = yield* raiseShore(data, t, stuff.ground); yield;
    const bridges = yield* raiseBridges({ ...data, world: { ...world, bridges: world.bridges.filter((b) => t.holds(...middle(b.o))) } }, t, stuff.ground, stuff.rail); yield;
    const extras = buildGround(data, t, stuff.ground); yield;
    const { group: houses, parts, lived, shops } = yield* raiseBuildings(world, t, stuff.facade, { build: hand.build?.filter(({ at }) => t.holds(...at)), chimneys: hand.chimneys, toilets: hand.toilets?.filter(({ at }) => t.holds(...at)) }); s.parts = parts; s.lived = lived;
    s.props = new Props(world, t, stuff.noise, stuff.ground, { ...hand, things: yield* thingsOf(hand) }, later); yield* later.rest!;
    // What rules make of the map's lists.
    for (const make of [() => sportsMats(world, t, hand.floods), () => skatePlaces(world, t), () => padelCourts(world, t), () => pitches(world, t), () => tramStops(world, t), () => parkedBikes(world, t, s.props.fences), () => treePits(world, t, stuff.ground), () => terraces(world, t, stuff.ground, stuff.facade)]) { yield; const made = make(); s.take(made && 'next' in made ? yield* made : made, t); }
    s.reeds = new Reeds(world, t); yield; const brook = new Brook(world, t, stuff.time); keepHeld(brook.group, (x, z) => t.holds(x, z)); yield;
    // What is modelled by hand: of each maker that has something here, what stands on this block.
    const lakes = (world.ponds ?? []).filter((q) => q.part), still = lakes.length ? { ...world, ponds: world.ponds!.filter((q) => !q.part) } : world;
    for (const k of new Set((own.hands ?? []).map((h) => h[2]))) { yield; const made = hand.scenes![k]({ world: still, terrain: t, facade: stuff.facade, ground: stuff.ground, time: stuff.time }); s.take('next' in made ? yield* made : made, t); }
    // Of a lake each block of the draft draws what lies on it.
    if (place.sheet.head.area === DRAFT && lakes.length) { const here = { x0: place.x, z0: place.z, x1: place.x + BLOCK, z1: place.z + BLOCK }; yield; s.scenes.push(new Ponds({ ponds: lakes.map((q) => ({ ...q, o: clipped(q.o, here), i: q.i?.map((g) => clipped(g, here)).filter((g) => g.length > 2) })).filter((q) => q.o.length > 2) }, stuff.time)); }
    yield; const at = (x: number, z: number) => t.holds(x, z), high = (x: number, z: number) => t.ground(x, z), glow = [...(hand.glow?.(t) ?? []), ...padelGlow(world, high), ...platformGlow(world, high), ...wcGlow(hand.toilets, world.buildings, t)].filter(([x, z]) => at(x, z));
    s.lamps = [...spotsOf(world, t, glow), ...shopGlow(shops)].map(([x, z, ...more]) => [x + s.dx, z + s.dz, ...more] as Spot);
    for (const b of t.bores) if (at((b.u.a[0] + b.u.b[0]) / 2, (b.u.a[1] + b.u.b[1]) / 2)) { const p = boreOf(b); p[0].x += s.dx; p[0].y += s.dz; s.bores.push(p); }
    const covers = [...t.deckCovers(), ...t.stepCovers(), ...parkCovers(t), ...pitchCovers(world), ...rackCovers(world), ...wcCovers(hand.toilets, world.buildings), ...(hand.covers?.(world, t) ?? [])].filter((c) => c.p.length > 1 && at(c.p[0], c.p[1])); covers.push(...shopCovers(shops, world, t));
    for (const g of [s.classes, s.roofs]) g.position.copy(s.group.position); if (covers.length) s.classes.add(coverMesh(covers));
    for (const o of [...land, ...extras.children]) s.classes.add(o.clone()); s.roofs.add(houses.clone()); for (const g of [s.classes, s.roofs]) g.updateMatrixWorld(true);
    s.group.add(...land, shore, bridges, extras, houses, s.props.group, s.reeds.group, brook.group, ...s.scenes.map((q) => q.group)); s.group.updateMatrixWorld(true);
    return s;
  }

  /** What is near is made finely and what is far is left out. True while something is still being made. */
  update(x: number, z: number, renderer?: THREE.WebGLRenderer): boolean {
    const u = x - this.dx, v = z - this.dz; this.props.update(u, v); this.reeds.update(u, v); for (const s of this.scenes) s.update?.(u, v); return this.parts.update(u, v, renderer) || this.lived.update(u, v, renderer) || this.props.fences.update(u, v, renderer);
  }
  /** A maker whose things all stand on other blocks leaves nothing here: its closures would hold on to every shape it made. */
  private take(scene: Scene | null, t: { holds: (x: number, z: number) => boolean }) { if (!scene) return; keepHeld(scene.group, (x, z) => t.holds(x, z)); let any = false; scene.group.traverse((o) => { any ||= 'geometry' in o || 'isLight' in o; }); if (any) this.scenes.push(scene); }
  settled(x: number, z: number) { return this.parts.settled(x - this.dx, z - this.dz) && this.lived.settled(x - this.dx, z - this.dz) && this.props.fences.settled(x - this.dx, z - this.dz); }
  /** Frees the shapes, but for lists of numbers that other blocks use as well, and pictures painted for this block alone. Materials stay: others are drawn with the same. */
  dispose() {
    this.group.removeFromParent(); const done = new Set<unknown>();
    // The copies share their shapes with the block, but for the covers, which only the map of classes has.
    for (const part of [this.group, this.classes, this.roofs]) part.traverse((o) => {
      if (o instanceof THREE.InstancedMesh) o.dispose(); const { geometry: g, material } = o as Partial<THREE.Mesh>;
      if (g && !done.has(g)) { done.add(g); for (const [k, a] of Object.entries(g.attributes)) if (shared.has(a)) g.deleteAttribute(k); if (g.index && shared.has(g.index)) g.setIndex(null); if (!shared.has(g)) g.dispose(); }
      for (const m of [material ?? []].flat()) if (!done.has(m)) { done.add(m); const { map } = m as THREE.MeshStandardMaterial; if (map instanceof THREE.CanvasTexture && !isPooled(m)) map.dispose(); }
    });
  }
}
const middle = (o: readonly (readonly number[])[]): [number, number] => [o.reduce((s, p) => s + p[0], 0) / o.length, o.reduce((s, p) => s + p[1], 0) / o.length];
