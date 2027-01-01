// Low-floor trams of three jointed parts that run along the tracks of `rails.ts`, stop where people wait and open their doors there, and brake for whatever is on the rails. Shape, windows, doors and colours are worked out here and in the shader.
// Near by one looks through the windows at what `tramInside.ts` has; from afar the inside is painted on the panes.
import { FLAG, named } from '../draw/kinds';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { World } from './data';
import { NOISE_GLSL } from './propKit';
import { type Pose, type Track, tracksOf, WIRE } from './rails';
import type { Signals } from './signals';
import type { Terrain } from './terrain';
import { DOOR, DOORS, doorsOpen, END, FLOOR, HALF, inside, LINTEL, MID, type Rider, ridersOf, ROOF, SILL } from './tramInside';

/** What an area says of a line: its number, the terminus where its trams turn (they pass within a few metres of `turn`), and where they go before and after it. */
export interface TramLine { line: string; turn: [number, number]; to: [string, string] }

/** Metres between two parts. */
const JOINT = 0.42;
export const TRAM = END * 2 + MID + JOINT * 2;
const TOP_SPEED = 10.5, SPACING = 850, DWELL = 15, HARD = 2.4, SOFT = 1.0;
/** Up to how many metres one looks into a tram, and over how many it fades into the painted one. */
const REACH = 62, FADE = 14;

