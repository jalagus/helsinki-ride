// The bike and its rider, built from tubes and rounded shapes. Faces +z, wheels on y = 0.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { BUMP } from '../world/surfaces';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0);
const R = 0.34, REAR = V(0, R, -0.5), FRONT = V(0, R, 0.5), CRANK = V(0, 0.28, -0.08), CRANK_LEN = 0.17;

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

/** A limb segment that is posed between two points every frame. `shape`: radius along it, with rounded ends. */
class Limb {
  readonly mesh: THREE.Mesh;
  private v = new THREE.Vector3();
  constructor(shape: number[], private len: number, m: THREE.Material, bulge = 0) {
    const r0 = shape[0], r1 = shape[shape.length - 1], curve = new THREE.SplineCurve(shape.map((r, i) => new THREE.Vector2(r, (i / (shape.length - 1)) * len)));
    const cap = (r: number, y: number, up: number) => Array.from({ length: 6 }, (_, i) => { const a = (i / 6) * Math.PI * 0.5; return up > 0 ? new THREE.Vector2(r * Math.cos(a), y + r * Math.sin(a)) : new THREE.Vector2(r * Math.sin(a), y - r * Math.cos(a)); });
    const g = new THREE.LatheGeometry([...cap(r0, 0, -1), ...curve.getPoints(20), ...cap(r1, len, 1).slice(1), new THREE.Vector2(0.0001, len + r1)], 20);
    // Muscle sits on the back of the limb.
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const t = p.getY(i) / len; if (t > 0 && t < 1) p.setZ(i, p.getZ(i) - bulge * Math.sin(Math.PI * t ** 0.7)); }
    g.computeVertexNormals();
    this.mesh = new THREE.Mesh(g, m);
    this.mesh.castShadow = this.mesh.receiveShadow = true;
  }
  set(a: THREE.Vector3, b: THREE.Vector3) {
    this.mesh.position.copy(a);
    this.v.copy(b).sub(a);
    this.mesh.scale.y = this.v.length() / this.len;
    this.mesh.quaternion.setFromUnitVectors(UP, this.v.normalize());
  }
}

/** Middle joint of a two-part limb of lengths l1 and l2 from a to b, bent towards `pole`. */
function joint(a: THREE.Vector3, b: THREE.Vector3, l1: number, l2: number, pole: THREE.Vector3) {
  const v = b.clone().sub(a), d = Math.min(v.length(), (l1 + l2) * 0.999);
  v.normalize();
  const along = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
  const side = pole.clone().addScaledVector(v, -pole.dot(v)).normalize();
  return a.clone().addScaledVector(v, along).addScaledVector(side, Math.sqrt(Math.max(0, l1 * l1 - along * along)));
}

