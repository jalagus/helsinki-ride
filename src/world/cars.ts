// Cars: how they are painted, and where they stand. Their shapes come from `carBody.ts`, ready made by a worker (`carStock.ts`). The gaps between
// panels are drawn by the shader from maps of distances, so they stay sharp near by and fade evenly far away.
import { FLAG, named } from '../draw/kinds';
import { likewise, share } from './shared';
import { slim } from './slim';
import * as THREE from 'three';
import { contactMaterial, sheet } from './contact';
import { KINDS, LETTERS_ON_PLATES, LINES, MARKS, STYLES, type Bulk, type CarKind } from './carBody';
import { carsAhead, carStock, dropStock } from './carStock';
import { Skin } from './carSurface';
import type { World } from './data';
import type { Terrain } from './terrain';

export type { CarKind };
carsAhead();

/** What stands in the streets, by a car's number: mostly estates, hatchbacks and tall ones. */
const MIX: CarKind[] = ['estate', 'suv', 'hatch', 'sedan', 'ev', 'small', 'suv', 'estate', 'hatch', 'van', 'estate', 'small', 'suv', 'hatch', 'sedan', 'ev'];
// Finnish streets: black, greys and white, with some blue and red.
const COLOURS = ['#0b0c0d', '#8b9093', '#c6c7c5', '#33373b', '#a2a7aa', '#0f1012', '#1a2c4a', '#54595e', '#3a3e42', '#6b1016', '#23262a', '#74797d', '#2a4a68', '#cccdca', '#111315', '#474c51', '#9ea3a5', '#3c4439', '#19222e', '#7f1d1a'];

let lines: THREE.DataArrayTexture | null = null;
function linesTexture() {
  if (lines) return lines; const stock = carStock(), map = lines = new THREE.DataArrayTexture(stock.lines as Uint8Array<ArrayBuffer>, LINES.w, LINES.h, KINDS.length * 4);
  // Once on the card the page's 14 MB of it can go.
  map.onUpdate = () => { map.image = { ...map.image, data: null! }; stock.lines = new Uint8Array(0); map.onUpdate = () => {}; };
  lines.format = THREE.RGBAFormat; lines.minFilter = lines.magFilter = THREE.LinearFilter; lines.needsUpdate = true; return lines;
}

/** All cars of a game share their shapes and lines; the next game has its own made again. */
export function dropCars() { lines?.dispose(); lines = null; shapes = null; dropStock(); }