/** A hull drawn through rounded sections from tail to nose: `cab` closes the front with a leaning windscreen. */
function hull(length: number, cab: boolean): THREE.BufferGeometry {
  const stations: [z: number, wide: number, sill: number, roof: number][] = [[-length / 2, 1, SILL, ROOF]];
  if (cab) { const n = 9; stations.push([length / 2 - 1.9, 1, SILL, ROOF]); for (let k = 1; k <= n; k++) { const f = k / n; stations.push([length / 2 - 1.9 + 1.9 * Math.sin((f * Math.PI) / 2), 1 - 0.30 * f ** 2.6, SILL + 0.05 * f ** 3, ROOF - 0.16 * f ** 3]); } } else stations.push([length / 2, 1, SILL, ROOF]);
  const ring = (w: number, lo: number, hi: number) => { const out: [number, number][] = [], r = 0.27, b = 0.09, x = HALF * w; for (const [cx, cy, a0, q] of [[x - b, lo + b, -90, b], [x - r, hi - r, 0, r], [-x + r, hi - r, 90, r], [-x + b, lo + b, 180, b]]) for (let k = 0; k <= 6; k++) { const a = ((a0 + k * 15) * Math.PI) / 180; out.push([cx + Math.cos(a) * q, cy + Math.sin(a) * q]); } return out; };
  const pos: number[] = [], idx: number[] = [], m = 28;
  // The nose leans back: what is higher up ends sooner.
  stations.forEach(([z, w, lo, hi], i) => { const lean = cab && i > 1 ? (i - 1) / (stations.length - 2) : 0; for (const [x, y] of ring(w, lo, hi)) pos.push(x, y, z - lean * 0.62 * Math.max(0, (y - 1.0) / 2.3) ** 1.5); });
  for (let i = 1; i < stations.length; i++) for (let k = 0; k < m; k++) { const a = (i - 1) * m + k, b = (i - 1) * m + ((k + 1) % m); idx.push(a, b, b + m, a, b + m, a + m); }
  // The front is a net of its own, a little rounded: a fan about one middle point, as at the flat ends, creased the leaning screen crosswise from corner to corner.
  if (cab) {
    const at = (stations.length - 1) * m, rows = m / 2, n = 10, id = (k: number, j: number) => (j === 0 ? at + k : j === n ? at + m - 1 - k : from + k * (n - 1) + j - 1), from = pos.length / 3;
    for (let k = 0; k < rows; k++) { const [x, y, z] = pos.slice((at + k) * 3, (at + k) * 3 + 3), out = 0.07 * Math.min(1, 1.6 * Math.sin((Math.PI * k) / (rows - 1))); for (let j = 1; j < n; j++) { const t = 1 - (2 * j) / n; pos.push(x * t, y, z + out * (1 - t * t)); } }
    for (let k = 1; k < rows; k++) for (let j = 1; j <= n; j++) { const a = id(k - 1, j - 1), b = id(k, j - 1), c = id(k, j), d = id(k - 1, j); idx.push(a, b, c, a, c, d); }
  }
  for (const [i, flip] of [[0, true], ...(cab ? [] : [[stations.length - 1, false] as const])] as [number, boolean][]) { const at = i * m, c = pos.length / 3; let y = 0, z = 0; for (let k = 0; k < m; k++) { y += pos[(at + k) * 3 + 1] / m; z += pos[(at + k) * 3 + 2] / m; } pos.push(0, y, z); for (let k = 0; k < m; k++) idx.push(...(flip ? [c, at + ((k + 1) % m), at + k] : [c, at + k, at + ((k + 1) % m)])); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g.toNonIndexed();
}
/** `aPart`: 0 the painted hull, 1 dark parts, 2 grey boxes on the roof, 3 steel; the rest is inside, see `tramInside.ts`. */
const part = (g: THREE.BufferGeometry, k: number, door: [only: number, slide: number] = [0, 0]) => { const q = g.index ? g.toNonIndexed() : g; for (const n of Object.keys(q.attributes)) if (n !== 'position' && n !== 'normal') q.deleteAttribute(n); q.setAttribute('aDoor', new THREE.Float32BufferAttribute(new Float32Array(q.attributes.position.count * 2).map((_, i) => door[i % 2]), 2)); q.setAttribute('aPart', new THREE.Float32BufferAttribute(new Float32Array(q.attributes.position.count).fill(k), 1)); return q; };
const box = (w: number, h: number, d: number, x: number, y: number, z: number, k: number) => part(new THREE.BoxGeometry(w, h, d).translate(x, y, z), k);
const tube = (a: number[], b: number[], r: number) => part(new THREE.TubeGeometry(new THREE.LineCurve3(new THREE.Vector3(...a), new THREE.Vector3(...b)), 1, r, 6), 3);
const within = (end: boolean, panes: boolean) => inside(end).filter((p) => (p[1] === 5) === panes).map(([g, k, only, slide]) => part(g, k, [only, slide]));
const wheels = (z: number) => [-1, 1].flatMap((s) => [-0.92, 0.92].map((o) => part(new THREE.CylinderGeometry(0.29, 0.29, 0.12, 20).rotateZ(Math.PI / 2).translate(s * 0.53, 0.3, z + o), 3)));

function endPart(): THREE.BufferGeometry {
  const parts = [part(hull(END, true), 0), box(1.9, 0.2, 5.6, 0, 0.26, -0.3, 1), ...wheels(-0.4), box(1.55, 0.26, 2.6, 0, ROOF + 0.12, -0.6, 2), box(1.5, 0.2, 1.5, 0, ROOF + 0.09, -3.4, 2)];
  // Mirrors are cameras on short arms.
  for (const s of [-1, 1]) parts.push(box(0.2, 0.07, 0.1, s * 1.24, 2.72, END / 2 - 1.15, 1));
  parts.push(part(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[-0.55, 0.98, 0.02], [-0.1, 1.5, -0.1], [0.32, 2.05, -0.3]].map(([x, y, z]) => new THREE.Vector3(x, y, END / 2 + z + 0.03))), 8, 0.012, 5), 1));
  return mergeGeometries([...parts, ...within(true, false)])!;
}
function midPart(): THREE.BufferGeometry {
  const up = WIRE - 0.04, parts = [part(hull(MID, false), 0), box(1.9, 0.2, 3.4, 0, 0.26, 0, 1), ...wheels(-2.0), ...wheels(2.0), box(1.6, 0.3, 2.2, 0, ROOF + 0.14, -2.1, 2)];
  // Bellows at both joints.
  for (const s of [-1, 1]) for (let k = 0; k < 4; k++) { const w = 2.2 - (k % 2) * 0.1, h = 2.86 - (k % 2) * 0.1, d = JOINT / 4 + 0.03, z = s * (MID / 2 + JOINT * ((k + 0.5) / 4)); for (const e of [-1, 1]) parts.push(box(0.16, h, d, e * (w / 2 - 0.08), 1.78, z, 1), box(w, 0.16, d, 0, 1.78 + e * (h / 2 - 0.08), z, 1)); }
  // What lies behind them keeps the joint shut in tight bends.
  for (const s of [-1, 1]) { const z = s * (MID / 2 + JOINT / 2), d = JOINT + 0.7; for (const e of [-1, 1]) parts.push(box(0.06, 2.7, d, e * 0.95, 1.76, z, 1)); parts.push(box(1.96, 0.06, d, 0, 3.08, z, 1), box(1.96, 0.08, d, 0, FLOOR - 0.03, z, 1)); }
  // The arm that reaches for the wire.
  parts.push(box(1.0, 0.1, 1.2, 0, ROOF + 0.1, 1.7, 1), tube([0, ROOF + 0.15, 2.2], [0, 4.35, 0.9], 0.035)); for (const s of [-1, 1]) parts.push(tube([s * 0.05, 4.35, 0.9], [s * 0.35, up - 0.03, 1.95], 0.02));
  parts.push(tube([-0.75, up, 1.95], [0.75, up, 1.95], 0.022), tube([-0.75, up, 1.95], [-0.95, up - 0.14, 1.95], 0.018), tube([0.75, up, 1.95], [0.95, up - 0.14, 1.95], 0.018));
  return mergeGeometries([...parts, ...within(false, false)])!;
}
/** The windows once more, as glass one looks through, and the panes of the doors. */
const panes = (end: boolean) => mergeGeometries([part(hull(end ? END : MID, end), 0), ...within(end, true)])!;

