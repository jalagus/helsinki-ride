// The ground in all its classes, natural rock, and walls of stone, render and brick that belong to it: a port of `groundMaterial` in src/world/surfaces.ts. Change both together.
#include "lib/kind.wgsl"
@group(2) @binding(0) var<uniform> how: Ground;
@group(2) @binding(1) var noise: texture_2d<f32>;
@group(2) @binding(2) var colours: texture_2d_array<f32>;
@group(2) @binding(3) var reliefs: texture_2d_array<f32>;
@group(2) @binding(4) var lumps: texture_2d_array<f32>;
@group(2) @binding(5) var groundMap: texture_2d_array<f32>;
@group(2) @binding(6) var trackMap: texture_2d<f32>;
@group(2) @binding(7) var<storage, read> yards: array<u32>;
#include "kinds/relief.wgsl"
#include "kinds/land.wgsl"
#include "kinds/lawn.wgsl"
#include "kinds/coast.wgsl"

/** The point at hand: its place in the world and what that changes by to the next point across and down; `aBed`. */
var<private> place: vec3f; var<private> gx: vec3f; var<private> gy: vec3f; var<private> bed: vec3f;

fn lot(p: vec2f) -> f32 { var q = fract(vec3f(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
/** Repairs: squares of newer asphalt with a sealed edge. Slope of the edge, how much of it is new, and the tar. */
fn repairs(p: vec2f, px: vec2f, py: vec2f) -> vec4f {
  let q = mat2x2f(0.94, 0.34, -0.34, 0.94) * p / 9.0; let i = floor(q); if (lot(i) < 0.56) { return vec4f(0.0); }
  // Some are trenches, long and narrow.
  let size = select(vec2f(0.5 + 1.3 * lot(i + 3.0), 0.4 + 0.7 * lot(i + 5.0)), vec2f(4.4, 0.30 + 0.35 * lot(i + 5.0)), lot(i + 2.0) > 0.6); let d = (q - i - 0.3 - 0.4 * vec2f(lot(i + 7.0), lot(i + 9.0))) * 9.0; let a = abs(d) - size;
  let e = max(a.x, a.y) + 0.05 * (fleck(p * 0.9, px * 0.9, py * 0.9).g - 0.5); let lip = rise(0.05, 0.0, abs(e)); let out_ = select(vec2f(0.0, sign(d.y)), vec2f(sign(d.x), 0.0), a.x > a.y);
  return vec4f((out_ * mat2x2f(0.94, 0.34, -0.34, 0.94)) * lip * -0.22, rise(0.02, -0.02, e), lip);
}
fn lots(p0: vec3f) -> vec3f { var p = p0; p = fract(p * vec3f(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
/** Rock breaks along three sets of joints into blocks. For a place in the world: where the block's face leans, how far off its nearest neighbour is (0 in the crack), and in side which way that one lies and how much further out it stands. */
const JOINTS = mat3x3f(0.804, 0.139, -0.578, -0.215, 0.974, -0.064, 0.554, 0.176, 0.814);
fn blocks(p: vec3f, n: vec3f, size: vec3f, side: ptr<function, vec4f>, open_: ptr<function, f32>) -> vec4f {
  let q = (p * JOINTS) / size; let base = floor(q - 0.5); var o0 = vec3f(0.0); var o1 = vec3f(0.0); var c0 = vec3f(0.0); var c1 = vec3f(0.0); var d0 = 9.0; var d1 = 9.0;
  for (var k = 0; k < 8; k++) {
    let c = base + vec3f(f32(k & 1), f32((k >> 1) & 1), f32(k >> 2)); let o = c + 0.5 + 0.62 * (lots(c + 41.0) - 0.5); let a = abs(q - o); let d = 0.78 * max(a.x, max(a.y, a.z)) + 0.22 * length(a);
    if (d < d0) { d1 = d0; o1 = o0; c1 = c0; d0 = d; o0 = o; c0 = c; } else if (d < d1) { d1 = d; o1 = o; c1 = c; }
  }
  (*open_) = lots(c0 + c1).y; // the same from both sides
  (*side) = vec4f(normalize(JOINTS * ((o1 - o0) * size)), lots(c1 + 7.0).x - lots(c0 + 7.0).x);
  // Measured along the face, not into it: a joint that runs nearly level with the face would open into a black smear.
  let across = length(cross((*side).xyz, n)); (*open_) *= rise(0.35, 0.60, across);
  return vec4f(JOINTS * (lots(c0 + 19.0) - 0.5), (d1 - d0) * min(size.x, min(size.y, size.z)) / max(across, 0.3));
}
/** What is known of the grass at hand, metres to the nearest other surface and its class. */
var<private> yard: Yard; var<private> brink: vec2f;
/** What keeps the mean of the floor of a wood. */
const EVEN_WOOD = vec3f(1.055, 1.205, 1.135);
/** And of lawn, meadow and wood where there is ground alone. */
const ALONE = array<vec3f, 3>(vec3f(0.965, 0.960, 0.965), vec3f(0.951, 0.965, 0.983), vec3f(0.983, 0.902, 1.015));
/** Mean of the asphalt as painted, and what keeps the mean over all streets where the light was fitted to it. */
const ROAD = vec3f(0.1546, 0.1508, 0.1466); const EVEN = 1.335; const LOST = 0.0165;
/** Metres to the middle of the nearest lane, age of the street and of the path here, and how much cars stand still here (maps/streets.ts); x is 4 or more where no lane is near, below 0 where nobody knows. */
var<private> street: vec4f; var<private> spread: f32;
/** Of what has been cut and laid into the road: metres to the edge of a patch, metres across a seam, its age, what kind of seam. And its irons: metres to a cover, metres along the street to a drain, metres to where wheels go on a path, and 1 under a tree by a street. `wideAt` says how wide a point of the picture is for each. */
struct Laid { cut: f32, seam: f32, age: f32, kind: f32, iron: f32, drain: f32, wheel: f32, shed: f32 }
var<private> laidIn: Laid; var<private> wideAt: vec4f;
fn roadAt(p: vec2f) -> vec4f {
  laidIn = Laid(1.0, 1.0, 0.5, 0.0, 1.0, 1.0, 1.0, 0.0); if (textureNumLayers(groundMap) < 3u) { return vec4f(-1.0, 0.5, 0.5, 0.0); } var q = p - how.near; var span = 128.0; var half_ = 0.0;
  if (max(abs(q.x), abs(q.y)) >= 62.0) { q = p - how.far; span = 640.0; half_ = 0.5; if (max(abs(q.x), abs(q.y)) >= 316.0) { return vec4f(-1.0, 0.5, 0.5, 0.0); } }
  let uv = 0.5 * (vec2f(q.x, -q.y) / span + 0.5);
  if (half_ == 0.0) {
    let a = textureSampleLevel(groundMap, smooth_, uv + vec2f(0.0, 0.5), 2, 0.0); let b = textureSampleLevel(groundMap, smooth_, uv + vec2f(0.5, 0.5), 2, 0.0); let i = vec2i(floor(uv * 2048.0)); let n = textureLoad(groundMap, i + vec2i(0, 1024), 2, 0);
    let seam = select(1.0, a.b - 0.5, n.a > 0.0); let drain = select(1.0, b.b - 0.5, textureLoad(groundMap, i + vec2i(1024, 1024), 2, 0).a > 0.0); laidIn = Laid(a.r - 0.5, seam, n.g, n.a * 255.0, b.r - 0.5, drain, select(1.0, 2.0 * b.g, b.g < 0.5), saturate(2.0 - 2.0 * b.g) * step(0.5, b.g));
  }
  return textureSampleLevel(groundMap, smooth_, uv + vec2f(half_, 0.0), 2, 0.0) * vec4f(4.0, 1.0, 1.0, 1.0);
}
/** How much of a point `wide` metres across a band covers that is `half_` to each side of 0: at any distance as much as there is of it, never more. */
fn band(d: f32, half_: f32, wide: f32) -> f32 { let w = max(wide, 0.002); return saturate((half_ - abs(d)) / w + 0.5) * min(1.0, 2.0 * half_ / w); }
/** Which stone of laid ground a place lies on: the grids of paint/surface.wgsl, counted on over the whole world. */
fn stoneAt(layer: i32, p: vec2f) -> vec2f {
  let uv = p / SPAN[layer].xy; if (layer == PAVER) { var q = uv * vec2f(4.0, 6.0); q.x += 0.5 * wrap1(floor(q.y), 2.0); return floor(q); }
  var q = uv * vec2f(12.0, 13.0); let row = floor(q.y); var h = fract(vec3f(wrap1(row, 13.0), 3.0, wrap1(row, 13.0)) * vec3f(0.1031, 0.1030, 0.0973)); h += dot(h, h.yzx + 33.33); q.x += fract((h.x + h.y) * h.z);
  q.x += 0.10 * sin(uv.x * 6.2832 * 3.0 + wrap1(row, 13.0) * 2.1); q.y += 0.05 * sin(uv.x * 6.2832 * 5.0 + 1.0); return floor(q);
}
fn w_iron(p: vec2f) -> f32 { return lot(floor(p / 1.7) + 4.0); }
const EARTH = vec3f(0.168, 0.132, 0.092);
/** Along the foot of a house: a strip of gravel, which years have mixed with earth and moss. */
fn foot(c: vec3f, k: i32, p: vec2f, px: vec2f, py: vec2f, fine: vec4f, grain: vec4f) -> vec3f {
  let in_ = rise(0.035, 0.0, yard.gravel + 0.10 * (fine.g - 0.35) + 0.03 * (grain.g - 0.5)); if (in_ <= 0.0) { return c; }
  let t = textureSampleGrad(colours, smooth_, p * 0.9, i32(how.layers[5].x), px * 0.9, py * 0.9).rgb; let stone = t * t * vec3f(1.0, 0.98, 0.95) * 1.15; return mix(c, mix(stone, EARTH * (0.5 + grain.b), 0.75 * rise(0.50, 0.64, fine.b * 0.7 + grain.r * 0.3)), in_);
}
/** Twigs on the floor of a wood: how much of a point they cover. Gone where they are finer than a point. */
fn twigs(p: vec2f, wide: f32) -> f32 {
  var o = 0.0; if (wide > 0.012) { return o; }
  for (var k = 0; k < 2; k++) { let q = p / 0.62 + 13.7 * f32(k); let i = floor(q); let one = lot(i + 2.9); if (one > 0.55) { continue; } let a = 6.2832 * lot(i + 7.3); let d = (fract(q) - 0.5) * 0.62; let u = dot(d, vec2f(cos(a), sin(a))); let v = dot(d, vec2f(-sin(a), cos(a))) + 0.05 * u * sin(u * 30.0 + 9.0 * one); let long = 0.10 + 0.16 * lot(i + 5.1);
    o = max(o, band(v, (0.0022 + 0.0045 * one) * (1.0 - 0.5 * abs(u) / long), wide) * step(abs(u), long)); }
  return o * rise(0.012, 0.005, wide);
}
fn strongly(crack: bool) -> f32 { return select(1.0, 0.3, crack); }
struct Skin { colour: vec3f, normal: vec3f, rough: f32, height: f32, open: f32, lit: f32 }
/** Everything about surface 'k' at 'p' metres across it. */
fn skinOf(k: i32, N: vec3f, p0: vec2f, px: vec2f, py: vec2f, e: vec3f, sun: vec3f, away: f32) -> Skin { var p = p0;
  let wall = k == 4 && N.y < 0.5; let layer = select(i32(how.layers[k].x), 9, wall); let laid = k == 3 || (k == 4 && !wall) || k == 15;
  if (k == 18) { p += bed.xy * vec2f(61.0, 47.0); } // no stain or crack runs on from one stone into the next
  let roam = fleck(p * 0.017 + 0.63, px * 0.017, py * 0.017);
  let fit = select(1.0, 1.35, k == 2); // paths are laid with smaller stones
  var s = readSurface(layer, p * fit, px * fit, py * fit, e, sun, away, vec2f(select(roam.r, -1.0, laid)));
  p += s.shift / fit;
  let big = fleck(p * 0.006, px * 0.006, py * 0.006); let mid = fleck(p * 0.045 + 0.37, px * 0.045, py * 0.045); let fine = fleck(p * 0.31, px * 0.31, py * 0.31); let grain = fleck(p * 1.7, px * 1.7, py * 1.7);
  var c = s.colour; var rough = s.rough; var press = 0.0;
  // Relief larger than single stones: dents and wear, clods, split rock.
  let kind = select(select(2, 3, k == 9 || k == 18), 0, layer == ASPHALT);
  let much = select(select(select(select(select(select(select(select(select(select(0.85, 0.45, k == 5), 0.22, k == 10), 0.55, k == 6), 0.0, k == 15 || k == 17), 0.0, k > 17), 0.22, k == 18), 0.10, k == 4 || k == 12), 0.22, k == 3), 1.0, kind == 3), 0.42, kind == 0);
  var bumps = lump(kind, p, px, py) * much; if (k == 18) { bumps.w = 0.0; }
  if (layer == ASPHALT && k != 17) {
    // One shade for a street, by its age: new asphalt is a dark film over all stones; traffic and frost take it off, the stones stand out and go grey, and in the end it cracks. What was cut out and filled in has an age of its own.
    let near_ = rise(56.0, 40.0, away); let filled = saturate(0.5 - laidIn.cut / max(wideAt.x, 0.004)) * near_; let old = mix(select(street.y, street.z, k == 2 || k == 13), laidIn.age, filled); let film = rise(0.34, 0.08, old); let bare_ = rise(0.15, 0.85, old);
    // Smaller copies were made of square roots, which loses a little of the light as the stones run together.
    let size = log2(max(max(length(px), length(py)) * fit * how.fine / 0.00195, 1.0)); c *= 1.0 + LOST * rise(0.5, 4.5, size);
    c = ROAD + (c - ROAD) * mix(0.80, 1.05, bare_); c = mix(c, 0.66 * ROAD + 0.22 * c, film);
    c *= select(select(vec3f(0.97, 0.97, 0.955), vec3f(1.312, 1.283, 1.243), k == 2), vec3f(0.925, 0.925, 0.915), k == 1) * EVEN * mix(0.93, 1.08, bare_) * (1.0 - 0.11 * filled * rise(0.6, 0.1, laidIn.age)) * (1.0 + 0.05 * (big.r - 0.5) + 0.05 * (mid.r - 0.5));
    // Without the map of cuts there are patches here and there; with it, cracks follow the wheels of old streets, seams and frost.
    let known_ = street.x >= 0.0; let worn_ = rise(0.55, 0.80, old) * select(0.6, mix(0.12, 1.0, exp(-pow((street.x - 0.76) / 0.42, 2.0))), known_ && k == 1); var split = lump(1, p, px, py); let fix = select(vec4f(0.0), repairs(p, px, py) * rise(60.0, 30.0, away), k == 1 && !known_);
    split *= worn_ * (1.0 - fix.z); { let part = bumps.xy * 0.35 + split.xy * 1.2 - fix.xy; bumps.x = part.x; bumps.y = part.y; } bumps.w = split.w;
    c *= 1.0 - 0.45 * split.w; c = mix(c, vec3f(0.050, 0.050, 0.053) + 0.35 * c, fix.z * 0.55) * (1.0 - 0.55 * fix.w); rough = mix(rough, 0.55, fix.w * 0.7); s.normal = vec3f(s.normal.xy * mix(0.85, 1.05, bare_), s.normal.z);
    if (known_ && near_ > 0.0 && k != 16) {
      // The edge of a cut is sawn straight and sealed with tar, or left as a thin dark line.
      let sealed = step(0.45, fract(laidIn.age * 37.0)); let ragged = 0.010 * (fine.g - 0.5) + 0.006 * (grain.g - 0.5); var tar = band(laidIn.cut + ragged, mix(0.004, 0.020, sealed), wideAt.x); var gap = tar * (1.0 - sealed); tar *= sealed;
      // A seam between strips runs nearly straight, a crack wanders; some cracks have been sealed.
      let crack = laidIn.kind > 100.5; let shut = laidIn.kind > 200.5; let strong = select(laidIn.kind, laidIn.kind - 100.0, crack) / 100.0 * (1.0 - filled) * rise(0.40, 0.56, fine.b * 0.6 + mid.b * 0.4 + 0.10 * strongly(crack));
      let wander = select(0.014, 0.30, crack) * (fine.r - 0.5) + select(0.006, 0.07, crack) * (grain.r - 0.5); let line = band(laidIn.seam + wander, select(select(0.0035, 0.0045, crack), 0.022, shut), wideAt.y) * (1.0 - filled) * step(0.5, laidIn.kind) * rise(0.48, 0.40, abs(laidIn.seam));
      if (shut) { tar = max(tar, line); } else { gap = max(gap, line * min(strong * 1.3, 1.0)); }
      c = mix(c, vec3f(0.036, 0.036, 0.038), 0.80 * tar * near_); rough = mix(rough, 0.62, 0.8 * tar * near_); s.normal = vec3f(s.normal.xy * (1.0 - 0.7 * tar * near_), s.normal.z); c *= 1.0 - 0.78 * gap * near_; s.open *= 1.0 - 0.5 * gap * near_;
    }
    if (k == 16) {
      // Paint sits on the stones and has worn off their neighbours.
      let worn = rise(0.30, 0.52, s.height * 0.55 + fine.b * 0.35 + mid.g * 0.14 - 0.085 - 0.17 * select(0.0, exp(-pow((street.x - 0.76) / 0.35, 2.0)) - 0.35, street.x >= 0.0));
      c = mix(c, vec3f(0.66, 0.66, 0.64) * (0.80 + 0.20 * grain.b), worn * 0.95); rough = mix(rough, 0.62, worn); s.normal = vec3f(s.normal.xy * 0.7, s.normal.z);
    }
  } else if (k == 17) { c = how.kinds[17].rgb * (0.53 + 0.86 * s.height) * (0.85 + 0.25 * mid.r); }
  else if (layer == TURF || k == 11) {
    // The texture gives the blades, the shared colour gives the lawn its overall tone.
    let tone = greenColour(k, big, mid, fine, grain); let own = c / max(dot(c, vec3f(0.3, 0.6, 0.1)), 0.02);
    let light = clamp(dot(c, vec3f(0.3, 0.6, 0.1)) / 0.115, 0.0, 2.2);
    c = mix(tone, own * dot(tone, vec3f(0.3, 0.6, 0.1)), 0.35) * mix(1.0, light, 0.9 - 0.5 * rise(6.0, 40.0, away)) * 0.92;
    if (k == 6 || k == 0) {
      let n = fleck(p * 0.13 + 0.19, px * 0.13, py * 0.13); let l = lawnAt(place.xz, yard, N.z / max(N.y, 0.3), brink, big, mid, fine, n); c *= l.tint * mix(vec3f(1.0), ALONE[0], unbladed(away));
      // Earth shows in crumbs between the last blades first.
      let bare = rise(0.25, 0.60, l.earth + 0.7 * (0.5 - s.height) * step(0.02, l.earth)); c = mix(c, EARTH * (0.55 + 0.55 * s.height + 0.30 * grain.b), bare * 0.92);
    }
    if (k == 7) {
      // The verge beside streets and houses is cut: no hollows and heaps, but the same plants, so its colour stays that of the meadow.
      let n = fleck(p * 0.13 + 0.19, px * 0.13, py * 0.13); let low = mown(yard, big, mid); let even_ = rise(0.535, 0.575, 0.60 * n.g + 0.28 * fine.b + 0.12 * mid.r);
      c *= mix(vec3f(1.0), mix(vec3f(1.15, 1.05, 1.07), vec3f(0.80, 0.97, 0.91), even_) * (0.88 + 0.28 * n.r), low) * mix(vec3f(1.0), ALONE[1], unbladed(away));
      let earth = 0.8 * rise(0.30, 0.02, yard.worn + 0.4 * (fine.g - 0.5)); c = mix(c, EARTH * (0.55 + 0.55 * s.height + 0.30 * grain.b), earth);
    }
    c = foot(c, k, p, px, py, fine, grain);
    if (k == 0) { c = mix(c, vec3f(0.20, 0.155, 0.105) * (0.5 + s.height), rise(0.54, 0.66, mid.r) * 0.7); }
    rough = 1.0;
  } else if (k == 8) {
    c *= 0.85 + 0.5 * mid.r; c = mix(c, how.kinds[8].rgb * (0.4 + s.height), rise(0.45, 0.65, mid.g) * 0.55);
    // Moss in cushions where it is open or damp, brown needles below the crowns, last year's leaves between; and twigs over all of it.
    let n = fleck(p * 0.13 + 0.19, px * 0.13, py * 0.13); let moss = rise(0.52, 0.575, 0.50 * n.r + 0.30 * fine.g + 0.20 * mid.b + 0.10 * (s.height - 0.5)); let litter = rise(0.46, 0.60, 0.45 * n.b + 0.35 * mid.r + 0.20 * fine.r + 0.16 * yard.shade) * (1.0 - moss);
    c *= mix(vec3f(1.0), vec3f(1.12, 0.90, 0.72), 0.8 * litter); c = mix(c, mix(vec3f(0.050, 0.070, 0.018), vec3f(0.115, 0.125, 0.036), saturate(grain.b * 0.8 + 0.5 * (fine.b - 0.3))) * (0.55 + 0.75 * s.height), 0.72 * moss); c *= EVEN_WOOD * mix(vec3f(1.0), ALONE[2], unbladed(away));
    let far_ = max(length(px), length(py)); c = mix(c, vec3f(0.088, 0.070, 0.052) * (0.6 + 0.8 * grain.g), 0.85 * twigs(p, far_)); c = foot(c, k, p, px, py, fine, grain);
  } else if (k == 9) {
    // Brown-pink granite where it is steep and rain keeps it clean; grey with lichen on top.
    let up = N.y + 0.22 * (mid.b - 0.5) + 0.16 * (fine.g - 0.5); let flat_ = rise(0.50, 0.94, up); let lum = dot(c, vec3f(0.3, 0.6, 0.1));
    c = mix(lum * vec3f(1.02, 0.84, 0.71), lum * vec3f(0.74, 0.73, 0.70), saturate(flat_ * 0.8 + 0.5 * (mid.b - 0.5))) * (0.34 + 0.72 * mid.r);
    // Crystals, down to a millimetre or two.
    { let n_ = 1.0 - rise(4.0, 14.0, away); let g1 = fleck(p * 2.9, px * 2.9, py * 2.9); let g2 = fleck(p * 7.7, px * 7.7, py * 7.7); c *= 1.0 + n_ * ((g1.b - 0.5) * 0.7 + (g2.g - 0.5) * 0.5); s.normal = vec3f(s.normal.xy + n_ * (vec2f(g1.b, g2.b) - 0.5) * 0.5, s.normal.z);
      // The grain of the granite itself, from the same texture as cut stone.
      let n2 = 1.0 - rise(3.0, 11.0, away); if (n2 > 0.0) { let at = p / 1.1; var g = textureSampleGrad(colours, smooth_, at, i32(9.0), px / 1.1, py / 1.1).rgb; g *= g; c *= mix(vec3f(1.0), clamp(g / 0.36, vec3f(0.25), vec3f(1.7)), 0.75 * n2); s.normal = vec3f(s.normal.xy + n2 * (textureSampleGrad(reliefs, smooth_, at, i32(9.0), px / 1.1, py / 1.1).xy * 2.0 - 1.0) * 1.2, s.normal.z); } }
    // Black streaks where water runs down.
    let run = fleck(vec2f(p.x * 0.10 + 0.05 * mid.r, p.y * 0.030) + 0.2, vec2f(px.x * 0.10 + 0.05 * mid.r, px.y * 0.030), vec2f(py.x * 0.10 + 0.05 * mid.r, py.y * 0.030)); c *= 1.0 - (1.0 - flat_) * 0.38 * rise(0.50, 0.74, run.g * 0.75 + fine.g * 0.25);
    if (N.y < 0.72) {
      // Algae follow the water: black curtains that hang from the upper edge, thin and ragged below.
      let thin_ = fleck(vec2f(p.x * 0.42 + 0.10 * fine.r, p.y * 0.022 + 0.6), vec2f(px.x * 0.42, px.y * 0.022), vec2f(py.x * 0.42, py.y * 0.022)); let hang = rise(0.49, 0.62, run.r * 0.55 + thin_.g * 0.36 + 0.10 * grain.g) * rise(0.72, 0.52, N.y);
      c = mix(c, vec3f(0.034, 0.035, 0.031) * (0.6 + 0.9 * grain.b), 0.80 * hang);
    }
    // Lichen: black crusts, and pale ones that spread in rings with a sharp edge.
    let crust = rise(0.47, 0.60, fine.g * 0.55 + mid.b * 0.45); let pale = rise(0.55, 0.585, fine.r * 0.45 + grain.r * 0.25 + mid.g * 0.30);
    c *= mix(1.0, 0.46, crust * (0.35 + 0.65 * flat_)); c = mix(c, vec3f(0.285, 0.280, 0.245) * (0.75 + 0.5 * grain.b), 0.62 * pale); rough = 0.92;
    // Moss in cushions: thick, bright where it is dry, and only where it can hold on.
    let tuft = fleck(p * 5.3, px * 5.3, py * 5.3); let moss = rise(0.50, 0.545, mid.g * 0.42 + big.r * 0.22 + fine.g * 0.24 + 0.16 * (1.0 - s.height) - 0.10 * (1.0 - flat_));
    c = mix(c, mix(mix(vec3f(0.024, 0.034, 0.010), vec3f(0.086, 0.100, 0.026), saturate(0.55 * fine.b + 1.1 * (tuft.g - 0.25))), vec3f(0.135, 0.120, 0.050), 0.55 * rise(0.50, 0.72, big.g * 0.4 + fine.r * 0.6)) * (0.55 + 0.75 * tuft.b), moss * rise(0.42, 0.66, up));
    s.normal = vec3f(s.normal.xy + moss * rise(0.42, 0.66, up) * (vec2f(tuft.g, tuft.b) - 0.5) * 0.9, s.normal.z);
  } else if (k == 12) {
    c *= 0.75 + 0.4 * mid.r;
    // Upright faces: rain has drawn dark streaks down them, and algae hold on in patches.
    if (N.y < 0.5) { let run = fleck(vec2f(p.x * 0.11, p.y * 0.022) + 0.4, vec2f(px.x * 0.11, px.y * 0.022), vec2f(py.x * 0.11, py.y * 0.022)); c *= 0.80 * (1.0 - 0.30 * rise(0.42, 0.78, run.g * 0.6 + run.b * 0.4)); c = mix(c, vec3f(0.090, 0.105, 0.052) * (0.6 + 0.8 * grain.b), 0.30 * rise(0.50, 0.72, mid.g * 0.6 + fine.r * 0.4)); }
  }
  else if (wall) {
    // Upright: coursed granite blocks where it stands in the sea, cast concrete higher up.
    // Below a deck 'p' is a place on the map, not a height: always cast concrete there, and nothing runs down it.
    let side = step(-0.5, N.y); let sea = side * step(p.y, 2.6); let lum = dot(c, vec3f(0.3, 0.6, 0.1)); let run = fleck(vec2f(p.x * 0.13, p.y * 0.025) + 0.4, vec2f(px.x * 0.13, px.y * 0.025), vec2f(py.x * 0.13, py.y * 0.025));
    var q = vec2f(p.x / 1.45, p.y / 0.52); q.x += 0.5 * wrap1(floor(q.y), 2.0) + 0.35 * lot(vec2f(floor(q.y), 2.0)); let id = floor(q); let f = abs(fract(q) - 0.5); let gap = (0.5 - f) * vec2f(1.45, 0.52); let joint = rise(0.016, 0.005, min(gap.x, gap.y) + 0.010 * (fine.g - 0.5)); let one = lot(id + 3.0);
    let poured = mix(vec3f(lum), vec3f(0.31, 0.305, 0.29), 0.72) * (0.80 + 0.30 * mid.r);
    c = mix(poured, mix(c * (0.66 + 0.40 * one), vec3f(0.085, 0.080, 0.070) * (0.6 + grain.b), joint), sea); s.open *= 1.0 - 0.6 * joint * sea;
    let lean = sign(fract(q) - 0.5) * rise2(vec2f(0.045), vec2f(0.012), gap) * 0.35; s.normal = vec3f(s.normal.xy + sea * (lean + 0.10 * vec2f(one - 0.5, lot(id + 8.0) - 0.5)), s.normal.z);
    c *= 1.0 - side * 0.32 * rise(0.42, 0.78, run.g * 0.6 + run.b * 0.4);
  }
  else if (k == 18) {
    // Walls of natural stone, laid stone by stone (north/stonework.ts): 'bed' tells the kind of stone and its shade, or that this is mortar or the dark behind a dry wall.
    let lum = dot(c, vec3f(0.3, 0.6, 0.1)); let mean = vec3f(0.205, 0.198, 0.185);
    if (bed.z > 0.3) {
      let fill = select(vec3f(0.178, 0.172, 0.158) * (0.72 + 0.35 * fine.g + 0.25 * grain.b), vec3f(0.026, 0.024, 0.020) * (0.6 + grain.b), bed.z > 0.4);
      c = mix(fill, mean, select(0.0, rise(90.0, 230.0, away), bed.z > 0.29));
    } else {
      let q = i32(bed.x * 255.0 / 40.0); let tone = select(select(select(select(select(vec3f(1.02, 0.76, 0.64), vec3f(1.20, 1.16, 1.07), q == 4), vec3f(0.70, 0.71, 0.73), q == 3), vec3f(1.08, 0.92, 0.81), q == 2), vec3f(1.04, 0.97, 0.86), q == 1), vec3f(0.94, 0.95, 0.94), q == 0);
      c = mix(vec3f(0.33), vec3f(lum), 0.85) * tone * (bed.y * 2.0) * (0.50 + 0.22 * mid.r) * (0.84 + 0.32 * fine.r);
      // Lichen in pale spots, dirt that rain has left, and moss low down where the stone is dark with damp.
      let pale = rise(0.60, 0.66, fine.r * 0.5 + grain.r * 0.3 + mid.g * 0.2); let moss = rise(0.54, 0.68, mid.g * 0.5 + fine.g * 0.35 + 0.35 * (0.46 - bed.y));
      c = mix(c, vec3f(0.30, 0.295, 0.265) * (0.8 + 0.4 * grain.b), 0.35 * pale); c = mix(c, vec3f(0.062, 0.076, 0.028) * (0.6 + 0.8 * grain.b), 0.50 * moss);
    }
    rough = 0.93;
  }
  else if (k > 18) { let run = fleck(vec2f(p.x * 0.13, p.y * 0.025) + 0.4, vec2f(px.x * 0.13, px.y * 0.025), vec2f(py.x * 0.13, py.y * 0.025)); c *= how.kinds[k].rgb * (select(1.9, 1.75, k == 19)) * (0.86 + 0.24 * mid.r) * (1.0 - 0.20 * rise(0.45, 0.78, run.g * 0.6 + run.b * 0.4)); }
  else if (k == 3 || (k == 4 && !wall)) {
    // No two stones are quite alike: a few came from elsewhere or were put in later, a few have sunk a little. What the joints hold is damp and green where little sun comes and nobody steps.
    let id = stoneAt(layer, p); let seen = rise(0.30, 0.10, max(length(px), length(py))); let one = lot(id + 2.3); let odd = lot(id + 7.1); let lean = vec2f(lot(id + 4.4), lot(id + 9.2)) - 0.5; let joint = 1.0 - rise(0.16, 0.34, s.height);
    let alike = select(0.20, 0.34, k == 3); var tone = 1.0 + alike * (one - 0.5); tone *= select(1.0, 0.80, odd < 0.035); tone *= select(1.0, 1.16, odd > 0.965); tone = mix(1.0, tone, seen);
    c *= select(0.76 + 0.44 * mid.r + 0.2 * (big.r - 0.5), 1.18 + 0.44 * mid.r + 0.2 * (big.r - 0.5), k == 3) * tone * (1.0 + select(0.018, 0.042, k == 3) * seen); c *= mix(vec3f(1.0), vec3f(1.05, 0.985, 0.93), seen * step(0.80, fract(odd * 7.0))); if (k == 3) { rough -= 0.10 * rise(0.4, 0.8, s.height); }
    s.normal = vec3f(s.normal.xy + lean * 0.05 * seen * (1.0 - joint), s.normal.z);
    // Stains under trees and where water stands, and gum and drops on slabs.
    let green_ = rise(0.50, 0.64, mid.g * 0.55 + fine.g * 0.30 + 0.15 * big.g) * joint; c = mix(c, vec3f(0.070, 0.088, 0.032) * (0.6 + 0.8 * grain.b), 0.75 * green_ * seen); c *= 1.0 - 0.14 * rise(0.58, 0.74, mid.b * 0.6 + fine.b * 0.4) * (1.0 - joint);
  }
  else if (k == 5) { let slid = rise(0.986, 0.955, N.y); let lum = dot(c, vec3f(0.3, 0.6, 0.1)); // a bank is crushed grey stone, not stone dust
    c *= vec3f(1.38, 1.32, 1.23) * (0.72 + 0.44 * mid.r + 0.25 * (big.r - 0.5)); c = mix(c, lum * vec3f(1.02, 1.0, 0.97) * (0.62 + 0.40 * mid.r + 0.5 * grain.g), slid);
    // On the shore the waves have washed the sand out and left pebbles as large as fists.
    var washed = rise(1.3, 0.7, place.y + 0.5 * (mid.g - 0.5)); if (washed > 0.0) { washed *= rise(15.0, 6.0, coastAt(place.xz).off); } // low ground inland has never seen a wave
    if (washed > 0.0) {
      let at = p / 4.6 + 0.05 * (mid.gb - 0.5); var stones = textureSampleGrad(colours, smooth_, at, i32(22.0), px / 4.6, py / 4.6); var r2 = textureSampleGrad(reliefs, smooth_, at, i32(22.0), px / 4.6, py / 4.6).xyw;
      // Waves leave no two stones alike: small ones fill the gaps, and here and there large ones stand out above them. One size alone looked like cracked mud.
      let turned = mat2x2f(0.766, 0.643, -0.643, 0.766); let p1 = turned * p / 1.75; let fill = textureSampleGrad(colours, smooth_, p1, i32(22.0), turned * px / 1.75, turned * py / 1.75); var f2 = textureSampleGrad(reliefs, smooth_, p1, i32(22.0), turned * px / 1.75, turned * py / 1.75).xyw; f2 = vec3f((f2.xy * 2.0 - 1.0) * turned * 0.5 + 0.5, f2.z);
      let few = rise(0.44, 0.58, stones.a + 0.55 * (fine.g - 0.5) + 0.35 * (mid.b - 0.5)); stones = mix(fill, stones, few); r2 = mix(f2, r2, few);
      let back = mat2x2f(0.940, -0.342, 0.342, 0.940); let p3 = back * p / 11.5 + 0.31; let big_ = textureSampleGrad(colours, smooth_, p3, i32(22.0), back * px / 11.5, back * py / 11.5); var b2 = textureSampleGrad(reliefs, smooth_, p3, i32(22.0), back * px / 11.5, back * py / 11.5).xyw; b2 = vec3f((b2.xy * 2.0 - 1.0) * back * 0.5 + 0.5, b2.z);
      let out_ = rise(0.60, 0.68, big_.a + 0.9 * (fine.b - 0.56) + 0.5 * (mid.a - 0.5)); stones = mix(stones * vec4f(vec3f(1.0 - 0.35 * rise(0.48, 0.60, big_.a + 0.9 * (fine.b - 0.56) + 0.5 * (mid.a - 0.5))), 1.0), big_, out_); r2 = mix(r2, b2, out_);
      washed *= rise(0.44, 0.62, mid.b * 0.4 + big.g * 0.3 + fine.r * 0.3 + 0.20 * stones.a);
      c = mix(c, stones.rgb * stones.rgb * (0.70 + 0.35 * mid.r) * (0.75 + 0.4 * grain.b), washed); s.normal = normalize(mix(s.normal, vec3f((r2.xy * 2.0 - 1.0) * 1.1, 0.75), washed)); s.open = mix(s.open, r2.z, washed);
    } }
  else if (k == 10) {
    // Dry sand is pale, trodden and damp sand a little darker and browner; needles and grit gather here and there.
    c *= 0.66 + 0.16 * mid.r + 0.12 * (big.r - 0.5) + 0.08 * (fine.g - 0.5); c *= mix(vec3f(1.0), vec3f(0.86, 0.83, 0.78), rise(0.45, 0.72, big.g * 0.5 + mid.g * 0.5));
    c = mix(c, vec3f(0.16, 0.125, 0.085), 0.30 * rise(0.62, 0.76, fine.r * 0.6 + grain.g * 0.4));
    // Grains of quartz and dark mica, seen close by.
    { let n_ = 1.0 - rise(2.0, 9.0, away); let g1 = fleck(p * 4.1, px * 4.1, py * 4.1); let g2 = fleck(p * 11.3, px * 11.3, py * 11.3); c *= 1.0 + n_ * ((g1.b - 0.5) * 0.35 + (g2.a - 0.5) * 0.30); s.normal = vec3f(s.normal.xy + n_ * (vec2f(g2.a, g1.a) - 0.5) * 0.22, s.normal.z); }
    // By the water it is dark, smooth and firm; the highest waves leave a line of weed and twigs.
    let up = place.y + 0.16 * (mid.g - 0.5) + 0.05 * (fine.r - 0.5); let damp = rise(0.34, 0.12, up); // how far the waves reach is for the strip along the sea to say, in surface()
   
    c *= mix(vec3f(1.0), vec3f(0.56, 0.52, 0.47), damp); rough = mix(rough, 0.50, damp); s.normal = vec3f(s.normal.xy * (1.0 - 0.85 * damp), s.normal.z); s.lit = mix(s.lit, 1.0, 0.7 * damp); press = 1.0;
  }
  else { c *= 0.76 + 0.44 * mid.r + 0.2 * (big.r - 0.5); }
  if (kind == 3) { c *= (1.0 - 0.55 * bumps.w) * (0.85 + 2.2 * bumps.z); }
  else if (kind == 2) { c *= clamp(1.0 + 3.5 * bumps.z, 0.55, 1.35) * (1.0 - 0.25 * bumps.w); }
  if (press > 0.0) {
    // Fresh prints and tyre tracks: pressed smooth, darker where damper sand shows, with crumbs along the edge.
    var dent: f32; let w_ = place.xz + 0.007 * (vec2f(fleck(place.xz * 1.6, gx.xz * 1.6, gy.xz * 1.6).g, fleck(place.zx * 1.6, gx.zx * 1.6, gy.zx * 1.6).b) - 0.5); let t = tracks(w_, sun, away, &dent);
    if (t.w > 0.0) { let in_ = rise(0.0, -0.008, dent); s.normal = vec3f(s.normal.xy * (1.0 - 0.6 * in_ * t.w), s.normal.z); s.normal = normalize(vec3f(s.normal.xy - t.xy * 1.5, s.normal.z)); bumps *= 1.0 - in_ * t.w; s.lit = mix(s.lit, 1.0, in_ * t.w * 0.8) * (1.0 - 0.75 * t.z); s.open *= 1.0 - 0.30 * rise(0.0, -0.022, dent); c *= 1.0 - 0.13 * in_ + 5.0 * max(dent, 0.0); }
  }
  s.normal = normalize(vec3f(s.normal.xy - bumps.xy * s.normal.z, s.normal.z)); s.open *= 1.0 - 0.55 * bumps.w;
  var o: Skin; o.colour = max(c, vec3f(0.0)); o.normal = s.normal; o.rough = clamp(rough, 0.05, 1.0); o.height = s.height; o.open = s.open; o.lit = s.lit;
  return o;
}
fn green(k: i32) -> bool { return k == 0 || k == 6 || k == 7 || k == 8 || k == 11 || k == 14; }

fn surface(p0: Point) -> Surface {
  var s0 = plainSurface(p0); let way = p0.way; let class_ = i32(p0.own.x + 0.5); let up_ = turnedAway; /* on a bank that falls away from the viewer the direction of its smooth corners may point away too: turned round it would be a ceiling */ let loose = (looks[p0.look].flags & LOOSE) != 0u;
  place = p0.place; gx = dpdx(way); gy = dpdy(way); bed = p0.more.xyz; street = roadAt(place.xz); spread = min(fwidth(street.x), 4.0); yard = AWAY; brink = vec2f(8.0, -1.0); wideAt = fwidth(vec4f(laidIn.cut, laidIn.seam, laidIn.iron, laidIn.drain)); var face: vec3f;
var N = normalize(up_); var T = vec3f(1.0, 0.0, 0.0); var B = vec3f(0.0, 0.0, 1.0); let even_ = N; var look_ = N;
// Rock shows its broken faces. Laid walls are straight, so their courses follow them; on uneven ground that would swing the pattern about.
if (class_ == 9) { var flat_ = normalize(cross(gx, gy)); flat_ *= sign(dot(flat_, N)); look_ = normalize(mix(N, flat_, rise(0.88, 0.62, dot(N, flat_)))); N = normalize(mix(N, flat_, 0.28)); }
let eye = normalize(way); let away = length(way); var second = 0.0; let laid = class_ == 4 || class_ == 12 || class_ == 3 || class_ == 15 || class_ > 18;
var T2 = T; var B2 = B;
if (laid) { if (abs(N.y) < 0.6) { T = normalize(vec3f(N.z, 0.0, -N.x)); B = vec3f(0.0, 1.0, 0.0); } }
else {
  // Seen from above, from the east or from the south, whichever fits best, with the next best blended in where they meet.
  var w = pow(abs(look_), vec3f(5.0)) * vec3f(1.0, select(1.5, 0.85, class_ == 9), 1.0); w = max(w - min(w.x, min(w.y, w.z)), vec3f(0.0)); w /= w.x + w.y + w.z;
  let a = select(select(2, 0, w.x > w.z), 1, w.y >= w.x && w.y >= w.z); let b = select(select((select(0, 1, w.y > w.x)), (select(2, 1, w.y > w.z)), a == 0), (select(2, 0, w.x > w.z)), a == 1);
  T = select(vec3f(1.0, 0.0, 0.0), vec3f(0.0, 0.0, 1.0), a == 0); B = select(vec3f(0.0, 1.0, 0.0), vec3f(0.0, 0.0, 1.0), a == 1);
  T2 = select(vec3f(1.0, 0.0, 0.0), vec3f(0.0, 0.0, 1.0), b == 0); B2 = select(vec3f(0.0, 1.0, 0.0), vec3f(0.0, 0.0, 1.0), b == 1); second = w[b];
}
let p = vec2f(dot(place, T), dot(place, B)); let px = vec2f(dot(gx, T), dot(gx, B)); let py = vec2f(dot(gy, T), dot(gy, B));
let e = vec3f(dot(eye, T), dot(eye, B), abs(dot(eye, N))); let sun = vec3f(dot(frame.sun, T), dot(frame.sun, B), dot(frame.sun, N));
// The sea bed: the two commonest of sand, rock and gravel at this place, with a ragged border between them.
var base = class_; var next = -1; var gain = 0.0;
if (bed.z > 0.99) {
  let q = fleck(place.xz * 0.09, gx.xz * 0.09, gy.xz * 0.09); let r = fleck(place.xz * 0.6, gx.xz * 0.6, gy.xz * 0.6); var share = vec3f(bed.xy, 1.0 - bed.x - bed.y) + 0.35 * (q.rgb - 0.5) + 0.18 * (r.rgb - 0.5); share *= step(vec3f(0.01), vec3f(bed.xy, 1.0 - bed.x - bed.y));
  base = select(select(5, 9, share.y > share.z), 10, share.x > share.y && share.x > share.z); let most = max(share.x, max(share.y, share.z));
  let rest = vec3f(select(share.x, -9.0, base == 10), select(share.y, -9.0, base == 9), select(share.z, -9.0, base == 5)); let then = max(rest.x, max(rest.y, rest.z));
  gain = 0.5 * rise(0.22, 0.0, most - then); if (gain > 0.0) { next = select(select(5, 9, rest.y == then), 10, rest.x == then); }
}
if (!loose && bed.z < 0.5 && (green(class_) || broad(place.xz) < 0.9)) { yard = yardAt(place.xz); let m = around(place.xz); brink = select(vec2f(max(-turfEnd(m, place.xz), 0.0), f32(class_)), vec2f(turfEnd(m, place.xz), m.y), green(class_) && m.w > 0.5); }
var s = skinOf(base, even_, p, px, py, e, sun, away);
if (next >= 0) { let o = skinOf(next, N, p, px, py, e, sun, away); s.colour = mix(s.colour, o.colour, gain); s.rough = mix(s.rough, o.rough, gain); s.normal = normalize(mix(s.normal, o.normal, gain)); s.open = mix(s.open, o.open, gain); s.lit = mix(s.lit, o.lit, gain); }
if (bed.z > 0.99) {
  // No moss below the water, but mud and sand that fill the gaps between the stones, thickest where it is calm.
  s.colour.g = min(s.colour.g, max(s.colour.r, s.colour.b)); let q = fleck(place.xz * 0.13 + 0.2, gx.xz * 0.13, gy.xz * 0.13); let r = fleck(place.xz * 0.71, gx.xz * 0.71, gy.xz * 0.71);
  let mud = rise(0.34, 0.62, q.r * 0.6 + r.g * 0.4 - 0.22 * (s.height - 0.5)) * mix(0.45, 0.92, rise(0.05, -0.45, place.y));
  s.colour = mix(s.colour * (0.7 + 0.6 * r.b), vec3f(0.155, 0.130, 0.088) * (0.75 + 0.5 * r.r), mud); s.normal = normalize(vec3f(s.normal.xy * (1.0 - 0.8 * mud), s.normal.z)); s.open = mix(s.open, 1.0, 0.8 * mud); s.lit = mix(s.lit, 1.0, 0.8 * mud);
}
// Loose stones lie on the ground: what grows there stops at them. (Three defines USE_INSTANCING in vertex shaders only.)
if (!loose && bed.z < 0.5 && (up_.y > 0.5 || (class_ != 4 && class_ != 12 && class_ < 18))) { // nor does it climb the face of a quay
  if (how.kinds[class_].a > 0.0) {
    var m = around(place.xz); if (i32(m.x) != class_ && i32(m.y) == class_) { m = vec4f(m.y, m.x, 0.0, m.w); } // right on the edge, the map may be a pixel off
    let other = i32(m.y); let end_ = vec4f(m.xy, turfEnd(m, place.xz), m.w);
    // Bridges lie over other ground than their own.
    if (i32(m.x) == class_ && other >= 0 && border(end_, place.xz, 0.0) < 0.75) {
      let o = skinOf(other, N, p, px, py, e, sun, away);
      let soft_ = select(0.16, 0.34, frayed(class_, other)); let f = rise(soft_, -soft_, border(end_, place.xz, 0.55 * (s.height - o.height)));
      s.colour = mix(s.colour, o.colour, f); s.normal = normalize(mix(s.normal, o.normal, f)); s.rough = mix(s.rough, o.rough, f); s.open = mix(s.open, o.open, f); s.lit = mix(s.lit, o.lit, f);
    }
    if (m.w > 0.5 && i32(m.x) == class_ && other >= 0) {
      // Earth and dust gather on hard ground beside green, moss and shade where rock goes into the soil, and grass is worn thin at its edge.
      let g0 = green(class_); let g1 = green(other); let q = fleck(place.xz * 0.23, gx.xz * 0.23, gy.xz * 0.23);
      if (!g0 && g1 && class_ != 9) { s.colour = mix(s.colour, vec3f(0.120, 0.098, 0.068) * (0.6 + 0.8 * q.b), 0.62 * exp(-m.z / 0.22) * rise(0.30, 0.65, q.g)); }
      if (class_ == 9 && g1) { s.colour = mix(s.colour, vec3f(0.060, 0.082, 0.026) * (0.6 + q.b), 0.75 * rise(1.7, 0.1, m.z + 1.6 * (q.r - 0.5)) * rise(0.35, 0.6, q.g + 0.2 * (0.5 - s.height)) * rise(0.55, 0.9, N.y)); s.open *= 1.0 - 0.30 * exp(-m.z / 0.35); }
      // Sand and grit washed to the kerb, and a damp line right in the corner.
      if (class_ == 1 && other == 12) { let q2 = fleck(place.xz * 1.1, gx.xz * 1.1, gy.xz * 1.1); let much_ = saturate(rise(0.28, 0.62, q.r) + 0.5 * laidIn.shed); let reach = 0.14 + 0.62 * much_; let dusty = rise(reach, 0.02, m.z + 0.10 * (q2.g - 0.5)) * rise(0.18, 0.48, q.g + 0.3 * (q2.b - 0.5) + 0.15 * laidIn.shed); s.colour = mix(s.colour, vec3f(0.27, 0.240, 0.198) * (0.6 + 0.8 * q2.b), 0.72 * dusty); s.normal = vec3f(s.normal.xy * (1.0 - 0.5 * dusty), s.normal.z); 
        // What lies in the corner stays wet longest, and is black with what has rotted there: broad under trees and where the water runs to a drain, a mere line elsewhere.
        let wet = 0.065 + 0.24 * much_ * rise(0.30, 0.60, q.b + 0.25 * (q2.r - 0.5)) + 0.10 * laidIn.shed; let dark = exp(-pow(m.z / wet, 2.0)); s.colour = mix(s.colour, vec3f(0.050, 0.043, 0.034) * (0.6 + 0.8 * q2.r), 0.80 * dark); s.rough = mix(s.rough, 0.60, 0.6 * dark); }
      // Grit and crumbs from the path lie in the worn edge, on both sides of it.
      let gutter = class_ == 1 && other == 12; if (away < 16.0 && m.z < 0.6 && (gutter || frayed(class_, other))) { for (var k = 0; k < 2; k++) {
          let c_ = place.xz / (select(0.052, 0.030, k == 0)) + 17.0 * f32(k); let i = floor(c_); let f = fract(c_) - 0.5 - 0.35 * (vec2f(lot(i + 1.7), lot(i + 5.3)) - 0.5); let one = lot(i + 9.1); let size = 0.16 + 0.20 * lot(i + 3.9);
          let stone = step(one, (select(0.30, 0.42, g0)) * exp(-m.z / (select(0.20, 0.13, g0))) * rise(0.30, 0.55, q.b)) * rise(size, size - 0.10, length(f * vec2f(1.0, 0.8 + 0.6 * lot(i + 4.4)))) * rise(16.0, 8.0, away);
          s.colour = mix(s.colour, vec3f(0.190, 0.178, 0.160) * (0.55 + 0.9 * lot(i + 2.2)), stone); s.normal = normalize(vec3f(mix(s.normal.xy, f * 1.6, stone), s.normal.z)); s.lit = mix(s.lit, 1.0, stone);
        }
      }
      if (class_ == 1) {
        // Wheels keep to the same two bands of every lane: on new asphalt they take the dark film off, old asphalt they polish and blacken. Oil drips between them. Without a map of the lanes they are counted from the kerb.
        let w1 = fleck(place.xz * 0.011 + 0.4, gx.xz * 0.011, gy.xz * 0.011); let w2 = fleck(place.xz * 0.05, gx.xz * 0.05, gy.xz * 0.05); let d = broad(place.xz) + 0.35 * (w1.r - 0.5) + 0.10 * (w2.g - 0.5); let mapped_ = street.x >= 0.0;
        let side = select(abs(wrap1(d, 3.4) - 1.73), street.x + 0.16 * (w1.r - 0.5) + 0.08 * (w2.g - 0.5), mapped_); let use_ = select(rise(7.8, 6.6, d) * rise(0.30, 0.55, w1.g * 0.5 + w1.b * 0.2 + 0.18) * rise(140.0, 60.0, away), rise(3.4, 2.4, side), mapped_);
        // A band narrower than a point of the picture goes over into its mean. Nobody drives quite the same line, and where cars wait or turn the bands run out and oil and rubber darken the middle.
        let stop = street.w * f32(mapped_); let uneven = mix(0.45, 1.0, rise(0.34, 0.60, 0.6 * w1.g + 0.4 * w2.b)) * (1.0 - 0.75 * stop);
        let wide = sqrt(0.0784 + 0.25 * spread * spread); let track = use_ * uneven * mix(0.28 / wide * exp(-pow((side - 0.76) / wide, 2.0)), 0.29, rise(0.5, 1.6, spread)); let oil = use_ * mix(0.35, 1.0, stop) * 0.30 / wide * exp(-pow(side / wide, 2.0)) * rise(0.30 - 0.25 * stop, 0.65, w2.r * 0.7 + w1.b * 0.3);
        s.colour *= (1.0 + mix(0.10, -0.13, rise(0.15, 0.55, street.y)) * track) * (1.0 - 0.24 * oil); s.colour = mix(s.colour, vec3f(dot(s.colour, vec3f(0.33))) * vec3f(0.98, 1.0, 1.03), 0.5 * track); s.rough -= 0.12 * track + 0.10 * oil; s.normal = vec3f(s.normal.xy * (1.0 - 0.40 * track), s.normal.z);
        // Hollows near the kerb that dry last.
        let damp = max(rise(0.57, 0.68, w2.r * 0.55 + w1.b * 0.45) * rise(2.6, 0.6, d), f32(other == 12) * rise(0.9, 0.2, m.z + 0.5 * (q.g - 0.5)) * rise(0.5, 0.1, abs(laidIn.drain)) * 0.8); s.colour *= 1.0 - 0.42 * damp; s.rough = mix(s.rough, 0.42, 0.8 * damp); s.normal = vec3f(s.normal.xy * (1.0 - 0.6 * damp), s.normal.z);
      }
      // Cast iron: covers in the lanes, and by the kerb the grates that the gutter runs to. Worn bright where wheels pass, and sunk a little below the asphalt round them.
      if ((class_ == 1 || class_ == 16) && away < 48.0 && min(laidIn.iron, abs(laidIn.drain)) < 0.45) {
        let seen = rise(48.0, 32.0, away); let size = max(length(gx.xz), length(gy.xz)); let bright = 0.75 + 0.5 * w_iron(place.xz);
        let cover = saturate(0.5 - laidIn.iron / max(wideAt.z, 0.004)) * seen; let ring = band(laidIn.iron + 0.045, 0.007, wideAt.z); let rim = band(laidIn.iron, 0.012, wideAt.z) * seen; let stud = abs(fract(place.xz * mat2x2f(0.8, 0.6, -0.6, 0.8) / 0.048) - 0.5); let raised = mix(0.55, rise(0.36, 0.30, max(stud.x, stud.y)), rise(0.030, 0.012, size)) * step(laidIn.iron, -0.05);
        s.colour = mix(s.colour, vec3f(0.118, 0.110, 0.102) * bright * (0.70 + 0.45 * raised) * (1.0 - 0.75 * ring), cover); s.colour *= 1.0 - 0.55 * rim; s.rough = mix(s.rough, 0.58 - 0.12 * raised, cover); s.normal = normalize(vec3f(mix(s.normal.xy, vec2f(0.0), 0.9 * cover), s.normal.z)); s.open *= 1.0 - 0.5 * max(ring * cover, rim);
        if (class_ == 1 && other == 12) {
          let at = vec2f(laidIn.drain, m.z - 0.27); let e = max(abs(at.x), abs(at.y)) - 0.21; let grate = saturate(0.5 - e / max(wideAt.w, 0.004)) * seen; let wide = max(wideAt.w, 0.002); let bar = mix(0.5, saturate((abs(fract(at.x / 0.044) - 0.5) - 0.24) * 0.044 / wide + 0.5), rise(0.040, 0.016, wide)) * step(e, -0.03);
          s.colour = mix(s.colour, mix(vec3f(0.120, 0.108, 0.096) * bright, vec3f(0.010, 0.010, 0.010), bar), grate); s.colour *= 1.0 - 0.45 * band(e, 0.014, wideAt.w) * seen; s.rough = mix(s.rough, 0.6, grate); s.open *= 1.0 - 0.7 * bar * grate; s.normal = normalize(vec3f(s.normal.xy * (1.0 - 0.9 * grate), s.normal.z));
        }
      }
      // Fallen leaves, seeds and catkins: a few anywhere, more where the wind drops them against a kerb.
      if (!g0 && away < 60.0 && class_ != 9 && class_ != 10) {
        let drift = (select(select(0.0, 0.14 * exp(-m.z / 0.30), g1), exp(-m.z / (0.17 + 0.33 * laidIn.shed)), other == 12)) * rise(0.34, 0.58, q.r + 0.22 * laidIn.shed) + 0.008 * rise(0.5, 0.7, q.g) + 0.030 * laidIn.shed * rise(0.3, 0.6, q.g);
        s.colour = mix(s.colour, vec3f(0.105, 0.082, 0.044), 0.30 * drift * rise(14.0, 26.0, away) * rise(60.0, 40.0, away)); // further off their mean
        for (var k = 0; k < 2; k++) {
          if (away > 26.0) { break; } let c_ = place.xz / 0.060 + 31.0 * f32(k); let i = floor(c_); if (lot(i + 6.6) > drift) { continue; } var f = fract(c_) - 0.5 - 0.4 * (vec2f(lot(i + 1.3), lot(i + 8.2)) - 0.5); let a = 6.28 * lot(i + 2.9); f = mat2x2f(cos(a), sin(a), -sin(a), cos(a)) * f;
          let half_ = (0.15 + 0.08 * lot(i + 4.1)) * (1.0 - pow(abs(f.y) / 0.40, 1.6)); let leaf = rise(0.0, -0.03 - (abs(dot(vec2f(cos(a), -sin(a)), gx.xz)) + abs(dot(vec2f(cos(a), -sin(a)), gy.xz))) / 0.060, abs(f.x) - half_) * step(abs(f.y), 0.40) * rise(26.0, 14.0, away); let sort = lot(i + 5.5);
          s.colour = mix(s.colour, (select(select(vec3f(0.085, 0.11, 0.035), vec3f(0.105, 0.075, 0.045), sort < 0.75), vec3f(0.21, 0.145, 0.045), sort < 0.35)) * (0.7 + 0.6 * lot(i + 7.7)) * (1.0 - 0.25 * rise(0.03, 0.0, abs(f.x))), leaf); s.normal = normalize(vec3f(mix(s.normal.xy, vec2f(sign(f.x) * 0.25, 0.1), leaf), s.normal.z)); s.rough = mix(s.rough, 0.7, leaf); s.lit = mix(s.lit, 1.0, leaf);
        }
      }
      // Feet and wheels press the middle of a gravel way hard and pale, and push the loose stones to its sides. Where wheels go it is firmest: two lines where cars have been, one of bicycles on a narrow way.
      if (class_ == 5) {
        let line = exp(-pow((laidIn.wheel + 0.16 * (q.r - 0.5)) / 0.20, 2.0)) * rise(40.0, 24.0, away) * rise(0.93, 0.975, N.y) * rise(0.28, 0.50, q.b); let trod = rise(0.25, 1.3, m.z + 0.9 * (q.g - 0.5)) * rise(0.93, 0.975, N.y);
        s.colour = mix(s.colour, vec3f(0.275, 0.245, 0.200) * (0.72 + 0.35 * s.height + 0.30 * q.b), 0.55 * trod); s.normal = normalize(vec3f(s.normal.xy * (1.0 - 0.45 * trod), s.normal.z));
        s.colour = mix(s.colour, vec3f(0.262, 0.236, 0.196) * (0.84 + 0.24 * s.height), 0.60 * line); s.normal = normalize(vec3f(s.normal.xy * (1.0 - 0.60 * line), s.normal.z)); s.lit = mix(s.lit, 1.0, 0.5 * line);
      }
      if (g0 && !g1 && other != 12) { s.colour = mix(s.colour, vec3f(0.135, 0.108, 0.070) * (0.5 + s.height), 0.70 * exp(-m.z / 0.26) * rise(0.30, 0.58, q.g)); }
    }
  }
}
face = N * s.normal.z + T * s.normal.x + B * s.normal.y;
if (second > 0.12) {
  let p2 = vec2f(dot(place, T2), dot(place, B2));
  let o = skinOf(class_, even_, p2, vec2f(dot(gx, T2), dot(gx, B2)), vec2f(dot(gy, T2), dot(gy, B2)), vec3f(dot(eye, T2), dot(eye, B2), e.z), vec3f(dot(frame.sun, T2), dot(frame.sun, B2), sun.z), away);
  // The higher of the two shows, so that grains stay whole instead of turning into a blur of both.
  let f = rise(0.32, 0.68, second + 0.55 * (o.height - s.height)) * rise(0.12, 0.24, second);
  s.colour = mix(s.colour, o.colour, f); s.rough = mix(s.rough, o.rough, f); s.open = mix(s.open, o.open, f); s.lit = mix(s.lit, o.lit, f); face = mix(face, N * o.normal.z + T2 * o.normal.x + B2 * o.normal.y, f);
}
// Where the rock is steep it is broken, not worn round: faces that lean each their own way, cracks between them, and a shadow wherever the next block stands out towards the sun.
if (class_ == 9 && !loose && bed.z < 0.5 && how.deep > 0.0) {
  let q = fleck(p * 0.11 + 0.21, px * 0.11, py * 0.11); let q2 = fleck(p * 0.83, px * 0.83, py * 0.83); let steep_ = rise(0.86, 0.60, look_.y + 0.24 * (q.r - 0.5)) * rise(70.0, 40.0, away);
  if (steep_ > 0.01) {
    let at = place + 0.22 * (fleck(place.xz * 0.05 + place.y * 0.04, gx.xz * 0.05, gy.xz * 0.05).gbr - 0.5) + 0.012 * (q2.gbr - 0.5); var n1: vec4f; var n2: vec4f; var o1: f32; var o2: f32; let b1 = blocks(at, look_, vec3f(3.3, 1.25, 2.3), &n1, &o1); let b2 = blocks(at + 3.7, look_, vec3f(0.95, 0.40, 0.70), &n2, &o2);
    // Smaller pieces only where the rock is shattered, and not from afar. Most joints are closed and show as a change of face alone.
    let small_ = rise(0.50, 0.62, q.g * 0.7 + q.b * 0.3) * rise(34.0, 16.0, away); let blur = 0.0010 * away; let w1 = 0.003 + 0.024 * rise(0.35, 0.70, q.b) * o1; let split = max(rise(0.50, 0.62, o1) * rise(w1 + 0.003 + blur, w1 - 0.002, b1.w), small_ * 0.85 * rise(0.52, 0.60, o2) * rise(0.007 + blur, 0.001, b2.w));
    let lean = b1.xyz * 0.80 + b2.xyz * 0.62 * small_; face = normalize(face + steep_ * (lean - face * dot(lean, face)));
    let thrown = rise(0.02, 0.40, n1.w) * rise(0.05, 0.45, dot(frame.sun, n1.xyz)) * rise(0.09 * n1.w + 0.006 + blur, 0.09 * n1.w - 0.006 - blur, b1.w) * rise(0.35, 0.60, o1); let thrown2 = small_ * rise(0.02, 0.40, n2.w) * rise(0.05, 0.45, dot(frame.sun, n2.xyz)) * rise(0.05 * n2.w + 0.004 + blur, 0.05 * n2.w - 0.004 - blur, b2.w);
    s.lit *= 1.0 - steep_ * max(0.85 * split, 0.72 * max(thrown, thrown2)); s.open *= 1.0 - steep_ * max(0.45 * split, 0.30 * rise(0.16, 0.0, b1.w) * rise(0.0, 0.3, n1.w));
    // Each face has weathered for its own time; edges that stand out are knocked pale.
    s.colour *= 1.0 + steep_ * (0.30 * b1.x + 0.24 * small_ * b2.y + 0.14 * rise(0.030, 0.010, abs(b1.w - 0.028)) * rise(0.0, -0.3, n1.w)); s.colour = mix(s.colour, vec3f(0.075, 0.062, 0.047) * (0.5 + q2.b), 0.80 * split * steep_); // earth and needles at the bottom
    // Moss and soil hold on in the cracks and on what lies flat enough.
    let moss = steep_ * rise(0.50, 0.66, q.b * 0.6 + q2.g * 0.4) * max(rise(0.12, 0.02, b1.w) * rise(0.5, 0.7, o1) * 0.85, rise(0.62, 0.80, face.y));
    s.colour = mix(s.colour, vec3f(0.050, 0.068, 0.018) * (0.5 + 1.3 * q2.b), moss); s.rough = mix(s.rough, 1.0, moss);
  }
}
// The waterline, as far up as waves and ice reach, which an open shore has higher than a sheltered one.
if (place.y < 2.6) {
  let coast = coastAt(place.xz); let near_ = rise(15.0, 6.0, coast.off);
  if (near_ > 0.0) {
    let wall = abs(N.y) < 0.5; var q = fleck((place.xz + place.y * 0.7) * 0.19, (gx.xz + gx.y * 0.7) * 0.19, (gy.xz + gy.y * 0.7) * 0.19); var q2 = fleck((place.xz + place.y) * 1.3, (gx.xz + gx.y) * 1.3, (gy.xz + gy.y) * 1.3); if (wall) { q = fleck(p * vec2f(0.37, 0.19), px * vec2f(0.37, 0.19), py * vec2f(0.37, 0.19)); q2 = fleck(p * 1.7, px * 1.7, py * 1.7); }
    let e = select(coast.open, max(coast.open, 0.55), wall); /* ships keep the water by a quay moving */ /* spray runs up a flat back further than up a steep one */ let h = place.y + select(0.09 * coast.off, 0.0, wall) + select(mix(0.14, 0.34, e), 0.14, wall) * (q.g - 0.5) + 0.12 * (q2.g - 0.5); let stone_ = class_ == 9 || wall; let grey = dot(s.colour, vec3f(0.3, 0.5, 0.2));
    if (stone_) {
      // From the water up: a skin of green and brown algae, dark wet stone, then a band that ice and spray keep bare and pale. Only above it lichen and moss hold on.
      if (class_ == 9) { let bare = near_ * rise(mix(0.56, 0.86, e), mix(0.42, 0.60, e), h); s.colour = mix(s.colour, mix(vec3f(grey), vec3f(0.238, 0.207, 0.172), 0.62) * (0.80 + 0.40 * q2.b), 0.88 * bare); }
      let wet = near_ * rise(mix(0.34, 0.50, e), mix(0.24, 0.38, e), h); s.colour *= mix(vec3f(1.0), mix(vec3f(0.27, 0.26, 0.235), vec3f(0.85), rise(0.02, -0.07, place.y)), wet); s.rough = mix(s.rough, 0.70, wet); // smoother, it would mirror the sky from every dent and turn pale instead of dark
     
      let grown = near_ * rise(mix(0.19, 0.42, e), mix(0.06, 0.17, e), h) * rise(0.22, 0.46, 0.5 * q.r + 0.5 * q2.r) * mix(0.45, 1.0, rise(-0.12, 0.0, place.y)); s.colour = mix(s.colour, mix(vec3f(0.046, 0.054, 0.016), vec3f(0.052, 0.040, 0.018), rise(0.4, 0.6, q.b)) * (0.5 + q2.b), 0.85 * grown);
    } else if (class_ != 10) {
      if (green(class_) && !loose) {
        // A lawn does not end at the water like a cut carpet: a strip of bare earth, washed stones and sedge lies between.
        let w = strandAt(place.xz, place.y, coast, fleck(place.xz * 0.045 + 0.37, gx.xz * 0.045, gy.xz * 0.045), fleck(place.xz * 0.31, gx.xz * 0.31, gy.xz * 0.31));
        if (w.strip > 0.0) {
          let earth = mix(EARTH * (0.55 + 0.7 * q2.b + 0.3 * (q.r - 0.5)), vec3f(0.060, 0.070, 0.026) * (0.5 + q2.r), 0.55 * w.sedge); s.colour = mix(s.colour, earth, w.strip); s.normal = normalize(vec3f(s.normal.xy * (1.0 - 0.5 * w.strip), s.normal.z)); face = mix(face, N, 0.5 * w.strip);
          for (var k = 0; k < 2; k++) {
            let size = select(0.085, 0.23, k == 1); let c_ = mat2x2f(0.85, 0.53, -0.53, 0.85) * place.xz / size + 11.0 * f32(k); let i = floor(c_); let f = fract(c_) - 0.5 - 0.30 * (vec2f(lot(i + 1.7), lot(i + 5.3)) - 0.5); let r = 0.24 + 0.20 * lot(i + 3.9); let blur = clamp(away * 0.0012 / size, 0.02, 0.5);
            let there = w.strip * step(lot(i + 9.1), (select(0.85, 0.34, k == 1)) * w.stones * (0.35 + 0.65 * rise(1.6, 0.2, coast.off))) * (1.0 - 0.7 * w.sedge); let d = length(f * vec2f(1.0, 0.75 + 0.5 * lot(i + 4.4))); let lies = there * rise(r + blur * 0.5, r - blur * 0.5, d);
            s.colour = mix(s.colour * (1.0 - 0.35 * there * rise(r + 0.16, r, d)), mix(vec3f(0.235, 0.220, 0.200), vec3f(0.170, 0.128, 0.110), lot(i + 6.4)) * (0.55 + 0.75 * lot(i + 2.2)), lies); let out_ = f * (1.5 / r) * 0.5 * lies * rise(40.0, 15.0, away); face = normalize(face + T * dot(vec3f(out_.x * 0.85 + out_.y * 0.53, 0.0, -out_.x * 0.53 + out_.y * 0.85), T) + B * dot(vec3f(out_.x * 0.85 + out_.y * 0.53, 0.0, -out_.x * 0.53 + out_.y * 0.85), B)); s.lit = mix(s.lit, 1.0, lies); s.rough = mix(s.rough, 0.8, lies);
          }
        }
      }
      s.colour *= mix(1.0, 0.58, near_ * rise(0.30, 0.05, place.y + 0.12 * (q2.g - 0.5)) * rise(-0.12, 0.0, place.y)); s.rough = mix(s.rough, 0.45, near_ * rise(0.20, 0.03, place.y));
    } else if (!loose) {
      // Sand: dark and firm as far as the last waves ran, and a broken line of weed, reed and twigs where the highest of them turned.
      let reach = 1.9 + 0.9 * (q.g - 0.5); let damp = near_ * rise(reach + 0.25, reach - 0.25, coast.off) * rise(-0.10, 0.02, place.y); s.colour *= mix(vec3f(1.0), vec3f(0.50, 0.46, 0.40), damp); s.rough = mix(s.rough, 0.66, damp);
      // Bladder wrack gone brown, reed and bark, in loose tufts along the last line of the waves and thinner along an older one.
      let d1 = coast.off - reach - 0.28 - 0.25 * (q2.b - 0.5); let d2 = d1 - 1.1 - 0.8 * (q.b - 0.5); let tufts = fleck(place.xz * 0.21 + 0.7, gx.xz * 0.21, gy.xz * 0.21); let clump = near_ * (0.85 * exp(-d1 * d1 / 0.030) * rise(0.44, 0.56, tufts.g) + 0.20 * exp(-d2 * d2 / 0.050) * rise(0.50, 0.60, tufts.b));
      if (clump > 0.01) {
        s.colour = mix(s.colour, vec3f(0.115, 0.086, 0.050), 0.40 * clump * rise(9.0, 20.0, away)); // further off their mean
        for (var k = 0; k < 3; k++) {
          if (away > 20.0) { break; } let size = select(select(0.042, 0.070, k == 1), 0.022, k == 2); let c_ = place.xz / size + 23.0 * f32(k); let i = floor(c_); if (lot(i + 6.1) > clump * select(1.0, 0.45, k == 1)) { continue; } var f = fract(c_) - 0.5 - 0.3 * (vec2f(lot(i + 1.9), lot(i + 8.8)) - 0.5); let a = 6.28 * lot(i + 3.7); f = mat2x2f(cos(a), sin(a), -sin(a), cos(a)) * f; f.x += 0.5 * f.y * f.y * (lot(i + 5.2) * 4.0 - 2.0);
          let slim = 0.07 + 0.15 * lot(i + 4.9); let blur = clamp(0.0012 * away / size, 0.02, 0.3); let bit = rise(blur, -blur, abs(f.x) - slim * (1.0 - pow(abs(f.y) / 0.46, 2.0))) * step(abs(f.y), 0.46) * rise(20.0, 9.0, away);
          s.colour = mix(s.colour * (1.0 - 0.25 * bit), mix(vec3f(0.088, 0.062, 0.034), vec3f(0.215, 0.165, 0.098), step(0.55, lot(i + 7.3))) * (0.6 + 0.8 * lot(i + 2.6)), bit); s.rough = mix(s.rough, 0.85, bit); s.lit = mix(s.lit, 1.0, bit);
        }
      }
    }
  }
  // What lies in the water shines from the surface alone, not by itself.
  s.rough = mix(s.rough, 1.0, rise(0.01, -0.05, place.y) * max(near_, step(0.99, bed.z)));
}
var c = s.colour;
if (loose) { c *= p0.colour / max(how.kinds[class_].rgb, vec3f(1e-3)); } // boulders, each its own shade
  s0.colour = c; s0.rough = s.rough; s0.shade = s.lit; s0.open = mix(1.0, s.open, 0.9); s0.normal = normalize(face);
  return s0;
}
