// What is known of the ground round the viewer: its classes and borders (maps/around.ts), tracks in the sand (maps/tracks.ts), and the colour of what is green. Needs `Ground` as `how`, `noise`, `groundMap`
// and `trackMap`, and how the place changes from point to point in `gx` and `gy`. As in src/world/surfaces.ts, groundMap.ts and tracks.ts.
#include "lib/glsl.wgsl"
/** `near`, `far`, `tracks`: middles of the maps. `kinds`: colour of each class, and how far it reaches into its neighbours in metres. `layers`: x is its picture. See maps/ground.ts. */
struct Ground { near: vec2f, far: vec2f, tracks: vec2f, deep: f32, fine: f32, kinds: array<vec4f, 21>, layers: array<vec4f, 21> }
/** The noise at `p`, with the width of a point there. */
fn fleck(p: vec2f, px: vec2f, py: vec2f) -> vec4f { return textureSampleGrad(noise, smooth_, p, px, py); }

/** Colour of green ground, shared by the ground and the blades of grass on it. */
fn greenColour(k: i32, big: vec4f, mid: vec4f, fine: vec4f, grain: vec4f) -> vec3f {
  var c = how.kinds[k].rgb * (0.60 + 0.55 * (big.r * 0.6 + mid.r * 0.4) + 0.28 * (fine.b - 0.5) + 0.2 * (grain.b - 0.5));
  if (k == 7) {
    // A meadow is many plants: straw, sorrel gone red, green clover in the hollows, bent grass bleached by the sun.
    let a = big.g * 0.5 + mid.r * 0.5; let b = mid.g * 0.6 + fine.r * 0.4;
    c = mix(c * vec3f(0.62, 0.80, 0.52), c * vec3f(1.06, 0.95, 0.76), rise(0.36, 0.60, a));
    c = mix(c, vec3f(0.150, 0.082, 0.045) * (0.7 + 0.6 * grain.b), 0.55 * rise(0.56, 0.70, b));
    return c * 0.86;
  }
  // Drier, yellower patches.
  c = mix(c, c * vec3f(1.32, 1.08, 0.72), rise(0.48, 0.72, mid.g * 0.6 + big.g * 0.4));
  return c;
}