const LOOK = `
  varying vec3 vTram, vTramN; varying float vTramPart; varying vec4 vTramHow; uniform float uTramNight, uTramEnd; uniform vec3 uTramLow, uTramBand;
  #define vTramNo vTramHow.x
  #define vTramLead vTramHow.y
  float tramGlow, tramRough, tramMetal, tramCoat, tramGlass, tramPane, tramGone;
  float tramGrain() { return fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715)))); }
  vec3 tramLook(vec3 base) {
    vec3 p = vTram, n = vTramN; tramGlow = 0.0; tramRough = 0.4; tramMetal = 0.0; tramCoat = 1.0; tramGlass = tramPane = tramGone = 0.0; int kind = int(vTramPart + 0.5);
    float px = length(fwidth(p)) + 1e-4;
    if (kind == 1) { tramRough = 0.85; tramCoat = 0.0; return vec3(0.018); }
    if (kind == 2) { tramRough = 0.6; tramCoat = 0.0; return vec3(0.42, 0.43, 0.42) * (0.75 + 0.3 * cloud(p * 1.7)); }
    if (kind == 3) { tramRough = 0.45; tramMetal = 0.8; tramCoat = 0.0; return vec3(0.12, 0.115, 0.11); }
    if (kind == 4) { tramRough = 0.5; tramCoat = 0.0; return vec3(0.022); }
    if (kind == 5) { tramRough = 0.06; tramCoat = 0.0; tramGlass = tramPane = 1.0; return vec3(0.01); }
    // Inside. Less of the sky comes in than the light of the street would have it, most of it by the windows.
    if (kind > 5) {
      tramCoat = 0.0; tramRough = kind == 9 ? 0.3 : 0.75; float day = 0.34 + 0.22 * smoothstep(0.5, 1.1, abs(p.x));
      if (uTramEnd > 0.5 && p.z > 2.75) day *= 0.6;
      vec3 c = kind == 6 ? vec3(0.085, 0.09, 0.095) * (0.8 + 0.4 * grit(floor(p * 90.0))) : kind == 7 ? vec3(0.50, 0.50, 0.47) : kind == 8 ? mix(vec3(0.020, 0.085, 0.066), vec3(0.055, 0.15, 0.11), step(0.5, fract(p.y * 9.0 + 0.5 * step(0.5, fract(p.x * 9.0))))) : kind == 9 ? vec3(0.62, 0.42, 0.045) : kind == 10 ? vec3(0.75) : vec3(0.03);
      tramGlow = kind == 10 ? 0.35 + 2.4 * uTramNight : 0.0; tramGone = kind == 10 ? 0.0 : uTramNight * (0.34 + 0.16 * smoothstep(0.4, 2.0, p.y)); return c * day;
    }
    float len = uTramEnd > 0.5 ? ${END.toFixed(2)} : ${MID.toFixed(2)}, nose = uTramEnd > 0.5 ? smoothstep(len * 0.5 - 1.75, len * 0.5 - 1.55, p.z) : 0.0, front = uTramEnd > 0.5 ? smoothstep(0.55, 0.75, n.z) : 0.0;
    float y = p.y, grime = cloud(p * vec3(1.6, 0.9, 1.6)) * smoothstep(1.2, 0.2, y);
    vec3 c = mix(uTramBand, uTramLow, smoothstep(px, -px, y - 1.02));
    c = mix(c, vec3(0.50, 0.51, 0.50), smoothstep(-px, px, y - 3.12)); // the roof
    #define LINE(d, w) (1.0 - smoothstep((w) - px, (w) + px, abs(d)))
    #define WITHIN(v, a, b) (smoothstep((a) - px, (a) + px, v) * (1.0 - smoothstep((b) - px, (b) + px, v)))
    // Windows run on as one dark band; doors are glass from floor to top.
    float side = 1.0 - front, band = WITHIN(y, 1.14, 2.62) * side * smoothstep(-len * 0.5 + 0.12, -len * 0.5 + 0.16, p.z);
    float at = p.x * (uTramEnd > 0.5 ? 0.5 - vTramLead : -1.0) < 0.0 ? 1e3 : uTramEnd < 0.5 ? p.z - (${DOORS.mid[0].toFixed(2)}) : abs(p.z - (${DOORS.end[0].toFixed(2)})) < abs(p.z - (${DOORS.end[1].toFixed(2)})) ? p.z - (${DOORS.end[0].toFixed(2)}) : p.z - (${DOORS.end[1].toFixed(2)});
    float door = WITHIN(at, -${DOOR.toFixed(2)}, ${DOOR.toFixed(2)}) * WITHIN(y, ${FLOOR.toFixed(2)}, ${LINTEL.toFixed(2)}) * side, wide = abs(at) - 0.62 * vTramHow.z, frame = door * max(max(LINE(vTramHow.z < 0.02 ? at : wide, 0.028), LINE(abs(at) - 0.63, 0.035)), max(LINE(y - 0.42, 0.06), LINE(y - 2.58, 0.05)));
    float post = band * (1.0 - door) * LINE(fract((p.z + 0.35) / 1.55) * 1.55 - 0.775, 0.04);
    float corner = uTramEnd > 0.5 ? WITHIN(n.z, 0.46, 0.74) * WITHIN(y, 1.12, 2.62) : 0.0, screen = front * WITHIN(y, 1.12, 2.60), sign_ = front * WITHIN(y, 2.62, 2.92) * WITHIN(abs(p.x), -1.0, 0.78);
    float glass = max(max(band * (1.0 - post), door * (1.0 - frame)), screen) * (1.0 - corner);
    // What can be seen inside: seats and a lit ceiling, shifted with the way one looks through the pane.
    vec3 inside = vec3(0.020, 0.024, 0.026); float row = (p.z + len * 0.5 - 0.62) / 0.86, one = fract(row + 0.5) - 0.5, who = grit(vec3(floor(row + 0.5) * 7.0, p.x > 0.0 ? 11.0 : 23.0, vTramNo * 100.0));
    float seat = (1.0 - step(0.24, abs(one + 0.27) + 0.17)) * smoothstep(1.50, 1.44, y) * (1.0 - door), head = who < 0.45 ? (1.0 - door) * max(1.0 - smoothstep(0.9, 1.1, length(vec2(one * 0.86 + 0.07, y - 1.63) / vec2(0.095, 0.125))), (1.0 - smoothstep(0.15, 0.17, abs(one * 0.86 + 0.09))) * smoothstep(1.52, 1.46, y)) : 0.0, lit = smoothstep(2.2, 2.55, y);
    inside += seat * vec3(0.012, 0.030, 0.026); inside = mix(inside, vec3(0.05, 0.04, 0.035) * (0.3 + who * 2.0), head); c = mix(c, vec3(0.03), max(max(max(band, door), screen), corner)); c = mix(c, inside, glass); c = mix(c, vec3(0.012), sign_);
    tramGlow = glass * uTramNight * (0.10 + 0.42 * lit + 0.10 * smoothstep(1.3, 2.4, y) - 0.07 * seat) * (1.0 - 0.75 * head) * (0.75 + 0.5 * cloud(vec3(p.z * 1.3 + vTramNo * 9.0, y * 1.1, 2.0))) * (screen > 0.5 ? 0.12 : 1.0);
    // One pane, not a pane under varnish: mirrored twice, light from the street washed the dark windows out.
    tramRough = mix(0.34, 0.06, max(glass, sign_)); tramPane = glass; tramGone = door; tramGlass = max(glass, sign_); tramCoat = 1.0 - tramGlass; c *= 1.0 - 0.35 * grime * (1.0 - glass);
    // Lamps low at the corners of the nose.
    float lamp = front * WITHIN(abs(p.x), 0.42, 0.74) * WITHIN(y, 0.74, 0.86); c = mix(c, vec3(0.75), lamp); tramGlow = mix(tramGlow, 1.6 + 5.0 * uTramNight, lamp * step(0.5, vTramLead));
    if (lamp * step(vTramLead, 0.5) > 0.5) { c = vec3(0.35, 0.01, 0.01); tramGlow = 0.8 + uTramNight; }
    // Panels, and the edge of the skirt.
    c *= 1.0 - 0.5 * (1.0 - glass) * max(LINE(y - 1.02, 0.006), LINE(fract(p.z / 1.55 + 0.1) * 1.55 - 0.775, 0.004) * step(y, 1.0) * side);
    return c * mix(1.0, 0.9, nose * 0.3);
  }`;