/** Metal under clear varnish, with the gaps between panels, hollows behind the handles and dust from the road. */
function paintMaterial(kind: CarKind) {
  const m = new THREE.MeshPhysicalMaterial({ roughness: 0.42, metalness: 0.5, clearcoat: 1, clearcoatRoughness: 0.03 }), k = STYLES[kind], s = new Skin(k.form), grip = (d: number) => [d + 0.13, k.handle + s.fold(d + 0.13) - s.fold(0)];
  const at = new THREE.Vector4(...grip(k.doors[1]), ...(kind === 'van' ? [99, 99] : grip(k.doors[2])));
  m.onBeforeCompile = (p) => {
    Object.assign(p.uniforms, { uLines: { value: linesTexture() }, uLayer: { value: KINDS.indexOf(kind) * 4 }, uGrip: { value: at }, uAxles: { value: new THREE.Vector3(...k.form.axles, k.form.wheel) } });
    p.vertexShader = p.vertexShader.replace('#include <common>', '#include <common>\nattribute float aPlain; varying float vPlain; varying vec3 vOwn, vOut;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvPlain = aPlain; vOwn = position; vOut = normal;');
    p.fragmentShader = p.fragmentShader.replace('#include <common>', `#include <common>
      precision highp sampler2DArray;
      varying float vPlain; varying vec3 vOwn, vOut; uniform sampler2DArray uLines; uniform float uLayer; uniform vec4 uGrip; uniform vec3 uAxles;
      float nearLine(vec2 uv, float view) { vec4 q = abs(textureLod(uLines, vec3(uv, uLayer + view), 0.0) - 0.5) * ${(2 * LINES.reach).toFixed(3)}; return min(min(q.x, q.y), min(q.z, q.w)); }
      float speck(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
      float carDust, carGap; vec3 carTilt;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      {
        vec3 a = abs(vOut); float far = length(vViewPosition), px = max(length(fwidth(vOwn)) * 0.6, 1e-5), view; vec2 uv, step_; vec3 ux, uy; carGap = 0.0; carTilt = vec3(0.0);
        if (a.y > max(a.x, a.z) && vOwn.y > 0.7) { view = 3.0; uv = vec2(vOwn.z / ${LINES.long.toFixed(2)} + 0.5, abs(vOwn.x) / ${LINES.wide.toFixed(2)}); ux = vec3(0.0, 0.0, 1.0); uy = vec3(sign(vOwn.x), 0.0, 0.0); step_ = vec2(1.0 / ${LINES.long.toFixed(2)}, 1.0 / ${LINES.wide.toFixed(2)}); }
        else if (a.z > a.x * 1.1) { view = vOut.z > 0.0 ? 1.0 : 2.0; uv = vec2(abs(vOwn.x) / ${LINES.wide.toFixed(2)}, vOwn.y / ${LINES.high.toFixed(2)}); ux = vec3(sign(vOwn.x), 0.0, 0.0); uy = vec3(0.0, 1.0, 0.0); step_ = vec2(1.0 / ${LINES.wide.toFixed(2)}, 1.0 / ${LINES.high.toFixed(2)}); }
        else { view = 0.0; uv = vec2(vOwn.z / ${LINES.long.toFixed(2)} + 0.5, vOwn.y / ${LINES.high.toFixed(2)}); ux = vec3(0.0, 0.0, 1.0); uy = vec3(0.0, 1.0, 0.0); step_ = vec2(1.0 / ${LINES.long.toFixed(2)}, 1.0 / ${LINES.high.toFixed(2)}); }
        if (vPlain < 0.5 && far < 70.0) {
          float d = nearLine(uv, view); // half a gap is 2 mm wide, its rounded edges 4 mm
          carGap = smoothstep(0.0022 + px, max(0.0022 - px, 0.0), d) * min(1.0, 0.0048 / px);
          if (d < 0.012 && px < 0.006) { const float e = 0.0025; vec2 g = vec2(nearLine(uv + vec2(e * step_.x, 0.0), view) - d, nearLine(uv + vec2(0.0, e * step_.y), view) - d) / e; carTilt = -(ux * g.x + uy * g.y) * 0.75 * smoothstep(0.0075, 0.0025, d) * smoothstep(0.006, 0.002, px); }
          if (view < 0.5) for (int i = 0; i < 2; i++) { vec2 q = (vOwn.zy - (i == 0 ? uGrip.xy : uGrip.zw)) / vec2(0.074, 0.034); float r = dot(q, q); if (r < 1.0) { carTilt += vec3(0.0, q.y * 0.95, q.x * 0.45) * (1.0 - r) * 1.9; diffuseColor.rgb *= 1.0 - 0.35 * (1.0 - r); } }
        }
        diffuseColor.rgb *= 1.0 - 0.97 * carGap;
        float r = 9.0; for (int i = 0; i < 2; i++) r = min(r, length(vec2(vOwn.z - uAxles[i] + 0.12, vOwn.y - uAxles.z)));
        float cloud = 0.7 + 0.3 * sin(vOwn.z * 5.1 + sin(vOwn.y * 9.0) * 1.3) * sin(vOwn.y * 13.0 + vOwn.z * 2.3);
        carDust = clamp((0.50 * smoothstep(0.58, 0.20, vOwn.y) + 0.28 * smoothstep(uAxles.z + 0.24, uAxles.z + 0.02, r)) * cloud, 0.0, 0.6) * step(vPlain, 0.5);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.105, 0.097, 0.086), carDust * 0.42);
      }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(roughness, 0.85, max(carDust, carGap));')
      // White, plain black and bright red are without metal in them.
      .replace('#include <metalnessmap_fragment>', `float carHigh = max(vColor.r, max(vColor.g, vColor.b)), carLow = min(vColor.r, min(vColor.g, vColor.b)), carPlain = max(smoothstep(0.55, 0.65, carLow), smoothstep(0.75, 0.88, (carHigh - carLow) / (carHigh + 1e-4)));
      float metalnessFactor = metalness * (1.0 - carPlain) * (1.0 - carDust) * (1.0 - carGap);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      { mat3 turn = mat3(normalMatrixCar); normal = normalize(normal + turn * carTilt); nonPerturbedNormal = normal;
        float fine = (1.0 - smoothstep(0.0006, 0.0022, length(fwidth(vOwn)))) * (1.0 - carPlain); if (fine > 0.0) { vec3 cell = floor(vOwn * 900.0); normal = normalize(normal + (vec3(speck(cell), speck(cell + 7.0), speck(cell + 13.0)) - 0.5) * 0.30 * fine); } }`)
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.clearcoat *= (1.0 - carGap) * (1.0 - 0.8 * carDust);');
    p.vertexShader = p.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vTurnA, vTurnB, vTurnC;').replace('#include <begin_vertex>', `#include <begin_vertex>
      { mat3 t = normalMatrix;
      #ifdef USE_INSTANCING
        t = t * mat3(instanceMatrix);
      #endif
      vTurnA = t[0]; vTurnB = t[1]; vTurnC = t[2]; }`);
    p.fragmentShader = p.fragmentShader.replace('varying float vPlain;', 'varying float vPlain; varying vec3 vTurnA, vTurnB, vTurnC;\n#define normalMatrixCar mat3(vTurnA, vTurnB, vTurnC)\n');
  };
  m.customProgramCacheKey = () => 'car paint';
  return named(m, 'carPaint', { layer: KINDS.indexOf(kind) * 4, own: [...at.toArray(), ...k.form.axles, k.form.wheel], picture: linesTexture() });
}

/** Everything solid that is not painted. Wheels turn, and lamps of cars in traffic are lit. */
function solidMaterial() {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
      // aHub: a wheel's middle and height; or, with -1, a stroke on the number plate. aRoll: turn of the wheels, lamps lit, plate, steering.
      attribute vec3 aLook; attribute vec2 aHub; attribute vec4 aRoll; varying vec3 vLook;
      vec3 rolled(vec3 v) { float c = cos(aRoll.x), s = sin(aRoll.x); v = vec3(v.x, c * v.y - s * v.z, s * v.y + c * v.z); if (aHub.x < 0.0) return v; c = cos(aRoll.w); s = sin(aRoll.w); return vec3(c * v.x + s * v.z, v.y, c * v.z - s * v.x); }
      const int MARKS[${MARKS.length}] = int[](${MARKS.join(', ')});
      bool stroke() { int n = int(aHub.x + 0.5), at = n / 8, few = at < 3 ? ${LETTERS_ON_PLATES} : ${MARKS.length - LETTERS_ON_PLATES}; float r = fract(sin(aRoll.z * 12.9898 + float(at) * 78.233) * 4375.5453); return (MARKS[min(few - 1, int(r * float(few))) + (at < 3 ? 0 : ${LETTERS_ON_PLATES})] >> (n - at * 8) & 1) == 1; }`)
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nif (aHub.y > 0.0) objectNormal = rolled(objectNormal);')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLook = vec3(aLook.xy, aLook.z * aRoll.y); if (aHub.y > 0.0) { vec3 hub = vec3(sign(position.x) * 0.70, aHub.y - 0.004, aHub.x); transformed = hub + rolled(position - hub); } else if (aHub.y < 0.0 && !stroke()) transformed = vec3(0.0, 0.4, 0.0);');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vLook;').replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vLook.x;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vLook.y;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vLook.z;');
  };
  m.customProgramCacheKey = () => 'car solid';
  return named(m, 'carPart', { flags: FLAG.carPart.rolls });
}

