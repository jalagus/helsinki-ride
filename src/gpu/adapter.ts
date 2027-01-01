// Takes the world as its builders hang it together, Three's meshes in a tree, and keeps what stands for them on the graphics card up to date.
import * as THREE from 'three';
import type { Twig } from '../world/crowns';
import { THIN } from '../world/thin';
import { MIRRORED } from '../world/waterMirror';
import { DRAWN } from './kinds/table';
import { FLAG, type Kind, KINDS, type Row } from '../draw/kinds';
import { gate } from '../world/gate';
import type { Plants } from '../world/plants';
import { FAMILIES, type Family, MINE } from './cluster';
import type { Pictures } from './core/pictures';
import { Pool } from './core/pool';
import type { Sight } from './rings';
import { type Shape, Shapes } from './shapes';

export const THING = 16, LOOK = 48; // numbers of a thing and of a look, as `Thing` and `Look` in lib/world.wgsl
/** Seconds after which what is not drawn any more goes, and how often that is looked into. */
const STALE = 20, SWEEP = 5;
/** How a thing is drawn by plain.wgsl; the family follows from bit 16 on. Not the flags of a kind: those are `FLAG` in src/draw/kinds.ts. */
export const HOW = { mapped: 1, cut: 2, painted: 4, tinted: 8, leafy: 16, fine: 32, coarse: 64, rough: 128, one: 256, land: 512, always: 1024, /** Drawn as many copies, even if it is just one: loose stones wear the ground's material. */ loose: 2048, /** Its faces are seen from their fronts only: nearly all shapes are closed, so only kinds that look into things ask. */ fronts: 4096 };

/** Lists that a kind reads besides place, direction, colour, `uv` and bones, by docs/webgpu.md, "Kinds". Others hang on a shape from joining and are left alone. Its shader asks for those of `MINE` in cluster.ts by their number here. */
const READS: Partial<Record<Kind, string>> = {
  ground: 'aClass aBed', facade: 'aWall aStyle', prop: 'aStuff aThin aHome', rail: 'aThin', leaf: 'aSoft aBark aRows aFoot', treePicture: 'aModel', grass: 'aSquare', reed: 'aSide', person: 'aPart aMoved', figure: 'aPart aSkin aHair aLegs aWho', bird: 'aLook aFlap aPart aPose aMove aMark', carPaint: 'aPlain',
  carPart: 'aLook aHub aRoll aPaint aSeat', tram: 'aPart aDoor aTram', sign: 'aGlow', boat: 'aMore', platform: 'aAt', decal: 'aEdge aRut', water: 'aRun', cone: 'aPower', halo: 'aSpot aTint', farShore: 'aYard aKin', roughHouse: 'aRow aHouse aHung', glass: 'alpha',
};
/** Lists with one value a piece, of up to four numbers: each has its row, and a piece's rows make up one thing. `piece()` in lib/kind.wgsl reads them by their number here. */
const PIECES: Partial<Record<Kind, readonly string[]>> = { figure: ['aSkin', 'aHair', 'aLegs', 'aWho'], bird: ['aFlap', 'aPose', 'aMove'], carPart: ['aRoll', 'aPaint', 'aSeat'], tram: ['aTram'] };
/** Numbers of `live` that go into `own`, one after the other from `at` on. */
const LIVE: Partial<Record<Kind, { at: number; names: readonly string[] }>> = { person: { at: 0, names: ['uKind', 'uFace', 'uEye', 'uSeam'] }, figure: { at: 4, names: ['uLamps', 'uIdle'] }, tram: { at: 0, names: ['uTramNight'] }, signal: { at: 0, names: ['uGlow'] }, boat: { at: 0, names: ['uGlow', 'uSunAt', 'uSunIs'] }, prop: { at: 0, names: ['uEye'] } };
type Vector = THREE.Vector2 | THREE.Vector3 | THREE.Vector4;
const long = (v: Vector) => ('isVector2' in v ? 2 : 'isVector3' in v ? 3 : 4);
/** By number, which lists of its corners a kind asks for: six bits each, 63 for one that is not there. */
const asked = Object.fromEntries(Object.entries(READS).map(([k, l]) => [k, l.split(' ').filter((n) => n in MINE && !PIECES[k as Kind]?.includes(n)).slice(0, 5)])) as Partial<Record<Kind, string[]>>;
const listed = (kind: Kind | undefined, mine: Shape['mine']) => { let w = 0; const l = kind && asked[kind]; for (let i = 0; i < 5; i++) w |= ((l && mine[l[i]]) ?? 63) << (6 * i); return w >>> 0; };
/** Pieces far apart in two pictures are not the same one, or it has jumped: metres. */
const JUMP = 6;
/** Who sees a block: see `seers`. */
const ALL = -1, LOW = 1 << 20, SHADE = LOW - 2;
/** How many things that seem to stand still are looked at in full in one frame. */
const RENEWED = 500;
const EVERY = new Set(['position', 'normal', 'color', 'uv', 'skinIndex', 'skinWeight']);
/** Drawn by shaders of their own, which come with their kinds. */
const LATER = new Set<Kind>(['grass', 'sky', 'cone', 'halo', 'wire']);

