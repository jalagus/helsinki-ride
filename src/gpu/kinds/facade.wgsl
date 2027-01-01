// Walls, roofs, windows and the rooms behind them: a port of `facadeMaterial` in src/world/buildings.ts. Change both together.
// `more` is `aWall`: metres along and up the wall, and the size of a bay and a storey. `own` is `aStyle`: sort of surface, texture + 16 × era + 64 × part, seed.
#include "lib/kind.wgsl"
/** The first numbers of the ground's: all that relief.wgsl asks for. */
struct Ground { near: vec2f, far: vec2f, tracks: vec2f, deep: f32, fine: f32 }
@group(2) @binding(0) var<uniform> how: Ground;
@group(2) @binding(1) var noise: texture_2d<f32>;
@group(2) @binding(2) var colours: texture_2d_array<f32>;
@group(2) @binding(3) var reliefs: texture_2d_array<f32>;
@group(2) @binding(4) var lumps: texture_2d_array<f32>;
#include "kinds/relief.wgsl"

/** The point at hand: `aWall`, `aStyle`, its place in the world, and what the place on the wall changes by to the next point across and down. */
var<private> wall_: vec4f; var<private> style_: vec3f; var<private> place: vec3f; var<private> px: vec2f; var<private> py: vec2f;
/** What the wall turns out to be; `gTint` is what glass mirrors, `gTilt` how far a pane leans out of its wall, `gAge` and `gFlake` how worn the paint is. */
var<private> gGlass: f32; var<private> gRough: f32; var<private> gLit = 1.0; var<private> gOpen = 1.0; var<private> gAge = 1.0; var<private> gFlake = 0.0;
var<private> gGlow: vec3f; var<private> gNormal: vec3f; var<private> gTint = vec3f(0.13, 0.14, 0.15); var<private> gTilt: vec2f; var<private> gColour: vec3f;
/** The noise at `p`, with the width of a point there. */
fn fleck(p: vec2f, across: vec2f, down: vec2f) -> vec4f { return textureSampleGrad(noise, smooth_, p, across, down); }

