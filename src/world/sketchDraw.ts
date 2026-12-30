// The rough world: what one sees of a place at a start or after a jump until the real thing stands there. It takes a moment to make, and it is all there at once, for the whole world.
// It dissolves square by square where the real blocks have come, and is back at once where they went.
import * as THREE from 'three';
import { BEYOND, heightAt, HOUSE, type Sketch, STEPS, TREE } from './sketch';
import { SOLID, SURFACE_COLOURS, WATER } from './surfaces';

const SECONDS = 0.9, FAR_STEP = 2;
/** Metres in a square of the rough world that goes as a whole. The blocks of all sheets begin on such squares. */
const CELL = 50;

export class RoughWorld {
  readonly group = new THREE.Group();
  /** The land round about, until the far shore has been made. */
  readonly beyond: THREE.Mesh;
  /** Everything here is lit by this material's kind of light: hand `group` to `Lamplight.reach`. */
  private u = { /** How far each square has gone, 0 to 1, and where the squares lie. */ uSkGone: { value: null as THREE.DataTexture | null }, uSkGrid: { value: new THREE.Vector4() }, uSkFrame: { value: 0 } };
  private gone: THREE.DataTexture; private want: Uint8Array; private readonly x: number; private readonly z: number; private readonly w: number; private readonly h: number; private busy = false;

  constructor(private s: Sketch, noise: THREE.Texture) {
    this.x = Math.floor(s.x / CELL) * CELL; this.z = Math.floor(s.z / CELL) * CELL; this.w = Math.ceil((s.x + s.wide - this.x) / CELL); this.h = Math.ceil((s.z + s.high - this.z) / CELL);
    this.want = new Uint8Array(this.w * this.h); this.gone = this.u.uSkGone.value = new THREE.DataTexture(new Uint8Array(this.w * this.h), this.w, this.h, THREE.RedFormat); this.gone.unpackAlignment = 1; this.gone.needsUpdate = true; this.u.uSkGrid.value.set(this.x, this.z, this.w * CELL, this.h * CELL);
    this.group.add(this.land(noise), this.beyond = this.round(), this.houses(), ...this.trees(), this.bridges());
    this.group.traverse((o) => { o.updateMatrix(); o.matrixAutoUpdate = false; o.userData.rough = true; });
  }

  /** Real blocks have come or gone: `there` tells whether the real thing stands at a place. Only squares within the rectangle are asked about. */
  changed(there: (x: number, z: number) => boolean, x0: number, z0: number, x1: number, z1: number) {
    for (let j = Math.max(0, Math.floor((z0 - this.z) / CELL)); j < Math.min(this.h, Math.ceil((z1 - this.z) / CELL)); j++) for (let i = Math.max(0, Math.floor((x0 - this.x) / CELL)); i < Math.min(this.w, Math.ceil((x1 - this.x) / CELL)); i++) {
      // A square on a seam waits for both sides.
      this.want[j * this.w + i] = [[1, 1], [CELL - 1, 1], [1, CELL - 1], [CELL - 1, CELL - 1], [CELL / 2, CELL / 2]].every(([a, b]) => there(this.x + i * CELL + a, this.z + j * CELL + b)) ? 255 : 0;
    }
    this.busy = true;
  }

  update(dt: number) {
    this.u.uSkFrame.value = (this.u.uSkFrame.value + 1) % 64; if (!this.busy) return; const now = this.gone.image.data as Uint8Array, step = Math.max(1, Math.round((dt / SECONDS) * 255)); this.busy = false;
    for (let k = 0; k < now.length; k++) if (now[k] !== this.want[k]) { now[k] = this.want[k] > now[k] ? Math.min(255, now[k] + step) : 0; this.busy = true; }
    this.gone.needsUpdate = true;
  }

