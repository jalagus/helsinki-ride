// Finds out what grows round the viewer: every plant of every ring looks up its ground, and whatever is alive and in view goes into a list. It began as the vertex shader in src/world/grass.ts, which keeps its even lawns; what kinds/lawn.wgsl says of them is only here, and so are herbs, ferns and tall flowers.
// Whoever walks or rides there presses the blades down.
#include "lib/world.wgsl"
#include "lib/dots.wgsl"
#include "plants/blade.wgsl"
#include "kinds/land.wgsl"
#include "kinds/lawn.wgsl"
#include "kinds/coast.wgsl"
/** `mid`, `half`, `grid`, `size`: middle, half width and mesh of the heights. `bores`: two rows each, as in src/world/lamplight.ts. `treads`: feet and wheels, x, y, z, radius. */
struct Field { mid: vec2f, half: f32, grid: f32, size: f32, treading: u32, bores: array<vec4f, 32>, treads: array<vec4f, 16> }
@group(0) @binding(0) var<uniform> frame: Frame;
@group(0) @binding(1) var smooth_: sampler;
@group(1) @binding(0) var<uniform> how: Ground;
@group(1) @binding(1) var noise: texture_2d<f32>;
@group(1) @binding(2) var groundMap: texture_2d_array<f32>;
@group(1) @binding(3) var trackMap: texture_2d<f32>;
@group(1) @binding(4) var<uniform> field: Field;
@group(1) @binding(5) var heights: texture_2d<f32>; // every `grid` metres
@group(1) @binding(6) var fineHeights: texture_2d<i32>; // what to add every metre, cm
@group(1) @binding(7) var cutAt: texture_2d<u32>; @group(1) @binding(8) var cuts: texture_2d<i32>; // retaining walls: `walls` in src/world/grass.ts
@group(1) @binding(9) var<storage, read> yards: array<u32>;
@group(2) @binding(0) var<uniform> ring: Ring;
@group(2) @binding(1) var<storage, read_write> blades: array<Blade>;
/** Two draws of five numbers each; the second of each is how many blades. Then how many each would have had, had there been room. */
@group(2) @binding(2) var<storage, read_write> draws: array<atomic<u32>, 12>;
var<private> gx: vec3f; var<private> gy: vec3f; // no width: the finest pictures

