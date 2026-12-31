// What lies where around the camera, seen from above: at every point its own
// surface, the nearest other surface and how far off that is. The ground
// shader mixes neighbours with it and the grass finds its place by it.
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { SURFACES } from './surfaces';

/** Metres and pixels across: a sharp map close by and a coarse one around it. `step`: metres moved before it is drawn again. */
export const MAPS = [{ span: 128, pixels: 2048, step: 10, jumps: [64, 32, 16, 8, 4, 2, 1, 1] }, { span: 640, pixels: 2048, step: 60, jumps: [16, 8, 4, 2, 1, 1] }] as const;
export const FAR = 2; // metres; borders further away do not matter
/** The same distance once more, coarser but further: where in its lane a point of the road lies. */
export const BROAD = 8;

/** How far each surface reaches into its neighbours, in metres. 0 keeps a sharp edge. Same order as SURFACES. */
export const SOFT = [0.5, 0.17, 0.17, 0.10, 0.06, 0.5, 0.34, 0.9, 1.0, 0.75, 0.6, 0.4, 0, 0.2, 0.9, 0, 0, 0.12, 0, 0, 0];

/** Needs `uNoise`. */
export const EDGE_GLSL = `
  uniform highp sampler2DArray uGroundMap; uniform vec2 uNearAt, uFarAt;
  const float SOFT[${SOFT.length}] = float[${SOFT.length}](${SOFT.map((v) => v.toFixed(3)).join(', ')});
  vec4 mapped(int layer, vec2 p, float pixels) {
    vec2 at = p * pixels - 0.5, f = fract(at); ivec2 i = ivec2(floor(at));
    float a = texelFetch(uGroundMap, ivec3(i, layer), 0).b, b = texelFetch(uGroundMap, ivec3(i + ivec2(1, 0), layer), 0).b, c = texelFetch(uGroundMap, ivec3(i + ivec2(0, 1), layer), 0).b, d = texelFetch(uGroundMap, ivec3(i + ivec2(1, 1), layer), 0).b;
    vec4 m = texelFetch(uGroundMap, ivec3(ivec2(floor(p * pixels)), layer), 0);
    return vec4(floor(m.r * 255.0 + 0.5) - 1.0, floor(m.g * 255.0 + 0.5) - 1.0, mix(mix(a, b, f.x), mix(c, d, f.x), f.y) * ${FAR.toFixed(1)}, 1.0);
  }
  /** Metres to the nearest other surface, up to ${BROAD}. */
  float broad(vec2 p) {
    vec2 q = p - uNearAt; int layer = 0; float span = ${MAPS[0].span.toFixed(1)}; if (max(abs(q.x), abs(q.y)) >= ${(MAPS[0].span / 2 - 2).toFixed(1)}) { q = p - uFarAt; layer = 1; span = ${MAPS[1].span.toFixed(1)}; if (max(abs(q.x), abs(q.y)) >= ${(MAPS[1].span / 2 - 4).toFixed(1)}) return ${BROAD.toFixed(1)}; }
    return texelFetch(uGroundMap, ivec3(ivec2(floor((vec2(q.x, -q.y) / span + 0.5) * ${MAPS[0].pixels.toFixed(1)})), layer), 0).a * ${BROAD.toFixed(1)};
  }
  /** Is this the edge of a path or road that nothing holds in: grass on one side, asphalt or gravel on the other? */
  bool frayed(int a, int b) { int lo = min(a, b), hi = max(a, b); return (hi == 6 || hi == 7 || hi == 8 || hi == 14) && (lo == 1 || lo == 2 || lo == 5) || lo == 0 && (hi == 1 || hi == 2 || hi == 5 || hi == 13) || hi == 13 && (lo == 6 || lo == 7 || lo == 8); }
  /** Surface at a point, the nearest other one, metres to it; w is 0 outside the maps. */
  vec4 around(vec2 p) {
    vec2 q = p - uNearAt; if (max(abs(q.x), abs(q.y)) < ${(MAPS[0].span / 2 - 2).toFixed(1)}) return mapped(0, vec2(q.x, -q.y) / ${MAPS[0].span.toFixed(1)} + 0.5, ${MAPS[0].pixels.toFixed(1)});
    q = p - uFarAt; if (max(abs(q.x), abs(q.y)) < ${(MAPS[1].span / 2 - 4).toFixed(1)}) return mapped(1, vec2(q.x, -q.y) / ${MAPS[1].span.toFixed(1)} + 0.5, ${MAPS[1].pixels.toFixed(1)});
    return vec4(-1.0, -1.0, ${FAR.toFixed(1)}, 0.0);
  }
  /** Below 0 the neighbour covers this point, above 0 its own surface does. Ragged, and the same seen from both sides. */
  float border(vec4 m, vec2 p, float relief) {
    int a = int(m.x), b = int(m.y); if (m.w < 0.5 || a < 0 || b < 0 || a > ${SOFT.length - 1} || b > ${SOFT.length - 1} || SOFT[a] * SOFT[b] == 0.0) return 9.0;
    float w = a == 17 || b == 17 ? 0.07 : 0.5 * (SOFT[a] + SOFT[b]), t = m.z / w; if (t > 1.6) return 9.0;
    vec4 n = texture2D(uNoise, p * 0.021 / w), k = texture2D(uNoise, p.yx * 0.075 / w + 0.31);
    float g = (n.g - 0.5) * 1.7 + (n.b - 0.5) * 0.9 + (k.g - 0.5) * 0.8;
    // Feet, rain and the mower wear the edge of a path in long, shallow curves, and grass and grit mingle across a hand's breadth. Notches of its own width look like a saw.
    if (frayed(a, b)) { vec4 l = texture2D(uNoise, p * 0.018 + 0.13), f = texture2D(uNoise, p * 0.17); g = ((l.r - 0.5) * 1.3 + (l.g - 0.5) * 0.35) * 0.22 / w + ((f.g - 0.5) * 0.5 + (f.b - 0.5) * 0.7) * 0.10 / w; relief *= 1.4; }
    // Setts and slabs are cut and laid to a line against other hard ground.
    bool laid = a == 3 || a == 4 || b == 3 || b == 4, hard = max(a, b) < 5 && min(a, b) > 0 || max(a, b) == 13 && min(a, b) < 5 && min(a, b) > 0; if (laid && hard) { g *= 0.12; relief *= 0.10; }
    return t + (a < b ? g : -g) + relief;
  }`;