  /** Teach a material to dissolve. `kind` only tells their programs apart: 0 ground, 1 houses, 2 trees; `middle` for what is one of many and goes as a whole. */
  private going<M extends THREE.Material>(m: M, kind: 0 | 1 | 2, middle = false, more?: (s: THREE.WebGLProgramParametersWithUniforms) => void): M {
    m.customProgramCacheKey = () => `rough ${kind}${middle ? ' one' : ''}${more ? ' more' : ''}`;
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, this.u);
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vSk;').replace('#include <begin_vertex>', `#include <begin_vertex>\nvSk = ${middle ? 'instanceMatrix[3].xz' : 'position.xz'};${kind === 2 ? '\ntransformed *= 0.86 + 0.34 * fract(sin(dot(position, vec3(12.9, 78.2, 37.7)) + dot(vSk, vec2(3.1, 5.7))) * 43758.5);' : ''}`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        varying vec2 vSk; uniform vec4 uSkGrid; uniform sampler2D uSkGone; uniform float uSkFrame;
        bool skGone() {
          vec2 p = (vSk - uSkGrid.xy) / uSkGrid.zw; if (min(p.x, p.y) < 0.0 || max(p.x, p.y) > 1.0) return false; float gone = textureLod(uSkGone, p, 0.0).r;
          return gone > 0.0 && gone > fract(52.9829189 * fract(dot(gl_FragCoord.xy + 5.588238 * uSkFrame, vec2(0.06711056, 0.00583715)))) * 0.996;
        }`).replace('void main() {', 'void main() {\nif (skGone()) discard;');
      more?.(s);
    };
    return m;
  }
  private shade(mesh: THREE.Mesh, kind: 1 | 2, middle = false) { mesh.castShadow = mesh.receiveShadow = true; mesh.customDepthMaterial = this.going(new THREE.MeshDepthMaterial(), kind, middle); return mesh; }

  /** The ground of the maps: a height every few metres, painted with the map. */
  private land(noise: THREE.Texture) {
    const { s } = this, { hw, hh, heights: h, coarse, x, z } = s, at = new Int32Array(hw * hh).fill(-1), pos: number[] = [], nor: number[] = [], idx: number[] = [], up = (i: number, j: number) => h[Math.max(0, Math.min(hh - 1, j)) * hw + Math.max(0, Math.min(hw - 1, i))] / 10;
    const point = (i: number, j: number) => {
      const k = j * hw + i; if (at[k] >= 0) return at[k]; const dx = up(i - 1, j) - up(i + 1, j), dz = up(i, j - 1) - up(i, j + 1), l = Math.hypot(dx, 2 * coarse, dz);
      pos.push(x + i * coarse, up(i, j), z + j * coarse); nor.push(dx / l, (2 * coarse) / l, dz / l); return (at[k] = pos.length / 3 - 1);
    };
    for (let j = 0; j < hh - 1; j++) for (let i = 0; i < hw - 1; i++) { const k = j * hw + i; if (h[k] < 0 && h[k + 1] < 0 && h[k + hw] < 0 && h[k + hw + 1] < 0) continue; const a = point(i, j), b = point(i, j + 1), c = point(i + 1, j + 1), d = point(i + 1, j); idx.push(a, b, c, a, c, d); }
    const g = shape(pos, nor); g.setIndex(idx);
    // Real grass is browner than its colour on the map, from the earth and straw between the blades.
    // Water in the picture would show along every shore, where these heights are not exact: earth instead.
    const paint = SURFACE_COLOURS.map(rgb).map(([r, g, b]) => (g > r && g > b ? [r * 0.97, g * 0.92, b * 0.8] : [r, g, b])), earth = rgb('#8a8468'), yard = rgb('#97928a'), px = new Uint8Array(s.gw * s.gh * 4);
    for (let k = 0; k < s.ground.length; k++) { const c = s.ground[k], q = c === WATER || c === BEYOND ? earth : c & SOLID ? yard : paint[c] ?? earth; px[k * 4] = q[0]; px[k * 4 + 1] = q[1]; px[k * 4 + 2] = q[2]; px[k * 4 + 3] = 255; }
    const map = new THREE.DataTexture(px, s.gw, s.gh, THREE.RGBAFormat); map.colorSpace = THREE.SRGBColorSpace; map.magFilter = THREE.LinearFilter; map.minFilter = THREE.LinearMipmapLinearFilter; map.generateMipmaps = true; map.anisotropy = 8; map.needsUpdate = true; map.onUpdate = () => { map.image = { ...map.image, data: null! }; map.onUpdate = () => {}; };
    const look = this.going(new THREE.MeshStandardMaterial({ roughness: 0.95 }), 0, false, (q) => {
      q.uniforms.uSkMap = { value: map }; q.uniforms.uSkNoise = { value: noise }; q.uniforms.uSkBox = { value: new THREE.Vector4(s.x, s.z, s.wide, s.high) };
      q.fragmentShader = q.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D uSkMap, uSkNoise; uniform vec4 uSkBox;')
        .replace('#include <color_fragment>', '#include <color_fragment>\nvec3 skN = texture2D(uSkNoise, vSk * 0.017).rgb, skF = texture2D(uSkNoise, vSk * 0.11).rgb; diffuseColor.rgb *= texture2D(uSkMap, (vSk - uSkBox.xy) / uSkBox.zw).rgb * (0.50 + 0.22 * skN.r + 0.24 * skF.g);');
    });
    const m = new THREE.Mesh(g, look); m.receiveShadow = true; return m;
  }

  /** The land round about, where no map reaches. */
  private round() {
    const { s } = this, { far: f, farHeights: h, cover } = s, pos: number[] = [], nor: number[] = [], col: number[] = [], tone = ['#4f5a33', '#4f5a33', '#3f4628', '#3a4226', '#363d24', '#343a23', '#77756f', '#4f5a33'].map((c) => new THREE.Color(c)), n = FAR_STEP;
    const up = (i: number, j: number) => { const v = h[Math.min(f.h - 1, j) * f.w + Math.min(f.w - 1, i)]; return v ? v - 0.3 : -2; }, own = (i: number, j: number) => { const u = f.x + i * f.step - s.x, v = f.z + j * f.step - s.z; return u >= 0 && v >= 0 && u < s.wide && v < s.high && s.ground[Math.floor(v / s.fine) * s.gw + Math.floor(u / s.fine)] !== BEYOND; };
    for (let j = 0; j + n < f.h; j += n) for (let i = 0; i + n < f.w; i += n) {
      const q = [[i, j], [i, j + n], [i + n, j + n], [i + n, j]] as const, y = q.map(([a, b]) => up(a, b)); if (y.every((v) => v < 0) || q.every(([a, b]) => own(a, b))) continue;
      for (const k of [0, 1, 2, 0, 2, 3]) { const [a, b] = q[k], dx = up(Math.max(0, a - n), b) - up(a + n, b), dz = up(a, Math.max(0, b - n)) - up(a, b + n), d = 2 * n * f.step, l = Math.hypot(dx, d, dz), c = tone[Math.min(7, cover[b * f.w + a])]; pos.push(f.x + a * f.step, y[k], f.z + b * f.step); nor.push(dx / l, d / l, dz / l); col.push(c.r, c.g, c.b); }
    }
    const g = shape(pos, nor); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); return new THREE.Mesh(g, this.going(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }), 0));
  }

  /** Boxes with rows of dark windows; a ridge on what has four corners and a pitched roof. */
  private houses() {
    const { s } = this, pos: number[] = [], nor: number[] = [], col: number[] = [], wall: number[] = [], paints = s.paints.map((c) => new THREE.Color(c));
    const put = (p: readonly number[], n: readonly number[], c: THREE.Color, u = -1, v = -1) => { pos.push(p[0], p[1], p[2]); nor.push(n[0], n[1], n[2]); col.push(c.r, c.g, c.b); wall.push(u, v); };
    for (let k = 0; k < s.houses.length; k += HOUSE) {
      const [lo, hi, paint, over, from, n] = s.houses.subarray(k, k + HOUSE), c = paints[paint], pitched = over & 1, roof = paints[over >> 1], y0 = lo / 10 - 0.6, y1 = hi / 10, p = Array.from({ length: n }, (_, i): [number, number] => [s.x + s.corners[(from + i) * 2] / STEPS, s.z + s.corners[(from + i) * 2 + 1] / STEPS]);
      let area = 0; p.forEach(([a, b], i) => { const [u, v] = p[(i + 1) % n]; area += a * v - u * b; }); if (area < 0) p.reverse();
      p.forEach(([ax, az], i) => {
        const [bx, bz] = p[(i + 1) % n], l = Math.hypot(bx - ax, bz - az); if (l < 0.05) return; const q = [(bz - az) / l, 0, -(bx - ax) / l], a0 = [ax, y0, az], b0 = [bx, y0, bz], a1 = [ax, y1, az], b1 = [bx, y1, bz], h = y1 - y0;
        put(a0, q, c, 0, 0); put(a1, q, c, 0, h); put(b1, q, c, l, h); put(a0, q, c, 0, 0); put(b1, q, c, l, h); put(b0, q, c, l, 0);
      });
      if (pitched && n === 4) {
        // The ridge runs along the longer side.
        const len = (i: number) => Math.hypot(p[(i + 1) % 4][0] - p[i][0], p[(i + 1) % 4][1] - p[i][1]), o = len(0) >= len(1) ? p : [p[1], p[2], p[3], p[0]], w = Math.hypot(o[2][0] - o[1][0], o[2][1] - o[1][1]), top = y1 + w * 0.3;
        const [a, b, d, e] = o.map(([x, z]) => new THREE.Vector3(x, y1, z)), r = a.clone().add(e).multiplyScalar(0.5).setY(top), t = b.clone().add(d).multiplyScalar(0.5).setY(top);
        const face = (...v: THREE.Vector3[]) => { const m = v[1].clone().sub(v[0]).cross(v[2].clone().sub(v[0])).normalize(); if (m.y < -0.01) { m.negate(); v.reverse(); } for (let i = 1; i < v.length - 1; i++) for (const q of [v[0], v[i], v[i + 1]]) put(q.toArray(), m.toArray(), roof); };
        face(a, r, t, b); face(d, t, r, e); for (const [q, w, u] of [[a, e, r], [b, d, t]]) { const m = w.clone().sub(q).cross(u.clone().sub(q)).normalize(), out = q.clone().add(w).multiplyScalar(0.5).sub(a.clone().add(d).multiplyScalar(0.5)); if (m.dot(out) < 0) { m.negate(); for (const v of [q, u, w]) put(v.toArray(), m.toArray(), c); } else for (const v of [q, w, u]) put(v.toArray(), m.toArray(), c); }
      } else for (const t of THREE.ShapeUtils.triangulateShape(p.map(([x, z]) => new THREE.Vector2(x, z)), [])) for (const i of [t[2], t[1], t[0]]) put([p[i][0], y1, p[i][1]], [0, 1, 0], roof);
    }
    const g = shape(pos, nor); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('aRow', new THREE.Float32BufferAttribute(wall, 2));
    const look = this.going(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide }), 1, false, (q) => {
      q.vertexShader = q.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aRow; varying vec2 vRow;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRow = aRow;');
      q.fragmentShader = q.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vRow;').replace('#include <color_fragment>', `#include <color_fragment>
        if (vRow.y >= 0.0) { vec2 w = vec2(vRow.x / 3.2, (vRow.y - 0.6) / 3.0), f = fract(w), e = fwidth(w) + 0.02; float in_ = smoothstep(0.24 - e.x, 0.24 + e.x, f.x) * smoothstep(0.76 + e.x, 0.76 - e.x, f.x) * smoothstep(0.34 - e.y, 0.34 + e.y, f.y) * smoothstep(0.80 + e.y, 0.80 - e.y, f.y);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.055, 0.065, 0.075), in_ * step(0.0, vRow.y - 0.6) * smoothstep(0.9, 0.3, max(e.x, e.y))); }`);
    });
    return this.shade(new THREE.Mesh(g, look), 1);
  }

  private trees() {
    const { s } = this, m = new THREE.Matrix4(), c = new THREE.Color(), round = new THREE.IcosahedronGeometry(1, 0), cone = new THREE.ConeGeometry(1, 2, 6, 1, true), all: THREE.Mesh[] = [];
    // Lit as round things, though they have few faces.
    for (const g of [round, cone]) { const p = g.attributes.position, n = g.attributes.normal; for (let i = 0; i < p.count; i++) { const v = new THREE.Vector3().fromBufferAttribute(p, i); v.y += 0.35; v.normalize(); n.setXYZ(i, v.x, v.y, v.z); } }
    for (const conifer of [0, 1]) {
      const list: number[] = []; for (let k = 0; k < s.trees.length; k += TREE) if (s.trees[k + 3] === conifer) list.push(k); if (!list.length) continue;
      const look = this.going(new THREE.MeshStandardMaterial({ roughness: 1 }), 2, true, leafy), mesh = new THREE.InstancedMesh(conifer ? cone : round, look, list.length);
      list.forEach((k, i) => {
        const x = s.x + s.trees[k] / STEPS, z = s.z + s.trees[k + 1] / STEPS, h = s.trees[k + 2] / 10, y = heightAt(s, x, z), r = Math.abs(Math.sin(x * 12.9 + z * 78.2)), wide = h * (conifer ? 0.17 : 0.25) * (0.85 + 0.3 * r), a = r * 6.283, sin = Math.sin(a) * wide, cos = Math.cos(a) * wide, tall = conifer ? h * 0.42 : h * 0.38;
        mesh.setMatrixAt(i, m.set(cos, 0, sin, x, 0, tall, 0, y + h - tall, -sin, 0, cos, z, 0, 0, 0, 1)); mesh.setColorAt(i, conifer ? c.setRGB(0.024 + 0.012 * r, 0.036 + 0.012 * r, 0.017) : c.setRGB(0.044 + 0.026 * r, 0.062 + 0.022 * r, 0.02));
      });
      mesh.frustumCulled = false; all.push(this.shade(mesh, 2, true));
    }
    return all;
  }

  private bridges() {
    const pos: number[] = [], nor: number[] = [];
    for (const { o, p } of this.s.bridges) {
      const high = (x: number, z: number) => { let best = Infinity, y = 0; for (let i = 1; i < p.length; i++) { const [ax, az, ay] = p[i - 1], [bx, bz, by] = p[i], dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1))), d = Math.hypot(ax + dx * t - x, az + dz * t - z); if (d < best) { best = d; y = ay + (by - ay) * t; } } return y; };
      const ring = o.map(([x, z]) => new THREE.Vector2(x, z)); if (THREE.ShapeUtils.area(ring) < 0) { ring.reverse(); } const y = ring.map((q) => high(q.x, q.y));
      for (const t of THREE.ShapeUtils.triangulateShape(ring, [])) for (const i of [t[2], t[1], t[0]]) { pos.push(ring[i].x, y[i], ring[i].y); nor.push(0, 1, 0); }
      ring.forEach((a, i) => { const j = (i + 1) % ring.length, b = ring[j], l = Math.hypot(b.x - a.x, b.y - a.y) || 1, n = [(b.y - a.y) / l, 0, -(b.x - a.x) / l]; for (const [q, h] of [[a, y[i]], [a, y[i] - 0.8], [b, y[j] - 0.8], [a, y[i]], [b, y[j] - 0.8], [b, y[j]]] as const) { pos.push(q.x, h, q.y); nor.push(...n); } });
    }
    const m = new THREE.Mesh(shape(pos, nor), this.going(new THREE.MeshStandardMaterial({ color: '#8a8a88', roughness: 0.9, side: THREE.DoubleSide }), 0)); m.receiveShadow = true; return m;
  }
}

/** Light and dark between tufts of leaves, and less light further down. Far away it evens out to the same mean, or the wood would change its colour with distance. */
const leafy = (q: THREE.WebGLProgramParametersWithUniforms) => {
  q.vertexShader = q.vertexShader.replace('#include <common>', '#include <common>\nvarying vec4 vTuft;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvTuft = vec4((instanceMatrix * vec4(position, 1.0)).xyz, position.y);');
  q.fragmentShader = q.fragmentShader.replace('#include <common>', `#include <common>
    varying vec4 vTuft;
    float tuftAt(vec3 i) { return fract(sin(dot(mod(i, 289.0), vec3(12.99, 78.23, 37.72))) * 43758.55); }
    float tufts(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
      return mix(mix(mix(tuftAt(i), tuftAt(i + vec3(1, 0, 0)), f.x), mix(tuftAt(i + vec3(0, 1, 0)), tuftAt(i + vec3(1, 1, 0)), f.x), f.y), mix(mix(tuftAt(i + vec3(0, 0, 1)), tuftAt(i + vec3(1, 0, 1)), f.x), mix(tuftAt(i + vec3(0, 1, 1)), tuftAt(i + vec3(1, 1, 1)), f.x), f.y), f.z); }`)
    .replace('#include <color_fragment>', `#include <color_fragment>
      float broad = length(fwidth(vTuft.xyz)), tuft = mix(0.5, tufts(vTuft.xyz * vec3(0.9, 1.3, 0.9)), smoothstep(2.4, 0.5, broad)), leaf = mix(0.5, tufts(vTuft.xyz * 3.1), smoothstep(0.8, 0.15, broad));
      diffuseColor.rgb *= (0.30 + 1.40 * smoothstep(0.15, 0.85, tuft)) * (0.60 + 0.80 * leaf) * (0.80 + 0.28 * vTuft.w);`);
};
const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
function shape(pos: number[], nor: number[]) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); return g; }