/** Knitted cloth: a fine weave, folds, and printed panels in the garment's own colours. */
function cloth(color: string, part: 'jersey' | 'bib' | 'thigh' | 'tape') {
  const m = new THREE.MeshPhysicalMaterial({ color, roughness: 0.78, sheen: part === 'tape' ? 0 : 0.5, sheenRoughness: 0.45, sheenColor: new THREE.Color(color).lerp(new THREE.Color('#ffffff'), 0.5) });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvP = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        varying vec3 vP; float gH;
        float fold(vec3 p) { return sin(p.x * 21.0 + 3.0 * sin(p.y * 17.0 + p.z * 9.0)) * 0.5 + sin(p.y * 44.0 + 2.2 * sin(p.x * 26.0) + p.z * 13.0) * 0.32 + sin(p.z * 60.0 + p.y * 38.0 + 2.0 * sin(p.x * 40.0)) * 0.18; }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        { vec3 q = vP; float near = 1.0 - smoothstep(1.5, 5.0, length(vViewPosition));
          float weave = sin(q.x * 2600.0) * sin((q.y + q.z) * 2600.0) * near;
          gH = 0.0016 * fold(q) + 0.00006 * weave;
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
          ${part === 'thigh' ? 'float cuff = step(0.352, q.y); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.62, 0.31, 0.17), cuff); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.012), step(0.335, q.y) * step(q.y, 0.352));' : ''}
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

/** Cycling shoe: heel, instep, toe box and a thin dark sole built into its shape. */
function shoeShape() {
  return loft([[V(0, 0.012, -0.085), 0.012, 0.016], [V(0, 0.010, -0.075), 0.030, 0.034], [V(0, 0.010, -0.03), 0.032, 0.042], [V(0, -0.002, 0.04), 0.038, 0.032], [V(0, -0.008, 0.10), 0.043, 0.024], [V(0, -0.008, 0.145), 0.034, 0.018], [V(0, -0.006, 0.168), 0.010, 0.008]], 20, 4);
}

export class BikeModel {
  readonly group = new THREE.Group();
  private tilt = new THREE.Group();
  private wheels: THREE.Object3D[] = [];
  private fork = new THREE.Group();
  private crank = new THREE.Group();
  private upper = new THREE.Group();
  private legs: { thigh: Limb; shin: Limb; shoe: THREE.Mesh; side: number }[] = [];
  private angle = 0;
  private jersey = cloth('#1f6feb', 'jersey');
  private rider: THREE.Object3D[] = [];
  private light: THREE.Mesh;
  private clock = 0;

  constructor() {
    const mat = (color: string, roughness = 0.6, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
    const paint = new THREE.MeshPhysicalMaterial({ color: '#15181e', roughness: 0.38, metalness: 0.5, clearcoat: 1, clearcoatRoughness: 0.06 });
    const shell = new THREE.MeshPhysicalMaterial({ color: '#f0f0ec', roughness: 0.4, clearcoat: 0.8, clearcoatRoughness: 0.12 });
    const rubber = mat('#1b1c1e', 0.88), alloy = mat('#b4b8bc', 0.26, 0.95), carbon = mat('#1a1c20', 0.42, 0.2), black = cloth('#17191d', 'bib'), white = mat('#e9e9e6', 0.38), dark = mat('#101114', 0.25, 0.3), tape = cloth('#1c1e22', 'tape');
    const skin = new THREE.MeshPhysicalMaterial({ color: '#cf9873', roughness: 0.56, sheen: 0.35, sheenRoughness: 0.5, sheenColor: new THREE.Color('#ff9a78') });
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
    for (const s of [-1, 1]) bars.push(
      tube(V(s * 0.2, 0.09, 0.09), V(s * 0.21, 0.09, 0.17), 0.015), tube(V(s * 0.21, 0.09, 0.17), V(s * 0.21, 0.15, 0.21), 0.018, 0.013),
      tube(V(s * 0.21, 0.085, 0.17), V(s * 0.215, 0, 0.175), 0.013), tube(V(s * 0.215, 0, 0.175), V(s * 0.22, -0.045, 0.08), 0.013));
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

    // Rider.
    const before = this.tilt.children.length, legCloth = cloth('#17191d', 'thigh');
    this.tilt.add(this.upper);
    // Torso in one piece, bent over the bars: hips, waist, ribs, shoulders, collar.
    add(loft([
      [V(0, 1.085, -0.195), 0.152, 0.105], [V(0, 1.16, -0.125), 0.146, 0.103], [V(0, 1.235, -0.045), 0.158, 0.112], [V(0, 1.305, 0.035), 0.180, 0.118],
      [V(0, 1.362, 0.105), 0.186, 0.104], [V(0, 1.408, 0.158), 0.125, 0.080], [V(0, 1.437, 0.183), 0.062, 0.062], [V(0, 1.452, 0.193), 0.057, 0.058],
    ], 36, 7), this.jersey, this.upper);
    // Back pockets.
    for (const x of [-0.075, 0, 0.075]) add(new THREE.SphereGeometry(1, 16, 10).scale(0.036, 0.055, 0.016).rotateX(-0.82).translate(x, 1.185 - Math.abs(x) * 0.15, -0.215 + Math.abs(x) * 0.25), this.jersey, this.upper);
    add(loft([[V(0, 0.945, -0.252), 0.04, 0.035], [V(0, 0.972, -0.255), 0.112, 0.090], [V(0, 1.02, -0.238), 0.149, 0.112], [V(0, 1.075, -0.200), 0.150, 0.104], [V(0, 1.115, -0.168), 0.143, 0.098]], 32, 6), black, this.upper);
    add(loft([[V(0, 1.42, 0.165), 0.056, 0.056], [V(0, 1.475, 0.198), 0.052, 0.054], [V(0, 1.53, 0.222), 0.054, 0.058]], 20), skin, this.upper);
    // Head: skull and jaw, nose, ears, hair, sunglasses.
    add(loft([[V(0, 1.482, 0.262), 0.022, 0.024], [V(0, 1.50, 0.258), 0.050, 0.062], [V(0, 1.545, 0.245), 0.066, 0.088], [V(0, 1.60, 0.235), 0.073, 0.098], [V(0, 1.655, 0.225), 0.066, 0.086], [V(0, 1.685, 0.22), 0.03, 0.04]], 24), skin, this.upper);
    add(new THREE.ConeGeometry(0.015, 0.04, 8).rotateX(0.35).translate(0, 1.572, 0.336), skin, this.upper);
    for (const e of [-1, 1]) add(new THREE.SphereGeometry(1, 10, 8).scale(0.009, 0.029, 0.018).translate(e * 0.074, 1.566, 0.225), skin, this.upper);
    add(new THREE.SphereGeometry(1, 20, 12, 0, Math.PI * 2, Math.PI * 0.3, Math.PI * 0.45).scale(0.076, 0.095, 0.099).translate(0, 1.592, 0.218), mat('#3a2a1e', 0.9), this.upper);
    add(new THREE.CylinderGeometry(0.099, 0.095, 0.036, 24, 1, true, -1.15, 2.3).scale(0.82, 1, 1).translate(0, 1.598, 0.243), new THREE.MeshPhysicalMaterial({ color: '#0c0f16', roughness: 0.05, metalness: 0.6, clearcoat: 1, side: THREE.DoubleSide }), this.upper);
    // Helmet: a shell with real vents between its ribs.
    add(helmetShell(), shell, this.upper);
    add(new THREE.SphereGeometry(1, 28, 14, 0, Math.PI * 2, 0, Math.PI * 0.52).scale(0.089, 0.098, 0.121).rotateX(0.1).translate(0, 1.614, 0.222), dark, this.upper);
    for (const e of [-1, 1]) add(tube(V(e * 0.079, 1.60, 0.235), V(e * 0.035, 1.488, 0.255), 0.0035), dark, this.upper);
    for (const s of [-1, 1]) {
      const shoulder = V(s * 0.17, 1.36, 0.1), hand = V(s * 0.21, 0.965, 0.52), elbow = joint(shoulder, hand, 0.29, 0.28, V(s * 0.7, -0.4, -0.5));
      for (const [a, b, shape, m] of [[shoulder, elbow, [0.060, 0.062, 0.054, 0.047, 0.0465], this.jersey], [shoulder, elbow, [0.045, 0.045, 0.043, 0.041, 0.038], skin], [elbow, hand, [0.038, 0.042, 0.040, 0.031, 0.025], skin]] as const) {
        const sleeve = m === this.jersey ? 0.72 : 1;
        const real = new Limb([...shape], a.distanceTo(b) * sleeve, m);
        real.set(a, a.clone().lerp(b, sleeve));
        this.upper.add(real.mesh);
      }
      add(new THREE.SphereGeometry(1, 16, 12).scale(0.027, 0.024, 0.045).rotateX(0.35).translate(hand.x, hand.y + 0.012, hand.z + 0.004), black, this.upper);
      for (let f = 0; f < 4; f++) add(new THREE.CapsuleGeometry(0.0085, 0.030, 4, 8).rotateX(0.5).translate(hand.x + s * 0.022, hand.y - 0.012 - f * 0.003, hand.z + 0.034 - f * 0.018), f < 1 ? black : skin, this.upper);
      const thigh = new Limb([0.088, 0.092, 0.084, 0.071, 0.060, 0.056], 0.45, legCloth, 0.012), shin = new Limb([0.050, 0.054, 0.058, 0.050, 0.038, 0.031, 0.030], 0.45, skin, 0.016);
      const sock = new THREE.Mesh(new THREE.CylinderGeometry(0.0365, 0.0405, 0.125, 18, 1, true).translate(0, 0.375, -0.002), white);
      sock.castShadow = true;
      shin.mesh.add(sock);
      const shoe = new THREE.Mesh(shoeShape(), shell);
      shoe.castShadow = true;
      this.tilt.add(thigh.mesh, shin.mesh, shoe);
      this.legs.push({ thigh, shin, shoe, side: s });
    }
    this.rider = this.tilt.children.slice(before);
    this.pose(0);
  }

  setJersey(colour: string) { this.jersey.color.set(colour); }
  /** Hide the rider's body for the view from the saddle. */
  showRider(on: boolean) { this.rider.forEach((o) => { o.visible = on; }); }

  private pose(angle: number) {
    this.crank.rotation.x = angle;
    for (const { thigh, shin, shoe, side } of this.legs) {
      const a = angle + (side > 0 ? 0 : Math.PI);
      const pedal = V(side * 0.115, CRANK.y - Math.sin(a) * CRANK_LEN, CRANK.z + Math.cos(a) * CRANK_LEN);
      const toe = 0.28 + 0.2 * Math.sin(a), ankle = pedal.clone().add(V(0, 0.09 + 0.02 * Math.sin(toe), -0.1));
      const hip = V(side * 0.09, 0.99, -0.23), knee = joint(hip, ankle, 0.45, 0.43, V(side * 0.05, 0.3, 1));
      thigh.set(hip, knee);
      shin.set(knee, ankle);
      shoe.position.copy(pedal).add(V(0, 0.045, -0.05));
      shoe.rotation.x = toe;
    }
  }

  update(dt: number, s: { speed: number; cadence: number; lean: number; pitch: number; steer: number }) {
    for (const w of this.wheels) w.rotation.x += (s.speed * dt) / R;
    this.angle += (s.cadence / 60) * Math.PI * 2 * dt;
    this.pose(this.angle);
    this.tilt.rotation.z = -s.lean; // positive lean is to the left, which is +x
    this.tilt.rotation.x = -s.pitch;
    this.fork.rotation.y = s.steer;
    this.clock += dt;
    (this.light.material as THREE.MeshStandardMaterial).emissiveIntensity = 3 + 6 * Math.max(0, Math.sin(this.clock * 5)) ** 4;
    const effort = Math.min(1, s.cadence / 90);
    this.upper.rotation.z = Math.sin(this.angle) * 0.012 * effort;
    this.upper.position.y = Math.abs(Math.sin(this.angle)) * 0.004 * effort;
  }
}