fn mapped(layer: i32, p: vec2f, pixels: f32) -> vec4f {
  let at = p * pixels - 0.5; let f = fract(at); let i = vec2i(floor(at));
  let a = textureLoad(groundMap, i, layer, 0).b; let b = textureLoad(groundMap, i + vec2i(1, 0), layer, 0).b; let c = textureLoad(groundMap, i + vec2i(0, 1), layer, 0).b; let d = textureLoad(groundMap, i + vec2i(1, 1), layer, 0).b;
  let m = textureLoad(groundMap, vec2i(floor(p * pixels)), layer, 0);
  return vec4f(floor(m.r * 255.0 + 0.5) - 1.0, floor(m.g * 255.0 + 0.5) - 1.0, mix(mix(a, b, f.x), mix(c, d, f.x), f.y) * 2.0, 1.0);
}
/** Metres to the nearest other surface, up to 8. */
fn broad(p: vec2f) -> f32 {
  var q = p - how.near; var layer = 0; var span = 128.0; if (max(abs(q.x), abs(q.y)) >= 62.0) { q = p - how.far; layer = 1; span = 640.0; if (max(abs(q.x), abs(q.y)) >= 316.0) { return 8.0; } }
  return textureLoad(groundMap, vec2i(floor((vec2f(q.x, -q.y) / span + 0.5) * 2048.0)), layer, 0).a * 8.0;
}
/** Is this the edge of a path or road that nothing holds in: grass on one side, asphalt or gravel on the other? */
fn frayed(a: i32, b: i32) -> bool { let lo = min(a, b); let hi = max(a, b); return ((hi == 6 || hi == 7 || hi == 8 || hi == 14) && (lo == 1 || lo == 2 || lo == 5)) || (lo == 0 && (hi == 1 || hi == 2 || hi == 5 || hi == 13)) || (hi == 13 && (lo == 6 || lo == 7 || lo == 8)); }
/** Surface at a point, the nearest other one, metres to it; w is 0 outside the maps. */
fn around(p: vec2f) -> vec4f {
  var q = p - how.near; if (max(abs(q.x), abs(q.y)) < 62.0) { return mapped(0, vec2f(q.x, -q.y) / 128.0 + 0.5, 2048.0); }
  q = p - how.far; if (max(abs(q.x), abs(q.y)) < 316.0) { return mapped(1, vec2f(q.x, -q.y) / 640.0 + 0.5, 2048.0); }
  return vec4f(-1.0, -1.0, 2.0, 0.0);
}
/** Below 0 the neighbour covers this point, above 0 its own surface does. Ragged, and the same seen from both sides. */
fn border(m: vec4f, p: vec2f, relief0: f32) -> f32 { var relief = relief0;
  let a = i32(m.x); let b = i32(m.y); if (m.w < 0.5 || a < 0 || b < 0 || a > 20 || b > 20 || how.kinds[a].a * how.kinds[b].a == 0.0) { return 9.0; }
  let w = select(0.5 * (how.kinds[a].a + how.kinds[b].a), 0.07, a == 17 || b == 17); let t = m.z / w; if (t > 1.6) { return 9.0; }
  let n = fleck(p * 0.021 / w, gx.xz * 0.021 / w, gy.xz * 0.021 / w); let k = fleck(p.yx * 0.075 / w + 0.31, gx.xz.yx * 0.075 / w, gy.xz.yx * 0.075 / w);
  var g = (n.g - 0.5) * 1.7 + (n.b - 0.5) * 0.9 + (k.g - 0.5) * 0.8;
  // Feet, rain and the mower wear the edge of a path in long, shallow curves, and grass and grit mingle across a hand's breadth. Notches of its own width look like a saw.
  if (frayed(a, b)) { let l = fleck(p * 0.018 + 0.13, gx.xz * 0.018, gy.xz * 0.018); let f = fleck(p * 0.17, gx.xz * 0.17, gy.xz * 0.17); g = ((l.r - 0.5) * 1.3 + (l.g - 0.5) * 0.35) * 0.22 / w + ((f.g - 0.5) * 0.5 + (f.b - 0.5) * 0.7) * 0.10 / w; relief *= 1.4; }
  // Setts and slabs are cut and laid to a line against other hard ground.
  let laid = a == 3 || a == 4 || b == 3 || b == 4; let hard = (max(a, b) < 5 && min(a, b) > 0) || (max(a, b) == 13 && min(a, b) < 5 && min(a, b) > 0); if (laid && hard) { g *= 0.12; relief *= 0.10; }
  return t + (select(-g, g, a < b)) + relief;
}
fn dentAt(w: vec2f) -> f32 { return textureSampleLevel(trackMap, smooth_, w / 32.0, 0.0).r; }
/** Slope across x and z, how far the sun gets, and how freshly pressed; all 0 where nobody went. */
fn tracks(w: vec2f, sun: vec3f, away: f32, dent: ptr<function, f32>) -> vec4f {
  (*dent) = 0.0; let off = abs(w - how.tracks); let seen = (1.0 - rise(11.0, 15.0, away)) * step(max(off.x, off.y), 15.0); if (seen <= 0.0) { return vec4f(0.0); }
  let here = textureSampleLevel(trackMap, smooth_, w / 32.0, 0.0).rg; if (here.g < 0.004) { return vec4f(0.0); }
  let d = max(0.008, away * 0.0016); var block = 0.0; (*dent) = here.r * seen;
  let slope = vec2f(dentAt(w + vec2f(d, 0.0)) - dentAt(w - vec2f(d, 0.0)), dentAt(w + vec2f(0.0, d)) - dentAt(w - vec2f(0.0, d))) / (2.0 * d);
  if (sun.z > 0.02) { for (var i = 1; i <= 5; i++) { let t = f32(i) * 0.012; block = max(block, (dentAt(w + normalize(sun.xy) * t) - here.r - t * sun.z / max(length(sun.xy), 0.05)) * 160.0); } }
  return vec4f(slope * seen, saturate(block) * seen, min(here.g, 1.0) * seen);
}
