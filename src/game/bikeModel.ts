// The bike and its rider, built from tubes and rounded shapes. Faces +z, wheels on y = 0.
import { FLAG, LAYER, named } from '../draw/kinds';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { BUMP } from '../world/surfaces';
import { kit, strolling } from './passers';
import { Pedestrian } from './pedestrian';
import { Body, face, leg, OVER, posture, CRANK, CRANK_LEN, type Part } from './body';
import { CREASE_GLSL, FACE_GLSL, hairField, hairMaterial, locks, NOISE_GLSL, SOFT_SKIN } from './head';
import { laid } from './person';
import { underTyres } from '../world/contact';
import { ball, carve, melt, rod, sculpt, type Field, type Vec } from './sculpt';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0);
const R = 0.34, REAR = V(0, R, -0.5), FRONT = V(0, R, 0.5);

export function tube(a: THREE.Vector3, b: THREE.Vector3, r: number, r2 = r) {
  const v = b.clone().sub(a);
  const g = new THREE.CylinderGeometry(r2, r, v.length(), 10);
  g.translate(0, v.length() / 2, 0).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, v.normalize())).translate(a.x, a.y, a.z);
  return g;
}

/** A smooth body part: ellipses [centre, half width, half depth] joined along their centres. */
function loft(rings: [THREE.Vector3, number, number][], sides = 28, steps = 5): THREE.BufferGeometry {
  const path = new THREE.CatmullRomCurve3(rings.map((r) => r[0])), n = (rings.length - 1) * steps, pos: number[] = [], uv: number[] = [], idx: number[] = [];
  const size = (k: 1 | 2, t: number) => {
    const u = t * (rings.length - 1), i = Math.min(rings.length - 2, Math.floor(u)), f = u - i, at = (q: number) => rings[Math.max(0, Math.min(rings.length - 1, q))][k];
    const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    return Math.max(0.001, b + 0.5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a))));
  };
  for (let i = 0; i <= n; i++) {
    const t = i / n, c = path.getPoint(t), dir = path.getTangent(t), side = V(1, 0, 0), deep = side.clone().cross(dir).normalize();
    for (let k = 0; k <= sides; k++) {
      const a = (k / sides) * Math.PI * 2, p = c.clone().addScaledVector(side, Math.cos(a) * size(1, t)).addScaledVector(deep, Math.sin(a) * size(2, t));
      pos.push(p.x, p.y, p.z); uv.push(k / sides, t);
      if (i && k) { const q = i * (sides + 1) + k, o = q - sides - 1; idx.push(o - 1, q, o, o - 1, q - 1, q); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  // The seam's two edges must share a normal, or a line shows.
  const m = g.attributes.normal;
  for (let i = 0; i <= n; i++) {
    const a = i * (sides + 1), b = a + sides, v = V(m.getX(a) + m.getX(b), m.getY(a) + m.getY(b), m.getZ(a) + m.getZ(b)).normalize();
    m.setXYZ(a, v.x, v.y, v.z); m.setXYZ(b, v.x, v.y, v.z);
  }
  return g;
}

/** How much the nap of a cloth shines. Little on the black shorts: they would take the blue of the sky on the seat and the green of the grass on the thighs. */
export const SHEEN = { jersey: 0.5, bib: 0.08, tape: 0 };
/** Knitted cloth: a fine weave, folds, and printed panels in the garment's own colours. */
export function cloth(color: string, part: 'jersey' | 'bib' | 'tape') {
  const m = new THREE.MeshPhysicalMaterial({ color, roughness: 0.78, sheen: SHEEN[part], sheenRoughness: 0.45, sheenColor: new THREE.Color(color).lerp(new THREE.Color('#ffffff'), 0.5) });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvP = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        varying vec3 vP; float gH;
        ${NOISE_GLSL}
        ${CREASE_GLSL}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        { vec3 q = vP; float near = 1.0 - smoothstep(1.5, 5.0, length(vViewPosition));
          float weave = sin(q.x * 2600.0) * sin((q.y + q.z) * 2600.0) * near;
          float folds = ${part === 'tape' ? '0.0' : 'crease(q * 1.5)'};
          gH = ${part === 'bib' ? '0.0016' : '0.0038'} * folds + 0.00006 * weave;
          diffuseColor.rgb *= 0.91 + 0.15 * folds + 0.05 * weave;
          ${part === 'jersey' ? `
          // Dark side panels, a pale chest band with a thin stripe, and a zip line down the back seam.
          float along = (q.y - 1.085) * 0.73 + (q.z + 0.195) * 0.68;
          float torso = step(1.0, q.y), e = 0.7 * fwidth(along);
          float sides = smoothstep(0.128, 0.131, abs(q.x) + 0.04 * sin(along * 9.0)) * step(abs(q.x), 0.24);
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.16, sides * torso * smoothstep(0.281 + e, 0.281 - e, along));
          float band = smoothstep(0.280 - e, 0.280 + e, along) * smoothstep(0.337 + e, 0.337 - e, along) * torso, line = smoothstep(0.347 - e, 0.347 + e, along) * smoothstep(0.354 + e, 0.354 - e, along) * torso;
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.82), max(band, line) * smoothstep(0.180 + e, 0.180 - e, abs(q.x)));
          float hem = step(along, -0.014 + 0.064 * smoothstep(-0.24, 0.12, q.z)) * torso; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.03), hem);
          float up = (q.y - 1.448) * 0.892 + (q.z - 0.180) * 0.452, ahead = (q.z + 0.195) * 0.73 - (q.y - 1.085) * 0.68, neck = step(-0.007, up) * step(abs(q.x), 0.085);
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.16, neck);
          float open_ = step(0.05, ahead) * torso * near; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.03), 0.85 * step(0.05, ahead) * torso * smoothstep(0.0032, 0.0022, abs(q.x))); diffuseColor.rgb *= 1.0 - open_ * (0.10 * smoothstep(0.0095, 0.0080, abs(q.x)) + 0.35 * smoothstep(0.0016, 0.0, abs(abs(q.x) - 0.0085)));
          gH += open_ * 0.0010 * smoothstep(0.0045, 0.0025, abs(q.x)) * (0.6 + 0.4 * sin(up * 2600.0));` : ''}
          ${part === 'tape' ? 'gH = 0.0012 * smoothstep(0.3, 0.7, abs(fract((q.x * 0.8 + q.y + q.z) * 46.0) - 0.5) * 2.0);' : ''}
        }`)
      .replace('#include <normal_fragment_maps>', BUMP('gH', '6.0', '14.0'));
  };
  m.customProgramCacheKey = () => `cloth-${part}`;
  return named(m, 'cloth', { layer: LAYER.cloth[part], moves: part === 'jersey' }); // the jersey is dyed anew by `setJersey`
}

/** The sprockets on the back wheel: toothed rings with air between them, smaller outwards, and the lock ring that holds them. */
function sprockets() {
  const SIZES = [0.056, 0.050, 0.0445, 0.0395, 0.035, 0.031, 0.0275, 0.0245], ring = (r: number, hole: number) => { const n = Math.round((2 * Math.PI * r) / 0.0127), s = new THREE.Shape(); for (let i = 0; i < n * 4; i++) { const a = (i / (n * 4)) * 2 * Math.PI, d = r + (i % 4 < 2 ? 0.0026 : -0.0024); s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * d, Math.sin(a) * d); } s.holes.push(new THREE.Path().absarc(0, 0, hole, 0, 2 * Math.PI, true)); return new THREE.ExtrudeGeometry(s, { depth: 0.0018, bevelEnabled: false, curveSegments: 20 }).rotateY(Math.PI / 2).toNonIndexed(); };
  return mergeGeometries([...SIZES.map((r, k) => ring(r, Math.max(0.017, r - 0.013)).translate(0.026 + k * 0.0038, 0, 0)), new THREE.CylinderGeometry(0.0175, 0.0175, 0.032, 20).rotateZ(Math.PI / 2).translate(0.041, 0, 0).toNonIndexed(), new THREE.CylinderGeometry(0.0195, 0.0195, 0.002, 20).rotateZ(Math.PI / 2).translate(0.0565, 0, 0).toNonIndexed()])!;
}

/** Skin of face, arms and legs, painted by its place on the body. */
function skinMaterial(who: Rides) {
  const m = new THREE.MeshPhysicalMaterial({ color: who.skin ?? '#c29c8a', roughness: 0.56, sheen: 0.12, sheenRoughness: 0.6, sheenColor: new THREE.Color('#ffc4a8') }), hair = { value: new THREE.Color(who.hair ?? '#3a281b') }, beard = { value: who.beard ?? 0.45 };
  m.onBeforeCompile = (s) => {
    s.uniforms.uHair = hair; s.uniforms.uBeard = beard;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvP = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vP; uniform vec3 uHair; uniform float uBeard; float gH, gHair, gSkin;\n${NOISE_GLSL}\n${FACE_GLSL}`)
      .replace('#include <lights_physical_pars_fragment>', SOFT_SKIN(THREE.ShaderChunk.lights_physical_pars_fragment))
      .replace('#include <color_fragment>', `#include <color_fragment>
        { vec3 q = vP, c = paintSkin(diffuseColor.rgb, q, 1.0 - smoothstep(1.5, 5.0, length(vViewPosition)), gH); float near = 1.0 - smoothstep(1.5, 5.0, length(vViewPosition));
          gHair = 0.0; gSkin = 1.0;
          if (q.y > 1.44 && q.z > 0.08) { c = paintFace(c, q, uHair, uBeard, step(uBeard, 0.0), 0.0, near, gH); gHair = scalp(q); c = mix(c, uHair * 0.7, gHair); gSkin = 1.0 - gHair; }
          else {
            // Fine hairs on shins and forearms, redder elbows and knees, veins and freckles where the sun gets at it.
            float hairs = smoothstep(0.80, 0.93, n3(vec3(q.x * 420.0, q.y * 70.0, q.z * 420.0))) * near * step(0.01, uBeard);
            c *= 1.0 - 0.13 * hairs - 0.05 * smoothstep(0.72, 0.9, n3(q * 260.0)) * near;
            c *= mix(vec3(1.0), vec3(1.05, 0.86, 0.82), step(1.06, q.y) * step(q.y, 1.22) * smoothstep(0.24, 0.27, abs(q.x)) * 0.5);
          }
          diffuseColor.rgb = c; }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(roughness, 0.75, gHair);')
      .replace('#include <normal_fragment_maps>', BUMP('gH', '2.0', '5.0'));
  };
  m.customProgramCacheKey = () => 'rider-skin'; return named(m, 'skin', { own: [...hair.value.toArray(), beard.value] });
}

/** A road helmet in one piece: a smooth shell, higher over the ears, cut through by long vents that run from the brow to the back. */
const helmet: Field = (x, y, z) => {
  const X = Math.abs(x), v = z - 0.216, w = v < 0 ? 0.150 : 0.142; let d = ball(x, y, z, [0, 1.612, 0.216], [0.1015, 0.1200, w]);
  if (d > 0.02) return d;
  const u = Math.atan2(X, y - 1.590), f = Math.atan2(v, Math.sqrt(x * x + (y - 1.590) ** 2)), R = 0.115;
  // Five lanes of vents: short ones over the brow, long ones on top, open ends behind.
  const slot = (lane: number, from: number, to: number, r: number) => { const m = (from + to) / 2, l = (to - from) / 2, a = (u - lane * (1 - 0.10 * f)) * R * Math.cos(f * 0.75), b = Math.max(0, Math.abs(f - m) - l) * R; return Math.sqrt(a * a + b * b) - r * (0.72 + 0.28 * Math.cos((f - m) / l)); };
  const vents = Math.min(slot(0, 0.52, 0.86, 0.0105), slot(0, -0.92, 0.22, 0.0095), slot(0.46, 0.56, 0.84, 0.0100), slot(0.46, -0.88, 0.30, 0.0100), slot(0.92, 0.38, 0.72, 0.0090), slot(0.92, -0.80, 0.08, 0.0095));
  d = carve(d, vents, 0.006);
  d -= 0.0022 * Math.exp(-(((u - 1.42) / 0.035) ** 2)); // a crease in the shell above the rim
  const edge = 1.6330 + 0.10 * v + 0.22 * Math.max(0, v - 0.08) ** 2 * 10 - 0.45 * Math.max(0, -v - 0.06) ** 2 * 10 + 0.010 * Math.exp(-(((v + 0.005) / 0.035) ** 2));
  return -melt(-d, y - edge, 0.006);
};

/** One wrapped lens cut out for the nose, and the frame that holds it. */
function glasses() {
  const n = 48, m = 6, pos: number[] = [], idx: number[] = [], edge: THREE.Vector3[] = [], low: THREE.Vector3[] = [];
  for (let i = 0; i <= n; i++) for (let j = 0; j <= m; j++) {
    const a = (i / n - 0.5) * 2.5, A = Math.abs(a), top = 1.6135 - 0.004 * A * A, nose = Math.exp(-((a / 0.17) ** 2)), out = Math.max(0, (A - 0.62) / 0.63), deep = 0.0385 - 0.0245 * nose - 0.026 * out * out, t = j / m;
    const bow = 0.004 * Math.sin(Math.PI * t) - 0.006 * t, p = V(Math.sin(a) * (0.0795 + bow), top - deep * t, 0.2335 + Math.cos(a) * (0.1035 + bow));
    pos.push(p.x, p.y, p.z); if (!j) edge.push(p); if (j === m) low.push(p);
    if (i && j) { const q = i * (m + 1) + j, o = q - m - 1; idx.push(o - 1, o, q, o - 1, q, q - 1); }
  }
  const lens = new THREE.BufferGeometry(); lens.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); lens.setIndex(idx); lens.computeVertexNormals();
  const wire = (p: THREE.Vector3[], r: number) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(p), 48, r, 6);
  const temple = [-1, 1].map((s) => wire([V(s * 0.0755, 1.607, 0.268), V(s * 0.0805, 1.605, 0.240), V(s * 0.0815, 1.601, 0.212), V(s * 0.0805, 1.592, 0.196)], 0.0021));
  return [lens, mergeGeometries([wire(edge, 0.0024), wire(low, 0.0011), ...temple])!] as const;
}

/** What tells one cyclist from another. */
export interface Rides { skin?: string; hair?: string; helmet?: string; tail?: boolean; beard?: number; bike?: string; socks?: string }

export class BikeModel {
  readonly looks: Record<Part, THREE.Material>;
  readonly group = new THREE.Group();
  /** Everything that leans: the frame of reference in which bike and rider stand nearly still. */
  readonly tilt = new THREE.Group();
  private wheels: THREE.Object3D[] = [];
  private fork = new THREE.Group();
  private crank = new THREE.Group();
  private upper = new THREE.Group();
  readonly body: Body;
  private angle = 0;
  private pedals: THREE.Mesh[] = [];
  /** 0 on the pedals to 1 with a foot on the ground; metres pushed backwards with that foot. */
  private down = 0; private pushed = 0;
  private jersey = cloth('#1f6feb', 'jersey');
  private rider: THREE.Object3D[] = [];
  private light: THREE.Mesh;
  private stand: THREE.Mesh;
  private shell: THREE.BufferGeometry; private hood: THREE.BufferGeometry; readonly straps: THREE.BufferGeometry;
  private cogs?: THREE.BufferGeometry;
  private clock = 0;
  // Eased, so that the body never jumps when the numbers do.
  private effort = 0;
  private hard = 0;
  private risen = 0;
  private steer = 0;
  private breaths = 0;
  private brake = 0; private was = 0;

  /** Others on the road share the shapes of the first of them, `like`; `coarse` makes that first one lighter to draw. */
  constructor(like?: BikeModel, coarse = 1, who: Rides = {}) {
    const mat = (color: string, roughness = 0.6, metalness = 0) => named(new THREE.MeshStandardMaterial({ color, roughness, metalness }), 'plain');
    const paint = named(new THREE.MeshPhysicalMaterial({ color: who.bike ?? '#15181e', roughness: 0.38, metalness: 0.5, clearcoat: 1, clearcoatRoughness: 0.06 }), 'plain');
    const shell = named(new THREE.MeshPhysicalMaterial({ color: who.helmet ?? '#f0f0ec', roughness: 0.34, clearcoat: 0.6, clearcoatRoughness: 0.16 }), 'plain');
    const steel = mat('#4c5054', 0.34, 0.9), black2 = mat('#1d1f23', 0.36, 0.55), rubber = mat('#1b1c1e', 0.88), alloy = mat('#b4b8bc', 0.26, 0.95), carbon = mat('#1a1c20', 0.42, 0.2), black = cloth('#17191d', 'bib'), dark = mat('#101114', 0.25, 0.3), tape = cloth('#1c1e22', 'tape');
    const skin = skinMaterial(who);
    // The renderer of our own paints ribs, heel and lacing on these, and a print on the bottles; WebGL keeps them plain.
    const shoes = named(new THREE.MeshPhysicalMaterial({ color: '#dcdcd8', roughness: 0.42, clearcoat: 0.5, clearcoatRoughness: 0.25 }), 'cloth', { layer: LAYER.cloth.shoe }), worn = (color: string, roughness: number, part: 'sock' | 'bottle') => named(new THREE.MeshStandardMaterial({ color, roughness }), 'cloth', { layer: LAYER.cloth[part] }), flask = worn('#e9e9e6', 0.38, 'bottle');
    const add = (g: THREE.BufferGeometry, m: THREE.Material, to: THREE.Object3D = this.tilt) => {
      const mesh = new THREE.Mesh(g, m);
      mesh.castShadow = mesh.receiveShadow = true;
      to.add(mesh);
      return mesh;
    };
    this.group.add(this.tilt, underTyres(0.5, -0.5));

    // Frame.
    const seatTop = V(0, 0.79, -0.24), head = V(0, 0.83, 0.34), headLow = V(0, 0.69, 0.39);
    add(mergeGeometries([
      tube(CRANK, seatTop, 0.017), tube(seatTop, head, 0.016), tube(CRANK, headLow, 0.024, 0.021), tube(headLow, head, 0.022),
      ...[-1, 1].flatMap((s) => [tube(CRANK.clone().setX(s * 0.03), REAR.clone().setX(s * 0.06), 0.011), tube(seatTop.clone().setX(s * 0.012), REAR.clone().setX(s * 0.06), 0.008)]),
    ])!, paint);
    add(tube(seatTop, V(0, 0.95, -0.29), 0.0135), black);
    add(loft([[V(0, 0.965, -0.425), 0.03, 0.01], [V(0, 0.972, -0.40), 0.066, 0.018], [V(0, 0.972, -0.33), 0.062, 0.020], [V(0, 0.965, -0.25), 0.028, 0.018], [V(0, 0.962, -0.16), 0.019, 0.014], [V(0, 0.958, -0.145), 0.008, 0.006]]), dark);
    // Seat bag, rear light, brake hoses and the gears.
    add(new THREE.CapsuleGeometry(0.034, 0.06, 6, 14).rotateX(1.25).translate(0, 0.915, -0.345), tape);
    this.light = add(new THREE.CapsuleGeometry(0.011, 0.022, 4, 10).translate(0, 0.865, -0.287), named(new THREE.MeshStandardMaterial({ color: '#7a0d0d', emissive: '#ff1a10', emissiveIntensity: 6 }), 'plain', { moves: true }));
    add(mergeGeometries([tube(V(0.055, 0.30, -0.52), V(0.055, 0.215, -0.50), 0.008), tube(V(0.058, 0.215, -0.50), V(0.058, 0.17, -0.455), 0.007), new THREE.BoxGeometry(0.02, 0.05, 0.035).translate(0.058, 0.28, -0.53)])!, carbon);
    add(mergeGeometries([tube(REAR.clone().setX(0.045).add(V(0, 0.045, 0)), CRANK.clone().setX(0.045).add(V(0, 0.09, 0)), 0.004), tube(REAR.clone().setX(0.045).add(V(0, -0.045, 0)), CRANK.clone().setX(0.045).add(V(0, -0.09, 0)), 0.004)])!, rubber);
    {
      // Two bottles on the frame's own lines.
      const bottle = (at: THREE.Vector3, along: THREE.Vector3) => new THREE.LatheGeometry([[0, -0.095], [0.034, -0.095], [0.037, -0.085], [0.037, 0.03], [0.033, 0.045], [0.037, 0.06], [0.035, 0.08], [0.02, 0.092], [0.014, 0.11], [0, 0.112]].map(([x, y]) => new THREE.Vector2(x, y)), 18)
        .applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, along.clone().normalize())).translate(at.x, at.y, at.z);
      add(bottle(V(0, 0.525, 0.13), V(0, 0.41, 0.47)), flask); add(bottle(V(0, 0.52, -0.10), V(0, 0.51, -0.16)), flask);
    }

    // Steering parts turn about the head tube.
    this.fork.position.copy(head);
    const rel = (v: THREE.Vector3) => v.clone().sub(head);
    this.tilt.add(this.fork);
    add(mergeGeometries([-1, 1].flatMap((s) => [tube(rel(headLow), rel(headLow).add(V(s * 0.05, -0.02, 0.01)), 0.014), tube(rel(headLow).add(V(s * 0.05, -0.02, 0.01)), rel(FRONT).setX(s * 0.05), 0.014, 0.009)]))!, paint, this.fork);
    const bars = [tube(V(0, 0, 0), V(0, 0.078, -0.005), 0.0165), tube(V(0, 0.066, -0.005), V(0, 0.09, 0.09), 0.0150, 0.0165)];
    const drops: THREE.BufferGeometry[] = [];
    for (const s of [-1, 1]) { const bend = new THREE.CatmullRomCurve3([V(0, 0.09, 0.09), V(s * 0.10, 0.09, 0.09), V(s * 0.175, 0.091, 0.093), V(s * 0.203, 0.092, 0.115), V(s * 0.209, 0.090, 0.160), V(s * 0.211, 0.066, 0.192), V(s * 0.213, 0.026, 0.192), V(s * 0.216, -0.016, 0.163), V(s * 0.218, -0.038, 0.120), V(s * 0.219, -0.043, 0.068)], false, 'centripetal'); drops.push(new THREE.TubeGeometry(bend, 60, 0.0140, 12), new THREE.SphereGeometry(0.0145, 10, 8).translate(s * 0.219, -0.043, 0.068)); }
    // Rubber hoods the hands rest on, with brake levers in front.
    const hood = like?.hood ?? sculpt((x, y, z) => melt(melt(rod(x, y, z, [0, 0.096, 0.115], [0, 0.112, 0.205], 0.0165, 0.0175), rod(x, y, z, [0, 0.112, 0.205], [0, 0.152, 0.232], 0.0175, 0.0125), 0.02), rod(x, y, z, [0, 0.10, 0.20], [0, 0.075, 0.215], 0.014, 0.010), 0.015), [-0.03, 0.05, 0.08], [0.03, 0.18, 0.26], 0.004);
    this.hood = hood;
    for (const s of [-1, 1]) {
      add(hood.clone().translate(s * 0.211, 0, 0), rubber, this.fork);
      add(mergeGeometries([tube(V(s * 0.211, 0.090, 0.222), V(s * 0.213, 0.045, 0.240), 0.0065, 0.006), tube(V(s * 0.213, 0.045, 0.240), V(s * 0.218, -0.012, 0.226), 0.006, 0.005)])!, carbon, this.fork);
    }
    add(mergeGeometries([...bars, ...drops])!, tape, this.fork);
    add(new THREE.BoxGeometry(0.05, 0.012, 0.08).translate(0, 0.115, 0.13), dark, this.fork);

    // Wheels.
    const rim = mergeGeometries([new THREE.TorusGeometry(R - 0.045, 0.012, 10, 72).scale(1, 1, 0.95).rotateY(Math.PI / 2), new THREE.CylinderGeometry(R - 0.03, R - 0.058, 0.018, 72, 1, true).rotateZ(Math.PI / 2), new THREE.CylinderGeometry(0.02, 0.02, 0.09, 10).rotateZ(Math.PI / 2)])!;
    const tyre = new THREE.TorusGeometry(R - 0.014, 0.014, 12, 80).rotateY(Math.PI / 2);
    const spokes = mergeGeometries(Array.from({ length: 24 }, (_, i) => {
      const a = (i / 24) * Math.PI * 2;
      return tube(V((i % 2 ? 1 : -1) * 0.025, 0, 0), V(0, Math.sin(a) * (R - 0.04), Math.cos(a) * (R - 0.04)), 0.0016);
    }))!;
    for (const front of [false, true]) {
      const w = new THREE.Group();
      add(tyre, rubber, w); add(rim, carbon, w); add(spokes, alloy, w);
      add(new THREE.RingGeometry(0.052, 0.08, 40).rotateY(-Math.PI / 2).translate(-0.045, 0, 0), named(new THREE.MeshStandardMaterial({ color: '#5a5e62', roughness: 0.42, metalness: 0.95, side: THREE.DoubleSide }), 'plain'), w);
      if (!front) add(like?.cogs ?? (this.cogs = sprockets()), mat('#6d7276', 0.42, 0.9), w);
      w.position.copy(front ? rel(FRONT) : REAR);
      (front ? this.fork : this.tilt).add(w);
      this.wheels.push(w);
    }

    // Cranks and pedals.
    this.crank.position.copy(CRANK);
    this.tilt.add(this.crank);
    add(mergeGeometries([new THREE.RingGeometry(0.074, 0.090, 48).rotateY(Math.PI / 2).translate(0.047, 0, 0), new THREE.RingGeometry(0.074, 0.090, 48).rotateY(-Math.PI / 2).translate(0.043, 0, 0), new THREE.CylinderGeometry(0.0905, 0.0905, 0.004, 48, 1, true).rotateZ(Math.PI / 2).translate(0.045, 0, 0)])!, steel, this.crank);
    const spider = Array.from({ length: 4 }, (_, k) => { const a = k * Math.PI / 2 + 0.6; return tube(V(0.047, 0, 0), V(0.046, Math.sin(a) * 0.078, Math.cos(a) * 0.078), 0.012, 0.006); });
    add(mergeGeometries([tube(V(-0.07, 0, 0), V(0.07, 0, 0), 0.016), ...spider, ...[1, -1].flatMap((s) => [tube(V(s * 0.064, 0, 0), V(s * 0.080, 0, s * CRANK_LEN), 0.0145, 0.0115), new THREE.SphereGeometry(0.0185, 14, 10).translate(s * 0.066, 0, 0), new THREE.SphereGeometry(0.0125, 12, 8).translate(s * 0.080, 0, s * CRANK_LEN)])])!, black2, this.crank);
    // Pedals stay under the shoes while the cranks go round.
    const pedal = mergeGeometries([new THREE.BoxGeometry(0.062, 0.013, 0.050).translate(0.031, 0, 0.004), new THREE.CylinderGeometry(0.007, 0.007, 0.095, 10).rotateZ(Math.PI / 2).translate(0.012, 0, 0), new THREE.BoxGeometry(0.052, 0.009, 0.022).translate(0.031, 0.003, -0.030)])!;
    for (const s of [1, -1]) this.pedals.push(add(s > 0 ? pedal : pedal.clone().rotateZ(Math.PI), black2));

    // Side stand, folded out only when the bike is parked.
    this.stand = add(mergeGeometries([tube(V(0.035, 0.30, -0.17), V(0.19, 0.036, -0.20), 0.008), tube(V(0.175, 0.036, -0.20), V(0.215, 0.036, -0.20), 0.010)])!, alloy);
    this.stand.visible = false;

    // Rider.
    const before = this.tilt.children.length, looks: Record<Part, THREE.Material> = { jersey: this.jersey, bib: black, skin, sock: who.socks ? worn(who.socks, 0.95, 'sock') : worn('#e9e9e6', 0.38, 'sock'), glove: black, upper: shoes, sole: carbon };
    this.body = new Body((part) => looks[part], like?.body, coarse);
    this.looks = looks;
    this.tilt.add(this.body.group);
    // Head gear moves with the head; positions are the body's own.
    this.body.wear(this.upper);
    // Hair that shows below the helmet.
    const style = who.tail ? 'tail' : 'crop', cut = hairField(style, true), hairs = [sculpt((x, y, z) => Math.max(cut(x, y, z), y - 1.625), [-0.11, who.tail ? 1.40 : 1.49, 0.02], [0.11, 1.65, 0.33], 0.0052 * coarse)], own = hairMaterial(who.hair ?? '#3a281b');
    if (coarse === 1) { const l = locks(style, cut, 2600, `rider ${style}`), g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(l.pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(l.nor, 3)); hairs.push(g.setIndex(new THREE.BufferAttribute(l.idx, 1))); }
    for (const g of hairs) add(g, own, this.upper);
    const [glass, rim_] = glasses();
    add(glass, named(new THREE.MeshPhysicalMaterial({ color: '#3a2a22', roughness: 0.06, metalness: 0.85, clearcoat: 1, clearcoatRoughness: 0.03, iridescence: 1, iridescenceIOR: 1.9, iridescenceThicknessMaximum: 420, side: THREE.DoubleSide }), 'plain', { flags: FLAG.plain.film, own: [1, 1.9, 420] }), this.upper);
    add(rim_, dark, this.upper);
    // Helmet: a shell with real vents between its ribs.
    this.shell = like?.shell ?? sculpt(helmet, [-0.112, 1.58, 0.055], [0.112, 1.745, 0.370], 0.0040 * coarse); add(this.shell, shell, this.upper);
    add(new THREE.SphereGeometry(1, 28, 14, 0, Math.PI * 2, 0, Math.PI * 0.47).scale(0.0885, 0.1045, 0.1205).rotateX(-0.17).translate(0, 1.614, 0.222), dark, this.upper);
    // The lamp sits on the brow of the helmet: a small case on a mount, with a lens in front.
    if (!like) {
      const lamp = new THREE.Group(), glow = this.lampGlow = named(new THREE.MeshStandardMaterial({ color: '#dfe3e6', roughness: 0.15, emissive: '#fff1d6', emissiveIntensity: 0 }), 'plain', { moves: true });
      const part = (g: THREE.BufferGeometry, m: THREE.Material) => { const o = new THREE.Mesh(g, m); o.castShadow = m !== glow; lamp.add(o); };
      part(new RoundedBoxGeometry(0.052, 0.034, 0.036, 3, 0.009), dark); part(new THREE.BoxGeometry(0.026, 0.016, 0.034).translate(0, -0.017, -0.014), dark); part(new THREE.CylinderGeometry(0.0125, 0.0125, 0.004, 24).rotateX(Math.PI / 2).translate(0, 0.001, 0.0185), glow);
      lamp.position.set(0, 1.692, 0.352); lamp.rotation.x = 0.10; this.upper.add(lamp); this.lamp = lamp;
    }
    // Straps run down the face in front of and behind the ear, and meet under the chin.
    const strap = (p: Vec[]) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(laid(p, face, 0.0016).map((q) => V(...q)), false, 'centripetal'), 26, 0.0021, 5);
    this.straps = like?.straps ?? mergeGeometries([-1, 1].flatMap((e) => [strap([[e * 0.082, 1.612, 0.264], [e * 0.078, 1.575, 0.252], [e * 0.073, 1.522, 0.246]]), strap([[e * 0.082, 1.612, 0.190], [e * 0.078, 1.565, 0.205], [e * 0.073, 1.522, 0.246]]), strap([[e * 0.073, 1.522, 0.246], [e * 0.052, 1.487, 0.256], [e * 0.022, 1.468, 0.266], [0, 1.465, 0.268]])]))!;
    add(this.straps, dark, this.upper);
    this.rider = this.tilt.children.slice(before);
  }

  /** The same person off the bike. */
  afoot(): Pedestrian { return (this.walking = new Pedestrian(kit('#1f6feb'), undefined, this.upper)); }
  /** And out for a stroll, helmet left with the bike. */
  stroller(): Pedestrian { return (this.strolling = new Pedestrian(strolling)); }
  private walking?: Pedestrian; private strolling?: Pedestrian;

  /** The lamp on the helmet; the player on foot wears a copy that shines with it. */
  lamp?: THREE.Object3D; private lampGlow?: THREE.MeshStandardMaterial;
  shine(on: number) { if (this.lampGlow) this.lampGlow.emissiveIntensity = on * 14; }

  setJersey(colour: string) { this.jersey.color.set(colour); this.walking?.body.colour('top', colour); this.strolling?.body.colour('top', colour); }
  /** Hide the rider's body for the view from the saddle. */
  park(on: boolean) { this.stand.visible = on; }
  showRider(on: boolean) { this.shown = on; this.rider.forEach((o) => { o.visible = on; }); }
  private shown = true; private below = false;
  /** Is a hidden rider to be seen in the water all the same? For the renderer of our own, which draws both views at once; `waterMirror.ts` turns the rider on for its own view. */
  onlyMirrored(on: boolean, layer: number) {
    for (const o of this.rider) { o.visible = on || this.shown; if (on !== this.below) o.traverse((q) => { if (on) { q.layers.set(layer); q.userData.casts = q.castShadow; q.castShadow = false; } else { q.layers.enable(0); q.castShadow = q.userData.casts as boolean; } }); } this.below = on;
  }

  /** Does the rider stand with a foot on the ground? */
  get resting() { return this.down > 0.6; }
  /** At a standstill from the first moment, or on the move. */
  settle(still: boolean) { this.down = still ? 1 : 0; if (still) { this.angle = Math.PI; this.effort = this.hard = this.risen = 0; } }

  /** `rest` is someone who stops here if they get slow enough; `ground` the height at a place left of and ahead of the bike, from its own. */
  update(dt: number, s: { speed: number; cadence: number; lean: number; pitch: number; steer: number; hard: number; stand: boolean; rest?: boolean; ground?: (left: number, ahead: number) => number }) {
    for (const w of this.wheels) w.rotation.x += (s.speed * dt) / R;
    this.angle += (s.cadence / 60) * Math.PI * 2 * dt;
    // The foot comes off the pedal as the bike rolls out, and takes the weight once it stands.
    const aim = !s.rest || s.cadence > 12 || s.speed > 1.3 ? 0 : s.speed > 0.3 ? 0.55 : 1;
    this.down += Math.max(-dt * 2.4, Math.min(dt * 1.7, aim - this.down));
    const k = this.down * this.down * (3 - 2 * this.down);
    if (k > 0.1 && s.cadence < 12) { const off = Math.atan2(Math.sin(Math.PI - this.angle), Math.cos(Math.PI - this.angle)); this.angle += Math.max(-3.5 * dt, Math.min(3.5 * dt, off)); }
    this.pushed = s.speed < 0 && k > 0.5 ? this.pushed - s.speed * dt : 0;
    this.tilt.rotation.z = -s.lean - OVER * k; // positive lean is to the left, which is +x
    this.tilt.rotation.x = -s.pitch;
    this.clock += dt;
    (this.light.material as THREE.MeshStandardMaterial).emissiveIntensity = 3 + 6 * Math.max(0, Math.sin(this.clock * 5)) ** 4;
    const ease = (now: number, to: number, rate: number) => now + (to - now) * (1 - Math.exp(-dt * rate));
    this.effort = ease(this.effort, Math.min(1, s.cadence / 85), 3);
    this.hard = ease(this.hard, s.hard, 1.5);
    this.risen = ease(this.risen, s.stand ? 1 : 0, 3.2);
    this.steer = ease(this.steer, s.steer, 12);
    this.breaths += dt * (0.28 + 0.42 * this.hard);
    // Slowing down this hard means the brakes are on.
    if (dt > 0) { const slows = (this.was - s.speed) / dt; this.was = s.speed; this.brake = ease(this.brake, s.speed > 0.3 ? Math.max(0, Math.min(1, (slows - 1) / 1.2)) : 0, 7); }
    const p = posture({ angle: this.angle, effort: this.effort, hard: this.hard, stand: this.risen, steer: this.steer, lean: s.lean, time: this.clock, breaths: this.breaths, down: k });
    p.brake = this.brake;
    this.tilt.rotation.z += p.rock;
    this.fork.rotation.y = this.steer;
    this.crank.rotation.x = this.angle;
    // Where the sole meets the ground, seen from the leaning bike. Pushing backwards takes one step after another.
    const step = (this.pushed / 0.36) % 1, ahead = 0.055 + (this.pushed ? (step < 0.65 ? -0.13 + 0.36 * step : 0.104 - 0.234 * ((step - 0.65) / 0.35)) : 0), lift = step > 0.65 ? 0.05 * Math.sin(((step - 0.65) / 0.35) * Math.PI) : 0;
    const shoe = V(0.275, 0, ahead); if (k > 0) { shoe.y = 0.0385 + lift + Math.max(-0.16, Math.min(0.2, s.ground?.(shoe.x, shoe.z) ?? 0)); shoe.applyQuaternion(this.tilt.quaternion.clone().invert()); }
    this.body.pose(this.angle, p, undefined, { share: k, shoe, roll: -this.tilt.rotation.z });
    [1, -1].forEach((side, i) => {
      const l = leg(this.angle + (i ? Math.PI : 0), side), free = i ? 0 : Math.min(1, k * 4);
      this.pedals[i].position.set(side * 0.084, l.shoe.y - 0.046, l.shoe.z + 0.05); this.pedals[i].rotation.x = l.toe * (1 - free) + 0.5 * free;
    });
  }
}
