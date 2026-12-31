// The ground in all its classes, natural rock, and walls of stone, render and brick that belong to it: a port of `groundMaterial` in src/world/surfaces.ts. Change both together.
#include "lib/kind.wgsl"
@group(2) @binding(0) var<uniform> how: Ground;
@group(2) @binding(1) var noise: texture_2d<f32>;
@group(2) @binding(2) var colours: texture_2d_array<f32>;
@group(2) @binding(3) var reliefs: texture_2d_array<f32>;
@group(2) @binding(4) var lumps: texture_2d_array<f32>;
@group(2) @binding(5) var groundMap: texture_2d_array<f32>;
@group(2) @binding(6) var trackMap: texture_2d<f32>;
#include "kinds/relief.wgsl"
#include "kinds/land.wgsl"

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
struct Skin { colour: vec3f, normal: vec3f, rough: f32, height: f32, open: f32, lit: f32 }
/** Everything about surface 'k' at 'p' metres across it. */
fn skinOf(k: i32, N: vec3f, p0: vec2f, px: vec2f, py: vec2f, e: vec3f, sun: vec3f, away: f32) -> Skin { var p = p0;
  let wall = k == 4 && N.y < 0.5; let layer = select(i32(how.layers[k].x), 9, wall); let laid = k == 3 || (k == 4 && !wall) || k == 15;
  if (k == 18) { p += bed.xy * vec2f(61.0, 47.0); } // no stain or crack runs on from one stone into the next
  let roam = fleck(p * 0.017 + 0.63, px * 0.017, py * 0.017);
  var s = readSurface(layer, p, px, py, e, sun, away, vec2f(select(roam.r, -1.0, laid)));
  p += s.shift;
  let big = fleck(p * 0.006, px * 0.006, py * 0.006); let mid = fleck(p * 0.045 + 0.37, px * 0.045, py * 0.045); let fine = fleck(p * 0.31, px * 0.31, py * 0.31); let grain = fleck(p * 1.7, px * 1.7, py * 1.7);
  var c = s.colour; var rough = s.rough; var press = 0.0;
  // Relief larger than single stones: dents and wear, clods, split rock.
  let kind = select(select(2, 3, k == 9 || k == 18), 0, layer == ASPHALT);
  let much = select(select(select(select(select(select(select(select(select(select(0.85, 0.45, k == 5), 0.22, k == 10), 0.55, k == 6), 0.0, k == 15 || k == 17), 0.0, k > 17), 0.22, k == 18), 0.10, k == 4 || k == 12), 0.22, k == 3), 1.0, kind == 3), 0.42, kind == 0);
  var bumps = lump(kind, p, px, py) * much; if (k == 18) { bumps.w = 0.0; }
  if (layer == ASPHALT && k != 17) {
    // Seen from the saddle single stones hardly show: the sharp ones are worn off and the pores are full of dust.
    { let even = textureSampleLevel(colours, smooth_, p / SPAN[layer].xy, layer, f32(textureNumLevels(colours)) - 5.0).rgb; c = mix(c, even * even, select(0.45, 0.35, k == 13)); s.normal = vec3f(s.normal.xy * 0.80, s.normal.z); }
    c *= select(select(vec3f(1.75, 1.75, 1.72), vec3f(2.35, 2.30, 2.22), k == 2), vec3f(1.62, 1.62, 1.60), k == 1);
    c *= 0.84 + 0.18 * mid.r + 0.26 * (big.r - 0.5) + 0.12 * (fine.g - 0.5);
    // Old oil and water marks, a little new asphalt, and cracks, some of them sealed with tar.
    let stain = rise(0.55, 0.85, fleck(p * 0.052 + 0.11, px * 0.052, py * 0.052).g); let fresh = rise(0.62, 0.66, fleck(p * 0.0075 + 0.7, px * 0.0075, py * 0.0075).g);
    // How worn the street is changes from block to block.
    let worn_ = rise(0.46, 0.66, fleck(p * 0.0052 + 0.4, px * 0.0052, py * 0.0052).r) * (1.0 - fresh); var split = lump(1, p, px, py); let fix = select(vec4f(0.0), repairs(p, px, py) * rise(60.0, 30.0, away), k == 1);
    split *= worn_ * (1.0 - fix.z); { let part = bumps.xy + split.xy * 1.2 - fix.xy; bumps.x = part.x; bumps.y = part.y; } bumps.w = max(bumps.w * (0.5 + 0.5 * worn_) * (1.0 - fix.z), split.w);
    c *= (1.0 - 0.36 * split.w) * (1.0 - 0.26 * bumps.w) * (1.0 + 5.0 * bumps.z); c = mix(c, vec3f(0.050, 0.050, 0.053) + 0.35 * c, fix.z * 0.55) * (1.0 - 0.55 * fix.w); rough = mix(rough, 0.55, fix.w * 0.7);
    c *= (1.0 - 0.11 * stain) * (1.0 - 0.18 * fresh); rough -= 0.10 * stain;
    if (k == 16) {
      // Paint sits on the stones and has worn off their neighbours.
      let worn = rise(0.30, 0.52, s.height * 0.55 + fine.b * 0.35 + mid.g * 0.22 - 0.10);
      c = mix(c, vec3f(0.66, 0.66, 0.64) * (0.80 + 0.20 * grain.b), worn * 0.95); rough = mix(rough, 0.62, worn); s.normal = vec3f(s.normal.xy * 0.7, s.normal.z);
    }
  } else if (k == 17) { c = how.kinds[17].rgb * (0.55 + 0.9 * s.height) * (0.85 + 0.25 * mid.r); }
  else if (layer == TURF || k == 11) {
    // The texture gives the blades, the shared colour gives the lawn its overall tone.
    let tone = greenColour(k, big, mid, fine, grain); let own = c / max(dot(c, vec3f(0.3, 0.6, 0.1)), 0.02);
    let light = clamp(dot(c, vec3f(0.3, 0.6, 0.1)) / 0.115, 0.0, 2.2);
    c = mix(tone, own * dot(tone, vec3f(0.3, 0.6, 0.1)), 0.35) * mix(1.0, light, 0.9 - 0.5 * rise(6.0, 40.0, away)) * 0.92;
    if (k == 0) { c = mix(c, vec3f(0.20, 0.155, 0.105) * (0.5 + s.height), rise(0.54, 0.66, mid.r) * 0.7); }
    rough = 1.0;
  } else if (k == 8) {
    c *= 0.85 + 0.5 * mid.r; c = mix(c, how.kinds[8].rgb * (0.4 + s.height), rise(0.45, 0.65, mid.g) * 0.55);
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
  else if (k == 3) { c *= 1.18 + 0.44 * mid.r + 0.2 * (big.r - 0.5); rough -= 0.10 * rise(0.4, 0.8, s.height); }
  else if (k == 5) { let slid = rise(0.986, 0.955, N.y); let lum = dot(c, vec3f(0.3, 0.6, 0.1)); // a bank is crushed grey stone, not stone dust
    c *= vec3f(1.38, 1.32, 1.23) * (0.72 + 0.44 * mid.r + 0.25 * (big.r - 0.5)); c = mix(c, lum * vec3f(1.02, 1.0, 0.97) * (0.62 + 0.40 * mid.r + 0.5 * grain.g), slid);
    // On the shore the waves have washed the sand out and left pebbles as large as fists.
    var washed = rise(1.3, 0.7, place.y + 0.5 * (mid.g - 0.5));
    if (washed > 0.0) {
      let at = p / 4.6 + 0.05 * (mid.gb - 0.5); let stones = textureSampleGrad(colours, smooth_, at, i32(22.0), px / 4.6, py / 4.6); let r2 = textureSampleGrad(reliefs, smooth_, at, i32(22.0), px / 4.6, py / 4.6).xyw;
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
    let up = place.y + 0.16 * (mid.g - 0.5) + 0.05 * (fine.r - 0.5); let damp = rise(0.34, 0.12, up); let weed = rise(0.035, 0.0, abs(up - 0.40)) * rise(0.50, 0.66, fine.g * 0.5 + grain.b * 0.5);
    c *= mix(vec3f(1.0), vec3f(0.56, 0.52, 0.47), damp); rough = mix(rough, 0.50, damp); s.normal = vec3f(s.normal.xy * (1.0 - 0.85 * damp), s.normal.z); s.lit = mix(s.lit, 1.0, 0.7 * damp); c = mix(c, vec3f(0.045, 0.038, 0.022) * (0.5 + grain.b), 0.75 * weed); press = 1.0;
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
  place = p0.place; gx = dpdx(way); gy = dpdy(way); bed = p0.more.xyz; var face: vec3f;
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
    let other = i32(m.y);
    // Bridges lie over other ground than their own.
    if (i32(m.x) == class_ && other >= 0 && border(m, place.xz, 0.0) < 0.75) {
      let o = skinOf(other, N, p, px, py, e, sun, away);
      let soft_ = select(0.16, 0.34, frayed(class_, other)); let f = rise(soft_, -soft_, border(m, place.xz, 0.55 * (s.height - o.height)));
      s.colour = mix(s.colour, o.colour, f); s.normal = normalize(mix(s.normal, o.normal, f)); s.rough = mix(s.rough, o.rough, f); s.open = mix(s.open, o.open, f); s.lit = mix(s.lit, o.lit, f);
    }
    if (m.w > 0.5 && i32(m.x) == class_ && other >= 0) {
      // Earth and dust gather on hard ground beside green, moss and shade where rock goes into the soil, and grass is worn thin at its edge.
      let g0 = green(class_); let g1 = green(other); let q = fleck(place.xz * 0.23, gx.xz * 0.23, gy.xz * 0.23);
      if (!g0 && g1 && class_ != 9) { s.colour = mix(s.colour, vec3f(0.120, 0.098, 0.068) * (0.6 + 0.8 * q.b), 0.62 * exp(-m.z / 0.22) * rise(0.30, 0.65, q.g)); }
      if (class_ == 9 && g1) { s.colour = mix(s.colour, vec3f(0.060, 0.082, 0.026) * (0.6 + q.b), 0.75 * rise(1.7, 0.1, m.z + 1.6 * (q.r - 0.5)) * rise(0.35, 0.6, q.g + 0.2 * (0.5 - s.height)) * rise(0.55, 0.9, N.y)); s.open *= 1.0 - 0.30 * exp(-m.z / 0.35); }
      // Sand and grit washed to the kerb, and a damp line right in the corner.
      if (class_ == 1 && other == 12) { let dusty = exp(-m.z / 0.30) * rise(0.22, 0.62, q.g + 0.3 * (q.b - 0.5)); s.colour = mix(s.colour, vec3f(0.30, 0.265, 0.215) * (0.6 + 0.8 * q.b), 0.55 * dusty); s.colour *= 1.0 - 0.45 * exp(-m.z / 0.035); }
      // Grit and crumbs from the path lie in the worn edge, on both sides of it.
      if (away < 16.0 && m.z < 0.6 && frayed(class_, other)) { for (var k = 0; k < 2; k++) {
          let c_ = place.xz / (select(0.052, 0.030, k == 0)) + 17.0 * f32(k); let i = floor(c_); let f = fract(c_) - 0.5 - 0.35 * (vec2f(lot(i + 1.7), lot(i + 5.3)) - 0.5); let one = lot(i + 9.1); let size = 0.16 + 0.20 * lot(i + 3.9);
          let stone = step(one, (select(0.30, 0.42, g0)) * exp(-m.z / (select(0.20, 0.13, g0))) * rise(0.30, 0.55, q.b)) * rise(size, size - 0.10, length(f * vec2f(1.0, 0.8 + 0.6 * lot(i + 4.4)))) * rise(16.0, 8.0, away);
          s.colour = mix(s.colour, vec3f(0.190, 0.178, 0.160) * (0.55 + 0.9 * lot(i + 2.2)), stone); s.normal = normalize(vec3f(mix(s.normal.xy, f * 1.6, stone), s.normal.z)); s.lit = mix(s.lit, 1.0, stone);
        }
      }
      if (class_ == 1) {
        // Wheels keep to the same two bands of every lane and polish them; oil drips between them. The strip along the kerb keeps its grit.
        let w1 = fleck(place.xz * 0.011 + 0.4, gx.xz * 0.011, gy.xz * 0.011); let w2 = fleck(place.xz * 0.05, gx.xz * 0.05, gy.xz * 0.05); let d = broad(place.xz) + 0.35 * (w1.r - 0.5) + 0.10 * (w2.g - 0.5); let lane = wrap1(d, 3.4); let use_ = rise(7.8, 6.6, d) * rise(0.30, 0.55, w1.g * 0.5 + w1.b * 0.2 + 0.18) * rise(140.0, 60.0, away);
        let track = use_ * (exp(-pow((lane - 0.98) / 0.27, 2.0)) + exp(-pow((lane - 2.48) / 0.27, 2.0))); let oil = use_ * exp(-pow((lane - 1.73) / 0.22, 2.0)) * rise(0.35, 0.65, w2.r);
        s.colour *= (1.0 - 0.23 * track) * (1.0 - 0.20 * oil); s.colour = mix(s.colour, vec3f(dot(s.colour, vec3f(0.33))) * vec3f(0.98, 1.0, 1.03), 0.5 * track); s.rough -= 0.20 * track + 0.08 * oil; s.normal = vec3f(s.normal.xy * (1.0 - 0.60 * track), s.normal.z);
        // Hollows near the kerb that dry last.
        let damp = rise(0.57, 0.68, w2.r * 0.55 + w1.b * 0.45) * rise(2.6, 0.6, d); s.colour *= 1.0 - 0.42 * damp; s.rough = mix(s.rough, 0.42, 0.8 * damp); s.normal = vec3f(s.normal.xy * (1.0 - 0.6 * damp), s.normal.z);
      }
      // Fallen leaves, seeds and catkins: a few anywhere, more where the wind drops them against a kerb.
      if (!g0 && away < 26.0 && class_ != 9 && class_ != 10) {
        let drift = (select(select(0.0, 0.14 * exp(-m.z / 0.30), g1), 0.60 * exp(-m.z / 0.13), other == 12)) * rise(0.40, 0.62, q.r) + 0.008 * rise(0.5, 0.7, q.g);
        for (var k = 0; k < 2; k++) {
          let c_ = place.xz / 0.060 + 31.0 * f32(k); let i = floor(c_); if (lot(i + 6.6) > drift) { continue; } var f = fract(c_) - 0.5 - 0.4 * (vec2f(lot(i + 1.3), lot(i + 8.2)) - 0.5); let a = 6.28 * lot(i + 2.9); f = mat2x2f(cos(a), sin(a), -sin(a), cos(a)) * f;
          let half_ = (0.15 + 0.08 * lot(i + 4.1)) * (1.0 - pow(abs(f.y) / 0.40, 1.6)); let leaf = rise(0.0, -0.03 - (abs(dot(vec2f(cos(a), -sin(a)), gx.xz)) + abs(dot(vec2f(cos(a), -sin(a)), gy.xz))) / 0.060, abs(f.x) - half_) * step(abs(f.y), 0.40) * rise(26.0, 14.0, away); let sort = lot(i + 5.5);
          s.colour = mix(s.colour, (select(select(vec3f(0.085, 0.11, 0.035), vec3f(0.105, 0.075, 0.045), sort < 0.75), vec3f(0.17, 0.13, 0.05), sort < 0.35)) * (0.7 + 0.6 * lot(i + 7.7)) * (1.0 - 0.25 * rise(0.03, 0.0, abs(f.x))), leaf); s.normal = normalize(vec3f(mix(s.normal.xy, vec2f(sign(f.x) * 0.25, 0.1), leaf), s.normal.z)); s.rough = mix(s.rough, 0.7, leaf); s.lit = mix(s.lit, 1.0, leaf);
        }
      }
      // Feet and wheels press the middle of a gravel way hard and pale, and push the loose stones to its sides.
      if (class_ == 5) { let trod = rise(0.25, 1.3, m.z + 0.9 * (q.g - 0.5)) * rise(0.93, 0.975, N.y); s.colour = mix(s.colour, vec3f(0.275, 0.245, 0.200) * (0.72 + 0.35 * s.height + 0.30 * q.b), 0.55 * trod); s.normal = normalize(vec3f(s.normal.xy * (1.0 - 0.45 * trod), s.normal.z)); }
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
// The waterline: black lichen and weed on stone and walls, damp ground above the reach of the waves.
if (place.y < 0.75 && place.y > -0.7) {
  let q = fleck((place.xz + place.y * 0.7) * 0.19, (gx.xz + gx.y * 0.7) * 0.19, (gy.xz + gy.y * 0.7) * 0.19); let q2 = fleck((place.xz + place.y) * 1.3, (gx.xz + gx.y) * 1.3, (gy.xz + gy.y) * 1.3); let h = place.y + 0.34 * (q.g - 0.5) + 0.16 * (q2.g - 0.5);
  let stone_ = class_ == 9 || abs(N.y) < 0.5; let damp = rise(0.30, 0.05, h);
  if (stone_) {
    s.colour *= mix(vec3f(1.0), vec3f(0.40, 0.40, 0.38), rise(0.40, 0.22, h) * 0.85);
    s.colour = mix(s.colour, vec3f(0.050, 0.062, 0.020) * (0.5 + q2.b), 0.75 * rise(0.12, -0.02, h) * rise(0.30, 0.55, q.r * 0.5 + q2.r * 0.5));
    s.rough = mix(s.rough, 0.34, rise(0.26, 0.05, h));
  } else if (class_ != 10) { s.colour *= mix(1.0, 0.74, damp); s.rough = mix(s.rough, 0.45, rise(0.22, 0.05, h)); }
}
var c = s.colour;
if (loose) { c *= p0.colour / max(how.kinds[class_].rgb, vec3f(1e-3)); } // boulders, each its own shade
  s0.colour = c; s0.rough = s.rough; s0.shade = s.lit; s0.open = mix(1.0, s.open, 0.9); s0.normal = normalize(face);
  return s0;
}