/** The solid tram, or with `pane` only its glass: seen from near, the one leaves out what the other draws. */
function tramMaterial(end: boolean, night: { value: number }, pane = false) {
  const m = new THREE.MeshPhysicalMaterial(pane ? { roughness: 0.05, transparent: true, opacity: 0.5, ior: 2.0, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor } : { clearcoat: 1, clearcoatRoughness: 0.08, roughness: 0.4, side: THREE.DoubleSide, shadowSide: THREE.BackSide });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uTramNight: night, uTramEnd: { value: end ? 1 : 0 }, uTramLow: { value: new THREE.Color('#0a6b45') }, uTramBand: { value: new THREE.Color('#e9d98f') } });
    // aTram: a number, 1 for the part that leads, how far the doors are open, and how much one looks inside. aDoor: only where the doors are on this side, and which way it slides.
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aPart; attribute vec2 aDoor; attribute vec4 aTram; varying vec3 vTram, vTramN; varying float vTramPart; varying vec4 vTramHow;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvTram = position; vTramN = normal; vTramPart = aPart; vTramHow = aTram;
      if (aPart > 3.5 && (aTram.w <= 0.0 || aDoor.x * ${end ? '(1.0 - 2.0 * aTram.y)' : '-1.0'} < -0.5)) transformed = vec3(0.0, 1.0, 0.0);
      else if (abs(aDoor.y) > 0.5) { transformed.x += aDoor.x * 0.075 * smoothstep(0.0, 0.18, aTram.z); transformed.z += aDoor.y * ${(DOOR - 0.03).toFixed(2)} * smoothstep(0.10, 1.0, aTram.z); }`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${NOISE_GLSL}\n${LOOK}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      diffuseColor.rgb = tramLook(diffuseColor.rgb); int tramKind = int(vTramPart + 0.5); vec3 tramWarm = vec3(0.0); bool tramNear = tramGrain() < vTramHow.w;
      if (tramKind > 3 && !tramNear) discard;
      ${pane ? 'if (tramKind == 0 && (!tramNear || tramPane < 0.5 || tramGone > 0.5)) discard; diffuseColor.rgb = vec3(0.006, 0.008, 0.008); tramGlow = 0.0;'
        : `if (tramKind == 0) { if (tramNear && (tramPane > 0.5 || tramGone > 0.5 || ${end ? '' : 'abs(vTram.z) > 3.59 || '}vTram.z < ${(-(end ? END : MID) / 2 + 0.01).toFixed(3)} && abs(vTram.x) < 0.80 && vTram.y > ${FLOOR.toFixed(2)} && vTram.y < 2.45)) discard;
        // The back of the hull is the wall inside.
        if (!gl_FrontFacing) { if (!tramNear) discard; diffuseColor.rgb = ${end ? 'vTram.z > 2.72 ? vec3(0.055) : ' : ''}vec3(0.27, 0.27, 0.25); tramGlow = 0.0; tramRough = 0.7; tramCoat = 0.0; tramWarm = diffuseColor.rgb * uTramNight * 0.9; } }
      else if (tramKind > 5) tramWarm = diffuseColor.rgb * tramGone * 1.5;`}`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = tramRough;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = tramMetal;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += tramWarm * vec3(1.0, 0.88, 0.70) + tramGlow * (vTramLead < 0.5 && diffuseColor.r > 0.3 && diffuseColor.g < 0.05 ? vec3(1.0, 0.03, 0.01) : vec3(1.0, 0.86, 0.64));')
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>\n${pane ? '' : 'material.clearcoat *= tramCoat; material.specularF90 *= 1.0 - 0.55 * tramGlass;'}`);
    if (pane) s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', '#include <opaque_fragment>\n{ float edge = 1.0 - abs(dot(normal, normalize(vViewPosition))); edge *= edge; gl_FragColor.a = mix(gl_FragColor.a, 1.0, edge * edge * 0.8); }');
  };
  m.customProgramCacheKey = () => `tram${end}${pane}`; return named(m, 'tram', { flags: (end ? FLAG.tram.end : 0) | (pane ? FLAG.tram.pane : 0), live: { uTramNight: night } });
}

/** The board over the windscreen: number and where it is bound for, in amber dots. */
function board(text: string): THREE.Mesh | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas'); c.width = 384; c.height = 64; const g = c.getContext('2d')!; g.fillStyle = '#050505'; g.fillRect(0, 0, 384, 64); g.fillStyle = '#ffb43a'; g.font = '600 46px "Helvetica Neue", Arial, sans-serif'; g.textBaseline = 'middle'; g.fillText(text, 12, 35, 360);
  g.fillStyle = '#050505'; for (let x = 0; x < 384; x += 4) g.fillRect(x, 0, 1, 64); for (let y = 0; y < 64; y += 4) g.fillRect(0, y, 384, 1);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; const m = new THREE.Mesh(new THREE.PlaneGeometry(1.46, 0.243), named(new THREE.MeshStandardMaterial({ map: t, emissiveMap: t, emissive: '#ffffff', emissiveIntensity: 0.9, roughness: 0.2 }), 'sign', { flags: FLAG.sign.on })); return m;
}

/** Something long on rails, for those who share the street with it: where each part of it is and will be. */
export interface Heavy { x: number; z: number; heading: number; v: number; half: [number, number]; /** The first part of a tram, which sweeps the way for the rest. */ lead: boolean; /** How often its bell has rung. */ rings: number; /** Metres to leave beside it: more in bends, where its long parts cut the corner and its nose swings out. */ room: number; ahead: (seconds: number) => Pose }
/** Draws the people inside; `src/game/passengers.ts` has them. */
export interface People { group: THREE.Object3D; night: number; begin(dt: number): void; put(r: Rider, part: THREE.Matrix4, distance: number): void; end(): void }
interface Tram { track: Track; s: number; v: number; wait: number; next: number; /** Seconds until the bell may ring again. */ quiet: number; /** Seconds it has stood because someone or another tram is in front. */ held: number; turn: number; no: number; /** How far the doors are open, 0 to 1. */ doors: number; riders: Rider[]; boards: (THREE.Mesh | null)[]; parts: Heavy[] }

export class Trams {
  readonly group = new THREE.Group(); readonly list: Tram[] = [];
  /** 0 where one never looks inside. */
  reach = REACH;
  private ends: THREE.InstancedMesh; private mids: THREE.InstancedMesh; private glass: [THREE.InstancedMesh, THREE.InstancedMesh]; private how: [THREE.InstancedBufferAttribute, THREE.InstancedBufferAttribute]; private people: People | null = null; private eye = { x: 1e6, z: 1e6 }; private glow = { value: 0 };
  constructor(world: World, terrain: Terrain, lines: TramLine[] = []) {
    tracksOf(world, terrain).forEach((track, k) => {
      if (track.length < 400 || !track.dry(0, track.length)) return; const n = Math.max(1, Math.round(track.length / SPACING)); let turn = 0, line: TramLine | null = null;
      for (const l of lines) { let near = 12; for (let s = 0; s < track.length; s += 2) { const p = track.pose(s), d = Math.hypot(p.x - l.turn[0], p.z - l.turn[1]); if (d < near) { near = d; turn = s; line = l; } } }
      for (let i = 0; i < n; i++) {
        const s = ((i + 0.35 + 0.3 * k) / n) * track.length % track.length, boards = [0, 1, 2, 3].map((j) => (line ? board(`${line.line} ${line.to[j >> 1]}`) : null)); for (const b of boards) if (b) this.group.add(b);
        const t: Tram = { track, s, v: 6, wait: 0, next: 0, quiet: 0, held: 0, turn, no: this.list.length, doors: 0, riders: ridersOf(this.list.length + 1), boards, parts: [] }; t.next = this.after(t); this.list.push(t);
        t.parts = [END / 2, END + JOINT + MID / 2, END * 1.5 + JOINT * 2 + MID].map((back, j) => ({ x: 0, z: 0, heading: 0, v: 0, half: [(j === 1 ? MID : END) / 2, HALF], lead: !j, rings: 0, room: 0.1, ahead: (sec) => track.pose(t.s - back + (t.wait > 1 || t.held > 1 ? 0 : Math.min(TOP_SPEED * sec, t.v * sec + 0.4 * sec * sec))) }));
      }
    });
    const n = this.list.length, no = (count: number, f: (i: number) => number[]) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(Array.from({ length: count }, (_, i) => f(i)).flat()), 4); a.setUsage(THREE.DynamicDrawUsage); return a; };
    this.how = [no(Math.max(1, n * 2), (i) => [(i >> 1) * 0.37, i % 2 ? 0 : 1, 0, 0]), no(Math.max(1, n), (i) => [i * 0.37, 1, 0, 0])];
    const made = [endPart(), midPart(), panes(true), panes(false)].map((g, i) => { g.setAttribute('aTram', this.how[i % 2]); return new THREE.InstancedMesh(g, tramMaterial(i % 2 === 0, this.glow, i > 1), Math.max(1, n * (i % 2 ? 1 : 2))); });
    [this.ends, this.mids] = made; this.glass = [made[2], made[3]]; for (const i of [0, 1]) this.glass[i].instanceMatrix = made[i].instanceMatrix;
    made.forEach((m, i) => { m.count = n * (i % 2 ? 1 : 2); m.castShadow = i < 2; m.receiveShadow = true; m.frustumCulled = false; this.group.add(m); });
    this.place();
  }
  set night(v: number) { this.glow.value = v; if (this.people) this.people.night = v; }
  /** How many can be in them at once, by pose. */
  most() { const n = { sit: 0, stand: 0, drive: 0 }; for (const t of this.list) for (const r of t.riders) n[r.pose]++; return { sit: n.sit * 2 + 20, stand: n.stand * 2 + 20, drive: this.list.length }; }
  board(people: People) { this.people = people; people.night = this.glow.value; this.group.add(people.group); }
  /** The stop a tram comes to next, as the number of it. Its middle stands at the sign. */
  private after(t: Tram) { const k = t.track.stops.findIndex(([s]) => s + TRAM * 0.45 > t.s + 1); return k < 0 ? t.track.stops.length : k; }

  /** Traffic lights, if this map has any. */
  signals?: Pick<Signals, 'hold'>;
  /** `others` are those who may be on the rails: a tram cannot swerve, so it brakes. */
  update(dt: number, others: { x: number; z: number; r: number; /** Which way they look and half their length and width, if they have any. */ heading?: number; half?: readonly [number, number] }[], eye?: { x: number; z: number }) {
    if (eye) this.eye = { x: eye.x, z: eye.z };
    if (dt > 0) for (const t of this.list) { t.quiet -= dt;
      const p: Pose = { x: 0, y: 0, z: 0, dx: 0, dz: 0 }; let top = TOP_SPEED; const stop = (room: number, brake = SOFT) => { top = Math.min(top, Math.sqrt(2 * brake * Math.max(0, room))); };
      // As fast as each bend in sight allows, for the whole length of the tram.
      let bent = 0; for (let d = -TRAM; d < 45; d += 5) { const a = t.track.pose(t.s + d), ax = a.dx, az = a.dz; t.track.pose(t.s + d + 5, p); const k = Math.abs(Math.atan2(ax * p.dz - az * p.dx, ax * p.dx + az * p.dz)) / 5; if (d < 25) bent = Math.max(bent, k); if (k > 0.004) top = Math.min(top, Math.sqrt(0.75 / k + 2 * SOFT * Math.max(0, d))); }
      const room = 0.1 + Math.min(0.7, bent * 12); // the middle of a tram cuts the corner
      t.parts[0].room = room;
      if (t.wait > 0) { t.wait -= dt; top = 0; t.doors = doorsOpen(t.wait, DWELL); if (t.wait <= 0) t.next++; }
      else if (t.next < t.track.stops.length) { const left = Math.min(t.track.length - 1, t.track.stops[t.next][0] + TRAM * 0.45) - t.s; if (left < 0.4) { t.wait = DWELL; top = 0; } else stop(left - 0.2); }
      const red = t.wait > 0 ? Infinity : this.signals?.hold('tram', (d) => t.track.pose(Math.min(t.track.length, t.s + d), { x: 0, y: 0, z: 0, dx: 0, dz: 0 }), 90, t.v) ?? Infinity; if (red < 90) stop(red - 0.4);
      for (const o of this.list) if (o !== t && o.track === t.track && o.s > t.s) stop(o.s - TRAM - t.s - 12);
      const near = others.filter((o) => Math.abs(o.x - p.x) < 90 && Math.abs(o.z - p.z) < 90);
      if (near.length) for (let d = 0; d < 42; d += 1) { t.track.pose(t.s + d, p); if (near.some((o) => { if (o.half) { const c = Math.cos(o.heading!) * p.dz + Math.sin(o.heading!) * p.dx, u = Math.abs(c), w = Math.sqrt(Math.max(0, 1 - u * u)); return Math.abs((o.x - p.x) * p.dx + (o.z - p.z) * p.dz) < 0.6 + o.half[0] * u + o.half[1] * w && Math.abs((o.x - p.x) * p.dz - (o.z - p.z) * p.dx) < HALF + room + o.half[0] * w + o.half[1] * u; } const on = (o.x - p.x) * p.dx + (o.z - p.z) * p.dz; return Math.abs(on) < 0.6 + o.r && Math.abs((o.x - p.x) * p.dz - (o.z - p.z) * p.dx) < HALF + 0.35 + Math.min(o.r, 1); })) { stop(d - 3.5, HARD * 0.8); if (t.v > 2.5 && top < t.v && t.quiet <= 0) { t.quiet = 9; t.parts[0].rings++; } break; } }
      t.held = t.wait <= 0 && t.v < 0.2 && top < 0.2 ? t.held + dt : 0;
      t.v += Math.max(-HARD * dt, Math.min(0.9 * dt, top - t.v)); t.v = Math.max(0, t.v); t.s += t.v * dt;
      // Off the map at one end, on again at the other, unless someone else stands there.
      if (t.s - TRAM > t.track.length && !this.list.some((o) => o !== t && o.track === t.track && o.s < TRAM * 2.5)) { t.s = 0.5; t.next = this.after(t); t.v = 7; t.riders = ridersOf((t.no + 1) * 1.7 + t.riders[0].who); }
    }
    this.place(dt);
  }

  private place(dt = 0) {
    const { people, eye } = this; people?.begin(dt);
    const m = new THREE.Matrix4(), e = new THREE.Euler(0, 0, 0, 'YXZ'), q = new THREE.Quaternion(), at = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), a: Pose = { x: 0, y: 0, z: 0, dx: 0, dz: 0 }, b: Pose = { ...a };
    this.list.forEach((t, i) => {
      let back = 0; const far = Math.min(...t.parts.map((h) => Math.hypot(h.x - eye.x, h.z - eye.z))), near = this.reach ? Math.max(0, Math.min(1, (this.reach - far) / FADE)) : 0;
      for (const [j, len] of [END, MID, END].entries()) {
        // Each part rests on two points of the track, a little in from its ends.
        const lo = t.s - back - len, hi = t.s - back, out = lo < 0 || hi > t.track.length; t.track.pose(lo + 1.2, a); t.track.pose(hi - 1.2, b); back += len + JOINT;
        const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, flat = Math.hypot(dx, dz) || 1, turned = j === 2, heading = Math.atan2(dx, dz), h = t.parts[j];
        at.set((a.x + b.x) / 2, (a.y + b.y) / 2 + 0.013, (a.z + b.z) / 2); h.x = at.x; h.z = at.z; h.heading = heading; h.v = t.v; if (out) { h.x = h.z = 1e6; }
        q.setFromEuler(e.set((turned ? 1 : -1) * Math.atan(dy / flat), heading + (turned ? Math.PI : 0), 0)); m.compose(at, q, out ? one.set(1e-4, 1e-4, 1e-4) : one.set(1, 1, 1));
        const how = this.how[j === 1 ? 1 : 0], k = j === 1 ? i : i * 2 + (j ? 1 : 0); how.setZ(k, t.doors); how.setW(k, near);
        if (people && near > 0 && !out) for (const r of t.riders) if (r.part === j) people.put(r, m, Math.hypot(at.x - eye.x, at.z - eye.z));
        if (j === 1) this.mids.setMatrixAt(i, m); else this.ends.setMatrixAt(i * 2 + (j ? 1 : 0), m);
        if (j !== 1) for (const late of [0, 1]) { const sign = t.boards[late * 2 + (j ? 1 : 0)]; if (sign) { sign.visible = !out && (t.s > t.turn) === !!late; sign.position.set(0, 2.78, END / 2 - 0.36).applyMatrix4(m); sign.quaternion.copy(q).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -0.36)); } }
      }
    });
    people?.end(); const some = this.how[0].array.some((v, i) => i % 4 === 3 && v > 0); for (const g of this.glass) g.visible = some;
    this.ends.instanceMatrix.needsUpdate = this.mids.instanceMatrix.needsUpdate = this.how[0].needsUpdate = this.how[1].needsUpdate = true;
  }
}