fn rnd(p: vec2f) -> f32 { return fract(sin(dot(p, vec2f(12.9898, 78.233))) * 43758.5453); }
// 1 inside the rectangle centred at c with half size h, edges softened by the pixel size.
fn rect(p: vec2f, c: vec2f, h: vec2f) -> f32 {
  let w = (abs(px) + abs(py)) * 0.6 + 0.0008; let e = rise2(h + w, h - w, abs(p - c));
  return e.x * e.y;
}
/** Water marks hanging from an edge: x along it, down metres below it. Each runs as far as it happens to. */
fn drips(x: f32, down: f32, seed: f32, reach: f32, wx: vec2f, wd: vec2f) -> f32 {
  let a = fleck(vec2f(x * 0.31, seed), vec2f(wx.x * 0.31, 0.0), vec2f(wx.y * 0.31, 0.0)); let b = fleck(vec2f(x * 1.9, seed + 0.37), vec2f(wx.x * 1.9, 0.0), vec2f(wx.y * 1.9, 0.0)); let len = reach * (0.10 + 1.5 * rise(0.32, 0.72, a.g * 0.55 + b.g * 0.45) * (0.4 + b.b));
  return rise(0.0, 0.04, down) * rise(len, len * 0.15, down) * (0.35 + 0.65 * rise(0.35, 0.65, fleck(vec2f(x * 4.1, down * 0.06 + seed), vec2f(wx.x * 4.1, wd.x * 0.06), vec2f(wx.y * 4.1, wd.y * 0.06)).g));
}
/** Years of weather on a wall. soft is 1 for painted render, less for brick and boards. */
fn weather(c: ptr<function, vec3f>, n: ptr<function, vec3f>, rough: ptr<function, f32>, p: vec2f, N: vec3f, seed: f32, away: f32, soft: f32) {
  let o = p + seed * vec2f(37.0, 11.0); let a = fleck(o * 0.031, px * 0.031, py * 0.031); let b = fleck(o * 0.17 + 0.3, px * 0.17, py * 0.17); let d = fleck(o * 1.13 + 0.6, px * 1.13, py * 1.13);
  let old = (0.22 + 0.58 * pow(fract(seed * 61.0), 1.6)) * gAge; let near = 1.0 - rise(5.0, 16.0, away); let close = 1.0 - rise(18.0, 60.0, away);
  // Faded and darkened in clouds, from whole storeys down to a hand's width.
  let cloud = a.r * 0.45 + b.r * 0.35 + d.g * 0.20; (*c) *= 1.0 + (cloud - 0.5) * 0.52 * old;
  (*c) = mix((*c), (*c) * vec3f(0.80, 0.78, 0.72), rise(0.50, 0.68, a.g * 0.5 + b.g * 0.5) * 0.65 * old);
  // Sand in the paint, down to a millimetre.
  let s1 = fleck(o * 3.7, px * 3.7, py * 3.7); let s2 = fleck(o * 11.0, px * 11.0, py * 11.0); (*c) *= 1.0 + near * ((s1.b - 0.5) * 0.30 + (s2.g - 0.5) * 0.24); (*n) = vec3f((*n).xy + near * soft * (vec2f(s1.b, fleck(o * 3.7 + 0.5, px * 3.7, py * 3.7).b) - 0.5) * 0.45, (*n).z);
  // Mended places: filled and painted over in nearly the same colour.
  let q = o / vec2f(5.3, 3.7); let i = floor(q); let r = (q - i - 0.25 - 0.5 * vec2f(rnd(i + 1.0), rnd(i + 2.0))) * vec2f(5.3, 3.7); let edge = max(abs(r.x) - 0.25 - 1.1 * rnd(i + 3.0), abs(r.y) - 0.2 - 0.7 * rnd(i + 4.0)) + 0.16 * (b.g - 0.5) + 0.05 * (d.g - 0.5);
  let mend = rise(0.03, -0.03, edge) * step(0.66, rnd(i + 5.0)) * soft; (*c) *= mix(vec3f(1.0), select(vec3f(0.86, 0.87, 0.88), vec3f(1.10, 1.09, 1.07), rnd(i + 6.0) > 0.5), mend * 0.8);
  // Hair cracks wander where two noises cross.
  let path = abs(fleck(o * 0.052 + 0.13 + 0.010 * d.rg, px * 0.052, py * 0.052).r - 0.5) + 0.004 * d.b; let crack = rise(0.0060, 0.0030, path) * rise(0.50, 0.60, b.r) * close * soft * old; (*c) *= 1.0 - 0.45 * crack;
  // Paint has come off in flakes and shows the grey render below.
  let flake = rise(0.715, 0.73, b.g * 0.45 + d.g * 0.30 + a.b * 0.25 + 0.10 * rise(1.6, 0.0, p.y) + 0.09 * (old - 0.8)) * soft * close * rise(0.75, 0.9, gAge) * gFlake;
  (*c) = mix((*c), vec3f(0.34, 0.325, 0.30) * (0.75 + 0.5 * s1.b), flake * 0.85); (*rough) = mix((*rough), 0.97, flake);
  // Streaks of soot and lichen from above, worst on the weather side; green on walls that never dry.
  let runs = fleck(vec2f(o.x * 0.23, o.y * 0.011), vec2f(px.x * 0.23, px.y * 0.011), vec2f(py.x * 0.23, py.y * 0.011)).g * 0.6 + fleck(vec2f(o.x * 0.9, o.y * 0.022), vec2f(px.x * 0.9, px.y * 0.022), vec2f(py.x * 0.9, py.y * 0.022)).b * 0.4;
  (*c) *= 1.0 - 0.27 * old * rise(0.50, 0.70, runs) * (0.5 + 0.8 * a.g) * (0.30 + 0.45 * soft);
  let north = rise(0.1, -0.8, N.z); (*c) = mix((*c), vec3f(0.125, 0.125, 0.088) * (0.6 + 0.8 * d.b), (0.03 + 0.15 * old) * rise(0.48, 0.66, b.r * 0.5 + d.g * 0.2 + 0.34 * exp(-max(p.y + 0.4, 0.0) * 0.55) + 0.10 * north));
  // Rain throws earth at the foot of the wall.
  (*c) = mix((*c), vec3f(0.155, 0.130, 0.098) * (0.6 + 0.8 * d.b), 0.45 * rise(0.75 + 0.5 * b.g, -0.45, p.y + 0.35 * d.g) * rise(0.25, 0.6, d.g * 0.6 + b.r * 0.4 + 0.12));
}
/** Does the sun reach a point this deep behind an opening? */
fn sunBehind(g: vec2f, mid: vec2f, h: vec2f, sun: vec3f, deep: f32) -> f32 {
  if (sun.z < 0.01) { return 0.0; }
  var e = h - abs(g + sun.xy / sun.z * deep - mid); let w = vec2f(0.006 + deep * 0.06); e = rise2(-w, w, e); return e.x * e.y;
}
/** What is seen through a pane at q (metres in the bay) along ray d: a simple furnished room. In pool, how much of the lamp over the table reaches that point after dark. */
fn room(q: vec2f, d: vec3f, size: vec2f, id: f32, pool: ptr<function, f32>) -> vec3f {
  let depth = 3.4 + 1.8 * fract(id * 5.3);
  let inv = 1.0 / (abs(d) + 1e-4);
  let tx = (select(q.x, size.x - q.x, d.x > 0.0)) * inv.x; let ty = (select(q.y, size.y - q.y, d.y > 0.0)) * inv.y; let tz = depth * inv.z; let t = min(tx, min(ty, tz));
  var h = vec3f(q, 0.0) + d * t;
  let wall = mix(vec3f(0.62, 0.58, 0.52), mix(vec3f(0.42, 0.5, 0.52), vec3f(0.62, 0.42, 0.32), fract(id * 9.1)), step(0.55, fract(id * 3.7)) * 0.7); var c: vec3f;
  if (t == ty) { c = select(vec3f(0.34, 0.24, 0.16), vec3f(0.72), d.y > 0.0); }
  else if (t == tx) { c = wall * 0.85; }
  else {
    c = wall;
    // A picture, a shelf and a dark sofa against the back wall.
    let a = abs(h.xy - vec2f(size.x * (0.3 + 0.4 * fract(id * 11.0)), 1.65)) - vec2f(0.35, 0.25);
    if (max(a.x, a.y) < 0.0) { c = vec3f(0.30, 0.36, 0.42) * (0.5 + fract(id * 17.0)); }
    if (h.y < 0.75 && abs(h.x - size.x * 0.5) < 1.1) { c = mix(vec3f(0.16, 0.18, 0.2), vec3f(0.4, 0.22, 0.14), fract(id * 23.0)); }
    // In some homes a bookcase stands there instead.
    if (fract(id * 43.0) > 0.55 && h.y < 2.05 && abs(h.x - size.x * 0.5) < 0.95) { let b = vec2f(h.x / 0.055, h.y / 0.34); let r = rnd(floor(b) + id); c = select(select(mix(mix(vec3f(0.40, 0.14, 0.10), vec3f(0.14, 0.24, 0.32), step(0.4, r)), vec3f(0.55, 0.50, 0.40), step(0.7, r)), vec3f(0.13, 0.10, 0.08), fract(b.y) > 0.62 + 0.3 * r), vec3f(0.42, 0.31, 0.20), fract(b.y) < 0.08 || fract((h.x - size.x * 0.5) / 0.95 + 0.5) < 0.03); }
  }
  // Halfway in, a table with a lamp on a cord above it: a cone, a ball, a wide flat shade or a drum.
  let bulb = vec3f(size.x * (0.35 + 0.3 * fract(id * 61.0)), min(1.62, size.y - 0.7), depth * 0.45); (*pool) = 0.30 + 1.25 / (1.0 + 0.9 * dot(h - bulb, h - bulb));
  let reach = bulb.z * inv.z; if (reach < t && d.z > 0.05) {
    let g = q + d.xy * reach - bulb.xy; let sort = select(0.0, fract(id * 197.0), how.deep > 0.5); let w = select(select(select(0.07 + 0.55 * (0.10 - g.y), sqrt(max(0.0121 - g.y * g.y, 0.0)), sort > 0.40), 0.05 + 1.9 * max(0.0, 0.03 - g.y) * step(-0.08, g.y), sort > 0.62), 0.13, sort > 0.82);
    if (g.y < 0.10 && g.y > -0.12 && abs(g.x) < w) { c = mix(vec3f(0.95, 0.90, 0.80), mix(vec3f(0.70, 0.28, 0.16), vec3f(0.30, 0.38, 0.34), step(0.5, fract(id * 73.0))), step(0.45, fract(id * 87.0)) * 0.75) * select(1.0, 0.72 + 0.28 * sqrt(max(1.0 - g.x * g.x / (w * w + 1e-5), 0.0)), how.deep > 0.5); (*pool) = select(1.9, 3.2, g.y < -0.085); h.z = 0.0; }
    else if (abs(g.x) < 0.007 && g.y > 0.0) { c = vec3f(0.05); h.z = 0.0; }
    else { let y = q.y + d.y * reach; if (abs(y - 0.73) < 0.022 && abs(g.x) < 0.62) { c = vec3f(0.46, 0.33, 0.20); (*pool) = 1.35; h.z = bulb.z; } else if ((y < 0.73 && abs(abs(g.x) - 0.55) < 0.022) || (y > 0.42 && y < 0.92 && abs(abs(g.x) - 0.80) < 0.018)) { c = vec3f(0.20, 0.14, 0.09); (*pool) = 0.7; h.z = bulb.z; } }
  }
  gHit = vec4f(h, select(select(select(3.0, 1.0, t == tx), 2.0, t == ty), 0.0, abs(h.z - d.z * t) > 1e-3)); return c * (0.25 + 0.75 * exp(-h.z * 0.55));
}
#include "kinds/homes.wgsl"
/** One large room behind a whole front of glass (kind glazed, texture 1): a bar along the back wall, tables and chairs, lamps on cords. q in metres along the front. In w, how much of it is a lamp. */
fn hall(q: vec2f, d: vec3f, size: vec2f) -> vec4f {
  let DEPTH = 4.2; let inv = 1.0 / (abs(d) + 1e-4);
  let tx = (select(q.x, size.x - q.x, d.x > 0.0)) * inv.x; let ty = (select(q.y, size.y - q.y, d.y > 0.0)) * inv.y; let tz = DEPTH * inv.z; let t = min(tx, min(ty, tz)); var lamp = 0.0; var h = vec3f(q, 0.0) + d * t; var c: vec3f;
  if (t == ty) { c = select(vec3f(0.40, 0.30, 0.20) * (0.85 + 0.3 * rnd(vec2f(floor(h.z / 0.14), 3.0))), vec3f(0.66, 0.65, 0.62), d.y > 0.0); }
  else if (t == tx) { c = vec3f(0.60, 0.58, 0.54); }
  else {
    c = vec3f(0.24, 0.20, 0.17);
    if (h.y < 1.1) { c = vec3f(0.36, 0.25, 0.16) * (0.8 + 0.3 * rnd(vec2f(floor(h.x / 0.12), 1.0))); } else if (h.y < 1.16) { c = vec3f(0.7, 0.68, 0.62); }
    else if (h.y < 1.9 && fract(h.x / 5.8) > 0.33) { let b = vec2f(h.x / 0.11, (h.y - 1.16) / 0.31); let k = floor(b); let f = fract(b); let r = rnd(k + 7.0); if (f.y < 0.08) { c = vec3f(0.5, 0.38, 0.24); } else if (r > 0.62 && fract(h.x / 5.8) > 0.35 && abs(f.x - 0.5) < 0.26 && f.y < 0.35 + 0.5 * r) { c = mix(vec3f(0.55, 0.60, 0.42), mix(vec3f(0.62, 0.30, 0.16), vec3f(0.72, 0.70, 0.64), step(0.75, r)), step(0.55, r)); } }
  }
  // What stands in the room, as flat rows one behind the other, the nearest first.
  for (var i = 0; i < 3; i++) {
    let z = 0.85 + 1.15 * f32(i); let l = z * inv.z; if (l > t) { break; } let g = q + d.xy * l; let k = f32(i) * 0.41; let n = floor(g.x / 2.05 + k); let x = (fract(g.x / 2.05 + k) - 0.5) * 2.05 + 0.3 * (rnd(vec2f(n, f32(i))) - 0.5); let y = g.y; let u = abs(abs(x) - 0.66); let s = abs(x) - 0.66; var o = vec3f(-1.0);
    if (abs(y - 0.74) < 0.018 && abs(x) < 0.38) { o = vec3f(0.62, 0.58, 0.50); } else if (abs(x) < 0.024 && y < 0.74) { o = vec3f(0.05); }
    else if (u < 0.21 && (abs(y - 0.44) < 0.022 || (y < 0.44 && u > 0.185))) { o = vec3f(0.52, 0.37, 0.22); } else if (abs(s - 0.20) < 0.018 && y > 0.44 && y < 0.84) { o = vec3f(0.70, 0.68, 0.62); }
    if (i == 1) { let m = (fract(g.x / 1.7) - 0.5) * 1.7; if (length(vec2f(m, (y - 1.92) * (select(0.9, 1.6, y < 1.92)))) < 0.14) { o = vec3f(0.75, 0.30, 0.12); lamp = 0.6 + 0.4 * rise(2.05, 1.84, y); } else if (abs(m) < 0.006 && y > 2.0) { o = vec3f(0.04); } }
    if (o.x >= 0.0) { c = o; h.z = z; break; }
  }
  return vec4f(c * (0.22 + 0.78 * exp(-h.z * 0.42)), lamp);
}
/** Rooms of a museum behind a front of glass (kind glazed, texture 2): white walls hung with pictures, a dark boarded ceiling with small lamps, heads on plinths, and pale curtains drawn aside here and there. */
fn gallery(q: vec2f, d: vec3f, size: vec2f, id: f32) -> vec4f {
  let DEPTH = 5.4; let inv = 1.0 / (abs(d) + 1e-4);
  let tx = (select(q.x, size.x - q.x, d.x > 0.0)) * inv.x; let ty = (select(q.y, size.y - q.y, d.y > 0.0)) * inv.y; let tz = DEPTH * inv.z; let t = min(tx, min(ty, tz)); var lamp = 0.0; var h = vec3f(q, 0.0) + d * t; var c: vec3f;
  if (t == ty) {
    if (d.y > 0.0) { c = vec3f(0.155, 0.085, 0.050) * (0.8 + 0.4 * rnd(vec2f(floor(h.x / 0.12), 5.0))); if (length(vec2f(fract(h.x / 1.5) - 0.5, fract(h.z / 1.5) - 0.5)) < 0.05) { c = vec3f(0.75); lamp = 0.5; } }
    else { c = vec3f(0.21, 0.195, 0.18); }
  } else {
    c = vec3f(0.70, 0.69, 0.66); let w = select(h.x, h.z + 3.0, t == tx); let n = floor(w / 2.3 + id); let x = (fract(w / 2.3 + id) - 0.5) * 2.3; let r = vec2f(0.34 + 0.42 * rnd(vec2f(n, 2.0 + id)), 0.32 + 0.26 * rnd(vec2f(n, 3.0 + id))); let a = abs(vec2f(x, h.y - 1.55)) - r;
    if (h.y < 0.12) { c = vec3f(0.20, 0.13, 0.08); }
    else if (rnd(vec2f(n, 9.0 + id)) > 0.18 && max(a.x, a.y) < 0.045) {
      // A picture: broad patches of a few colours in a narrow frame.
      let k = floor(vec2f(x, h.y) * (3.0 + 4.0 * rnd(vec2f(n, 4.0))) + 3.0 * sin(vec2f(h.y, x) * 4.0 + n)); let g = rnd(k + n);
      c = select(mix(mix(vec3f(0.16, 0.27, 0.34), vec3f(0.52, 0.40, 0.20), step(0.45, g)), mix(vec3f(0.44, 0.15, 0.10), vec3f(0.62, 0.60, 0.50), step(0.86, g)), step(0.70, g)), mix(vec3f(0.42, 0.30, 0.13), vec3f(0.05), step(0.5, rnd(vec2f(n, 6.0)))), max(a.x, a.y) > 0.0);
    }
  }
  for (var i = 0; i < 2; i++) {
    let z = 1.5 + 1.7 * f32(i); let l = z * inv.z; if (l > t) { break; } let g = q + d.xy * l; let n = floor(g.x / 3.7 + 0.37 * f32(i) + id); let x = (fract(g.x / 3.7 + 0.37 * f32(i) + id) - 0.5) * 3.7 + 0.9 * (rnd(vec2f(n, 8.0)) - 0.5); if (rnd(vec2f(n, f32(i) + id)) < 0.35) { continue; }
    if (abs(x) < 0.19 && g.y < 1.02) { c = vec3f(0.34, 0.345, 0.35); h.z = z; break; }
    if (length(vec2f(x * 1.25, g.y - 1.24)) < 0.155 || (abs(x) < 0.06 && g.y > 1.0 && g.y < 1.15)) { c = vec3f(0.075, 0.060, 0.045); h.z = z; break; }
  }
  { let l = 0.14 * inv.z; let g = q + d.xy * l; let n = floor(g.x / 4.9 + id * 3.0); let x = fract(g.x / 4.9 + id * 3.0) * 4.9; if (l < t && x < 0.55 + 0.75 * rnd(vec2f(n, 1.0 + id))) { c = vec3f(0.44, 0.47, 0.42) * (0.72 + 0.28 * sin(g.x * 47.0 + 2.0 * sin(g.x * 9.0))); h.z = 0.14; lamp = 0.0; } }
  return vec4f(c * (0.40 + 0.75 * exp(-h.z * 0.30)), lamp);
}
/** Someone standing, or sitting on a chair, at the foot of g. In w, whether g is on them. */
fn somebody(g: vec2f, id: f32, sits: f32) -> vec4f {
  let y = g.y + 0.44 * sits; let x = g.x; let top = mix(vec3f(0.10, 0.12, 0.17), mix(vec3f(0.42, 0.40, 0.37), vec3f(0.34, 0.12, 0.10), step(0.6, fract(id * 7.7))), step(0.45, fract(id * 3.3)));
  if (length(vec2f(x, (y - 1.60) * 0.82)) < 0.098) { return vec4f(select(vec3f(0.46, 0.31, 0.24), mix(vec3f(0.05, 0.035, 0.025), vec3f(0.30, 0.20, 0.10), step(0.6, fract(id * 5.1))), y > 1.63 + 0.03 * sin(id * 40.0)), 1.0); }
  if (y > 0.88 && y < 1.45 && abs(x) < 0.225 - 0.10 * rise(1.32, 1.45, y) - 0.03 * rise(1.2, 0.95, y)) { return vec4f(top, 1.0); }
  if (y > 1.42 && y < 1.54 && abs(x) < 0.045) { return vec4f(0.40, 0.27, 0.21, 1.0); }
  if (sits < 0.5 && y > 0.80 && y < 1.36 && abs(abs(x) - 0.225 - 0.05 * (1.36 - y)) < 0.042) { return vec4f(select(top * 0.82, vec3f(0.44, 0.30, 0.23), y < 0.87), 1.0); }
  if (sits < 0.5 && y < 0.88 && abs(abs(x) - 0.085) < 0.07) { return vec4f(0.06, 0.07, 0.10, 1.0); }
  return vec4f(0.0);
}
/** What is sold in a shop (SORTS in src/world/shopFront.ts): 0 all sorts, 1 food, 2 clothes, 3 flowers, 4 hair and skin, 5 a café. */
var<private> gSort = 0;
/** From where to where along the front its door is, with a little room on both sides; nowhere if it has none. */
var<private> gDoor = vec2f(-9.0);
fn wares(k: f32) -> vec3f { let c = mix(mix(vec3f(0.40, 0.13, 0.10), vec3f(0.47, 0.37, 0.17), step(0.20, k)), mix(vec3f(0.15, 0.22, 0.32), mix(vec3f(0.54, 0.51, 0.46), vec3f(0.19, 0.26, 0.18), step(0.86, k)), step(0.52, k)), step(0.35, k)); return c * (0.7 + 0.6 * fract(k * 41.0)); }
/** The window itself: film and posters on the pane, then a shelf with goods in two rows, close to the glass and so in the light of the street. q in metres from the floor and along the front, d the way one looks. In w, how much of it covers the room; colours are as bright as the day makes them there. */
fn display(q: vec2f, d: vec3f, size: vec2f, id: f32, tint: vec3f, fw: f32) -> vec4f {
  let bay = floor(q.x / 1.7); let u = q.x - bay * 1.7; let r = rnd(vec2f(bay, id * 31.0)); let r1 = fract(r * 17.3); let gone = 1.0 - rise(0.03, 0.12, fw); var c = vec4f(0.0);
  // Posters: a field of colour, a picture in it and a few lines too small to read.
  let half_ = vec2f(0.24 + 0.14 * r1, 0.36 + 0.14 * r1); let p = (q - vec2f(bay * 1.7 + 0.75 + 0.3 * r1, 1.55)) / half_;
  let posts = step(r, select(select(0.22, 0.42, gSort == 1), 0.12, gSort == 3));
  let free = abs(bay * 1.7 + 0.75 + 0.3 * r1 - 0.5 * (gDoor.x + gDoor.y)) > 1.02;
  if (posts > 0.5 && free && max(abs(p.x), abs(p.y)) < 1.0) {
    let paint = wares(fract(r * 53.0)); let sort = fract(r * 7.7); let m = textureSampleLevel(noise, smooth_, p * vec2f(0.05, 0.07) + id * 3.0, 0.0); var o = vec3f(0.60, 0.585, 0.55);
    if (sort < 0.6) { // a photograph out of focus, edge to edge or within a white border
      let edge = select(1.0, 0.86, sort < 0.3); if (abs(p.x) < edge && p.y > -0.42 && p.y < edge + 0.05) { o = mix(mix(vec3f(0.12, 0.11, 0.10), paint, rise(0.35, 0.6, m.r)), vec3f(0.60, 0.55, 0.47), rise(0.45, 0.75, m.g + 0.16 * p.y)); } else if (sort >= 0.3) { o = paint; }
    } else { o = mix(paint, paint * 0.45, step(0.3 + 0.5 * p.x, p.y)); }
    if (p.y < -0.52 && p.y > -0.86 && p.x > -0.8 && p.x < 0.75 - 0.9 * fract(floor(p.y * 9.0) * 0.37 + r) && fract(p.y * 9.0) < 0.42) { o = mix(o, select(vec3f(0.10), vec3f(0.62), dot(o, vec3f(0.4)) < 0.3), 0.7); }
    return vec4f(o * 1.15, 1.0);
  }
  // Film: a whole pane in the colour of the shop, or frosted up to the eyes where nobody wants to be watched.
  if (gSort == 1 && r > 0.72 && q.y < 2.05 && !(q.x > gDoor.x && q.x < gDoor.y)) { let w = sin(q.x * 2.1 + q.y * 1.3 + id * 9.0); return vec4f(mix(tint, vec3f(0.62, 0.60, 0.54), 0.25 + 0.5 * rise(0.15, 0.2, w)) * (0.95 + 0.1 * q.y), 1.0); }
  if (gSort == 4) { let top = 1.62; let dots = rise(0.0, 0.5, top - q.y); let f = length(fract(q * 22.0) - 0.5); let film = select(0.0, mix(step(f, 0.08 + 0.55 * dots), dots, 1.0 - gone), q.y < top); if (film > 0.5) { return vec4f(0.50, 0.53, 0.54, 0.86); } }
  else if (abs(q.y - 1.5) < 0.022 && fract(q.x / 0.13) < 0.5) { return vec4f(vec3f(0.62), 0.7); }
  let inv = 1.0 / (abs(d.z) + 1e-4); let at_door = q.x > gDoor.x && q.x < gDoor.y;
  // Behind the door the floor is clear: a mat, and on either side the end of the shelf.
  if (at_door) {
    let side = select(gDoor.x - q.x, gDoor.y - q.x, d.x > 0.0) / (select(-1.0, 1.0, d.x > 0.0) * (abs(d.x) + 1e-4)); let s = q.y + d.y * side; if (side * abs(d.z) < 0.95 && s < 0.34) { if (s > 0.0) { return vec4f(vec3f(0.40, 0.38, 0.35) * 0.8, gone); } }
    let l = q.y / max(-d.y, 1e-4); let z = l * abs(d.z); let x = q.x + d.x * l; if (d.y < 0.0 && z > 0.12 && z < 1.05 && x > gDoor.x + 0.12 && x < gDoor.y - 0.12) { return vec4f(vec3f(0.085, 0.08, 0.075) * (0.8 + 0.4 * step(0.5, fract(z / 0.05)) * gone), 1.0); }
  }
  // Two rows of goods on a shelf 34 cm up. They stand in groups: some on crates or a low table, some gone, and now and then a window is half empty.
  let cell = array<f32, 6>(0.42, 0.60, 1.15, 0.46, 0.085, 1.25)[clamp(gSort, 0, 5)]; let full = select(0.90, 0.48, fract(id * 5.3) < 0.28);
  for (var i = 0; i < 2; i++) {
    let fi = f32(i); let l = (0.30 + 0.42 * fi) * inv; let g = q + d.xy * l; var y = g.y - 0.34 - 0.10 * fi; if (y < 0.0 || g.x < 0.03 || g.x > size.x - 0.03) { continue; }
    let n = floor(g.x / cell + 0.5 * fi); let mid = (n + 0.5 - 0.5 * fi) * cell; if (mid + 0.5 * cell > gDoor.x && mid - 0.5 * cell < gDoor.y) { continue; }
    let group = floor((mid + 0.5 * sin(mid * 1.3 + id * 40.0)) / 1.3 + 0.37 * fi); let s = rnd(vec2f(group, fi + id * 23.0)); if (fract(s * 7.0) > full) { continue; }
    let k = rnd(vec2f(n, fi + id * 19.0)); let k2 = fract(k * 61.0); var o = vec3f(-1.0);
    // What the group stands on.
    let lift = select(select(0.44, 0.22, s < 0.7), 0.0, s < 0.36) * select(1.0, 0.5, gSort == 2); y -= lift;
    if (y < 0.0) { o = select(vec3f(0.36, 0.26, 0.16) * (0.8 + 0.3 * fract(s * 31.0)) * select(1.0, 0.45, fract(y / 0.11) < 0.16), mix(vec3f(0.46, 0.44, 0.40), tint, 0.25) * (0.88 + 0.12 * sin(g.x * 21.0)), s >= 0.7); }
    else if (k2 < 0.14) { continue; }
    else {
      // No two alike in size, and none quite in its place.
      let grow = 0.74 + 0.46 * fract(k * 23.0); let off = g.x - mid - (fract(k * 37.0) - 0.5) * 0.24 * cell; let x = off / grow; y /= grow;
      if (gSort == 2) { // headless figures in a coat, a dress, or a jacket and trousers
        let a = abs(off); y *= grow / (0.94 + 0.1 * k); let dress = k > 0.62; let w = select(0.085 + 0.08 * rise(0.62, 1.10, y) + 0.02 * rise(1.0, 0.8, y), 0.12 + 0.13 * rise(0.95, 0.30, y) + 0.07 * rise(0.95, 1.2, y), dress); let cloth = mix(wares(fract(k * 13.0)), vec3f(0.24, 0.23, 0.23), 0.45);
        if (y < 0.03 && a < 0.17) { o = vec3f(0.30); } else if (y > 0.30 && y < 1.30 && a < w && (dress || y > 0.72)) { o = cloth * (1.0 - 1.6 * a); } else if (y > 0.05 && y <= 0.76 && !dress && abs(a - 0.075) < 0.062) { o = vec3f(0.10, 0.11, 0.14); } else if (y <= 0.30 && a < 0.012) { o = vec3f(0.4); } else if (y >= 1.27 && y < 1.37 && a < 0.045) { o = vec3f(0.62, 0.58, 0.52); }
        else if (y > 0.74 && y < 1.24 && abs(a - w - 0.035) < 0.036) { o = cloth * 0.8; }
      } else if (gSort == 3) { // buckets and pots of cut flowers, each of one sort; some hold green only
        let high = 0.20 + 0.14 * k2; let wide = 0.24 + 0.05 * fract(k * 3.0);
        if (y < high && abs(x) < 0.085 + 0.10 * y) { o = mix(vec3f(0.35, 0.37, 0.38), select(vec3f(0.07, 0.08, 0.08), vec3f(0.40, 0.21, 0.13), k2 > 0.7), step(0.5, k)) * (1.1 - 3.0 * abs(x)); }
        else if (length(vec2f(x * 1.5, (y - high - 0.21) * (1.25 - 0.45 * fract(k * 5.0)))) < wide) { var e = vec2f(g.x, y + 0.02 * sin(g.x * 31.0)) / 0.062; e.x += 0.5 * wrap1(floor(e.y), 2.0) + 0.35 * sin(floor(e.y) * 2.3 + n); let m = rnd(floor(e) + n); let b = length(fract(e) - 0.28 - 0.44 * vec2f(m, fract(m * 7.0))) * (1.0 + 0.8 * fract(m * 11.0)); o = vec3f(0.07, 0.15, 0.05) * (0.5 + 1.2 * fract(m * 3.0));
          if (b < 0.52 && y > high + 0.12 && k2 < 0.84) { o = mix(mix(vec3f(0.62, 0.13, 0.22), vec3f(0.68, 0.46, 0.08), step(0.35, fract(k * 9.0))), mix(vec3f(0.62, 0.59, 0.54), vec3f(0.36, 0.17, 0.48), step(0.8, fract(k * 9.0))), step(0.55, fract(k * 9.0))) * (1.25 - 1.6 * b) * (0.7 + 0.5 * fract(m * 3.0)); } else if (m < 0.22) { continue; } }
      } else if (gSort == 1) { // crates of fruit
        let high = 0.10 * (1.0 + floor(3.0 * k2)); let round_ = vec2f(g.x, y * grow - high) / 0.085; let a = off; let u = y * grow;
        if (abs(a) < 0.27) { if (u < high) { o = vec3f(0.34, 0.24, 0.14) * select(1.0, 0.45, fract(u / 0.10) < 0.14 || abs(a) > 0.255); } else if (u < high + 0.05 + 0.10 * fract(k * 17.0) - 0.5 * a * a) { let b = fract(round_) - 0.5; o = mix(mix(vec3f(0.60, 0.11, 0.06), vec3f(0.68, 0.36, 0.05), step(0.3, k)), mix(vec3f(0.24, 0.42, 0.07), vec3f(0.66, 0.58, 0.12), step(0.8, k)), step(0.55, k)) * (1.1 - 1.3 * dot(b, b) + 0.35 * b.y); } }
      } else if (gSort == 4) { // bottles and jars
        let a = abs(x) / cell; if (k > 0.3 && y < 0.10 + 0.16 * k && a < 0.36 - 0.22 * step(0.07 + 0.12 * k, y)) { o = mix(vec3f(0.60, 0.58, 0.54), wares(fract(k * 23.0)), 0.45); }
      } else if (gSort == 5) { // herbs in the window of a café
        if (k < 0.35) { continue; }
        if (y < 0.17 && abs(x) < 0.085 + 0.12 * y) { o = mix(vec3f(0.42, 0.20, 0.12), vec3f(0.6), step(0.7, k)); } else if (length(vec2f(x * 1.25, y - 0.36)) < 0.20 + 0.05 * sin(atan2(x, y - 0.36) * 11.0 + k * 9.0)) { let m = rnd(floor(vec2f(g.x, y) / 0.03)); o = vec3f(0.08, 0.17, 0.06) * (0.6 + 0.9 * m); }
      } else { // boxes, books and vases
        let a = abs(x); let high = 0.10 + 0.42 * k2; let w = 0.06 + 0.12 * fract(k * 7.0);
        if (fract(k * 11.0) > 0.7) { let r_ = 0.055 + 0.075 * rise(0.0, 0.12, y) - 0.095 * rise(0.16, 0.27, y); if (a < r_ && y < 0.36) { o = wares(fract(k * 29.0)) * (1.15 - 3.0 * a); } } // a vase
        else if (a < w && y < high) { o = wares(fract(k * 29.0)) * select(1.0, 0.7, abs(y - high * 0.55) < 0.03); }
      }
    }
    if (o.x >= 0.0) { c = vec4f(o * (1.25 - 0.35 * fi), 1.0); break; }
  }
  // The shelf from above, and its front.
  if (c.w < 0.5 && !at_door) { let l = (q.y - 0.34) / max(-d.y, 1e-4); let x = q.x + d.x * l; if (q.y < 0.34 || (d.y < 0.0 && l * abs(d.z) < 0.95 && (x < gDoor.x || x > gDoor.y))) { c = vec4f(mix(vec3f(0.44, 0.42, 0.38), tint, 0.15) * select(1.0, 0.55, q.y < 0.34), 1.0); } }
  return vec4f(c.rgb, c.w * gone);
}
/** Rooms behind glass, by sort: 4 a restaurant, 5 a shop, 6 a gym, 7 a lobby, 9 offices, 10 a reading room. q in metres from the floor and along the front, d the way one looks, size the front and the height. In w, how much of it is a lamp. */
fn venue(q0: vec2f, d: vec3f, size0: vec2f, id0: f32, sort: i32, tint: vec3f) -> vec4f { var q = q0; var size = size0; var id = id0;
  let food = sort == 4; let shop = sort == 5; let gym = sort == 6; let lobby = sort == 7; let desk = sort == 9;
  let deep = select(select(select(select(select(8.5, 5.2, desk), 6.0, lobby), 9.5, gym), 8.5, shop), 7.0, food); let H = size.y - (select(0.25, 0.35, desk));
  // Offices are a row of rooms.
  if (desk) { let n = max(1.0, floor(size.x / 6.6)); let w = size.x / n; let k = min(floor(q.x / w), n - 1.0); q.x -= k * w; size.x = w; id = rnd(vec2f(k, id * 37.0)); }
  let inv = 1.0 / (abs(d) + 1e-4); let tx = (select(q.x, size.x - q.x, d.x > 0.0)) * inv.x; let ty = (select(q.y, max(H - q.y, 0.0), d.y > 0.0)) * inv.y; let tz = deep * inv.z; let t = min(tx, min(ty, tz)); var lamp = 0.0; var h = vec3f(q, 0.0) + d * t; var c: vec3f; let wall = select(select(select(vec3f(0.66, 0.65, 0.62), vec3f(0.60, 0.58, 0.54), lobby), vec3f(0.27, 0.28, 0.30), gym), vec3f(0.42, 0.37, 0.31), food);
  if (t == ty && d.y > 0.0) {
    c = select(select(vec3f(0.60), vec3f(0.08), gym), vec3f(0.13, 0.125, 0.12), food);
    if (food) { if (abs(fract(h.z / 2.6) - 0.5) < 0.07) { c = vec3f(0.30, 0.31, 0.32); } } // ducts
    else { let l = vec2f(fract(h.x / (select(3.0, 2.4, gym))), fract(h.z / (select(2.4, 1.7, shop)))); if (select(abs(l.y - 0.5) < 0.035 && abs(l.x - 0.5) < 0.40, abs(l.x - 0.5) < 0.022, gym)) { c = vec3f(0.95); lamp = 0.85; } else if (!gym) { c *= 1.0 - 0.10 * step(0.96, max(fract(h.x / 0.6), fract(h.z / 0.6))); } }
  } else if (t == ty) {
    c = select(select(select(select(vec3f(0.27, 0.28, 0.29), vec3f(0.36, 0.35, 0.335), lobby), vec3f(0.50, 0.49, 0.47), shop), vec3f(0.07, 0.072, 0.075), gym), vec3f(0.34, 0.25, 0.165) * (0.82 + 0.32 * rnd(vec2f(floor(h.z / 0.15), 3.0))), food);
    if (shop || lobby) { c *= 1.0 - 0.14 * step(0.975, max(fract(h.x / 0.6), fract(h.z / 0.6))); }
  } else if (t == tx) {
    c = wall * 0.88; if (h.y < 0.1) { c = vec3f(0.12); }
    if (gym && abs(h.y - 2.05) < 0.16) { c = tint; } if (sort == 10 && h.y < 2.2) { let b = vec2f(h.z / 0.05, h.y / 0.34); c = select(mix(vec3f(0.12, 0.10, 0.09), mix(vec3f(0.40, 0.14, 0.10), vec3f(0.50, 0.46, 0.36), step(0.5, rnd(floor(b) + 3.0))), step(0.25, rnd(floor(b)))), vec3f(0.45, 0.33, 0.2), fract(b.y) < 0.08); }
  } else if (food) {
    // The counter with a front in the colour of the place, tiles and shelves behind it, and the menu above.
    let x = h.x - size.x * 0.5; let w = min(size.x * 0.42, 4.6); c = wall;
    if (abs(x) < w) {
      if (h.y < 1.06) { c = tint * (0.85 + 0.15 * step(0.12, fract(h.x / 0.14))); } else if (h.y < 1.12) { c = vec3f(0.62, 0.60, 0.56); }
      else if (h.y < 1.95) { var b = h.xy / vec2f(0.2, 0.1); b.x += 0.5 * wrap1(floor(b.y), 2.0); c = vec3f(0.62, 0.63, 0.60) * (select(1.0, 0.7, fract(b.x) < 0.05 || fract(b.y) < 0.09)); if (abs(h.y - 1.62) < 0.015) { c = vec3f(0.35, 0.24, 0.14); } else if (h.y > 1.635 && h.y < 1.80 && rnd(vec2f(floor(h.x / 0.13), 4.0)) > 0.45 && abs(fract(h.x / 0.13) - 0.5) < 0.33) { c = mix(tint, vec3f(0.75, 0.72, 0.64), step(0.6, rnd(vec2f(floor(h.x / 0.13), 5.0)))); } }
      else if (h.y > 2.05 && h.y < 2.62) { let p = fract(h.x / 1.12); if (p > 0.04 && p < 0.96) { c = vec3f(0.035); lamp = 0.10; let l = vec2f((p - 0.12) / 0.76, (2.52 - h.y) / 0.075); let r = floor(l.y); let k = floor(h.x / 1.12); if (l.x > 0.0 && r >= 0.0 && r < 6.0 && fract(l.y) < 0.42 && l.x < 0.55 + 0.45 * rnd(vec2f(r, k)) && !(l.x > 0.62 && l.x < 0.8)) { c = select(vec3f(0.72, 0.70, 0.62), tint * 1.4, r < 1.0); lamp = 0.45; } } }
    } else if (h.y > 1.0 && h.y < 2.1 && abs(fract(h.x / 1.9) - 0.5) < 0.28) { c = mix(tint, vec3f(0.7, 0.66, 0.55), step(0.5, rnd(floor(h.xy * 3.0) + id))); }
  } else if (shop && gSort != 1 && how.deep > 0.5) {
    // Shelves with a light along their top, mirrors at a hairdresser's.
    c = wall; let b = vec2f(h.x / 0.28, h.y / 0.42); let k = rnd(floor(b) + id * 7.0); if (gSort == 4) { let x = abs(fract(h.x / 1.5) - 0.5) * 1.5; if (x < 0.42 && h.y > 0.85 && h.y < 2.05) { c = vec3f(0.36, 0.38, 0.39) * (0.8 + 0.3 * rnd(floor(h.xy * 3.0))); } else if (x < 0.46 && h.y > 0.8 && h.y < 2.1) { c = vec3f(0.95, 0.88, 0.75); lamp = 0.5; } }
    else if (h.y < 2.2 && fract(h.x / 2.3) > 0.06) { c = select(vec3f(0.30, 0.23, 0.16), select(vec3f(0.17, 0.15, 0.13), select(mix(wares(k), vec3f(0.5, 0.47, 0.42), 0.35), mix(vec3f(0.09, 0.17, 0.06) * (0.6 + 0.9 * fract(k * 13.0)), vec3f(0.48, 0.44, 0.38), step(0.62, fract(k * 7.0))), gSort == 3), fract(b.y) < 0.25 + 0.5 * fract(k * 5.0) && fract(b.x) < 0.85), fract(b.y) < 0.92); } else if (h.y < 2.27 && h.y > 2.2) { c = vec3f(0.95, 0.88, 0.74); lamp = 0.5; }
  } else if (shop) {
    // Coolers along the back, lit from within.
    let p = fract(h.x / 0.95); let k = floor(h.x / 0.95); c = select(select(vec3f(0.55), tint, h.y > 2.35), wall, h.y > 2.85); if (h.y > 2.35 && h.y < 2.85) { lamp = 0.25; }
    if (h.y > 0.18 && h.y < 2.2 && p > 0.05 && p < 0.95) { let b = vec2f(h.x / 0.105, h.y / 0.36); let f = fract(b); let r = rnd(floor(b) * 1.7 + k); c = select(select(vec3f(0.30), mix(mix(vec3f(0.62, 0.62, 0.58), vec3f(0.16, 0.34, 0.50), step(0.45, r)), mix(vec3f(0.60, 0.22, 0.10), vec3f(0.24, 0.42, 0.18), step(0.85, r)), step(0.7, r)), f.y < 0.8 && abs(f.x - 0.5) < 0.38), vec3f(0.75), f.y < 0.07); lamp = 0.18; }
  } else if (gym) {
    // A wall of mirrors with a stripe in the colour of the place over it.
    c = select(select(select(wall, tint, abs(h.y - 2.05) < 0.16), vec3f(0.23, 0.245, 0.26) * (0.8 + 0.4 * rnd(floor(h.xy * vec2f(2.3, 1.6)))) * (select(1.0, 0.4, fract(h.x / 1.5) < 0.012)), h.y < 1.88), vec3f(0.06), h.y < 0.25); if (abs(h.y - 2.28) < 0.018) { c = vec3f(0.95); lamp = 0.7; }
  } else if (lobby) {
    // Slats of timber behind a desk; doors to a corridor beside them.
    let x = h.x - size.x * (0.35 + 0.3 * fract(id * 7.0)); let w = min(size.x * 0.3, 3.2); c = wall;
    if (abs(x) < w) { c = tint * (0.55 + 0.45 * step(0.35, fract(h.x / 0.09))); if (h.y < 1.08 && abs(x) < w * 0.7) { c = vec3f(0.58, 0.565, 0.54); } if (abs(h.y - 1.1) < 0.03 && abs(x) < w * 0.7) { c = vec3f(0.9, 0.85, 0.75); lamp = 0.4; } }
    else if (h.y < 2.1 && abs(fract(h.x / 2.7) - 0.5) < 0.17) { c = vec3f(0.23, 0.21, 0.19); } else if (abs(h.y - 1.6) < 0.4 && abs(fract(h.x / 2.7)) < 0.16) { c = mix(tint, vec3f(0.2, 0.3, 0.36), rnd(floor(h.xy * 2.5))); }
  } else if (desk) {
    // Shelves with files, a white board or a door.
    c = mix(wall, vec3f(0.42, 0.47, 0.48), step(0.7, fract(id * 3.7))); let x = h.x - size.x * 0.5; let sort_ = fract(id * 11.0);
    if (sort_ < 0.45) { if (h.y < 2.0 && abs(x) < size.x * 0.36) { let b = vec2f(h.x / 0.075, h.y / 0.38); c = select(select(vec3f(0.22), mix(vec3f(0.16, 0.20, 0.27), vec3f(0.62, 0.60, 0.55), rnd(floor(b) + 9.0)), rnd(floor(b)) < 0.7 && fract(b.y) < 0.86), vec3f(0.62, 0.60, 0.56), fract(b.y) < 0.07 || fract(h.x / 0.9) < 0.03); } }
    else if (sort_ < 0.75) { if (abs(h.y - 1.55) < 0.58 && abs(x) < 1.15) { c = vec3f(0.80); if (abs(fract(h.y * 6.0 + 0.1 * sin(h.x * 9.0)) - 0.5) < 0.05 && rnd(floor(vec2f(h.x * 2.0, h.y * 6.0)) + id) > 0.5) { c = vec3f(0.12, 0.2, 0.42); } } }
    if (h.y < 2.08 && abs(h.x - size.x * 0.88) < 0.44) { c = vec3f(0.40, 0.31, 0.21); }
  } else {
    let b = vec2f(h.x / 0.052, h.y / 0.34); let r = rnd(floor(b)); c = select(select(select(mix(mix(vec3f(0.34, 0.11, 0.09), vec3f(0.13, 0.19, 0.27), step(0.4, r)), vec3f(0.52, 0.47, 0.37), step(0.72, r)), vec3f(0.07, 0.055, 0.045), r < 0.18 || fract(b.y) > 0.62 + 0.36 * fract(r * 17.0)), vec3f(0.50, 0.37, 0.23), fract(b.y) < 0.07 || fract(h.x / 0.95) < 0.035), wall, h.y > 2.45);
  }
  // What stands in the room, as flat rows one behind the other, the nearest first.
  for (var i = 0; i < 4; i++) {
    let fi = f32(i); let z = select(select(select(select(select(1.2 + 1.8 * fi, 1.0 + 1.7 * fi, desk), 1.7 + 1.5 * fi, lobby), 1.15 + 2.1 * fi, gym), 1.7 + 1.9 * fi, shop), 0.9 + 1.35 * fi, food); let l = z * inv.z; if (l > t || z > deep - 0.6) { break; }
    let g = q + d.xy * l; if (g.y > H) { continue; } let step_ = select(select(select(select(select(2.8, 2.2, desk), 3.4, lobby), (select(2.6, 1.35, i == 0)), gym), 5.4, shop), 2.15, food); let n = floor(g.x / step_ + 0.41 * fi); let r = rnd(vec2f(n, fi + id * 13.0)); let r2 = rnd(vec2f(n + 0.5, fi + id * 29.0)); let x = (fract(g.x / step_ + 0.41 * fi) - 0.5) * step_; let y = g.y; if (shop && i < 2 && abs(g.x - x + 2.1 * sign(x) - 0.5 * (gDoor.x + gDoor.y)) < 1.0) { continue; } if (i < 2 && abs(g.x - x - 0.5 * (gDoor.x + gDoor.y)) < select(1.9, 1.5, food)) { continue; } var glow = 0.0; var o = vec3f(-1.0);
    if (food) {
      let u = abs(abs(x) - 0.68); var p = select(vec4f(0.0), somebody(vec2f(x + 0.70 + 0.1 * (r2 - 0.5), y + 0.12 * (fract(r * 31.0) - 0.4)), r, 1.0), r > 0.62); if (p.w < 0.5 && r2 > 0.66) { p = somebody(vec2f(x - 0.72 + 0.1 * (r - 0.5), y + 0.12 * (fract(r2 * 31.0) - 0.4)), r2, 1.0); } if (p.w > 0.5) { o = p.rgb; }
      else if (abs(y - 0.74) < 0.02 && abs(x) < 0.40) { o = vec3f(0.52, 0.39, 0.25); } else if (y > 0.76 && y < 0.86 && abs(abs(x) - 0.19) < 0.07 && r > 0.45) { o = vec3f(0.80, 0.78, 0.74); } else if (abs(x) < 0.026 && y < 0.74) { o = vec3f(0.04); }
      else if (u < 0.20 && (abs(y - 0.45) < 0.022 || (y < 0.45 && u > 0.178))) { o = vec3f(0.10, 0.085, 0.07); } else if (abs(abs(x) - 0.88) < 0.016 && y > 0.45 && y < 0.84) { o = vec3f(0.10, 0.085, 0.07); }
      else if (i < 3 && abs(x) < 0.007 && y > 2.05) { o = vec3f(0.02); } else if (i < 3 && length(vec2f(x, (y - 1.98) * 1.15)) < 0.17) { o = mix(vec3f(1.0, 0.86, 0.62), tint * 1.5, 0.35); glow = 0.75; }
    } else if (shop && gSort == 2 && how.deep > 0.5) { // rails of clothes
      if (abs(x) < 1.25 && y < 1.5) { let k = rnd(vec2f(floor(g.x / 0.07), fi + 2.0)); if (abs(y - 1.47) < 0.018) { o = vec3f(0.35); } else if (abs(x) < 1.15 && y > 0.55 + 0.25 * fract(k * 5.0) && y < 1.45 && k > 0.12) { o = mix(wares(k), vec3f(0.28), 0.4) * (0.75 + 0.5 * fract(g.x / 0.07)); } else if (abs(abs(x) - 1.2) < 0.018) { o = vec3f(0.35); } }
      else if (abs(x) > 1.7 && r > 0.5) { let p = somebody(vec2f(abs(x) - 2.1, y), r, 0.0); if (p.w > 0.5) { o = p.rgb; } }
    } else if (shop && gSort == 4 && how.deep > 0.5) { // chairs before the mirrors, some with a customer
      let v = (fract(g.x / 1.8 + 0.3 * fi) - 0.5) * 1.8; let k = rnd(vec2f(floor(g.x / 1.8 + 0.3 * fi), fi + id * 17.0)); let p = select(vec4f(0.0), somebody(vec2f(v, y - 0.06), k, 1.0), k > 0.55);
      if (i < 2) { if (p.w > 0.5 && y > 1.1) { o = p.rgb; } else if (abs(v) < 0.29 && y > 0.42 && y < 1.12) { o = vec3f(0.05, 0.05, 0.055) + 0.05 * step(1.07, y); } else if (abs(v) < 0.03 && y < 0.42) { o = vec3f(0.5); } else if (abs(v) < 0.24 && y < 0.04) { o = vec3f(0.5); } }
    } else if (shop) {
      if (y < 1.52 && abs(x) < 2.05) { let b = vec2f(g.x / 0.13, y / 0.37); let f = fract(b); let k = rnd(floor(b) + fi * 5.0); var many = mix(mix(tint, vec3f(0.62, 0.52, 0.20), step(0.35, k)), mix(vec3f(0.62, 0.60, 0.56), vec3f(0.22, 0.38, 0.20), step(0.82, k)), step(0.6, k)); if (gSort == 3 && how.deep > 0.5) { many = mix(vec3f(0.10, 0.19, 0.07) * (0.6 + 0.9 * fract(k * 13.0)), vec3f(0.52, 0.47, 0.40), step(0.55, k)); } else if (gSort == 0 && how.deep > 0.5) { many = mix(wares(k), vec3f(0.5, 0.47, 0.42), 0.3); } o = select(select(vec3f(0.20), many, abs(f.x - 0.5) < 0.42 && f.y < 0.55 + 0.4 * fract(k * 9.0)), vec3f(0.62), f.y < 0.09); if (y > 1.44) { o = vec3f(0.7); } }
      else if (abs(x) > 2.2 && r > 0.35) { let p = somebody(vec2f(abs(x) - 2.45, y), r, 0.0); if (p.w > 0.5) { o = p.rgb; } }
    } else if (gym) {
      if (i == 0) { // treadmills, their screens towards the window
        let p = select(vec4f(0.0), somebody(vec2f(x, y - 0.2), r2, 0.0), r > 0.62);
        if (abs(x) < 0.29 && y > 1.12 && y < 1.44) { o = vec3f(0.05); if (abs(x) < 0.21 && abs(y - 1.29) < 0.10) { o = mix(vec3f(0.20, 0.45, 0.60), tint, step(1.29, y)); glow = 0.35; } } else if (abs(abs(x) - 0.33) < 0.035 && y < 1.2) { o = vec3f(0.32, 0.33, 0.34); } else if (y < 0.20 && abs(x) < 0.40) { o = vec3f(0.045); } else if (p.w > 0.5) { o = p.rgb; }
      } else if (i == 1) { // racks with bars and plates
        if (abs(abs(x) - 0.62) < 0.045 && y < 2.25) { o = tint * 0.7; } else if (abs(y - 2.2) < 0.045 && abs(x) < 0.62) { o = tint * 0.7; } else if (abs(y - 1.36) < 0.017 && abs(x) < 1.08) { o = vec3f(0.55, 0.56, 0.57); } else if (abs(abs(x) - 0.88) < 0.085 && abs(y - 1.36) < 0.225) { o = select(tint * 0.6, vec3f(0.04), r > 0.5); } else if (r2 > 0.5) { let p = somebody(vec2f(x, y), r2, 0.0); if (p.w > 0.5) { o = p.rgb; } }
      } else { // shelves of dumbbells and big balls
        let k = abs(fract(g.x / 0.34) - 0.5) * 0.34; if (abs(y - 0.42) < 0.02 || abs(y - 0.82) < 0.02) { o = vec3f(0.30); } else if ((abs(y - 0.51) < 0.07 || abs(y - 0.91) < 0.07) && k > 0.05 && k < 0.13) { o = vec3f(0.035); } else if (r > 0.7 && length(vec2f(x, y - 1.24)) < 0.29) { o = mix(tint, vec3f(0.2, 0.3, 0.5), r2); }
      }
    } else if (lobby) {
      if (i == 0) { let s = abs(x); if (r > 0.45) { if (y < 0.50 && s < 0.23) { o = vec3f(0.30, 0.295, 0.285); } else if (y < 1.95 && y > 0.45) { let turn = atan2(x, y - 0.6) * 13.0 + r * 9.0; if (length(vec2f(x * 1.35, y - 1.20)) < 0.58 + 0.16 * sin(turn)) { let leaf = turn / 6.2832 + 0.25; let rib = abs(fract(leaf) - 0.5); o = vec3f(0.055, 0.105, 0.045) * (0.65 + 0.75 * rnd(vec2f(floor(leaf), n + 2.0))) * (1.25 - 1.1 * rib) * (select(1.0, 1.35, rib < 0.05)); } } } }
      else if (i == 1) { if (r > 0.3 && y < 0.78 && y > 0.10 && abs(x) < 1.0) { o = mix(tint, vec3f(0.16, 0.22, 0.26), step(0.5, r2)) * (select(1.15, 0.85, y > 0.42 || abs(x) > 0.86)); } else if (r > 0.6) { let p = somebody(vec2f(x - 0.3, y), r2, 1.0); if (p.w > 0.5) { o = p.rgb; } } }
      else if (r > 0.4) { let p = somebody(vec2f(x, y), r2, 0.0); if (p.w > 0.5) { o = p.rgb; } }
      if (o.x < 0.0 && i < 2 && H > 2.9) { if (length(vec2f(x * 1.0, (y - H + 0.72) * 1.4)) < 0.21) { o = vec3f(1.0, 0.90, 0.72); glow = 0.7; } else if (abs(x) < 0.006 && y > H - 0.7) { o = vec3f(0.03); } }
    } else if (desk) {
      let p = select(vec4f(0.0), somebody(vec2f(x + 0.12, y), r2, 1.0), r > 0.62);
      if (abs(y - 0.73) < 0.02 && abs(x) < 0.82) { o = vec3f(0.60, 0.58, 0.54); } else if (abs(abs(x) - 0.76) < 0.022 && y < 0.73) { o = vec3f(0.35); } else if (abs(y - 1.04) < 0.19 && abs(x - 0.1) < 0.31) { o = vec3f(0.03); if (abs(y - 1.04) < 0.17 && abs(x - 0.1) < 0.29 && r2 > 0.4) { o = mix(vec3f(0.30, 0.42, 0.50), vec3f(0.62, 0.64, 0.64), rnd(floor(g * 11.0))); glow = 0.22; } } else if (abs(x - 0.1) < 0.03 && y > 0.75 && y < 0.88) { o = vec3f(0.04); }
      else if (p.w > 0.5) { o = p.rgb; } else if (y > 0.42 && y < 1.02 && abs(x + 0.12) < 0.22) { o = vec3f(0.09, 0.10, 0.115); }
    } else {
      var p = select(vec4f(0.0), somebody(vec2f(x + 0.75, y), r, 1.0), r > 0.4); if (p.w < 0.5 && r2 > 0.55) { p = somebody(vec2f(x - 0.55, y), r2, 1.0); }
      if (abs(y - 0.74) < 0.025) { o = vec3f(0.46, 0.33, 0.20); } else if (abs(abs(x) - 1.3) < 0.03 && y < 0.74) { o = vec3f(0.09); } else if (abs(y - 1.17) < 0.05 && abs(x) < 0.26) { o = vec3f(1.0, 0.86, 0.58); glow = 0.6; } else if (abs(x) < 0.012 && y > 0.74 && y < 1.17) { o = vec3f(0.35, 0.28, 0.12); } else if (p.w > 0.5) { o = p.rgb; } else if (abs(y - 0.87) < 0.10 && abs(x + 0.35) < 0.16 && r > 0.4) { o = vec3f(0.42, 0.44, 0.45); }
    }
    if (o.x >= 0.0) { c = o; h.z = z; lamp = glow; break; }
  }
  return vec4f(c * (0.42 + 0.62 * exp(-h.z * 0.20)), lamp);
}
/** The office behind a pane of a glazed front, several bays wide, so that no wall ends behind every pane; q metres in the bay. In lit, how brightly its lamps burn after dark. */
fn office(cell: vec2f, q: vec2f, d: vec3f, tint: vec3f, fw: f32, lit: ptr<function, f32>) -> vec4f {
  let n = max(1.0, floor(6.2 / wall_.z + 0.5)); let k = floor(cell.x / n); let way = rnd(vec2f(k, cell.y) + style_.z * 57.0); (*lit) = step(0.62, way) * (0.45 + 0.55 * fract(way * 23.0)) + 0.03;
  var r = venue(vec2f(q.x + (cell.x - k * n) * wall_.z, q.y), d, vec2f(n * wall_.z, wall_.w), way, 9, tint); r.w *= step(0.2, (*lit)); return mix(r, vec4f(vec3f(0.27, 0.26, 0.24), 0.05 * step(0.2, (*lit))), rise(0.05, 0.22, fw));
}

