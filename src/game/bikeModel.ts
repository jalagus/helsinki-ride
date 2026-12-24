// The bike and its rider, built from tubes and rounded shapes. Faces +z, wheels on y = 0.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { BUMP } from '../world/surfaces';
import { Pedestrian } from './pedestrian';
import { Body, posture, CRANK, CRANK_LEN, type Part } from './body';
import { melt, rod, sculpt } from './sculpt';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0);
const R = 0.34, REAR = V(0, R, -0.5), FRONT = V(0, R, 0.5);

function tube(a: THREE.Vector3, b: THREE.Vector3, r: number, r2 = r) {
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

/** Knitted cloth: a fine weave, folds, and printed panels in the garment's own colours. */
export function cloth(color: string, part: 'jersey' | 'bib' | 'tape') {
  const m = new THREE.MeshPhysicalMaterial({ color, roughness: 0.78, sheen: part === 'tape' ? 0 : 0.5, sheenRoughness: 0.45, sheenColor: new THREE.Color(color).lerp(new THREE.Color('#ffffff'), 0.5) });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvP = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        varying vec3 vP; float gH;
        float fold(vec3 p) { return sin(p.x * 21.0 + 3.0 * sin(p.y * 17.0 + p.z * 9.0)) * 0.5 + sin(p.y * 44.0 + 2.2 * sin(p.x * 26.0) + p.z * 13.0) * 0.32 + sin(p.z * 60.0 + p.y * 38.0 + 2.0 * sin(p.x * 40.0)) * 0.18; }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        { vec3 q = vP; float near = 1.0 - smoothstep(1.5, 5.0, length(vViewPosition));
          float weave = sin(q.x * 2600.0) * sin((q.y + q.z) * 2600.0) * near;
          gH = 0.0004 * fold(q) + 0.00006 * weave;
          diffuseColor.rgb *= 0.97 + 0.05 * fold(q * 0.7) + 0.05 * weave;
          ${part === 'jersey' ? `
          // Dark side panels, a pale chest band with a thin stripe, and a zip line down the back seam.
          float along = (q.y - 1.085) * 0.73 + (q.z + 0.195) * 0.68;
          float torso = step(1.0, q.y);
          float sides = smoothstep(0.128, 0.131, abs(q.x) + 0.04 * sin(along * 9.0)) * step(abs(q.x), 0.24);
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.16, sides * torso * (1.0 - smoothstep(0.30, 0.31, along)));
          float band = step(0.205, along) * step(along, 0.262) * torso, line = step(0.272, along) * step(along, 0.279) * torso;
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.82), max(band, line) * step(abs(q.x), 0.24));
          float hem = step(along, 0.016) * torso; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.03), hem);` : ''}
          ${part === 'tape' ? 'gH = 0.0012 * smoothstep(0.3, 0.7, abs(fract((q.x * 0.8 + q.y + q.z) * 46.0) - 0.5) * 2.0);' : ''}
        }`)
      .replace('#include <normal_fragment_maps>', BUMP('gH', '6.0', '14.0'));
  };
  m.customProgramCacheKey = () => `cloth-${part}`;
  return m;
}

/** Ribs running front to back over the head, open between them. */
function helmetShell() {
  const parts: THREE.BufferGeometry[] = [], at = (a: number, b: number, k: number) => {
    // a: across, -1 to 1; b: front to back, 0 to 1.
    const t = (b - 0.5) * Math.PI * 1.02, u = a * Math.PI * 0.5;
    return V(Math.sin(u) * Math.cos(t * 0.55) * (0.099 + k), 1.612 + Math.cos(u) * Math.cos(t) * (0.112 + k) + 0.012 * Math.sin(-t), 0.222 + Math.sin(-t) * Math.cos(u * 0.72) * (0.142 + k));
  };
  const strip = (a0: number, a1: number, b0: number, b1: number) => {
    const n = 22, m = 5, pos: number[] = [], idx: number[] = [];
    for (let i = 0; i <= n; i++) for (let j = 0; j <= m; j++) {
      const e = Math.sin((j / m) * Math.PI) ** 0.5, f = Math.sin(Math.min(1, Math.max(0, i / n)) * Math.PI) ** 0.35, p = at(a0 + ((a1 - a0) * j) / m, b0 + ((b1 - b0) * i) / n, 0.004 + 0.009 * e * f - 0.012 * (1 - e * f));
      pos.push(p.x, p.y, p.z);
      if (i && j) { const q = i * (m + 1) + j, o = q - m - 1; idx.push(o - 1, o, q, o - 1, q, q - 1); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    parts.push(g);
  };
  for (const [a0, a1] of [[-0.10, 0.10], [0.17, 0.37], [-0.37, -0.17], [0.45, 0.66], [-0.66, -0.45]]) strip(a0, a1, 0.04, 0.97);
  // Rim around the head and two bridges across the vents.
  for (const s of [-1, 1]) strip(s * 0.72, s * 1.03, 0.02, 0.98);
  for (const b of [0.02, 0.40, 0.70, 0.93]) strip(-0.72, 0.72, b, b + 0.055);
  const g = mergeGeometries(parts)!;
  // Strips face both ways depending on their direction; point every normal outwards.
  const p = g.attributes.position, n = g.attributes.normal, index = g.index!;
  for (let i = 0; i < p.count; i++) if (n.getX(i) * p.getX(i) + n.getY(i) * (p.getY(i) - 1.58) + n.getZ(i) * (p.getZ(i) - 0.222) < 0) n.setXYZ(i, -n.getX(i), -n.getY(i), -n.getZ(i));
  for (let i = 0; i < index.count; i += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => V(p.getX(index.getX(i + k)), p.getY(index.getX(i + k)), p.getZ(index.getX(i + k))));
    if (b.clone().sub(a).cross(c.clone().sub(a)).dot(a.clone().sub(V(0, 1.58, 0.222))) < 0) { const q = index.getX(i + 1); index.setX(i + 1, index.getX(i + 2)); index.setX(i + 2, q); }
  }
  return g;
}

export class BikeModel {
  readonly looks: Record<Part, THREE.Material>;
  readonly group = new THREE.Group();
  private tilt = new THREE.Group();
  private wheels: THREE.Object3D[] = [];
  private fork = new THREE.Group();
  private crank = new THREE.Group();
  private upper = new THREE.Group();
  readonly body: Body;
  private angle = 0;
  private jersey = cloth('#1f6feb', 'jersey');
  private rider: THREE.Object3D[] = [];
  private light: THREE.Mesh;
  private stand: THREE.Mesh;
  private hood: THREE.BufferGeometry;
  private clock = 0;
  // Eased, so that the body never jumps when the numbers do.
  private effort = 0;
  private hard = 0;
  private risen = 0;
  private steer = 0;
  private breaths = 0;

  /** Others on the road share the shapes of the first of them, `like`; `coarse` makes that first one lighter to draw. */
  constructor(like?: BikeModel, coarse = 1) {
    const mat = (color: string, roughness = 0.6, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
    const paint = new THREE.MeshPhysicalMaterial({ color: '#15181e', roughness: 0.38, metalness: 0.5, clearcoat: 1, clearcoatRoughness: 0.06 });
    const shell = new THREE.MeshPhysicalMaterial({ color: '#f0f0ec', roughness: 0.4, clearcoat: 0.8, clearcoatRoughness: 0.12 });
    const rubber = mat('#1b1c1e', 0.88), alloy = mat('#b4b8bc', 0.26, 0.95), carbon = mat('#1a1c20', 0.42, 0.2), black = cloth('#17191d', 'bib'), white = mat('#e9e9e6', 0.38), dark = mat('#101114', 0.25, 0.3), tape = cloth('#1c1e22', 'tape');
    const skin = new THREE.MeshPhysicalMaterial({ color: '#cf9873', roughness: 0.56, sheen: 0.35, sheenRoughness: 0.5, sheenColor: new THREE.Color('#ff9a78') });
    // Skin: redder over joints and ears, uneven like real skin; hair at the back of the head and stubble on the jaw.
    skin.onBeforeCompile = (q) => {
      q.vertexShader = q.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvP = position;');
      q.fragmentShader = q.fragmentShader.replace('#include <common>', `#include <common>
          varying vec3 vP; float gH, gHair;
          float h3(vec3 p) { p = fract(p * 0.3183 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
          float n3(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(mix(h3(i), h3(i + vec3(1, 0, 0)), f.x), mix(h3(i + vec3(0, 1, 0)), h3(i + vec3(1, 1, 0)), f.x), f.y), mix(mix(h3(i + vec3(0, 0, 1)), h3(i + vec3(1, 0, 1)), f.x), mix(h3(i + vec3(0, 1, 1)), h3(i + vec3(1, 1, 1)), f.x), f.y), f.z); }`)
        .replace('#include <color_fragment>', `#include <color_fragment>
          { vec3 q = vP; float near = 1.0 - smoothstep(1.5, 5.0, length(vViewPosition)), blot = n3(q * 38.0) * 0.6 + n3(q * 95.0) * 0.4, pore = n3(q * 900.0);
            diffuseColor.rgb *= mix(vec3(1.06, 0.98, 0.95), vec3(0.95, 1.0, 1.03), blot) * (0.95 + 0.1 * pore * near);
            float warm = 0.0, head = step(1.44, q.y);
            warm += head * (smoothstep(0.030, 0.0, length(q - vec3(0.0, 1.560, 0.335))) * 0.6 + smoothstep(0.03, 0.0, length(vec3(abs(q.x), q.yz) - vec3(0.045, 1.558, 0.295))) * 0.5 + smoothstep(0.072, 0.082, abs(q.x)) * 0.7);
            warm += (1.0 - head) * step(1.06, q.y) * step(q.y, 1.22) * smoothstep(0.24, 0.27, abs(q.x)) * 0.4;
            diffuseColor.rgb *= mix(vec3(1.0), vec3(1.08, 0.78, 0.72), clamp(warm, 0.0, 1.0));
            float lips = head * smoothstep(0.024, 0.016, abs(q.x)) * smoothstep(0.0115, 0.008, abs(q.y - 1.5295)) * step(0.30, q.z);
            diffuseColor.rgb *= mix(vec3(1.0), vec3(0.95, 0.62, 0.60), lips);
            float beard = head * smoothstep(1.553, 1.535, q.y) * smoothstep(1.485, 1.505, q.y) * smoothstep(0.225, 0.25, q.z) * (1.0 - lips);
            diffuseColor.rgb *= 1.0 - beard * (0.22 + 0.25 * pore * near);
            // Hair ends in an uneven line above the neck and in front of the ears.
            float strand = n3(vec3(q.x * 700.0, q.y * 60.0, q.z * 700.0));
            gHair = head * smoothstep(-0.004, 0.004, q.y - 1.520 - max(0.0, q.z - 0.175) * 0.75 - 0.010 * strand) * smoothstep(0.262, 0.250, q.z + 0.006 * strand) * step(abs(q.x), 0.0785 + step(q.z, 0.198) * 0.02);
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.085, 0.052, 0.030) * (0.5 + strand), gHair);
            gH = 0.00012 * pore * (1.0 - gHair) + 0.0012 * strand * gHair; }`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(roughness, 0.75, gHair);')
        .replace('#include <normal_fragment_maps>', BUMP('gH', '2.0', '5.0'));
    };
    const shoes = new THREE.MeshPhysicalMaterial({ color: '#1b1d22', roughness: 0.42, clearcoat: 0.5, clearcoatRoughness: 0.25 });
    const add = (g: THREE.BufferGeometry, m: THREE.Material, to: THREE.Object3D = this.tilt) => {
      const mesh = new THREE.Mesh(g, m);
      mesh.castShadow = mesh.receiveShadow = true;
      to.add(mesh);
      return mesh;
    };
    this.group.add(this.tilt);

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
    this.light = add(new THREE.CapsuleGeometry(0.011, 0.022, 4, 10).translate(0, 0.865, -0.287), new THREE.MeshStandardMaterial({ color: '#7a0d0d', emissive: '#ff1a10', emissiveIntensity: 6 }));
    add(mergeGeometries([tube(V(0.055, 0.30, -0.52), V(0.055, 0.215, -0.50), 0.008), tube(V(0.058, 0.215, -0.50), V(0.058, 0.17, -0.455), 0.007), new THREE.BoxGeometry(0.02, 0.05, 0.035).translate(0.058, 0.28, -0.53)])!, carbon);
    add(mergeGeometries([tube(REAR.clone().setX(0.045).add(V(0, 0.045, 0)), CRANK.clone().setX(0.045).add(V(0, 0.09, 0)), 0.004), tube(REAR.clone().setX(0.045).add(V(0, -0.045, 0)), CRANK.clone().setX(0.045).add(V(0, -0.09, 0)), 0.004)])!, rubber);
    {
      // Two bottles on the frame's own lines.
      const bottle = (at: THREE.Vector3, along: THREE.Vector3) => new THREE.LatheGeometry([[0, -0.095], [0.034, -0.095], [0.037, -0.085], [0.037, 0.03], [0.033, 0.045], [0.037, 0.06], [0.035, 0.08], [0.02, 0.092], [0.014, 0.11], [0, 0.112]].map(([x, y]) => new THREE.Vector2(x, y)), 18)
        .applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, along.clone().normalize())).translate(at.x, at.y, at.z);
      add(bottle(V(0, 0.525, 0.13), V(0, 0.41, 0.47)), white); add(bottle(V(0, 0.52, -0.10), V(0, 0.51, -0.16)), white);
    }

    // Steering parts turn about the head tube.
    this.fork.position.copy(head);
    const rel = (v: THREE.Vector3) => v.clone().sub(head);
    this.tilt.add(this.fork);
    add(mergeGeometries([-1, 1].flatMap((s) => [tube(rel(headLow), rel(headLow).add(V(s * 0.05, -0.02, 0.01)), 0.014), tube(rel(headLow).add(V(s * 0.05, -0.02, 0.01)), rel(FRONT).setX(s * 0.05), 0.014, 0.009)]))!, paint, this.fork);
    const bars = [tube(V(0, 0, 0), V(0, 0.07, -0.005), 0.015), tube(V(0, 0.07, -0.005), V(0, 0.09, 0.09), 0.015), tube(V(-0.2, 0.09, 0.09), V(0.2, 0.09, 0.09), 0.013)];
    for (const s of [-1, 1]) bars.push(tube(V(s * 0.2, 0.09, 0.09), V(s * 0.209, 0.092, 0.17), 0.0145), tube(V(s * 0.209, 0.085, 0.17), V(s * 0.215, 0, 0.175), 0.013), tube(V(s * 0.215, 0, 0.175), V(s * 0.22, -0.045, 0.08), 0.013));
    // Rubber hoods the hands rest on, with brake levers in front.
    const hood = like?.hood ?? sculpt((x, y, z) => melt(melt(rod(x, y, z, [0, 0.096, 0.115], [0, 0.112, 0.205], 0.0165, 0.0175), rod(x, y, z, [0, 0.112, 0.205], [0, 0.152, 0.232], 0.0175, 0.0125), 0.02), rod(x, y, z, [0, 0.10, 0.20], [0, 0.075, 0.215], 0.014, 0.010), 0.015), [-0.03, 0.05, 0.08], [0.03, 0.18, 0.26], 0.004);
    this.hood = hood;
    for (const s of [-1, 1]) {
      add(hood.clone().translate(s * 0.211, 0, 0), rubber, this.fork);
      add(mergeGeometries([tube(V(s * 0.211, 0.090, 0.222), V(s * 0.213, 0.045, 0.240), 0.0065, 0.006), tube(V(s * 0.213, 0.045, 0.240), V(s * 0.218, -0.012, 0.226), 0.006, 0.005)])!, carbon, this.fork);
    }
    add(mergeGeometries(bars)!, tape, this.fork);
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
      add(new THREE.RingGeometry(0.052, 0.08, 40).rotateY(-Math.PI / 2).translate(-0.045, 0, 0), new THREE.MeshStandardMaterial({ color: '#8d9194', roughness: 0.32, metalness: 0.95, side: THREE.DoubleSide }), w);
      if (!front) for (let k = 0; k < 7; k++) add(new THREE.CylinderGeometry(0.052 - k * 0.0045, 0.052 - k * 0.0045, 0.002, 26).rotateZ(Math.PI / 2).translate(0.030 + k * 0.004, 0, 0), alloy, w);
      if (!front) add(new THREE.CylinderGeometry(0.048, 0.048, 0.02, 20).rotateZ(Math.PI / 2).translate(0.045, 0, 0), alloy, w);
      w.position.copy(front ? rel(FRONT) : REAR);
      (front ? this.fork : this.tilt).add(w);
      this.wheels.push(w);
    }

    // Cranks and pedals.
    this.crank.position.copy(CRANK);
    this.tilt.add(this.crank);
    add(new THREE.TorusGeometry(0.09, 0.006, 6, 30).rotateY(Math.PI / 2).translate(0.045, 0, 0), alloy, this.crank);
    add(mergeGeometries([tube(V(-0.07, 0, 0), V(0.07, 0, 0), 0.014), tube(V(0.07, 0, 0), V(0.08, 0, CRANK_LEN), 0.011), tube(V(-0.07, 0, 0), V(-0.08, 0, -CRANK_LEN), 0.011)])!, alloy, this.crank);

    // Side stand, folded out only when the bike is parked.
    this.stand = add(mergeGeometries([tube(V(0.035, 0.30, -0.17), V(0.19, 0.036, -0.20), 0.008), tube(V(0.175, 0.036, -0.20), V(0.215, 0.036, -0.20), 0.010)])!, alloy);
    this.stand.visible = false;

    // Rider.
    const before = this.tilt.children.length, looks: Record<Part, THREE.Material> = { jersey: this.jersey, bib: black, skin, sock: white, glove: black, upper: shoes, sole: carbon };
    this.body = new Body((part) => looks[part], undefined, like?.body, coarse);
    this.looks = looks;
    this.tilt.add(this.body.group);
    // Head gear moves with the head; positions are the body's own.
    this.body.wear(this.upper);
    add(new THREE.CylinderGeometry(0.099, 0.095, 0.036, 24, 1, true, -1.15, 2.3).scale(0.82, 1, 1).translate(0, 1.594, 0.245), new THREE.MeshPhysicalMaterial({ color: '#0c0f16', roughness: 0.05, metalness: 0.6, clearcoat: 1, side: THREE.DoubleSide }), this.upper);
    // Helmet: a shell with real vents between its ribs.
    add(helmetShell(), shell, this.upper);
    add(new THREE.SphereGeometry(1, 28, 14, 0, Math.PI * 2, 0, Math.PI * 0.52).scale(0.089, 0.098, 0.121).rotateX(0.1).translate(0, 1.614, 0.222), dark, this.upper);
for (const e of [-1, 1]) for (const from of [V(e * 0.082, 1.612, 0.262), V(e * 0.084, 1.605, 0.190)]) add(mergeGeometries([tube(from, V(e * 0.0745, 1.540, 0.246), 0.0022), tube(V(e * 0.0745, 1.540, 0.246), V(e * 0.040, 1.496, 0.264), 0.0022), tube(V(e * 0.040, 1.496, 0.264), V(0, 1.484, 0.272), 0.0022)])!, dark, this.upper);
    this.rider = this.tilt.children.slice(before);
  }

  /** The same person off the bike. */
  afoot(): Pedestrian { return new Pedestrian(this.body, this.looks, this.upper); }

  setJersey(colour: string) { this.jersey.color.set(colour); }
  /** Hide the rider's body for the view from the saddle. */
  park(on: boolean) { this.stand.visible = on; }
  showRider(on: boolean) { this.rider.forEach((o) => { o.visible = on; }); }

  update(dt: number, s: { speed: number; cadence: number; lean: number; pitch: number; steer: number; hard: number; stand: boolean }) {
    for (const w of this.wheels) w.rotation.x += (s.speed * dt) / R;
    this.angle += (s.cadence / 60) * Math.PI * 2 * dt;
    this.tilt.rotation.z = -s.lean; // positive lean is to the left, which is +x
    this.tilt.rotation.x = -s.pitch;
    this.clock += dt;
    (this.light.material as THREE.MeshStandardMaterial).emissiveIntensity = 3 + 6 * Math.max(0, Math.sin(this.clock * 5)) ** 4;
    const ease = (now: number, to: number, rate: number) => now + (to - now) * (1 - Math.exp(-dt * rate));
    this.effort = ease(this.effort, Math.min(1, s.cadence / 85), 3);
    this.hard = ease(this.hard, s.hard, 1.5);
    this.risen = ease(this.risen, s.stand ? 1 : 0, 3.2);
    this.steer = ease(this.steer, s.steer, 12);
    this.breaths += dt * (0.28 + 0.42 * this.hard);
    const p = posture({ angle: this.angle, effort: this.effort, hard: this.hard, stand: this.risen, steer: this.steer, lean: s.lean, time: this.clock, breaths: this.breaths });
    this.tilt.rotation.z += p.rock;
    this.fork.rotation.y = this.steer;
    this.crank.rotation.x = this.angle;
    this.body.pose(this.angle, p);
  }
}