fn green(k: i32) -> bool { return k == 0 || k == 6 || k == 7 || k == 8 || k == 11 || k == 14; }
fn h1(p: vec2f) -> f32 { var q = fract(vec3f(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
fn seen(p: vec2f) -> vec4f { return textureSampleLevel(noise, smooth_, p, 0.0); }
fn cm(i: vec2i) -> f32 { return f32(textureLoad(fineHeights, i, 0).r); }
fn across(a: f32, b: f32, c: f32, d: f32, f: vec2f) -> f32 { return select(a + f.y * (c - a) + f.x * (d - c), a + f.x * (b - a) + f.y * (d - b), f.x > f.y); }
fn fineAt(p: vec2f) -> f32 {
  let u = p - field.mid + field.half; let f = fract(u); let i = vec2i(u); var a = cm(i); var b = cm(i + vec2i(1, 0)); var c = cm(i + vec2i(0, 1)); var d = cm(i + vec2i(1, 1));
  let g = i32(field.grid); let big = i / g; let block = i32(textureLoad(cutAt, clamp(big, vec2i(0), vec2i(i32(field.size) - 2)), 0).r);
  if (block > 0) {
    let into = i - big * g; let o = ((block - 1) * g * g + into.y * g + into.x) * 2; let l = vec4f(textureLoad(cuts, vec2i(o % 1024, o / 1024), 0)) / 1024.0;
    if (any(l != vec4f(0.0))) {
      // Beside a wall: corners beyond it are taken as this side sees them.
      let far = vec4f(textureLoad(cuts, vec2i((o + 1) % 1024, (o + 1) / 1024), 0)); let way = l.zw - l.xy; let at = vec2f(into) - l.xy; let here = way.x * (at.y + f.y) - way.y * (at.x + f.x) > 0.0;
      if ((way.x * at.y - way.y * at.x > 0.0) != here) { a = far.x; } if ((way.x * at.y - way.y * (at.x + 1.0) > 0.0) != here) { b = far.y; }
      if ((way.x * (at.y + 1.0) - way.y * (at.x + 1.0) > 0.0) != here) { d = far.z; } if ((way.x * (at.y + 1.0) - way.y * at.x > 0.0) != here) { c = far.w; }
    }
  } return 0.01 * across(a, b, c, d, f);
}
fn coarse(p: vec2f) -> f32 {
  let u = clamp((p - field.mid + field.half) / field.grid, vec2f(0.0), vec2f(field.size - 1.001)); let i = vec2i(u);
  return across(textureLoad(heights, i, 0).r, textureLoad(heights, i + vec2i(1, 0), 0).r, textureLoad(heights, i + vec2i(0, 1), 0).r, textureLoad(heights, i + vec2i(1, 1), 0).r, fract(u));
}
/** Close to the mouth of an underpass, where the ground is cut away? */
fn byMouth(p: vec2f) -> bool {
  for (var i = 0; i < 16; i++) {
    let a = field.bores[i * 2]; let b = field.bores[i * 2 + 1]; if (b.x <= 0.5) { continue; } let d = p - a.xy; let q = vec2f(dot(d, a.zw), abs(dot(d, vec2f(-a.w, a.z)))); let s = min(q.x, b.x - q.x);
    if (s > -2.7 && ((s < 2.6 && q.y < b.y + 0.42) || (s < 0.4 && s > -0.2 && q.y < b.y + 1.6))) { return true; }
  } return false;
}
fn windAt(p: vec2f, t: f32) -> vec2f { return vec2f(sin(t * 1.3 + p.x * 0.35 + p.y * 0.2), cos(t * 1.1 + p.y * 0.3)) * 0.16 + (seen(p * 0.012 - t * 0.03).rg - 0.5) * 0.9; }

@compute @workgroup_size(8, 8) fn grow(@builtin(global_invocation_id) id: vec3u) {
  if (any(id.xy >= vec2u(ring.side))) { return; } let cell = vec2f(id.xy) - f32(ring.side) * 0.5 + floor(frame.eye.xz / ring.step);
  // First what needs no pictures: too far, too near, out of view.
  let off = (cell + 0.5) * ring.step - frame.eye.xz; let about = length(off); if (about > ring.ends + ring.step || about < ring.begins * 0.55 - ring.step) { return; }
  let middle = vec3f(off.x, coarse((cell + 0.5) * ring.step) + 1.0 - frame.eye.y, off.y); for (var i = 0; i < 4; i++) { if (dot(frame.sides[i].xyz, middle) < -1.6 - ring.step) { return; } }
  gx = vec3f(1e-6); gy = vec3f(1e-6); for (var b = 0u; b < min(ring.blades, 16u); b++) { one(cell, f32(b)); }
}

fn one(cell: vec2f, b: f32) {
  let root = (cell + vec2f(h1(cell + b * 13.7), h1(cell.yx + 71.3 + b * 5.1))) * ring.step; let away = distance(root, frame.eye.xz); var m = around(root); if (m.w < 0.5) { return; } m.z = turfEnd(m, root);
  let edge = border(m, root, 0.0); let kind = i32(select(m.x, m.y, edge < 0.0)); if (kind != 6 && kind != 0 && kind != 7 && kind != 8 && kind != 11 && kind != 14) { return; }
  let r0 = h1(cell * 1.7 + b * 3.3); let r1 = h1(cell.yx * 2.3 + b * 7.7); let big = seen(root * 0.006); let mid = seen(root * 0.045 + 0.37); let fine = seen(root * 0.31); let ground = fineAt(root) + coarse(root);
  var tall = 0.0; var thin = 0.0045; var lean = 0.25 + 0.55 * r0; var begins = 0.0; var stalk = false;
  // Length of a leaf that lies out from its stem, for what is not grass; how steeply it rises; what blooms there.
  var leaf = 0.0; var rises = 0.0; var deep = 0.22; let f = h1(cell + 5.5 + b); var bloom = vec3f(0.0); var own = vec3f(1.0); let r2 = h1(cell + 3.1 + b * 2.0);
  var keep_ = 0.0; var verge = 0.0; var lies = vec2f(0.0); var flower = 0; var narrow = false; var frond = -1.0;
  let yard = yardAt(root); var lawn: Lawn; let beside = i32(select(m.y, m.x, edge < 0.0));
  if (kind == 6 || kind == 0) {
    let n = seen(root * 0.13 + 0.19); lawn = lawnAt(root, yard, coarse(root - vec2f(0.0, 0.75)) / 1.5 - coarse(root + vec2f(0.0, 0.75)) / 1.5, vec2f(abs(m.z), f32(beside)), big, mid, fine, n);
    if (lawn.earth * 1.25 > r2 + 0.12) { return; } own *= lawn.tint;
  }
  // Little comes up through the gravel along a house: a dandelion, a tuft.
  if (yard.gravel < 0.03 - 0.10 * (fine.g - 0.35) && r2 > 0.05) { return; } if (kind == 7 && yard.worn + 0.4 * (fine.g - 0.5) < 0.16 * (r2 + 0.6)) { return; }
  if (kind == 6) {
    tall = (0.045 + 0.06 * r0) * (0.72 + 0.62 * mid.b) * (1.0 + 0.55 * lawn.coarse - 0.25 * lawn.dry - 0.55 * lawn.moss);
    // Grass comes in tufts, and some are ahead of the others.
    let id = floor(root * 5.3); let ahead = h1(id + 1.9); tall *= 0.78 + 0.35 * ahead + 0.5 * step(0.93, ahead); own *= 0.88 + 0.24 * h1(id + 8.4);
    // Clover: three round leaves low down, where it has taken over.
    if (r1 < 0.72 * lawn.clover) { leaf = 0.0075 + 0.003 * r0; rises = 0.05 + 0.2 * r2; tall = 0.025 + 0.045 * r2; own *= vec3f(0.92, 1.05, 0.95); }
    // What the mower goes round stands long, and leans every way.
    let left = rise(0.46, 0.14, yard.kept + 0.16 * (r1 - 0.5) + 0.45 * (fine.r - 0.5)); if (leaf == 0.0) { tall = mix(tall, (0.13 + 0.27 * r0) * (0.55 + 0.9 * mid.r), left); lean = mix(lean, 0.30 + 0.5 * r1, left); thin = mix(thin, 0.0068, left); }
    if (left > 0.6 && f > 0.55 && f < 0.63 && leaf == 0.0) { stalk = true; tall = 0.32 + 0.30 * r0; thin = 0.0030; lean = 0.10 + 0.25 * r1; }
    // Daisies, dandelions and white clover, each in its own patches.
    let patch_ = big.b * 0.5 + mid.g * 0.5; if (f > 0.9965 - 0.016 * rise(0.52, 0.66, patch_)) { leaf = 0.011; rises = 0.1; tall = 0.07 + 0.04 * r0; bloom = select(select(vec3f(0.52, 0.47, 0.42), vec3f(0.66, 0.46, 0.02), mid.r > 0.5), vec3f(0.62, 0.62, 0.56), fine.g > 0.52); own = vec3f(1.0); }
  } else if (kind == 0) { tall = (0.05 + 0.09 * r0) * step(0.35, mid.r + 0.3 * r1); }
  else if (kind == 7) {
    // Beside streets and houses it is cut a few times a summer, and along every path by the width of one machine; what grows there is a verge, a hand high. Further off it stands.
    let n = seen(root * 0.13 + 0.19); keep_ = max(mown(yard, big, mid), 0.85 * rise(1.9, 1.0, broad(root) + 0.9 * (fine.g - 0.5) + 0.8 * (mid.g - 0.5)) * step(0.5, f32(!green(beside))));
    tall = (0.12 + 0.46 * r0 * r0 + 0.10 * r1) * (0.35 + 1.25 * rise(0.30, 0.72, mid.r * 0.55 + fine.g * 0.45));
    // It grows in tussocks, higher in the middle of each; above them stand single stalks with a loose head.
    let id = floor(root * 2.6); let mid_ = (id + 0.25 + 0.5 * vec2f(h1(id + 2.2), h1(id + 6.1))) / 2.6; let tuft = rise(0.30, 0.04, distance(root, mid_)); tall *= 0.70 + 0.65 * tuft; lean *= 1.25 - 0.45 * tuft;
    // Where deer have lain or a shower has come down it lies flat, all one way.
    let flat_ = rise(0.625, 0.66, 0.6 * n.r + 0.4 * mid.b) * (1.0 - keep_); if (flat_ > 0.0) { tall *= 1.0 - 0.35 * flat_; lean = mix(lean, 1.25, flat_); lies = flat_ * 0.9 * normalize(seen(root * 0.02).rb - 0.5 + 1e-3); }
    // Each patch has grasses of its own: fine fescue, stiff cocksfoot, hair grass in pale clouds.
    let sort = n.b + 0.25 * (fine.r - 0.5); if (sort < 0.45) { thin = 0.0030; tall *= 0.82; } else if (sort > 0.56) { thin = 0.0066; lean *= 0.7; tall *= 1.12; }
    let cut = 1.0 - keep_; verge = (0.060 + 0.085 * r0 + 0.03 * r1) * (0.75 + 0.5 * n.g) * (0.75 + 0.6 * tuft);
    // `each`: the share of plants that makes one to the square metre, in whichever ring; fewer far off, where each is larger.
    let each = ring.step * ring.step / f32(ring.blades) / clamp(away / 7.0, 1.0, 6.0);
    // Tall flowers in companies: cow parsley where it is half shady or damp, willowherb where the ground was once broken.
    let parsley = rise(0.54, 0.62, 0.55 * n.g + 0.30 * mid.g + 0.15 * big.r + 0.12 * yard.shade) * cut; let herb = rise(0.585, 0.63, 0.65 * mid.b + 0.35 * n.a) * cut;
    if (f < min(5.0 * each, 0.15) * parsley) { flower = 1; tall = (0.55 + 0.45 * r0) * (0.75 + 0.5 * mid.r); }
    else if (f > 0.55 && f < 0.55 + min(11.0 * each, 0.25) * herb) { flower = 2; stalk = true; tall = (0.60 + 0.60 * r0) * (0.7 + 0.6 * mid.a); thin = 0.0050; lean = 0.03 + 0.10 * r1; }
    else if (r2 < 0.30 * herb) { leaf = 0.040 + 0.02 * r0; rises = 0.55; tall = (0.15 + 0.65 * r1); own = vec3f(0.52, 0.72, 0.50); narrow = true; }
    else if (r2 < 0.16 * parsley) { leaf = 0.045 + 0.02 * r0; rises = 0.5; tall = 0.10 + 0.25 * r1; own = vec3f(0.57, 0.78, 0.48); }
    else if (f > 0.86 && f < 0.86 + min(28.0 * each, 0.10) * cut && mid.r > 0.40) { stalk = true; tall = (0.55 + 0.45 * r0) * (0.6 + 0.6 * mid.r); thin = 0.0030; lean = 0.10 + 0.22 * r1; if (sort > 0.56) { tall *= 1.12; } else if (sort > 0.5) { thin = 0.0042; lean += 0.2; } }
    own *= EVEN_MEADOW; if (leaf == 0.0 && flower == 0) { tall = mix(tall, min(tall, verge), keep_); } else { tall *= 1.0 - keep_; }
  } else if (kind == 8) {
    // On low, damp ground tall herbs: meadowsweet, nettles, raspberry and goutweed in thickets, some in white flower.
    let damp = rise(7.5, 3.5, ground) * rise(0.45, 0.62, mid.g * 0.50 + big.r * 0.30 + fine.b * 0.22);
    // Elsewhere bilberry in low cushions, and thin grass where the light gets through.
    let berry = rise(0.50, 0.56, mid.b * 0.6 + big.g * 0.25 + fine.g * 0.2);
    let n = seen(root * 0.13 + 0.19); let lingon = rise(0.53, 0.57, 0.55 * n.r + 0.30 * mid.r + 0.15 * fine.b) * (1.0 - damp);
    let id = floor(root / 1.15); let heart = (id + 0.25 + 0.5 * vec2f(h1(id + 3.3), h1(id + 6.6))) * 1.15; let grows = h1(id + 1.2) < 0.60 * rise(0.50, 0.60, 0.6 * mid.g + 0.4 * big.r + 0.05 * yard.shade); let fern = select(-1.0, distance(root, heart), grows && distance(root, heart) < 0.24);
    if (h1(cell + 9.7 + b) < damp * 0.8) {
      // Each square metre or so has a herb of its own: goutweed with broad pale leaves, nettles dark and upright, raspberry, or grass.
      let w = root * 0.85 + 1.3 * (fine.rb - 0.5) + 2.0 * (mid.rb - 0.5); let sort = h1(floor(w) + 2.7); deep = 0.55; tall = (0.30 + 0.55 * fine.g + 0.25 * mid.r) * (0.25 + 0.75 * sqrt(r2)); rises = 0.10 + 0.9 * r1;
      if (sort < 0.30) { leaf = (0.030 + 0.028 * r0) * (0.8 + 0.6 * mid.b); tall *= 0.62; rises *= 0.5; own = mix(vec3f(0.70, 0.84, 0.46), vec3f(0.92, 0.98, 0.52), r0); }
      else if (sort < 0.52) { leaf = 0.026 + 0.022 * r0; narrow = r1 > 0.3; tall *= 1.20; own = mix(vec3f(0.44, 0.62, 0.38), vec3f(0.62, 0.74, 0.42), r0); }
      else if (sort < 0.76) { leaf = 0.015 + 0.020 * r0 * r0; tall *= 0.85; own = mix(vec3f(0.54, 0.68, 0.44), vec3f(0.90, 0.88, 0.52), 0.6 * fine.r + 0.4 * r0); }
      else { tall *= 0.75; thin = 0.0060; lean = 0.5 + 0.5 * r1; own = vec3f(0.95, 1.0, 0.66); }
      if (f > 0.975 && r2 > 0.6) { bloom = vec3f(0.46, 0.46, 0.38); leaf = 0.030; rises = 0.1; tall *= 1.2; }
    }
    // Ferns stand alone or a few together, each a crown of fronds that lean outwards.
    else if (fern > 0.0 && ring.step < 0.3) { if (fern < 0.10 + 0.05 * r0 && r1 < 0.55) { let out_ = root - heart; frond = fract(atan2(-out_.x, out_.y) / 6.2832 + 0.06 * (r0 - 0.5) + 1.0); leaf = (0.17 + 0.10 * r2) * (0.75 + 0.5 * h1(id + 4.4)); tall = 0.06 + 0.08 * r0; rises = 0.75 + 0.75 * r2; own = mix(vec3f(0.62, 0.92, 0.42), vec3f(0.95, 1.10, 0.50), h1(id + 9.1)); } else { return; } }
    // Under close crowns little grows: needles and moss.
    else if (r2 < 0.85 * rise(0.35, 0.8, yard.shade + 0.5 * (mid.g - 0.5)) * rise(0.66, 0.50, n.g)) { return; }
    // Lingonberry: small stiff leaves that shine, a hand high, on dry knolls.
    else if (r1 < lingon) { leaf = 0.0095 + 0.004 * r0; rises = 0.45; tall = 0.03 + 0.11 * r2 * (0.5 + fine.b); own = mix(vec3f(0.46, 0.66, 0.40), vec3f(0.74, 0.86, 0.46), r0); deep = 0.10; }
    else if (r1 < berry) { leaf = 0.013 + 0.012 * r0; rises = 0.25 + 0.4 * r1; tall = 0.05 + 0.30 * berry * (0.35 + 0.75 * fine.b) * r2; own = mix(vec3f(0.62, 0.84, 0.44), vec3f(0.95, 1.05, 0.52), r0); }
    else { tall = (0.10 + 0.20 * r0) * step(0.62, fine.r * 0.6 + mid.g * 0.5 + 0.12 * r1); thin = 0.0055; own = vec3f(1.05, 1.0, 0.75); }
  } else if (kind == 11) {
    // Planted beds: one kind of plant beside another, each a mound of leaves with its own green, some in flower.
    let q = root * 0.75 + (mid.rg - 0.5) * 1.6; let id = floor(q); let sort = h1(id + 7.7); let k = 1.0 - 0.75 * rise(0.25, 0.62, length(fract(q) - 0.5));
    leaf = mix(0.026, 0.060, fract(sort * 7.0)) * (0.7 + 0.6 * r0); rises = 0.15 + 0.8 * fract(sort * 13.0); tall = (0.14 + 0.34 * fract(sort * 5.0)) * k * sqrt(r2) + 0.03;
    if (sort < 0.3) { own = vec3f(0.72, 0.92, 0.55); } else if (sort < 0.55) { own = vec3f(1.10, 1.08, 0.62); } else if (sort < 0.8) { own = vec3f(0.62, 0.74, 0.60); } else { own = vec3f(1.05, 0.80, 0.62); }
    if (fract(sort * 3.0) > 0.45 && f > 0.90) {
      if (sort < 0.35) { bloom = vec3f(0.60, 0.58, 0.55); } else if (sort < 0.6) { bloom = vec3f(0.42, 0.13, 0.26); } else if (sort < 0.8) { bloom = vec3f(0.24, 0.15, 0.42); } else { bloom = vec3f(0.62, 0.42, 0.05); }
      tall = (0.17 + 0.34 * fract(sort * 5.0)) * k + 0.05; leaf = 0.024; rises = 0.2;
    }
  } else {
    // Reeds: stiff stems with a plume, long leaves standing out from them, last year's straw between.
    tall = (1.35 + 0.75 * r0) * (0.70 + 0.55 * mid.b); thin = 0.0050; lean = 0.05 + 0.08 * r0; own = vec3f(0.60, 0.80, 0.42);
    if (r1 > 0.42) { begins = tall * (0.12 + 0.62 * r2); tall *= 0.34; lean = 0.55 + 0.5 * r0; thin = 0.0085; } else if (r1 < 0.13) { own = vec3f(1.15, 1.0, 0.72); }
  }
  // By the sea the strip of kinds/coast.wgsl: clumps of sedge, single stalks on bare earth and among stones.
  let coast = coastAt(root); let strand = strandAt(root, ground, coast, mid, fine);
  if (strand.strip > 0.0 && kind != 14 && r0 * 0.9 + 0.05 < strand.strip) {
    let clump = h1(floor(root * 3.1) + 4.7); let tuft = strand.sedge * step(0.30, clump);
    if (f > tuft && f < 0.93 + 0.05 * strand.stones) { return; } leaf = 0.0; bloom = vec3f(0.0); flower = 0; narrow = false; frond = -1.0; stalk = f <= tuft && r2 > 0.90; rises = 0.0;
    if (f <= tuft) { tall = (0.24 + 0.40 * r1) * (0.65 + 0.6 * clump); thin = select(0.0062, 0.0034, stalk); lean = 0.35 + 0.55 * r2; own = vec3f(0.74, 0.86, 0.66); } else { tall = 0.07 + 0.20 * r1; lean = 0.4 + 0.5 * r2; own = vec3f(1.05, 0.95, 0.80); }
  }
  // Trodden and cut short beside anything that is not green.
  m.z = abs(m.z); var over = lies;
  if (strand.strip <= 0.0 && beside > 0 && beside != 6 && beside != 7 && beside != 8 && beside != 11 && beside != 14) {
    // At kerbs and walls it is the other way round: no mower comes that close, and here and there the grass hangs over the edge.
    let held = kind == 6 && (beside == 12 || beside == 3 || beside == 4 || beside >= 18); let hangs = rise(0.45, 0.55, 0.65 * fine.b + 0.35 * mid.g);
    if (held) { if (leaf == 0.0) { tall = mix(tall, max(tall, (0.08 + 0.20 * r0) * (0.20 + 1.1 * hangs)), rise(0.24, 0.10, m.z + 0.05 * (r1 - 0.5))); } }
    else { tall *= mix(select(0.40, 0.85, r1 > 0.6), 1.0, rise(0.0, select(1.1, 0.35, kind == 6), m.z * (0.6 + 0.8 * r1))); }
    // At the very edge nothing holds the blades up on the one side: they lean out over the path. Broad leaves do not: their stems cannot be seen, and they would hang above the paving.
    if (m.z < 0.35 && ring.step < 0.3 && leaf == 0.0) { var up = vec2f(around(root + vec2f(0.13, 0.0)).z, around(root + vec2f(0.0, 0.13)).z) - m.z; if (edge < 0.0) { up = -up; } over = -up / max(length(up), 0.02) * rise(0.35, 0.05, m.z) * (0.45 + 0.75 * r0) * select(1.0, 0.25 + 1.1 * hangs, held); }
  }
  // Feet and wheels push blades aside and down; right under them they lie flat.
  for (var i = 0u; i < min(field.treading, 16u); i++) { let t = field.treads[i]; let d = root - t.xz; let k = rise(t.w, t.w * 0.35, length(d)) * step(abs(ground - t.y), 0.6); if (k > 0.0) { over += d / max(length(d), 0.01) * k * 0.9; tall *= 1.0 - 0.6 * k; begins *= 1.0 - 0.6 * k; } }
  // A coarser ring comes in slowly, too: its plants are larger, and used to vanish all at once.
  var fade = rise(ring.ends, ring.ends * 0.45, away); if (ring.begins > 0.0) { fade *= rise(ring.begins * 0.55, ring.begins * 1.1, away); }
  // There are fewer plants further away, so each covers more ground. How much follows the distance alone, not the ring: where one ring takes over from another its plants are as large as those they replace.
  let wider = clamp(away / 7.0, 1.0, 6.0); tall *= fade; begins *= fade; leaf *= fade * select(pow(ring.first / 0.075 * wider, 0.7) * (0.85 + 0.01 * away), 1.0, frond >= 0.0); thin *= (0.8 + 0.6 * r1) * (ring.first / 0.09) * wider * (0.75 + 0.02 * away);
  if (tall < 0.01 || ground < 0.05 + 0.10 * r1 || byMouth(root)) { return; }

  let c = greenColour(kind, big, mid, fine, seen(root * 1.7)) * own; var tint = c * (0.75 + 0.6 * r0) * mix(vec3f(1.0), vec3f(1.35, 1.12, 0.6), step(0.86, r1) * 0.7); let grey = vec3f(0.3, 0.6, 0.1);
  // No two tufts of a meadow are the same: dry straw among the green, and some gone brown.
  if (kind == 7) { let dry = rise(0.35, 0.75, 0.55 * h1(floor(root * 2.3)) + 0.45 * r1 + 0.5 * (mid.g - 0.5)); tint = mix(tint, dot(tint, grey) * vec3f(1.55, 1.22, 0.62), 0.25 + 0.60 * dry); }
  else if (kind == 6 || kind == 0) { tint = mix(tint, dot(tint, grey) * vec3f(1.20, 1.10, 0.55), 0.18 + 0.25 * step(0.8, r0)); }
  // Ears of grass bleach first; here and there something flowers.
  var head = vec4f(0.0); if (kind == 7) { head = vec4f(c * vec3f(1.9, 1.6, 1.25), step(0.55, r0) * (1.0 - 0.8 * keep_)); if (f > 0.978 && mid.g > 0.46) { head = vec4f(select(select(vec3f(0.20, 0.09, 0.26), vec3f(0.42, 0.30, 0.02), f > 0.985), vec3f(0.50, 0.50, 0.46), f > 0.992), 1.0); } }
  if (stalk && flower == 0) { tint = mix(tint, vec3f(0.20, 0.165, 0.075) * (0.8 + 0.4 * r1), 0.6); head = vec4f(mix(vec3f(0.225, 0.170, 0.100), vec3f(0.170, 0.110, 0.095), r1) * (0.8 + 0.5 * r0), 1.0); }
  if (flower == 2) { head = vec4f(mix(vec3f(0.36, 0.115, 0.27), vec3f(0.25, 0.095, 0.23), r1) * (0.8 + 0.5 * r0), 1.0); tint = c * vec3f(0.9, 0.85, 0.7); }
  if (kind == 14 && begins == 0.0) { head = vec4f(vec3f(0.150, 0.098, 0.070) * (0.8 + 0.6 * r0), 1.0); }
  // A leaf is as light at its foot as at its tip, but darker the deeper it sits in its plant.
  let blooms = bloom.g > 0.0; var light = 0.18 + 0.82 * rise(0.02, select(0.34, deep, kind == 8), tall); if (blooms) { light = 1.0; head = vec4f(bloom * (0.8 + 0.4 * r0), 1.0); }

  if (flower == 2) { over *= 0.3; }
  let turn = select(r1, frond, frond >= 0.0); let flags = select(0u, STALK, stalk) | select(0u, BLOOMS, blooms) | select(0u, UMBEL, blooms && kind == 8) | select(0u, REED, kind == 14) | select(0u, FERN, frond >= 0.0) | select(0u, SPIKE, flower == 2) | select(0u, NARROW, narrow);
  if (flower == 1) {
    // Cow parsley: a stem, and on it a flat head of white, as two leaves across each other.
    if (leaf > 0.0) { return; } let white = vec4f(vec3f(0.56, 0.57, 0.50) * (0.8 + 0.4 * r1), 1.0); let wide = (0.030 + 0.022 * r2) * fade * pow(wider, 0.5);
    write(root, ground, tall, 0.0, vec2f(0.0, thin * 0.6), vec3f(r1, r0, 0.0), LIMP, 0.0, 1.0, over, c * 0.8, vec4f(0.0)); let out_ = 0.055 * vec2f(cos(r1 * 6.28), sin(r1 * 6.28)) * sqrt(wider); write(root + out_, ground, tall * 0.93, 0.0, vec2f(0.0), vec3f(r1, 0.5, 0.06), BLOOMS | UMBEL, wide, 1.0, over, tint, white); write(root - 0.5 * out_, ground, tall * 0.98, 0.0, vec2f(0.0), vec3f(fract(r1 + 0.25), 0.5, 0.06), BLOOMS | UMBEL, wide * 0.8, 1.0, over, tint, white); return;
  }
  write(root, ground, tall, begins, vec2f(lean, thin), vec3f(turn, r0, rises), flags, leaf, light, over, tint, head);
}
/** Puts a blade into the list. `looks`: which way it faces, a number of its own, how steeply it rises. */
fn write(root: vec2f, ground: f32, tall: f32, begins: f32, slim: vec2f, looks: vec3f, flags: u32, leaf: f32, light: f32, over: vec2f, tint: vec3f, head: vec4f) {
  let n = atomicAdd(&draws[ring.list * 5u + 1u], 1u); if (n >= ring.most) { return; }
  let place = vec2u((root - floor(frame.eye.xz) + 128.0) * 256.0 + 0.5); var o: Blade; o.root = (place.x & 0xffffu) | (place.y << 16u); o.y = ground; o.tall = tall; o.begins = begins; o.slim = pack2x16float(slim);
  o.look = u32(looks.x * 255.99) | (u32(looks.y * 255.99) << 8u) | (u32(saturate(looks.z / 1.5) * 255.0 + 0.5) << 16u) | (flags << 24u);
  o.leaf = pack2x16float(vec2f(leaf, light)); o.over = pack2x16float(over); o.tint = stored(tint); o.head = stored(head.rgb) | (u32(head.a * 3.0) << 30u); o.wind = pack2x16float(windAt(root, frame.time)); o.before = pack2x16float(windAt(root, frame.time - frame.dt)); blades[ring.start + n] = o;
}
/** What did not fit into the list is not drawn. */
@compute @workgroup_size(1) fn close_() { let k = ring.list * 5u + 1u; atomicStore(&draws[10u + ring.list], atomicLoad(&draws[k])); atomicMin(&draws[k], ring.most); }