fn surface(p0: Point) -> Surface {
  var s0 = plainSurface(p0); wall_ = p0.more; style_ = p0.own.xyz; place = p0.place; let way = p0.way; let facing = p0.normal; let base = p0.colour; let sunward = frame.sun.xyz; let lamps = looks[p0.look].glow.r;
  // Up the picture, as in GLSL: which way is up on the wall depends on it.
  let gx = dpdx(way); let gy = -dpdy(way); let gpx = dpdx(p0.more.xy); let gpy = -dpdy(p0.more.xy);
  var c = base;
  let kind = i32(style_.x + 0.5); let code = i32(style_.y + 0.5); let tex = code % 16; let era = (code / 16) % 4; let part = code / 64; gAge = select(select(1.0, 0.7, era == 2), 0.35, era == 3); gFlake = select(0.0, 1.0, kind == 1 || kind == 2 || part == 2); // 2 marks bare walls of ordinary houses; those modelled by hand are kept in better repair
  let p = wall_.xy; px = gpx; py = gpy; let fw = max(abs(px.x) + abs(py.x), abs(px.y) + abs(py.y));
  let eye = normalize(way); var N = facing; let under = dot(turnedAway, eye) > 0.0 && (kind == 5 || kind == 9);
  let away = length(way);
  // Directions along and up the surface, from how the texture lies on it.
  let e1 = gx; let e2 = gy; let r1 = cross(e2, N); let r2 = cross(N, e1); var T = normalize(r1 * px.x + r2 * py.x + vec3f(1e-9)); var B = normalize(r1 * px.y + r2 * py.y + vec3f(1e-9));
  // Worked out from neighbouring points they tremble, and rooms seen aslant get teeth. A wall that stands upright gives them exactly.
  if (abs(N.y) < 0.01 && abs(B.y) > 0.98) { let flat_ = normalize(vec3f(-N.z, 0.0, N.x)); T = select(flat_, -flat_, dot(flat_, T) < 0.0); B = vec3f(0.0, sign(B.y), 0.0); }
  let sun = vec3f(dot(sunward, T), dot(sunward, B), dot(sunward, N)); let e = vec3f(dot(eye, T), dot(eye, B), max(-dot(eye, N), 0.02));
  gGlass = 0.0; gGlow = vec3f(0.0); gTilt = vec2f(0.0);

  // The opening is worked out first: nothing below it needs relief.
  let windows = wall_.z > 0.0 && kind >= 1 && kind <= 3 && p.y > 0.0;
  var layer = select(select(select(select(select(select(select(select(select(17, 6, tex == 7), 22, tex == 6), 11, tex == 5), 21, tex == 4), 18, tex == 3), 10, tex == 1 || tex == 9), 21, kind == 9), 19, kind == 5), 20, kind == 4);
  if (under) { layer = 18; c = vec3f(0.30, 0.215, 0.14); } // roofs are boarded below
  let plinth = p.y < 0.0 && kind < 4; if (plinth) { layer = select(17, 11, tex == 5 || tex == 1 || tex == 9); }
  let bare = kind == 7 || kind == 8 || kind == 10 || (kind == 6 && tex == 8); let big = fleck(p * 0.021 + style_.z, px * 0.021, py * 0.021); let fine = fleck(p * 0.43, px * 0.43, py * 0.43);
  var s: Surf; s.lit = 1.0; s.open = 1.0; s.normal = vec3f(0.0, 0.0, 1.0); s.rough = 0.45; s.height = 0.5;
  if (!bare) {
    let laid = layer == 10 || layer == 19 || layer == 18 || layer == 21;
    s = readSurface(layer, p + style_.z * (select(vec2f(7.0, 3.0), vec2f(0.0), laid)), px, py, e, sun, away, vec2f(select(fleck(p * 0.03 + style_.z * 3.0, px * 0.03, py * 0.03).r, -1.0, laid)));
    if (layer == 10) {
      // Every brick has its own shade from the kiln, so that the texture never shows where it starts again.
      var b = (p + s.shift) / vec2f(0.27, 0.085); b.x += 0.5 * wrap1(floor(b.y), 2.0); b = floor(b); let k = rnd(wrap2(b, vec2f(733.0)) + 11.0); let batch = fleck(b * vec2f(0.011, 0.0035) + style_.z, vec2f(0.0), vec2f(0.0)).r - 0.5;
      s.colour *= mix(vec3f(1.0), (0.84 + 0.30 * k + 0.35 * batch) * mix(vec3f(1.0), select(vec3f(0.95, 1.0, 1.05), vec3f(1.06, 0.99, 0.92), k > 0.5), 0.8 * rnd(b.yx + 3.0)), rise(0.34, 0.50, s.height) * (1.0 - rise(0.02, 0.075, fw)));
    }
    // From afar single bricks melt into one tone; without this the pattern shows as blotches that repeat.
    if (layer == 10) { let far_ = 0.72 * rise(0.012, 0.060, fw); let mean = textureSampleLevel(colours, smooth_, p / 2.1, layer, f32(textureNumLevels(colours)) - 4.0).rgb; s.colour = mix(s.colour, mean * mean * 0.94, far_); s.height = mix(s.height, 0.62, far_); s.normal = normalize(mix(s.normal, vec3f(0.0, 0.0, 1.0), far_)); }
    if (plinth) { c = mix(vec3f(0.27, 0.262, 0.25), c, 0.22) * s.colour * 2.0; }
    else if (tex == 9) { c *= mix(0.97, 1.0, rise(0.30, 0.50, s.height)) * (0.97 + 0.05 * fine.r); s.open = mix(s.open, 1.0, 0.7); s.normal = normalize(vec3f(s.normal.xy * 0.7, s.normal.z)); } // painted over, joints and all: only light from the side shows them
    else if (layer == 10) { c = mix(s.colour * 0.92, c * s.colour * 2.1, rise(0.34, 0.50, s.height)); }
    else if (layer == 6) { c = s.colour * (select(vec3f(1.05), c * 4.0, style_.z > 1.0)); } // stones with a colour of their own have a seed above 1
    else { c *= s.colour * 2.0; }
  }
  gRough = s.rough; gLit = s.lit; gOpen = mix(1.0, s.open, 0.85); var n = s.normal;
  if (kind == 4) { c *= mix(1.0, 0.84, rise(0.42, 0.72, big.g * 0.55 + fine.g * 0.45)) * (0.86 + 0.28 * big.r); }
  else if (kind == 6) { gRough = select(0.85, 0.45, tex == 4); if (tex < 8) {
      // Balconies and other parts: water marks from the top edge, rust and grime along the bottom.
      gAge *= 0.5; var worn = gRough; weather(&c, &n, &worn, p + vec2f(0.0, 3.0), N, fract(style_.z * 3.0) * 0.8, away, 0.35); gRough = worn; let m = fleck(place.xz * 0.9 + style_.z, gx.xz * 0.9, gy.xz * 0.9);
      c *= 1.0 - 0.10 * rise(0.46, 0.70, fleck(vec2f(p.x * 0.34 + style_.z * 9.0, p.y * 0.05), vec2f(px.x * 0.34, px.y * 0.05), vec2f(py.x * 0.34, py.y * 0.05)).g) * rise(0.3, 0.7, m.r + 0.1); if (N.y < -0.5) { c = mix(c * 0.8, vec3f(0.13, 0.12, 0.10), 0.5 * rise(0.4, 0.65, m.g)); }
      c = mix(c, vec3f(0.20, 0.095, 0.045), 0.16 * rise(0.70, 0.78, fleck(vec2f(p.x * 0.6, p.y * 0.05) + style_.z, vec2f(px.x * 0.6, px.y * 0.05), vec2f(py.x * 0.6, py.y * 0.05)).g)); } if (tex == 8) {
      // Glazing in panes, with the pale balcony behind it.
      let joint = rise(0.012 + fw, 0.006, abs(fract(p.x / 0.8) - 0.5) * 0.8) * saturate(1.0 - fw * 8.0); let depth = 0.35 + 0.65 * fract(sin(floor(p.x / 0.8) * 7.1 + style_.z * 60.0) * 43.0);
      gGlass = 0.9 * (1.0 - joint); gGlow = c * (1.0 - joint) * mix(0.10, 0.34, depth) * (0.6 + 0.4 * clamp(p.y, 0.0, 1.5)) * vec3f(0.95, 1.0, 1.02) * clamp(1.0 - lamps, 0.03, 1.0); 
      var behind = vec3f(1.0); if (how.deep > 0.5 && wall_.z > 0.5) { // clear glass, a little tinted, with the balcony to be seen behind it; every fourth is frosted
        let clear_ = step(0.25, fract(style_.z * 3.1)); let seen_ = lounge(vec2f(p.x, p.y + wall_.w), e, wall_.z, style_.z, rise(0.03, 0.12, fw), wall_.w); gGlow = mix(gGlow, seen_ * mix(vec3f(1.0), c * 1.9, select(0.55, 0.15, wall_.w > 0.5)) * (1.0 - joint) * select(vec3f(0.36, 0.385, 0.40), vec3f(0.82, 0.83, 0.82), wall_.w > 0.5) * clamp(1.0 - lamps, 0.03, 1.0), clear_ * 0.92);
        // A lamp on the balcony shows what stands there; where panes are slid open (as balcony() in buildings.ts has it) none is lit, for the wall behind would stay dark.
        behind = mix(behind, seen_ * 2.1, clear_ * 0.92) * select(1.0, 0.0, wall_.w > 0.5 && fract(style_.z * 37.7) < 0.36); }
      c *= 0.10; gRough = 0.05;
      // After dark a few have a lamp on, brightest low down where the room behind lights them.
      let lit_ = fract(style_.z * 91.7); gGlow += behind * (1.0 - joint) * vec3f(1.0, 0.62, 0.30) * lamps * step(0.80, lit_) * (0.06 + 0.13 * fract(lit_ * 37.0)) * (0.6 + 0.4 * depth);
    } }
  else if (kind == 7) { c *= 0.88 + 0.16 * fine.r; gRough = 0.42; if (tex == 1) { gGlow = vec3f(1.0, 0.72, 0.42) * lamps * 2.2; gRough = 0.3; } }
  else if (kind == 10) {
    // Unpainted timber turned grey: long grain, drying cracks, knots, silver where the rain reaches and brown where it does not.
    let o = p + style_.z * vec2f(37.0, 11.0); var g1 = fleck(o * vec2f(7.0, 0.20), px * vec2f(7.0, 0.20), py * vec2f(7.0, 0.20)).r; var g2 = fleck(o * vec2f(23.0, 0.55) + 0.3, px * vec2f(23.0, 0.55), py * vec2f(23.0, 0.55)).g; let slow = fleck(o * vec2f(1.3, 0.16) + 0.7, px * vec2f(1.3, 0.16), py * vec2f(1.3, 0.16)).b;
    let split = 1.0 - rise(0.0, 0.035 + fw * 2.0, abs(fleck(o * vec2f(3.1, 0.07) + 0.5, px * vec2f(3.1, 0.07), py * vec2f(3.1, 0.07)).g - 0.5)); var some = rise(0.52, 0.62, fleck(o * vec2f(1.7, 0.45) + 0.2, px * vec2f(1.7, 0.45), py * vec2f(1.7, 0.45)).r); let near = saturate(1.0 - fw * 60.0);
    let cell = floor(o / vec2f(0.16, 0.62)); let k = (fract(o / vec2f(0.16, 0.62)) - 0.25 - 0.5 * vec2f(rnd(cell), rnd(cell + 3.7))) * vec2f(0.16, 0.62); let knot = (select(1.0, 0.0, tex == 1)) * step(0.55, rnd(cell + 8.1)) * rise(0.016, 0.007, length(k * vec2f(1.0, 0.6)));
    if (tex == 1) { g1 = mix(0.62, g1, 0.38); g2 = mix(0.62, g2, 0.38); some *= 0.15; } // knot-free boards, laid lately
    c *= 0.62 + 0.46 * g1 + 0.30 * g2; c = mix(c, c * vec3f(1.03, 0.97, 0.89), rise(0.45, 0.62, slow)); c *= 1.0 - 0.42 * split * some * mix(0.5, 1.0, near); c = mix(c, vec3f(0.085, 0.062, 0.045), 0.7 * knot);
    c = mix(c, c * vec3f(0.66, 0.56, 0.44), rise(-0.2, -0.8, N.y)); n.x += near * ((g1 - 0.5) * 0.9 + (g2 - 0.5) * 0.7); gRough = 0.92; gOpen *= 1.0 - 0.4 * split * some;
  }
  else if (kind == 8 && (tex == 1 || tex == 2)) {
    let inside = select(gallery(p, e, wall_.zw, style_.z), hall(p, e, wall_.zw), tex == 1);
    gGlow = inside.rgb * (vec3f(0.075, 0.082, 0.086) * (select(1.0, 2.0, tex == 2)) * clamp(1.18 - lamps, 0.05, 1.0) + vec3f(1.0, 0.70, 0.42) * lamps * (select(0.42, 0.30, tex == 2))) + inside.w * vec3f(1.0, 0.42, 0.14) * (0.16 + 0.9 * lamps);
    c = vec3f(0.010); gGlass = 1.0; gRough = 0.6; gTilt = (vec2f(rnd(floor(p.xx / 1.1) + 1.7), rnd(floor(p.xx / 1.1) + 9.2)) - 0.5) * 0.012;
  }
  else if (kind == 8 && tex == 3) {
    // Coated glass of an office tower, tinted by the colour of the wall: the edge of each floor behind a dark band, blinds let down here and there, rooms lit a few bays at a time.
    let cell = floor(p / wall_.zw); let q = p - cell * wall_.zw; let a = min(q, wall_.zw - q); let id = rnd(cell + style_.z * 91.0); let far = saturate(1.6 - fw * 9.0); let post = (1.0 - rise(0.026, 0.026 + fw, a.x)) * mix(0.35, 1.0, far); let rail = 1.0 - rise(0.03, 0.03 + fw, a.y); let f = max(post, rail);
    var slab = 1.0 - rise(0.21, 0.21 + fw / wall_.w, abs(q.y / wall_.w - 0.02)) + rise(0.93 - fw / wall_.w, 0.93, q.y / wall_.w); slab = saturate(slab);
    let drop = step(0.62, fract(id * 31.0)) * (0.25 + 0.75 * fract(id * 71.0)); let blind = select(0.0, rise(-fw, fw, q.y / wall_.w - (1.0 - 0.8 * drop)), drop > 0.0); var on: f32; let tint = c; var inside = office(cell, q, e, tint, fw, &on); inside = mix(inside, vec4f(0.52, 0.52, 0.50, 0.0), blind * 0.8);
    let day = clamp(1.18 - lamps, 0.05, 1.0);
    gGlow = (1.0 - f) * (mix(inside.rgb * (0.10 + 0.55 * inside.w), vec3f(0.030), slab) * (0.35 + 1.3 * tint) * day + (1.0 - slab) * inside.rgb * (vec3f(1.0, 0.80, 0.56) * 0.46 * on + 0.9 * inside.w) * lamps);
    gTint = 0.05 + 0.40 * tint; c = mix(vec3f(0.012), vec3f(0.34) * (0.6 + 0.8 * tint), f); gGlass = 1.0 - f; gRough = 0.5; gTilt = (vec2f(rnd(cell + 1.7), rnd(cell + 9.2)) - 0.5) * 0.012;
  }
  else if (kind == 8 && tex >= 4) {
    // Clear glass with a furnished room behind it. Lamps are on by day too, so that one sees in; after dark offices are lit here and there, and whatever is open to people all along.
    let desk = tex == 9; let tint = c; let shown = (tex == 4 || tex == 5) && how.deep > 0.5; let way_in = i32(style_.z) / 6; gSort = select(i32(style_.z) % 6, 5, tex == 4); if (shown && way_in > 0) { gDoor = select(vec2f(wall_.z - 1.21, wall_.z), vec2f(0.0, 1.21), way_in == 1); } let id = fract(style_.z * 7.31); let night = lamps; var on = 1.0; var f = 0.0; var inside = venue(p, e, wall_.zw, id, tex, tint); var cell = vec2f(floor(p.x / 1.35), 1.0);
    // From afar the furniture melts into one tone.
    inside = mix(inside, vec4f(vec3f(0.27, 0.26, 0.24), 0.05), rise(0.05, 0.22, fw));
    if (desk) {
      let n = max(1.0, floor(wall_.z / 6.6)); let k = min(floor(p.x / (wall_.z / n)), n - 1.0); let way = rnd(vec2f(k, style_.z * 57.0)); on = step(0.62, way) * (0.45 + 0.55 * fract(way * 23.0)) + 0.035;
      let gap = wall_.z / max(1.0, floor(wall_.z / 1.35 + 0.5)); var x = p.x - gap * floor(p.x / gap); x = min(x, gap - x); f = 1.0 - rise(0.028, 0.028 + fw, x); cell.x = floor(p.x / gap); let b = rnd(cell + style_.z * 91.0); let low = wall_.w - 0.55 - 1.5 * fract(b * 71.0);
      if (b > 0.66 && p.y > low) { inside = vec4f(vec3f(0.56, 0.555, 0.53) * (0.82 + 0.18 * rise(0.2, 0.5, fract(p.y * 20.0))), 0.0); }
    }
    var front = vec4f(0.0); if (shown) { front = display(p, e, wall_.zw, id, tint, fw); }
    let day = saturate(1.15 - night); inside.w *= select(1.0, mix(select(0.0, 1.0, on > 0.3), 1.0, select(1.0, 0.35 * day, desk)), day > 0.0);
    gGlow = (1.0 - f) * (inside.rgb * (vec3f(0.300, 0.298, 0.290) * select(1.0, 1.25, shown) * day + vec3f(1.0, 0.76, 0.50) * night * 0.34 * on) + inside.w * inside.rgb * (select(1.1, 1.7, shown) * day + 0.9 * night));
    gGlow = mix(gGlow, front.rgb * (vec3f(0.60, 0.605, 0.60) * day + vec3f(1.0, 0.80, 0.56) * night * 0.55), front.w);
    gTint = vec3f(0.055); c = mix(vec3f(0.010), vec3f(0.05, 0.052, 0.055), f); gGlass = 1.0 - f; gRough = 0.5; gTilt = (vec2f(rnd(cell + 1.7), rnd(cell + 9.2)) - 0.5) * 0.010;
  }
  else if (kind == 8) {
    // A wall of glass between slender posts. Room for one storey behind each row of panes.
    let cell = floor(p / wall_.zw); let q = p - cell * wall_.zw; let a = min(q, wall_.zw - q); let id = rnd(cell + style_.z * 91.0); let post = 1.0 - rise(0.045, 0.045 + fw, a.x); let rail = 1.0 - rise(0.035, 0.035 + fw, a.y); let f = max(post, rail);
    var on: f32; let inside = office(cell, q, e, c, fw, &on); // Lamps are switched on room by room; most offices are dark at night, with a little light from the corridor.
    gGlow = (1.0 - f) * inside.rgb * (vec3f(0.07, 0.085, 0.10) * (1.0 + 5.0 * inside.w) * clamp(1.18 - lamps, 0.05, 1.0) + (vec3f(1.0, 0.72, 0.44) * 0.50 * on + 0.9 * inside.w) * lamps);
    c = mix(vec3f(0.012), c * (0.8 + 0.4 * fine.r), f); gGlass = 1.0 - f; gRough = 0.6; gTilt = (vec2f(rnd(cell + 1.7), rnd(cell + 9.2)) - 0.5) * 0.02;
    n.x += (select(-1.0, 1.0, q.x < 0.5 * wall_.z)) * post * 0.5 * rise(0.02, 0.04, a.x);
  } else if (kind == 5 || kind == 9) { c *= 0.82 + 0.36 * big.r; }
  else {
    c *= 0.90 + 0.18 * big.r;
    if (tex == 2 && wall_.z > 0.0 && !plinth) {
      // Joints between cast panels, sealed with a dark strip.
      let f = vec2f(fract(p.x / wall_.z), fract(p.y / wall_.w)) * wall_.zw; let d = min(f, wall_.zw - f); let seam = rise(0.012 + fw, 0.008, min(d.x, d.y)) * saturate(1.0 - fw * 5.0);
      c *= (0.94 + 0.12 * rnd(floor(p / wall_.zw) + 3.0)) * (1.0 - 0.65 * seam); gOpen *= 1.0 - 0.5 * seam;
      let bevel = saturate(1.0 - fw * 40.0); n = vec3f(n.xy + bevel * vec2f(select(0.0, (select(0.5, -0.5, f.x < d.x + 0.001)), d.x < 0.022), select(0.0, (select(0.5, -0.5, f.y < d.y + 0.001)), d.y < 0.022)), n.z);
    }
    if (tex == 10) {
      // Bare concrete: the boards it was cast in, water that has run down from the edge above, lime washed out in pale runs and patches.
      let o = p + style_.z * vec2f(37.0, 11.0); let board = floor(o.x / 0.145); let at = abs(fract(o.x / 0.145) - 0.5) * 0.145; let fade_ = saturate(1.0 - fw * 9.0); let bn = fleck(vec2f(board * 0.173, o.y * 0.09), vec2f(0.0, px.y * 0.09), vec2f(0.0, py.y * 0.09)).g;
      c *= mix(1.0, 0.975 + 0.05 * rnd(vec2f(board, 5.0)) + 0.05 * (bn - 0.5), fade_); c *= 1.0 - 0.10 * rise(0.066, 0.0715, at) * fade_ * rise(0.35, 0.6, bn);
      let patchy = fleck(o * 0.083 + 0.2, px * 0.083, py * 0.083).r * 0.6 + fleck(o * 0.31, px * 0.31, py * 0.31).g * 0.4; c *= mix(vec3f(0.86, 0.845, 0.82), vec3f(1.09, 1.08, 1.07), rise(0.36, 0.62, patchy));
      if (abs(N.y) < 0.6 && wall_.w > 0.8) {
        let down = max(wall_.w - p.y, 0.0); let tall = clamp(wall_.w / 5.0, 0.25, 1.0); let wet = drips(o.x * 0.42, down, 0.21 + style_.z, 5.0 * tall, vec2f(px.x, py.x) * 0.42, vec2f(px.y, py.y)) * rise(0.47, 0.60, fleck(vec2f(o.x * 0.083, 0.3), vec2f(px.x * 0.083, 0.0), vec2f(py.x * 0.083, 0.0)).g); let wide = rise(0.42, 0.62, fleck(vec2f(o.x * 0.13, 0.7), vec2f(px.x * 0.13, 0.0), vec2f(py.x * 0.13, 0.0)).r) * exp(-down * 0.55);
        c = mix(c, c * vec3f(0.46, 0.44, 0.41), 0.75 * wet); c = mix(c, c * vec3f(0.62, 0.60, 0.57), 0.5 * tall * wide * rise(0.0, 0.05, down));
        c = mix(c, c * 1.22, 0.45 * drips(o.x * 0.5 + 5.3, max(down - 0.8, 0.0), 0.63 + style_.z, 2.6, vec2f(px.x, py.x) * 0.5, vec2f(px.y, py.y)) * (1.0 - wet));
      } else if (N.y < -0.4) {
        // Below: damp has come through and spread along the boards.
        let damp = rise(0.50, 0.66, fleck(o * vec2f(0.42, 0.10), px * vec2f(0.42, 0.10), py * vec2f(0.42, 0.10)).g * 0.6 + fleck(o * vec2f(1.7, 0.21) + 0.4, px * vec2f(1.7, 0.21), py * vec2f(1.7, 0.21)).b * 0.4); c = mix(c, c * vec3f(0.55, 0.47, 0.38), 0.7 * damp);
      }
    }
    // Rain streaks from above, splashed dirt from below, soot under the eaves.
    var worn = gRough; weather(&c, &n, &worn, p, N, style_.z, away, select(select(1.0, 0.45, tex == 3 || tex == 4), 0.0, tex == 1 || tex == 7)); gRough = worn;
    if (plinth) {
      c *= mix(vec3f(1.0), vec3f(0.66, 0.68, 0.56), rise(0.45, 0.7, fine.r * 0.5 + big.g * 0.5) * 0.6);
      if (wall_.z > 0.0) {
        // Low cellar windows, every other bay, behind a grille.
        let bay_ = floor(p.x / wall_.z); let q = vec2f(p.x - (bay_ + 0.5) * wall_.z, p.y + 0.42); let h = vec2f(0.36, 0.17); let some = step(0.5, rnd(vec2f(bay_, 3.0) + style_.z)); let open = some * rect(q, vec2f(0.0), h); let pane = some * rect(q + e.xy / e.z * 0.10, vec2f(0.0), h - 0.035);
        let bars = rise(0.012 + fw, 0.008, abs(fract(q.x / 0.12) - 0.5) * 0.12) * saturate(1.0 - fw * 12.0);
        c = mix(c, mix(vec3f(0.20, 0.195, 0.18), vec3f(0.02), pane), open); c = mix(c, vec3f(0.07), open * bars); gGlass = open * pane * (1.0 - bars) * 0.8; gOpen *= 1.0 - 0.45 * open; gRough = mix(gRough, 0.6, open); n = mix(n, vec3f(0.0, 0.0, 1.0), open);
      }
    }
  }

  if (windows) {
    let cell = floor(p / wall_.zw); let q = p - cell * wall_.zw;
    let house = floor(style_.z * 97.0); let id = rnd(cell + house); let way = fract(style_.z * 53.0);
    let out_ = part == 1 && cell.y > 0.5; let shop = kind == 2 && cell.y < 0.5;
    // Small panes before the war, wide bands in the sixties, tall single panes today.
    let some = rnd(vec2f(cell.x, house)); let most = wall_.z * 0.5 - (select(0.42, 0.25, era == 2));
    let wide = select(min(most, select(select(select((select(0.62, 1.15, some < 0.45)), (select(0.8, 1.6, some < 0.6)), era == 2), (select(0.72, 1.05, some < 0.4)), era == 1), (select(0.58, 0.90, some < 0.3)), era == 0)), wall_.z * 0.5 - (select(select(0.20, 0.03, way < 0.5 && !shop), 0.45, era < 2)), kind == 2);
    var tall = select(select(select(select(0.92, 0.66, era == 2), 0.70, era == 1), 0.76, era == 0), wall_.w * (select(0.27, 0.31, era == 0)), kind == 2);
    var mid = vec2f(wall_.z * 0.5, select(select(0.95 + tall, 0.55 + tall, era == 3), wall_.w * 0.55, kind == 2));
    if (shop) { tall = wall_.w * 0.40; mid.y = tall + 0.15; }
    var h = vec2f(wide, tall);
    // Behind a balcony the window has a door beside it, down to the floor.
    let ledge = mid.y - tall; var leaf = 0.0; if (out_) { let head = mid.y + tall; h = vec2f(min(wall_.z * 0.5 - 0.2, wide + 0.45), head * 0.5 - 0.02); mid.y = head * 0.5 + 0.02; leaf = mid.x - h.x + 0.90; }
    let wn = facing; let along = vec3f(-wn.z, 0.0, wn.x); let d = vec3f(dot(eye, along), eye.y, max(-dot(eye, wn), 0.02)); let sd = vec3f(dot(sunward, along), sunward.y, dot(sunward, wn));
    let open = rect(q, mid, h) * (select(1.0, 1.0 - rect(q, vec2f(mid.x + h.x + 5.0 - (mid.x + h.x - leaf), ledge * 0.5 - 2.0), vec2f(5.0, ledge * 0.5 + 2.0)), out_)); let deep = select(select(0.19, 0.07, tex == 3), 0.12, kind == 2);
    let g = q + d.xy / d.z * deep; let w = abs(g - mid);
    let pane = w.x < h.x && w.y < h.y;
    var seen: vec3f; var turned = wn; var glass = 0.0; var shutGlass = 1.0; var lit: f32;
    if (!pane) {
      // The sides, head and sill of the opening, each facing its own way.
      let t = (h - (q - mid) * sign(d.xy)) / (abs(d.xy) + 1e-4);
      let side = t.x < t.y; let at = max(min(t.x, t.y), 0.0); let hit = q + d.xy * at; let in_ = clamp(at * d.z, 0.0, deep);
      turned = select(vec3f(0.0, -sign(d.y), 0.0), -along * sign(d.x), side);
      seen = select((select(vec3f(0.42, 0.43, 0.43), base * 0.9, tex == 3)), base * 0.92, side || d.y > 0.0);
      lit = sunBehind(mix(mid, hit, 0.995), mid, h, sd, in_); gOpen = mix(gOpen, 0.85 - 0.45 * in_ / deep, open);
    } else {
      let bar = select(0.060, 0.082, kind == 1); let edge = min(h.x - w.x, h.y - w.y); let near = 1.0 - rect(g, mid, h - bar); let px_ = g.x - mid.x; var off: f32; var half_ = 0.034;
      if (kind == 1) { off = select(px_ + (select(0.0, h.x * 0.42, era > 0)), 9.0, era == 3 && h.x <= 0.9); if (era == 2 && h.x > 1.2 && abs(px_ - h.x * 0.42) < abs(off)) { off = px_ - h.x * 0.42; } if (out_) { off = g.x - leaf; half_ = 0.075; } }
      else if (era < 2 && !shop) { off = (fract(px_ / (h.x * 0.5) + 0.5) - 0.5) * h.x * 0.5; } else { off = (fract(px_ / (h.x * 0.6667) + 0.5) - 0.5) * h.x * 0.6667; half_ = 0.026; }
      let post = 1.0 - rise(half_, half_ + fw, abs(off)); let up = select(select(9.0, (fract((g.y - mid.y) / (h.y * 0.6667)) - 0.5) * h.y * 0.6667, kind == 2 && era < 2 && !shop), g.y - mid.y - tall * 0.42, kind == 1 && era == 0 && !out_); let cross_ = 1.0 - rise(0.022, 0.022 + fw, abs(up));
      let frame = max(near, max(post, cross_));
      var frameC = select(select(select(select(vec3f(0.10, 0.075, 0.06), vec3f(0.21, 0.12, 0.065), way < 0.8), vec3f(0.64, 0.63, 0.60), way < (select(0.62, 0.25, era == 2))), vec3f(0.06, 0.063, 0.068), era == 3), vec3f(0.055, 0.06, 0.065), kind == 2);
      // The sash sits inside the frame with a dark gap between them, and its inner edge slopes to the glass.
      let sharp = saturate(1.0 - fw * 45.0); let bevel = 0.016; frameC *= 1.0 - 0.55 * sharp * near * rise(0.0055 + fw * 0.5, 0.002, abs(edge - 0.040));
      var lean = vec2f(0.0); if (near > 0.5) { lean = rise(bar - bevel, bar - bevel * 0.6, edge) * (select(vec2f(0.0, -sign(g.y - mid.y)), vec2f(-sign(px_), 0.0), h.x - w.x < h.y - w.y)); } else if (post > 0.5) { lean = vec2f(sign(off) * rise(half_ - bevel, half_ - bevel * 0.6, abs(off)), 0.0); } else if (cross_ > 0.5) { lean = vec2f(0.0, sign(up) * rise(0.008, 0.012, abs(up))); }
      turned = normalize(wn + (along * lean.x + vec3f(0.0, lean.y, 0.0)) * 0.8 * sharp);
      let rim = min(edge - bar, min(abs(off) - half_, abs(up) - 0.022));
      glass = 1.0 - frame; lit = sunBehind(g, mid, h, sd, deep);
      var inside: vec3f; var tube = 0.0; var pool = 1.0; if (kind == 2) { var r = venue(g, d, wall_.zw, id, 9, base); r = mix(r, vec4f(0.27, 0.26, 0.24, 0.05), rise(0.05, 0.22, fw)); inside = r.rgb; tube = r.w; } else { inside = room(g, d, wall_.zw, id, &pool); }
      // Curtains and blinds hang just behind some panes, and the sun falls on them.
      var drawn = step(0.42, id) * step(abs(1.0 - abs(g.x - mid.x) / h.x), 0.16 + 0.42 * fract(id * 31.0)); var blind = step(0.86, id) * step(mid.y + h.y * (1.0 - 2.0 * fract(id * 57.0)), g.y);
      let cloth = mix(vec3f(0.66, 0.64, 0.60), vec3f(0.50, 0.42, 0.34), step(0.6, fract(id * 41.0))) * (0.62 + 0.38 * sin(g.x * 62.0 + 3.0 * sin(g.y * 1.5)));
      if (kind == 2) { drawn = 0.0; blind = select(step(0.50, id) * step(mid.y + h.y * (1.0 - 1.6 * fract(id * 57.0)), g.y), 0.0, shop); }
      // Thin nets hang in many homes: the room is only a shadow behind them.
      let net = select(0.0, 0.62, kind == 1 && drawn < 0.5 && fract(id * 67.0) < 0.34); let thin = vec3f(0.60, 0.60, 0.58) * (0.80 + 0.20 * sin(g.x * 88.0 + 2.0 * sin(g.y * 0.9 + id * 9.0)) * sharp);
      var hung = max(max(drawn, 0.0), blind); tube *= 1.0 - blind;
      inside = mix(inside, thin, net); hung = max(hung, net); inside = mix(inside, cloth, max(drawn, 0.0)); inside = mix(inside, vec3f(0.62) * (0.70 + 0.30 * rise(0.1, 0.5, fract(g.y * 22.0))), blind);
      // Pot plants on some sills.
      let pot = g - vec2f(mid.x + (fract(id * 77.0) - 0.5) * h.x, mid.y - h.y + 0.05); let leafy = step(0.55, fract(id * 91.0)) * f32(kind == 1 && !out_);
      // A round bush, a trailing one, or a few tall blades; the outline is ragged, never a star.
      let sort = fract(id * 53.0); let ragged = fleck(pot * 1.9 + id * 7.0, px * 1.9, py * 1.9).g + 0.6 * fleck(pot * 5.3 + id * 3.0, px * 5.3, py * 5.3).b - 0.8;
      let bushy = length((pot - vec2f(0.0, 0.10 + 0.13 * sort)) * vec2f(1.0, 0.95 - 0.35 * sort)) - 0.075 - 0.07 * sort + 0.16 * ragged; let blades = max(abs(fract(pot.x * 24.0 + pot.y * (1.5 - 3.0 * step(0.0, pot.x)) * abs(pot.x) * 30.0) - 0.5) - 0.34 + pot.y * 0.55, max(abs(pot.x) - 0.075, max(0.08 - pot.y, pot.y - 0.40)));
      let leaves = leafy * step(select(bushy, blades, sort > 0.75), 0.0); let clay = leafy * step(abs(pot.x), 0.065 + 0.15 * pot.y) * step(0.0, pot.y) * step(pot.y, 0.12);
      inside = mix(inside, mix(vec3f(0.035, 0.060, 0.028), vec3f(0.085, 0.115, 0.050), saturate(0.5 + ragged * 2.0)), leaves); inside = mix(inside, vec3f(0.36, 0.18, 0.10), clay); hung = max(hung, max(leaves, clay));
      let lamp = step(0.55, fract(id * 13.7)); var sky = vec3f(0.105, 0.12, 0.135) + hung * vec3f(0.075, 0.085, 0.095); var sunny = vec3f(0.0); var gap = 0.0;
      if (kind == 1 && how.deep > 0.5) {
        let post_ = mid.x - h.x * 0.42; let vent = select(vec2f(0.0), select(vec2f(mid.x - h.x + bar * 0.6, post_ - half_), vec2f(mid.x - h.x + bar * 0.6, mid.x - half_), era == 0), !out_ && !(era == 3 && h.x <= 0.9)); let bare_ = room(g, d, wall_.zw, id, &pool); let hit = gHit;
        let o = home(g, d, mid, h, wall_.z, cell, house, id, era, vent, out_, fw, bare_); inside = o.inside; hung = o.hung; gap = o.gap; sky = mix(vec3f(0.100, 0.103, 0.102) * (1.0 + 3.0 * exp(-0.75 * hit.z)), vec3f(0.640, 0.650, 0.650), hung); lit *= 1.45;
        // The sun falls through the window onto floor, wall and furniture. A balcony above keeps it off: only its slab is known here, not the houses across the street.
        if (sd.z > 0.02) { let in_ = hit.xy + sd.xy / sd.z * hit.z; let cosine = select(select(select(0.6, abs(sd.x), hit.w == 1.0), step(d.y, 0.0) * sd.y, hit.w == 2.0), sd.z, hit.w == 3.0); let soft = vec2f(0.01 + 0.03 * hit.z); let in2 = rise2(-soft, soft, h - 0.08 - abs(in_ - mid)); sunny = bare_ * in2.x * in2.y * cosine * 0.42 * (1.0 - hung); if (out_) { let slab = wall_.w - 0.28 - (select(select(1.6, 1.25, era == 1), 0.95, era == 0)) * sd.y / sd.z; lit *= rise(0.03, -0.03, g.y - slab); sunny *= rise(0.05, -0.05, in_.y - slab); } }
        sunny = sunny * saturate(1.15 - lamps) + (frameC + 0.03) * o.sash * 0.5 * saturate(1.15 - lamps); inside *= 1.0 - o.sash;
      }
      if (kind == 2 && how.deep > 0.5) { sky = mix(sky * 1.25, vec3f(0.50, 0.51, 0.513), blind); }
      gGlow = glass * open * (sunny + inside * (sky * clamp(1.18 - lamps, 0.05, 1.0) + hung * lit * max(sd.z, 0.0) * select(0.55, 0.76, how.deep > 0.5) * saturate(1.15 - lamps) + (select(mix(vec3f(1.0, 0.60, 0.29), vec3f(1.0, 0.75, 0.48), fract(id * 19.0)) * mix(0.55, 1.45, fract(id * 29.0)) * mix(pool, 1.0, hung), vec3f(1.0, 0.76, 0.50) * 0.62 + tube, kind == 2)) * lamp * lamps + (select(vec3f(0.0), step(0.93, fract(id * 83.0)) * (1.0 - lamp) * lamps * vec3f(0.055, 0.085, 0.145), kind == 1))));
      gGlow *= (1.0 - 0.4 * rise(0.32, 0.0, mid.y + h.y - g.y)) * (0.55 + 0.45 * rise(0.0, 0.05, rim));
      // Glass bends in long waves only: with the noise's finer grain whatever a pane mirrors had torn edges.
      gTilt = (vec2f(rnd(cell + 1.7), rnd(cell + 9.2)) - 0.5) * 0.035 + (fleck(g * 0.12 + id, vec2f(0.05, 0.0), vec2f(0.0, 0.05)).rg - 0.5) * 0.02;
      seen = mix(vec3f(0.012), frameC, frame); shutGlass = 1.0 - gap;
      // Frames are thinner than the opening is deep, so their edges catch the light.
      gOpen = mix(gOpen, 0.72, open);
    }
    if (kind == 1 && how.deep > 0.5 && part != 2 && (tex <= 3 || tex == 5 || tex == 9)) { c = wallOf(c, p, q, cell, wall_.zw, mid, h, house, style_.z, era, tex, out_, fw); }
    // Sheet metal sill sticking out below, with its shadow and the marks of run-off under it.
    let sills = f32((kind == 1 || (kind == 2 && !shop)) && !out_); let sill = sills * rect(q, vec2f(mid.x, mid.y - h.y - 0.025), vec2f(h.x + 0.06, 0.028));
    if (sd.z > 0.0) { gLit *= 1.0 - sills * rect(q, vec2f(mid.x - sd.x / sd.z * 0.05, mid.y - h.y - 0.05 - sd.y / sd.z * 0.03), vec2f(h.x + 0.06, sd.y / sd.z * 0.03 + 0.012)); }
    if (tex == 1 && era < 3) {
      // A course of bricks on end carries the wall over the opening.
      let o = q - vec2f(mid.x, mid.y + h.y + 0.135); let k = o.x / 0.085; let over = rect(q, vec2f(mid.x, mid.y + h.y + 0.135), vec2f(h.x, 0.135)) * (1.0 - rise(0.012, 0.045, fw)); let gap = rise(0.0355 - fw * 0.5, 0.0375 + fw * 0.5, abs(fract(k) - 0.5) * 0.085) * saturate(1.3 - fw * 50.0);
      let stood = base * (0.84 + 0.32 * (rnd(vec2f(floor(k), cell.x + cell.y * 7.0)) - 0.5) * saturate(1.4 - fw * 35.0)) * (0.86 + 0.28 * fine.b); c = mix(c, mix(stood, vec3f(0.30, 0.29, 0.27), gap), over); n = mix(n, vec3f(0.0, 0.0, 1.0), over);
    }
    // Water runs off the ends of the sill most of all, and off the head of the opening.
    let below = mid.y - h.y - 0.05 - q.y; let beside = abs(q.x - mid.x) - h.x; if (sills > 0.5 && below > 0.0) { c *= mix(vec3f(1.0), vec3f(0.50, 0.48, 0.44), rise(0.10, 0.02, beside) * min(1.0, drips(p.x, below, style_.z + cell.y * 0.13, 0.55, vec2f(px.x, py.x) * 1.0, vec2f(px.y, py.y)) * 0.55 + 0.6 * exp(-abs(beside - 0.02) / 0.035) * drips(p.x * 0.4, below, id, 1.5, vec2f(px.x, py.x) * 0.4, vec2f(px.y, py.y))) * gAge * (0.25 + 0.75 * fract(id * 19.0))); }
    // Painted surround on old render, white boards round the windows of wooden houses.
    let round_ = select(0.0, rect(q, mid, h + 0.12), tex == 3); c = mix(c, vec3f(0.68, 0.67, 0.64), round_); n = mix(n, vec3f(0.0, 0.0, 1.0), max(round_, max(sill, open)));
    c = mix(c, vec3f(0.40, 0.41, 0.42), sill); gRough = mix(gRough, 0.45, sill);
    c = mix(c, seen, open); gGlass = glass * open * shutGlass; gRough = mix(gRough, 0.55, open); gLit = mix(gLit, lit, open);
    if (open > 0.5) { N = turned; n = vec3f(0.0, 0.0, 1.0); }
  }
  gColour = max(c, vec3f(0.0));
  gNormal = normalize(N * n.z + T * n.x + B * n.y);
  s0 = glazed(s0, gTint); s0.colour = gColour; s0.metal = gGlass; s0.rough = mix(clamp(gRough, 0.05, 1.0), 0.05, gGlass); s0.shade = gLit; s0.open = gOpen; s0.glow = gGlow;
  s0.normal = normalize(gNormal + gGlass * (vec3f(-facing.z, 0.0, facing.x) * gTilt.x + vec3f(0.0, gTilt.y, 0.0))); return s0;
}