/** For materials without a colour. */
const WHITE = new THREE.Color(1, 1, 1);
/** Stands for `Known.of` where the ball does not come from Three. */
const SOME = new THREE.Sphere();
/** Lists that are written again during the game. */
const shifting = (g: THREE.BufferGeometry) => { for (const l in g.attributes) { const a = g.attributes[l] as THREE.BufferAttribute; if (a.usage === THREE.DynamicDrawUsage || a.usage === THREE.StreamDrawUsage) return true; } return false; };
const within = (b: Float64Array, s: Float64Array) => { for (let i = 0; i < 24; i += 4) if (s[i] * b[0] + s[i + 1] * b[1] + s[i + 2] * b[2] + s[i + 3] < -b[3]) return false; return true; };

/** One mesh to draw: `look` its line in the table of looks, `things` how many stand in a row from its first, `count` how often its shape is drawn. */
export interface Item { shape: Shape; family: Family; clear: boolean; /** Thinner than a point, laid over the picture once haze is in it (src/world/thin.ts). */ thin: boolean; look: number; things: number; count: number; /** Has holes, or gives way to another by dots: its shade needs a fragment shader. */ holes: boolean; kind: Kind | null; map: GPUTexture | null; gone: GPUTexture | null; far: number }
interface Known { slot: number; room: number; /** Where it and its pieces stood in the picture before, or -1; the numbers of its pieces (`PIECES`), and those of then. */ past: number; extra: number; pastExtra: number; pastBones: number; /** Pictures in which it was last looked at, last moved, and last bent; whether its look still speaks of former places. */ last: number; stirred: number; bent: number; former: boolean; /** Whose place each of the last was. */ who: Int32Array | null; /** Colours of a person. */ paper: number; at: number; matrix: Float32Array; places: number; tints: number; more: number; count: number; look: Float32Array; bones: number; /** Middle and radius in the world, if it may be left out. */ ball: Float64Array; of: THREE.Sphere | null; /** The shape its look was written for, and the picture in which that has to be looked at again. */ shape: Shape | null; again: number; /** What to draw, as long as nothing about it changes; null for what moves or changes. */ item: Item | null; of_: THREE.BufferGeometry | null; drawn: number; seen: number; map: GPUTexture | null; gone: GPUTexture | null; off: () => void }

export class Adapter {
  /** Things, and the bones of skinned ones between them. */ readonly things: Pool; readonly looks: Pool; readonly shapes: Shapes;
  private known = new Map<THREE.Mesh, Known>(); private swept = 0;
  /** What is not drawn here yet, by the name of its material. */ readonly missing = new Map<string, number>();
  /** Light that lamps throw and their halos, if there is any this time: passes/beams.ts draws them from their lists as they are. */ readonly beams: { cone: THREE.BufferGeometry | null; halo: THREE.BufferGeometry | null } = { cone: null, halo: null };
  /** Lists that came with shapes though their kind reads none such, and materials without a kind: for whoever builds. */ readonly spare = new Map<string, number>(); private met = new WeakSet<THREE.BufferGeometry>();
  private sides = new Float64Array(24); private n = 0; private view = new THREE.Frustum(); private all = new THREE.Matrix4(); private s = new THREE.Sphere(); private m = new THREE.Matrix4(); private q = new THREE.Matrix4();
  constructor(device: GPUDevice, private pictures: Pictures, heap: number, budget: number, grown: () => void) {
    this.things = new Pool(device, 'things', THING, 1 << 15, grown); this.looks = new Pool(device, 'looks', LOOK, 1 << 12, grown); this.shapes = new Shapes(device, heap, budget, grown);
  }

  /** A picture has taken another's place (`Pictures.fit`). */
  swapped(old: GPUTexture, now: GPUTexture) { for (const k of this.known.values()) { if (k.map === old) k.map = now; if (k.item?.map === old) k.item.map = now; } }