const VERTEX = 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }';
/** Border points: own class and that across. Then every point learns of the nearest border of its own surface. */
const SEED = `uniform sampler2D uMap; float k(ivec2 p) { return texelFetch(uMap, p, 0).r; }
  void main() {
    ivec2 p = ivec2(gl_FragCoord.xy); float a = k(p), b = a;
    for (int i = 0; i < 4; i++) { float o = k(p + ivec2(i == 0 ? 1 : i == 1 ? -1 : 0, i == 2 ? 1 : i == 3 ? -1 : 0)); if (o != a && o > 0.0) b = o; }
    gl_FragColor = a > 0.0 && b != a ? vec4(128.0 / 255.0, 128.0 / 255.0, a, b) : vec4(0.0, 0.0, 0.0, 0.0);
  }`;
const JUMP = `uniform sampler2D uMap, uSeeds; uniform int uStep;
  void main() {
    ivec2 p = ivec2(gl_FragCoord.xy); float own = texelFetch(uMap, p, 0).r, best = 1e9; vec4 keep = vec4(0.0);
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      ivec2 o = ivec2(x, y) * uStep; vec4 s = texelFetch(uSeeds, p + o, 0); if (s.b == 0.0 || (s.b != own && s.a != own)) continue;
      vec2 d = floor(s.rg * 255.0 + 0.5) - 128.0 + vec2(o); float l = dot(d, d);
      if (l < best && max(abs(d.x), abs(d.y)) < 120.0) { best = l; keep = vec4((d + 128.0) / 255.0, s.ba); }
    }
    gl_FragColor = keep;
  }`;
const DONE = `uniform sampler2D uMap, uSeeds; uniform float uSize;
  void main() {
    ivec2 p = ivec2(gl_FragCoord.xy); float own = texelFetch(uMap, p, 0).r; vec4 s = texelFetch(uSeeds, p, 0);
    if (s.b == 0.0) { gl_FragColor = vec4(own, 0.0, 1.0, 1.0); return; }
    vec2 d = floor(s.rg * 255.0 + 0.5) - 128.0; float away = length(d) + (s.b == own ? 0.5 : -0.5);
    gl_FragColor = vec4(own, s.b == own ? s.a : s.b, clamp(away * uSize / ${FAR.toFixed(1)}, 0.0, 1.0), clamp(away * uSize / ${BROAD.toFixed(1)}, 0.0, 1.0));
  }`;

const flat = { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false };

/** Something that lies on the ground or close above it, as triangles (x, z), and its surface; without one it counts as slabs. */
export interface Cover { k?: number; p: number[] }

/** Covers as one shape. */
export function coverMesh(covers: readonly Cover[]): THREE.Mesh {
  const g = new THREE.BufferGeometry(), n = covers.reduce((s, c) => s + c.p.length / 2, 0), at = new Float32Array(n * 3), kind = new Float32Array(n), bare = SURFACES.indexOf('paver'); let v = 0;
  for (const c of covers) for (let i = 0; i < c.p.length; i += 2, v++) { at.set([c.p[i], 250, c.p[i + 1]], v * 3); kind[v] = c.k ?? bare; }
  g.setAttribute('position', new THREE.BufferAttribute(at, 3)); g.setAttribute('aClass', new THREE.BufferAttribute(kind, 1));
  const m = new THREE.Mesh(g); m.frustumCulled = false; return m;
}