/** Tinted glass: what lies behind is dimmed by the tint, and what it mirrors is added. */
function glassMaterial() {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.03, metalness: 0, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor });
  m.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', '#include <opaque_fragment>\n{ float edge = 1.0 - abs(dot(normal, normalize(vViewPosition))); edge *= edge; gl_FragColor.a = mix(gl_FragColor.a, 1.0, edge * edge); }'); };
  m.customProgramCacheKey = () => 'car glass';
  return named(m, 'glass', { flags: FLAG.glass.tinted });
}

const geometry = (b: Bulk) => { const g = new THREE.BufferGeometry(); for (const [k, v] of Object.entries(b)) if (!(v instanceof Uint32Array)) g.setAttribute(k, new THREE.BufferAttribute(v.of, v.n)); g.setIndex(new THREE.BufferAttribute(b.index, 1)); return g; };

/** Attribute-driven roughness and metal for parts that share one material. */
export function partsMaterial(key: string) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aLook; varying vec2 vLook;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvLook = aLook;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vLook;').replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vLook.x;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vLook.y;');
  };
  m.customProgramCacheKey = () => key;
  return named(m, 'carPart');
}

/** Up to how many metres each fineness is used, and how many cars of a kind it can draw; the ones that do not fit are drawn coarser. */
const REACH = [13, 45, 1e9], ROOM = [20, 60, 240], FAR = 330;
interface Pose { y: number; lean: [number, number] }
/** Draws cars of every kind wherever it is told to. */
/** The shapes of all cars, the same for every set. */
let shapes: { paint: THREE.BufferGeometry; rest: THREE.BufferGeometry; glass: THREE.BufferGeometry; under: THREE.BufferGeometry }[] | null = null;
const carShapes = () => { if (!shapes) { const stock = carStock(); shapes = stock.models.map((g, i) => { const f = STYLES[KINDS[Math.floor(i / 3)]].form; return { paint: share(geometry(g.paint)), rest: share(geometry(g.rest)), glass: share(geometry(g.glass)), under: share(sheet(f.wide / 2, f.long / 2, 0.62)) }; }); stock.models = []; /* the shapes have their numbers now, and let go of them once on the card */ slim(carModels()); } return shapes; };
/** Every shape once, to send to the card before the first car is drawn. The page then lets go of them. */
export function carModels(): THREE.Object3D { const all = new THREE.Group(); for (const g of carShapes()) for (const q of [g.paint, g.rest, g.glass, g.under]) all.add(new THREE.Mesh(q)); return all; }