  /** Everything the camera sees, in no order, and into `items` of each ring all that casts a shadow there. */
  look(scene: THREE.Scene, camera: THREE.PerspectiveCamera, now: number, out: Item[], rings: readonly { ring: Sight; /** Without what is marked `small`. */ wide: boolean; items: Item[] }[], /** What the water mirrors (mirror.ts): all in its layer but small things, glass and single leaves. */ below?: { sight: Sight; items: Item[] }) {
    this.sees = camera.layers.mask | (1 << THIN); const layers = this.sees | (below ? 1 << MIRRORED : 0);
    this.view.setFromProjectionMatrix(this.all.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse.copy(camera.matrixWorld).invert()), camera.coordinateSystem, camera.reversedDepth); this.missing.clear(); this.beams.cone = this.beams.halo = null; this.n++; const { sides } = this; this.view.planes.forEach((p, i) => { sides.set([p.normal.x, p.normal.y, p.normal.z, p.constant], i * 4); });
    const eye = camera.position;
    const walk = (o: THREE.Object3D) => {
      const before = this.seers; this.hit = ALL; if (!o.visible) return; this.seers &= this.hit; const m = o as THREE.Mesh;
      if ((o as THREE.LOD).isLOD) (o as THREE.LOD).update(camera);
      if (m.isMesh && (o.layers.mask & layers) !== 0) this.meet(m, now, eye, out, rings, below);
      const { children } = o; for (let i = 0; i < children.length; i++) walk(children[i]); this.seers = before;
    };
    // Blocks out of view say of themselves that they are not visible. Of the others we note who sees them, so that nobody else asks for their parts one by one.
    const { view } = this; this.seers = ALL; this.renewals = RENEWED; this.passed = this.turn === null; gate.sees = { intersectsBox: (b: THREE.Box3) => { let by = view.intersectsBox(b) ? 1 : 0; for (let i = 0; i < rings.length; i++) if (rings[i].ring.box.intersectsBox(b)) by |= 2 << i; if (below?.sight.box.intersectsBox(b)) by |= LOW; this.hit = by; return by !== 0; } } as THREE.Frustum; try { walk(scene); } finally { gate.sees = null; } if (this.renewals > 0) this.turn = null; this.things.send(); this.looks.send(); if (now - this.swept > SWEEP) { this.swept = now; for (const [m, k] of this.known) if (now - k.seen > STALE) this.drop(m, k); }
  }
  private coming: { all: THREE.Mesh[]; ok: () => void }[] = [];
  /** Takes note of all that hangs on `root` before it is shown, a little a frame: a whole block noted in the frame in which it appears would be a jerk. Its shapes must be on the card and its places worked out. */
  ahead(root: THREE.Object3D): Promise<void> { const all: THREE.Mesh[] = []; root.traverse((o) => { if ((o as THREE.Mesh).isMesh) all.push(o as THREE.Mesh); }); all.reverse(); return new Promise((ok) => { this.coming.push({ all, ok }); }); }
  /** That little, until the clock says so: call it once a frame, before `look`. */
  note(now: number, eye: THREE.Vector3, until: number) { for (; this.coming.length && performance.now() < until;) { const [{ all, ok }] = this.coming, m = all.pop(); if (m) { if (this.shapes.has(m.geometry)) this.item(m, now, eye); /* else the block has gone again meanwhile */ } else { this.coming.shift(); ok(); } } }
  private drop(m: THREE.Mesh, k: Known) { this.known.delete(m); k.off(); for (const at of [k.slot, k.past, k.extra, k.pastExtra]) if (at >= 0) this.things.give(at, k.room); this.looks.give(k.at, 1); for (const at of [k.bones, k.pastBones]) if (at >= 0) this.things.give(at, bonesIn(m as THREE.SkinnedMesh)); if (k.paper >= 0) this.things.give(k.paper, PAPER); }

  private sees = 1; /** Bits: the view, the rings from 2 on, and the water's mirror. */ private seers = ALL; private hit = ALL;
  /** How many more are looked at in full in this frame; the one with which the frame before ended, null to begin at the first; and whether the walk has come past it. Without going round, the first of the walk would take every turn and the last never get one. */
  private renewals = 0; private turn: Known | null = null; private passed = true;
  private meet(m: THREE.Mesh, now: number, eye: THREE.Vector3, out: Item[], rings: Parameters<Adapter['look']>[4], below: Parameters<Adapter['look']>[5]) {
    const { mask } = m.layers, { seers } = this, direct = (seers & 1) !== 0 && (mask & this.sees) !== 0, casts = (seers & SHADE) !== 0 && m.castShadow && mask !== 1 << THIN, low = below && (seers & LOW) !== 0 && (mask & (1 << MIRRORED)) !== 0 ? below : null, mirrors = (t: Item) => { if (!t.clear && t.family !== 'twig' && t.kind !== 'unseen') low!.items.push(t); };
    const k = this.known.get(m), mine = this.passed && this.renewals > 0; if (!this.passed && k === this.turn) this.passed = true;
    if (k?.item && this.still(k, m)) {
      const { ball, item } = k, seen = direct && item.kind !== 'unseen' && (!m.frustumCulled || within(ball, this.sides)); let used = seen; if (seen) out.push(item);
      if (casts) for (let i = 0; i < rings.length; i++) { if (!(seers & (2 << i))) continue; const r = rings[i]; if (!(r.wide && m.userData.small) && (!m.frustumCulled || within(ball, r.ring.sides))) { r.items.push(item); used = true; } }
      if (low && (!m.frustumCulled || within(ball, low.sight.sides))) { mirrors(item); used = true; }
      if (used) { const e = m.matrixWorld.elements; k.seen = now; k.last = this.n; const x = e[12] - eye.x, z = e[14] - eye.z; item.far = Math.sqrt(x * x + z * z);
        // Only what somebody sees takes a turn. Its line in the table is the same one, so what was just handed out stays true.
        if (mine && this.n >= k.again) { this.renewals--; this.turn = k; this.item(m, now, eye); } } return;
    }
    const b = m.frustumCulled ? this.ballOf(m) : null, seen = direct && (!b || within(b, this.sides)) && ([m.material].flat()[0].userData as { kind?: Kind }).kind !== 'unseen'; let t: Item | null | undefined; if (seen) { t = this.item(m, now, eye); if (!t) return; out.push(t); }
    if (casts) for (let i = 0; i < rings.length; i++) { const r = rings[i]; if ((seers & (2 << i)) !== 0 && !(r.wide && m.userData.small) && (!b || within(b, r.ring.sides))) { t ??= this.item(m, now, eye); if (!t) return; r.items.push(t); } }
    if (low && (!b || within(b, low.sight.sides))) { t ??= this.item(m, now, eye); if (t) mirrors(t); }
  }
  /** Nearly all of the world stands still and never changes, so what is known of it is taken as it is; a glance finds whatever has moved, and about once a second all is looked at in full, `RENEWED` a frame at most: a whole town that comes into view again would be a jerk. */
  private still(k: Known, m: THREE.Mesh) {
    const e = m.matrixWorld.elements, w = k.matrix, one = m as THREE.InstancedMesh; if (k.item!.kind === 'facade' && this.relit(k, m)) return false;
    return !k.item!.shape.gone && k.of_ === m.geometry && w[12] === Math.fround(e[12]) && w[13] === Math.fround(e[13]) && w[14] === Math.fround(e[14]) && w[0] === Math.fround(e[0]) && w[2] === Math.fround(e[2])
      && (!one.isInstancedMesh || (one.count === k.drawn && one.instanceMatrix.version === k.places && (one.instanceColor?.version ?? 0) === k.tints));
  }
  /** The windows of houses light up by the clock, all by one number: at once when it has jumped, else in turns of six frames, for a whole town in one frame would be a jerk. */
  private relit(k: Known, m: THREE.Mesh) { const { emissive: e, emissiveIntensity: by } = (Array.isArray(m.material) ? m.material[0] : m.material) as THREE.MeshStandardMaterial, off = Math.abs(e.r * by - k.look[24]); return off > 0.02 || (off > 1e-5 && (this.n + k.slot) % 6 === 0); }
  private spare_ = new Float64Array(4);
  /** Middle and radius of a mesh in the world, worked out once for what stands still; null while they are not known. */
  private ballOf(m: THREE.Mesh): Float64Array | null {
    // The ball round many things comes from `place`, which goes through them anyway: Three would go through them once more.
    const k = this.known.get(m), many = (m as THREE.InstancedMesh).isInstancedMesh; if (many && (!k || k.places !== (m as THREE.InstancedMesh).instanceMatrix.version)) return null;
    const w = m.matrixWorld.elements; let own = many ? k!.of : (m as THREE.SkinnedMesh).boundingSphere as THREE.Sphere | null | undefined ?? m.geometry.boundingSphere;
    let same = !!k && k.of === own && own !== null; if (same) for (let i = 0; i < 16; i++) if (k!.matrix[i] !== Math.fround(w[i])) { same = false; break; } if (same) return k!.ball; if (many) return null;
    if (!own) { if (!m.geometry.attributes.position?.count) return null; m.geometry.computeBoundingSphere(); own = m.geometry.boundingSphere!; }
    const b = k?.ball ?? this.spare_, { center: c, radius } = this.s.copy(own).applyMatrix4(m.matrixWorld); b[0] = c.x; b[1] = c.y; b[2] = c.z; b[3] = radius; if (k) k.of = own; return b;
  }
  private item(mesh: THREE.Mesh, now: number, eye: THREE.Vector3): Item | null {
    const g = mesh.geometry, m = [mesh.material].flat()[0] as THREE.MeshStandardMaterial, a = g.attributes, one = mesh as THREE.InstancedMesh, skin = mesh as THREE.SkinnedMesh; if (!a.position?.count) return null;
    const count = one.isInstancedMesh ? one.count : 1; if (!count) return null;
    const { kind, row } = m.userData as { kind?: Kind; row?: Row }, flags = row?.flags ?? 0;
    if (import.meta.env.DEV && !this.met.has(g)) { this.met.add(g); const reads = (kind && READS[kind])?.split(' '), note = (w: string) => this.spare.set(w, (this.spare.get(w) ?? 0) + 1); if (!kind) note(`no kind: ${m.type}`); for (const l in a) if (kind && !EVERY.has(l) && !reads?.includes(l)) note(`${kind} ${l}`); }
    const veil = (kind === 'prop' && (flags & FLAG.prop.veil) > 0) || (kind === 'rail' && (flags & FLAG.rail.veil) > 0), byHand = (m as unknown as THREE.ShaderMaterial).isShaderMaterial && !(kind && DRAWN[kind]);
    const thin = veil || kind === 'wire', laidOver = thin && !!DRAWN[kind!]?.thin;
    if ((thin && !laidOver) || byHand || (kind && !laidOver && LATER.has(kind))) { if (kind === 'cone' || kind === 'halo') { this.beams[kind] = g; return null; } const why = veil ? 'veil' : kind ?? m.type; this.missing.set(why, (this.missing.get(why) ?? 0) + 1); return null; }
    const shape = this.shapes.keep(g); if (!shape?.clusters) return null;
    const per = one.isInstancedMesh ? one.instanceMatrix.meshPerAttribute || 1 : 1, need = Math.ceil(count / per); let k = this.known.get(mesh);
    if (k && k.room < need) { this.drop(mesh, k); k = undefined; }
    if (!k) {
      const room = one.isInstancedMesh ? Math.max(need, one.instanceMatrix.count) : 1, gone = () => { const q = this.known.get(mesh); if (q) this.drop(mesh, q); }; if (one.isInstancedMesh) one.addEventListener('dispose', gone);
      k = { slot: this.things.take(room), room, past: -1, extra: one.isInstancedMesh && kind && PIECES[kind]?.some((l) => a[l]) ? this.things.take(room) : -1, pastExtra: -1, pastBones: -1, last: -1, stirred: -1, bent: -1, former: false, who: null, paper: kind === 'person' ? this.things.take(PAPER) : -1, at: this.looks.take(1), matrix: new Float32Array(16).fill(NaN), places: -1, tints: -1, more: -1, count: 0, look: new Float32Array(LOOK).fill(NaN), bones: skin.isSkinnedMesh ? this.things.take(bonesIn(skin)) : -1, ball: new Float64Array(4), of: null, shape: null, again: 0, item: null, of_: null, drawn: 0, seen: now, map: null, gone: null, off: () => { if (one.isInstancedMesh) one.removeEventListener('dispose', gone); } }; this.known.set(mesh, k);
    }
    k.seen = now; this.place(k, mesh, one, need, shape, kind); if (skin.isSkinnedMesh) this.bend(k, skin); const goes = k.stirred === this.n || k.bent === this.n; k.last = this.n; if (k.paper >= 0 && row?.live) this.paint(k, row.live.uCol.value as THREE.Color[]);
    // A look is written once, unless its kind says that it changes. Whoever changes one without saying so is found out within a second.
    if (!kind || row?.moves || row?.live || goes || k.former || k.shape !== shape || k.drawn !== count || this.n >= k.again) { k.again = this.n + 40 + (k.slot % 20); k.shape = shape; k.drawn = count; this.row(k, m, shape, per, count, (one.isInstancedMesh || mesh.frustumCulled ? 0 : HOW.always) | (one.isInstancedMesh ? HOW.loose : 0) | (kind === 'leaf' ? HOW.leafy | (flags & FLAG.leaf.fine ? HOW.fine : HOW.coarse) : 0), kind, row, Array.isArray(mesh.material)); }
    const item: Item = { shape, family: shape.family, thin, clear: (m.transparent || !!(kind && DRAWN[kind]?.behind)) && !thin && shape.family !== 'picture', holes: shape.family === 'picture' || m.alphaTest > 0 || kind === 'leaf' || !!k.gone, look: k.at, things: need, count, kind: kind ?? null, map: k.map, gone: k.gone, far: Math.hypot(mesh.matrixWorld.elements[12] - eye.x, mesh.matrixWorld.elements[14] - eye.z) };
    // Of what changes by the clock, windows are found by `relit`.
    const calm = !!kind && !goes && k.extra < 0 && !mesh.userData.who && (kind === 'facade' || !row?.moves) && !row?.live && !skin.isSkinnedMesh && !shifting(g) && (k.of === SOME || !mesh.frustumCulled || k.of !== null); k.item = calm ? item : null; k.of_ = g; return item;
  }

  /** Where each of its things stands, sent again only when something has moved. Of what moves, the former places are kept for the picture in which it did. */
  private place(k: Known, mesh: THREE.Mesh, one: THREE.InstancedMesh, n: number, shape: Shape, kind: Kind | undefined) {
    const w = mesh.matrixWorld.elements, many = one.isInstancedMesh, places = many ? one.instanceMatrix.version : 0, tint = many ? one.instanceColor : null, tints = tint?.version ?? 0, a = mesh.geometry.attributes, extra = a.aModel as THREE.InstancedBufferAttribute | undefined, own = k.extra >= 0 ? PIECES[kind!]!.map((l) => a[l] as THREE.InstancedBufferAttribute | undefined) : null; let more = extra?.version ?? 0; if (own) for (const l of own) more += l?.version ?? 0;
    let same = k.places === places && k.tints === tints && k.more === more && k.count >= n; if (same) for (let i = 0; i < 16; i++) if (k.matrix[i] !== Math.fround(w[i])) { same = false; break; } if (same) return;
    // Pieces of one mesh change places when near ones come first, so whoever fills them says whose each is (`userData.who`). Trams and birds keep their order.
    const who = many ? (mesh.userData.who as ArrayLike<number> | undefined) : undefined, first = k.count === 0, old = k.last < this.n - 1 && k.item === null, follows = !first && !old && (!many || !!who || kind === 'tram' || kind === 'bird'), at = k.slot * THING, was = follows ? this.things.data.slice(at, at + Math.min(k.count, k.room) * THING) : null, wasOwn = follows && own ? this.things.data.slice(k.extra * THING, (k.extra + Math.min(k.count, k.room)) * THING) : null;
    k.matrix.set(w); k.places = places; k.tints = tints; k.more = more; k.count = n; const { data } = this.things, from = many ? one.instanceMatrix.array : w, step = extra?.itemSize ?? 0, box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]; let size = 0;
    for (let i = 0, o = k.slot * THING, q = 0; i < n; i++, o += THING, q += 16) {
      if (many) for (let r = 0; r < 3; r++) {
        // Only what a place in the world can be: no perspective.
        const a = w[r], b = w[4 + r], c = w[8 + r]; for (let j = 0; j < 4; j++) data[o + r * 4 + j] = a * from[q + j * 4] + b * from[q + j * 4 + 1] + c * from[q + j * 4 + 2]; data[o + r * 4 + 3] += w[12 + r];
      } else for (let r = 0; r < 3; r++) for (let j = 0; j < 4; j++) data[o + r * 4 + j] = w[j * 4 + r];
      data[o + 12] = data[o + 13] = data[o + 14] = data[o + 15] = 1; if (tint) for (let j = 0; j < 3; j++) data[o + 12 + j] = tint.array[i * 3 + j];
      if (extra) { if (step === 1) data[o + 15] = extra.array[i]; else for (let j = 0; j < step; j++) data[o + 12 + j] = extra.array[i * step + j]; }
      if (many) for (let r = 0; r < 3; r++) { const x = data[o + r * 4], y = data[o + r * 4 + 1], z = data[o + r * 4 + 2], v = data[o + r * 4 + 3]; size = Math.max(size, x * x + y * y + z * z); if (v < box[r]) box[r] = v; if (v > box[r + 3]) box[r + 3] = v; }
    }
    // A row of a matrix is at most √3 times as long as its longest column. Trees reach further than their shape: a twig lies anywhere in the crown.
    if (many) { const g = shape.ball, reach = shape.family === 'twig' ? 30 : Math.hypot(g[0], g[1], g[2]) + g[3]; k.of = SOME; for (let r = 0; r < 3; r++) k.ball[r] = (box[r] + box[r + 3]) / 2; k.ball[3] = Math.hypot(box[3] - box[0], box[4] - box[1], box[5] - box[2]) / 2 + reach * Math.sqrt(size * 3) + 1; }
    this.things.changed(k.slot, n);
    if (own) { const to = k.extra * THING; for (let i = 0; i < n; i++) own.forEach((l, r) => { for (let j = 0; l && j < l.itemSize; j++) data[to + i * THING + r * 4 + j] = l.array[i * l.itemSize + j]; }); this.things.changed(k.extra, n); }
    if (was) this.keep(k, was, wasOwn, n, who); if (who) { if (!k.who || k.who.length < k.room) k.who = new Int32Array(k.room); for (let i = 0; i < n; i++) k.who[i] = who[i]; }
  }
  /** Writes down where each piece was; whatever was not there, or has jumped, was where it is. */
  private keep(k: Known, was: Float32Array, wasOwn: Float32Array | null, n: number, who: ArrayLike<number> | undefined) {
    if (k.past < 0) k.past = this.things.take(k.room); if (wasOwn && k.pastExtra < 0) k.pastExtra = this.things.take(k.room); const { data } = this.things, count = was.length / THING, by = who && k.who ? new Map(Array.from({ length: count }, (_, i) => [k.who![i], i])) : null;
    for (let i = 0; i < n; i++) {
      const j = by ? by.get(who![i]) ?? -1 : i < count ? i : -1, now = (k.slot + i) * THING, to = (k.past + i) * THING, same = j >= 0 && Math.abs(was[j * THING + 3] - data[now + 3]) + Math.abs(was[j * THING + 7] - data[now + 7]) + Math.abs(was[j * THING + 11] - data[now + 11]) < JUMP; if (same) data.set(was.subarray(j * THING, (j + 1) * THING), to); else data.copyWithin(to, now, now + THING);
      if (wasOwn) { const o = (k.pastExtra + i) * THING, p = (k.extra + i) * THING; if (same) data.set(wasOwn.subarray(j * THING, (j + 1) * THING), o); else data.copyWithin(o, p, p + THING); }
    } this.things.changed(k.past, n); if (wasOwn) this.things.changed(k.pastExtra, n); k.stirred = this.n;
  }
  /** Colours by part, a row each. */
  private paint(k: Known, colours: readonly THREE.Color[]) { const { data } = this.things, o = k.paper * THING; let same = true; colours.forEach((c, i) => { const q = o + i * 4; if (data[q] !== Math.fround(c.r) || data[q + 1] !== Math.fround(c.g) || data[q + 2] !== Math.fround(c.b)) { data[q] = c.r; data[q + 1] = c.g; data[q + 2] = c.b; same = false; } }); if (!same) this.things.changed(k.paper, PAPER); }

  private next = new Float32Array(LOOK); private nextWhole = new Uint32Array(this.next.buffer);
  private row(k: Known, m: THREE.MeshStandardMaterial, shape: Shape, per: number, count: number, tree: number, kind: Kind | undefined, row: Row | undefined, headless: boolean) {
    const live = row?.live as Rough | undefined, own = row?.own, picture = shape.family === 'picture', map_ = live?.uSkMap?.value ?? row?.picture ?? m.map, map = picture || !map_ ? null : this.pictures.of(map_), rough = live?.uSkGone && live.uSkGrid ? live : null, { next: d, nextWhole: w } = this, { color: c = WHITE } = m as Partial<THREE.MeshStandardMaterial>;
    k.gone = rough ? this.pictures.of(rough.uSkGone!.value) : null; k.map = map ?? null; d.fill(0);
    d[0] = c.r; d[1] = c.g; d[2] = c.b; d[3] = m.transparent ? m.opacity : 1; w[4] = k.slot; w[5] = per; w[7] = Math.max(0, k.bones, k.extra) * 4; d[8] = m.alphaTest; w[9] = shape.head; w[10] = shape.clusters; w[11] = count; w[12] = row?.layer ?? 0; w[13] = (row?.flags ?? 0) | (headless && kind === 'person' ? FLAG.person.headless : 0); w[14] = kind ? KINDS.indexOf(kind) : 0xffff; d.set(shape.ball, 16);
    // As `kindOf` reads them, but without a new object for every mesh and picture.
    const { roughness = 1, metalness = 0, clearcoat = 0, clearcoatRoughness = 0, sheen = 0, emissive: e, emissiveIntensity: k2 = 1 } = m as Partial<THREE.MeshPhysicalMaterial>; d[20] = roughness; d[21] = metalness; d[22] = clearcoat; d[23] = clearcoatRoughness; if (e) { d[24] = e.r * k2; d[25] = e.g * k2; d[26] = e.b * k2; } d[27] = sheen; if (own) for (let i = 0; i < 16 && i < own.length; i++) d[28 + i] = own[i];
    const says = kind && row?.live && LIVE[kind]; if (says) { let o = 28 + says.at; for (const l of says.names) { const v = row.live![l]?.value as number | Vector | undefined; if (typeof v === 'number') d[o++] = v; else if (v) { v.toArray(d, o); o += long(v); } else o++; } }
    const moved = k.stirred === this.n, bent = k.bent === this.n; k.former = moved || bent; w[44] = listed(kind, shape.mine); w[45] = moved ? k.past : k.slot; w[46] = bent ? k.pastBones * 4 : moved && k.pastExtra >= 0 ? k.pastExtra * 4 : w[7]; w[47] = Math.max(0, k.paper) * 4;
    w[6] = (map ? HOW.mapped : 0) | (m.alphaTest > 0 ? HOW.cut : 0) | (m.vertexColors || kind === 'ground' ? HOW.painted : 0) | HOW.tinted | (m.side === THREE.FrontSide ? HOW.fronts : 0) | tree | (rough ? HOW.rough : 0) | (kind === 'roughTree' ? HOW.one : 0) | (live?.uSkMap ? HOW.land : 0) | (FAMILIES.indexOf(shape.family) << 16);
    if (shape.family === 'twig') d.set(shape.rows, 28); if (rough) rough.uSkGrid!.value.toArray(d, 28); if (live?.uSkBox) live.uSkBox.value.toArray(d, 32);
    const was = new Uint32Array(k.look.buffer); for (let i = 0; i < LOOK; i++) if (was[i] !== w[i]) { k.look.set(d); this.looks.data.set(d, k.at * LOOK); this.looks.changed(k.at, 1); return; }
  }

  /** Its bones as they are now, and beside them those of the picture before. */
  private bend(k: Known, s: THREE.SkinnedMesh) {
    if (k.bent === this.n) return; if (k.last === this.n - 1) { if (k.pastBones < 0) k.pastBones = this.things.take(bonesIn(s)); [k.bones, k.pastBones] = [k.pastBones, k.bones]; k.bent = this.n; }
    const { bones, boneInverses } = s.skeleton, { data } = this.things, { m, q } = this;
    for (let i = 0; i < bones.length; i++) { const e = q.multiplyMatrices(s.bindMatrixInverse, m.multiplyMatrices(bones[i].matrixWorld, boneInverses[i]).multiply(s.bindMatrix)).elements, o = k.bones * THING + i * 12; for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) data[o + r * 4 + c] = e[c * 4 + r]; }
    this.things.changed(k.bones, bonesIn(s));
  }
  dispose() { for (const k of this.known.values()) k.off(); this.known.clear(); this.things.dispose(); this.looks.dispose(); this.shapes.dispose(); }
}

/** The rough world gives way where real blocks stand: how far each of its squares has gone, and where they lie. */
interface Rough { uSkGone?: { value: THREE.Texture }; uSkGrid?: { value: THREE.Vector4 }; uSkMap?: { value: THREE.Texture }; uSkBox?: { value: THREE.Vector4 } }
/** Things that the colours of a person take, four to each. */
const PAPER = 4;
/** Bones are three rows of four numbers and lie among the things: how many of those they take. */
const bonesIn = (s: THREE.SkinnedMesh) => Math.ceil((s.skeleton.bones.length * 12) / THING);

/** What the plants keep to themselves until the kinds of trees are drawn here: where pictures take over, and the pictures. */
interface Woods { swap: { value: number }; shade: { value: number }; close: { value: number }; half: { value: THREE.Vector2 }; table: { value: THREE.Texture }; steps: { value: number }; flora: { pictures: THREE.Texture[]; models: THREE.BufferGeometry[]; grown: ({ twig: Twig; table: Float32Array; parts: { full: [number, number] } } | null)[]; texture: THREE.Texture; facing: THREE.Texture } }
export const woodsOf = (p: Plants) => p as unknown as Woods;