export class GroundMap {
  readonly uniforms = { uGroundMap: { value: null as THREE.Texture | null }, uNearAt: { value: new THREE.Vector2(1e6, 1e6) }, uFarAt: { value: new THREE.Vector2(1e6, 1e6) }, /** Where the middle of these metres lies in the world; 0 but for single sheets in tools. */ uMiddle: { value: new THREE.Vector2() } };
  private scene = new THREE.Scene();
  private camera = new THREE.OrthographicCamera();
  private classes = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    // Paint lies on the road, so it does not count as a surface of its own.
    vertexShader: 'attribute float aClass; flat varying float vK; void main() { vK = aClass == 16.0 ? 1.0 : aClass; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'flat varying float vK; void main() { gl_FragColor = vec4((vK + 1.0) / 255.0, 0.0, 0.0, 1.0); }',
  });
  private u = { uMap: { value: null as THREE.Texture | null }, uSeeds: { value: null as THREE.Texture | null }, uStep: { value: 1 }, uSize: { value: 1 } };
  private quads = [SEED, JUMP, DONE].map((fragmentShader) => new FullScreenQuad(new THREE.ShaderMaterial({ vertexShader: VERTEX, fragmentShader, uniforms: this.u, depthTest: false, depthWrite: false })));
  private raw = new THREE.WebGLRenderTarget(MAPS[0].pixels, MAPS[0].pixels, { ...flat, format: THREE.RedFormat, depthBuffer: true });
  private seeds = [0, 1].map(() => new THREE.WebGLRenderTarget(MAPS[0].pixels, MAPS[0].pixels, flat));
  /** Both maps in one texture: a shader may read only 16. */
  private out = new THREE.WebGLArrayRenderTarget(MAPS[0].pixels, MAPS[0].pixels, MAPS.length, flat);
  private at = [this.uniforms.uNearAt.value, this.uniforms.uFarAt.value];

  /** Nothing grows under `covers`. */
  constructor(private ground: THREE.Group, covers: Cover[] = [], middle: readonly [number, number] = [0, 0]) {
    this.uniforms.uMiddle.value.set(...middle);
    if (covers.length) this.scene.add(coverMesh(covers));
    this.camera.up.set(0, 0, -1);
    this.uniforms.uGroundMap.value = this.out.texture;
  }

  private stale = MAPS.map(() => false); private drawn = MAPS.map(() => 0);
  /** The ground within a square has got another shape: rough borders would stay in the map until the viewer has gone some way. */
  changed(x: number, z: number, side: number) { MAPS.forEach((m, k) => { const h = m.span / 2, { x: u, y: v } = this.at[k]; if (x < u + h && x + side > u - h && z < v + h && z + side > v - h) this.stale[k] = true; }); }

  update(eye: THREE.Vector3, renderer: THREE.WebGLRenderer) {
    // One at a time, so that no frame has to wait for both.
    const i = MAPS.findIndex((m, k) => Math.hypot(eye.x - this.at[k].x, eye.z - this.at[k].y) >= m.step || (this.stale[k] && performance.now() - this.drawn[k] > k * 400)); // tiles come in crowds
    if (i < 0) return;
    const far = Math.hypot(eye.x - this.at[1].x, eye.z - this.at[1].y) > 200;
    this.draw(i, eye, renderer);
    if (i === 0 && far) this.draw(1, eye, renderer);
  }

  private draw(i: number, eye: THREE.Vector3, r: THREE.WebGLRenderer) {
    const m = MAPS[i], c = this.camera, h = m.span / 2, size = m.span / m.pixels;
    // Whole pixels only, or borders would shimmer from one drawing to the next.
    const x = Math.round(eye.x / size) * size, z = Math.round(eye.z / size) * size;
    this.at[i].set(x, z); this.stale[i] = false; this.drawn[i] = performance.now();
    c.left = c.bottom = -h; c.right = c.top = h; c.near = 1; c.far = 400;
    c.position.set(x, 300, z); c.lookAt(x, 0, z); c.updateProjectionMatrix();
    // Borrow the ground for a moment; it belongs to the main scene.
    const home = this.ground.parent;
    this.scene.add(this.ground);
    this.scene.overrideMaterial = this.classes;
    r.setRenderTarget(this.raw);
    r.render(this.scene, c);
    home?.add(this.ground);
    const run = (q: number, to: THREE.WebGLRenderTarget, layer = 0) => { r.setRenderTarget(to, layer); this.quads[q].render(r); };
    this.u.uMap.value = this.raw.texture; this.u.uSize.value = size;
    run(0, this.seeds[0]);
    for (const s of m.jumps) { this.u.uSeeds.value = this.seeds[0].texture; this.u.uStep.value = s; run(1, this.seeds[1]); this.seeds.reverse(); }
    this.u.uSeeds.value = this.seeds[0].texture;
    run(2, this.out, i);
    r.setRenderTarget(null);
  }
}