export class CarSet {
  readonly group = new THREE.Group();
  private sets: { kind: CarKind; meshes: THREE.InstancedMesh[]; roll: THREE.InstancedBufferAttribute; /** Which car each is, for whoever asks where it was the picture before. */ who: Int32Array; n: number }[][];
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private e = new THREE.Euler(0, 0, 0, 'YXZ');
  private one = new THREE.Vector3(1, 1, 1);
  private p = new THREE.Vector3();
  private tint = new THREE.Color();
  /** How far the wheels of cars that move have turned, and where each was last. */
  private rolls = new Map<number, { x: number; z: number; h: number; turn: number; steer: number }>();

  constructor(private t: Terrain, most = 1e9, far = ROOM[2]) {
    const models = carShapes(), solid = solidMaterial(), glass = glassMaterial(), shade = contactMaterial(0.80, 0.36, true);
    this.sets = KINDS.map((kind, i) => { const paint = paintMaterial(kind); return [0, 1, 2].map((level) => {
      const g = models[i * 3 + level], room = Math.min(level < 2 ? most : far, ROOM[level]), roll = new THREE.InstancedBufferAttribute(new Float32Array(room * 4), 4), rest = likewise(g.rest); rest.setAttribute('aRoll', roll);
      const meshes: THREE.InstancedMesh[] = [new THREE.InstancedMesh(g.paint, paint, room), new THREE.InstancedMesh(rest, solid, room)]; for (const o of meshes) o.castShadow = true;
      if (level < 2) { const dark = new THREE.InstancedMesh(g.under, shade, room); dark.renderOrder = -1; meshes.push(new THREE.InstancedMesh(g.glass, glass, room), dark); }
      meshes.forEach((o, k) => { o.receiveShadow = k < 3; o.frustumCulled = false; o.count = 0; this.group.add(o); });
      meshes[0].setColorAt(0, this.tint);
      return { kind, meshes, roll, who: new Int32Array(room), n: 0 };
    }); });
  }
  static kind(number: number): CarKind { return number % 40 === 27 ? 'taxi' : MIX[number % MIX.length]; }
  /** Where the lamps of a car are, at the front and at the back: metres along it, to the side, and up. */
  static lamps(number: number): [[number, number, number], [number, number, number]] { return (LAMPS[CarSet.kind(number)] ??= lampsOf(CarSet.kind(number))); }
  begin() { for (const l of this.sets) for (const s of l) s.n = 0; }
  /** How a car stands on the ground at a place. */
  pose(x: number, z: number, heading: number): Pose {
    const c = Math.cos(heading), k = Math.sin(heading), at = (u: number, v: number) => this.t.street(x + k * u + c * v, z + c * u - k * v), f = (at(1.35, 0.8) + at(1.35, -0.8)) / 2, b = (at(-1.35, 0.8) + at(-1.35, -0.8)) / 2, l = (at(1.35, 0.8) + at(-1.35, 0.8)) / 2, r = (at(1.35, -0.8) + at(-1.35, -0.8)) / 2;
    return { y: (f + b) / 2, lean: [-Math.atan((f - b) / 2.7), Math.atan((l - r) / 1.6)] };
  }
  put(x: number, z: number, heading: number, number: number, distance: number, y?: number, lean?: [number, number]) {
    const kind = CarSet.kind(number), levels = this.sets[KINDS.indexOf(kind)]; let level = REACH.findIndex((d) => distance < d); while (level < 2 && levels[level].n >= levels[level].roll.count) level++;
    const s = levels[level]; if (s.n >= s.roll.count) return; let turn = 0, lit = 0, steer = 0;
    if (y == null) ({ y, lean } = this.pose(x, z, heading));
    else if (!this.still) { // in traffic
      const was = this.rolls.get(number); lit = 1; if (was) { const d = (x - was.x) * Math.sin(heading) + (z - was.z) * Math.cos(heading); if (Math.abs(d) < 5) was.turn = (was.turn + d / STYLES[kind].form.wheel) % (Math.PI * 2);
        // The front wheels point where the car is turning.
        if (d > 0.002 && d < 5) { const h = heading - was.h, bend = Math.atan2(Math.sin(h), Math.cos(h)) / d; was.steer += (Math.max(-0.5, Math.min(0.5, Math.atan(bend * 2.65))) - was.steer) * Math.min(1, d * 1.2); }
        was.x = x; was.z = z; was.h = heading; turn = was.turn; steer = was.steer; } else this.rolls.set(number, { x, z, h: heading, turn: 0, steer: 0 });
    }
    this.m.compose(this.p.set(x, y, z), this.q.setFromEuler(this.e.set(lean?.[0] ?? 0, heading, lean?.[1] ?? 0)), this.one);
    for (const o of s.meshes) o.setMatrixAt(s.n, this.m); s.roll.setXYZW(s.n, turn, lit, number % 997, steer); s.who[s.n] = number;
    s.meshes[0].setColorAt(s.n, this.tint.set(kind === 'van' && number % 3 ? '#cbccc9' : COLOURS[Math.floor(number / 8 + number * 3.7) % COLOURS.length])); s.n++;
  }
  /** Set for cars that never move, whose place on the ground is given all the same. */
  still = false;
  end() { for (const l of this.sets) for (const s of l) { for (const o of s.meshes) { o.count = s.n; o.visible = s.n > 0; if (!s.n) continue; if (!this.still) o.userData.who = s.who; o.instanceMatrix.needsUpdate = true; if (o.instanceColor) o.instanceColor.needsUpdate = true; } if (s.n) s.roll.needsUpdate = true; } }
}
type Spots = [[number, number, number], [number, number, number]];
const LAMPS: Partial<Record<CarKind, Spots>> = {};
function lampsOf(kind: CarKind): Spots {
  const { form, lamp, tail } = STYLES[kind], s = new Skin(form), e = form.long / 2 - 0.62, x = lamp.x + 0.13, u = Math.max(tail.x, 0.5) + 0.1, y = (lamp.lo + lamp.hi) / 2 + 0.01, v = tail.lo + (tail.hi - tail.lo) * (tail.type === 'tall' ? 0.8 : 0.5);
  return [[s.cast([x, y, e], [0, 0, 1])[2] - 0.05, x, y], [s.cast([u, v, -e], [0, 0, -1])[2] + 0.045, u, v]];
}

const standing = (world: Pick<World, 'cars'>) => world.cars ?? [];

/** The outline of each parked car, for bumping into. */
export const carLines = (world: Pick<World, 'cars'>): [number, number][][] => standing(world).map(([x, z, a, n]) => {
  const s = STYLES[CarSet.kind(n)].form, k = Math.sin(a), c = Math.cos(a), l = s.long / 2 - 0.05, w = s.wide / 2 - 0.05;
  return ([[l, w], [l, -w], [-l, -w], [-l, w], [l, w]] as const).map(([u, v]) => [x + k * u + c * v, z + c * u - k * v]);
});

export class ParkedCars {
  readonly set: CarSet;
  private was = { x: 1e9, z: 1e9 };
  /** How far cars are drawn; where it is less, on Low, the fine ones end sooner too. */
  reach = FAR;
  private cars: ReturnType<typeof standing>;
  private poses: (Pose | undefined)[] = [];
  /** `there` says whether the ground at a place is known by now: without it no car stands there. */
  constructor(world: Pick<World, 'cars'>, t: Terrain, private there: (x: number, z: number) => boolean = () => true) { this.set = new CarSet(t); this.set.still = true; this.cars = standing(world); }
  /** Ground has come or gone. */
  stale = false;
  update(x: number, z: number) {
    if (!this.stale && Math.hypot(x - this.was.x, z - this.was.z) < 2) return; this.was = { x, z }; this.stale = false;
    this.set.begin(); this.cars.forEach(([cx, cz, a, n], i) => { const d = Math.hypot(cx - x, cz - z); if (d >= this.reach || !this.there(cx, cz)) return; const p = (this.poses[i] ??= this.set.pose(cx, cz, a)); this.set.put(cx, cz, a, n, (d * FAR) / this.reach, p.y, p.lean); }); this.set.end();
  }
}
