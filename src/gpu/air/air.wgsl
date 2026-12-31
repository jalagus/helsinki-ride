// The air before the camera as one body: mist on low ground and water, dust that shows sunbeams, and the glow round street lamps. After FILL and SUM in src/world/air.ts.
#include "lib/world.wgsl"
#include "lib/surface.wgsl"
#include "lib/dots.wgsl"
#include "lib/light.wgsl"
#include "sky/common.wgsl"
#include "air/cells.wgsl"
struct Air { shafts: f32, mist: f32, keep: f32, turn: f32, was: vec3f, beams: f32 } // `was`: the way the eye looked; `beams` 0: neither sun nor moon
@group(0) @binding(0) var<uniform> frame: Frame;
@group(1) @binding(0) var<uniform> air: Air;
@group(1) @binding(1) var noise: texture_2d<f32>;
@group(1) @binding(2) var round_: sampler;
@group(1) @binding(3) var past: texture_3d<f32>;
@group(1) @binding(4) var out: texture_storage_3d<rgba16float, write>;
@group(1) @binding(5) var edge: sampler;

/** How thick mist is at a place, per metre: it lies low, in patches that drift, torn at its upper edge. */
const LOW = 4.5;
fn patches(p: vec2f, time: f32) -> f32 { return 0.35 + 1.3 * ramp(0.30, 0.70, textureSampleLevel(noise, round_, p * 0.0021 + time * 0.0006, 0.0).r); }
fn mistAt(p: vec3f, time: f32) -> f32 {
  let y = max(p.y, 0.0); let torn = textureSampleLevel(noise, round_, p.xz * 0.011 + vec2f(time * 0.0022, y * 0.021), 0.0).b * 0.65 + textureSampleLevel(noise, round_, p.zx * 0.037 + vec2f(y * 0.06, -time * 0.004), 0.0).g * 0.35;
  return air.mist * patches(p.xz, time) * 0.0075 * exp(-y / LOW) * mix(1.0, ramp(0.24, 0.70, torn) * 2.0, ramp(0.3, 5.0, y) * 0.75 + 0.15);
}
/** One look at the shadow is enough: the mean of many frames makes it soft. */
fn beam(way: vec3f, deep: f32) -> f32 {
  for (var i = 0; i < 3; i++) { let r = rings.all[i]; if (deep < r.ends.y) { let p = (r.way * vec4f(way, 1.0)).xyz; if (any(p.xy < vec2f(0.0)) || any(p.xy > vec2f(1.0))) { return 1.0; } return sunHere(i, p); } } return 1.0;
}
/** From the eye through a place in the picture, one metre ahead; without the shake of the frame, which is far less than a cell. */
fn through(uv: vec2f) -> vec3f { return frame.ahead + frame.across * (uv.x * 2.0 - 1.0) + frame.up * (1.0 - uv.y * 2.0); }

/** What each cell sends on per metre, and how much it takes away per metre. */
@compute @workgroup_size(8, 8, 4) fn fill(@builtin(global_invocation_id) g: vec3u) {
  if (any(g >= vec3u(SIDE))) { return; } let cell = vec3f(g);
  // Another point of the cell each time: what is kept of earlier frames makes their mean of it.
  let dither = dots(cell.xy); let j = fract(vec3f(air.turn * 0.7549 + dither, air.turn * 0.5698 + dither * 7.0, air.turn * 0.6180 + dither));
  let ray = through((cell.xy + j.xy) / SIDE.xy); let len = length(ray); let z = depthOf(cell.z + j.z); let away = ray * z; let p = frame.eye + away; let way = ray / len;
  let toSun = dot(way, frame.sun); var sun = 0.0; if (air.beams > 0.0) { sun = beam(away, z) * cloudShade(p.xz); }
  var mist = 0.0; if (air.mist > 0.0) { mist = mistAt(p, frame.time); } var sum = vec3f(0.0);
  // Fine drops and dust send most light onwards, some to all sides. More than this towards a low sun, and the whole street lies in milk.
  let phase = 0.46 / pow(1.42 - toSun, 1.3) * 0.36 + 0.06; sum += frame.light * phase * air.shafts * 0.0025 * exp(-max(p.y, 0.0) / 45.0 - z * len / 55.0) * sun;
  if (mist > 0.0) {
    // Mist has the colour of the low sky behind it; the sun reaches its top first, and whoever looks towards the sun sees it glow.
    let sky = notGreen(skyAt(normalize(vec3f(way.x, max(way.y, 0.0) + 0.045, way.z)), 6.0) * 0.85 + skyAt(vec3f(0.0, 1.0, 0.0), 6.0) * 0.14);
    let down = exp(-air.mist * 0.0075 * LOW * exp(-max(p.y, 0.0) / LOW) / max(frame.sun.y, 0.04)); let glow = 0.04 + 0.30 / pow(1.30 - toSun, 1.6) * 0.16; sum += mist * notGreen(sky + frame.light * glow * sun * down);
  }
  if (frame.lamps > 0.001) {
    // The bright part hangs round each lamp, not as a sheet between them.
    let m = textureSampleLevel(streetMap, edge, (p.xz - lamps.mid) / (2.0 * lamps.half) + 0.5, 0.0); let up = m.a * 64.0 - p.y; let b = m.b * m.b;
    sum += vec3f(1.0, 0.66, 0.36) * b * mix(ramp(0.0, 6.5, up), ramp(-0.6, 0.4, up), b * m.b) * frame.lamps * 0.0004 * (1.0 + 7.0 * b * exp(-max(up, 0.0) * 0.8)) * (1.0 + mist * 160.0);
  }
  var now = vec4f(sum, mist);
  // The same place in the frame before.
  if (air.keep > 0.0) {
    let here = through((cell.xy + 0.5) / SIDE.xy) * depthOf(cell.z + 0.5) + frame.step; let c = frame.before * vec4f(here, 1.0); let uv = c.xy / c.w * vec2f(0.5, -0.5) + 0.5; let was = cellOf(dot(here, air.was)) - 0.5;
    if (c.w > 0.0 && all(uv > vec2f(0.0)) && all(uv < vec2f(1.0)) && was < SIDE.z - 1.0) { now = mix(now, textureSampleLevel(past, edge, vec3f(uv, (max(was, 0.0) + 0.5) / SIDE.z), 0.0), air.keep); }
  }
  textureStore(out, g, now);
}

/** From the eye to the far side of each cell: all the light on that way, and the share of what lies behind that comes through. `past` is what fill() has just made. */
@compute @workgroup_size(8, 8) fn add(@builtin(global_invocation_id) g: vec3u) {
  if (any(g.xy >= vec2u(SIDE.xy))) { return; } let len = length(through((vec2f(g.xy) + 0.5) / SIDE.xy)); var left = 1.0; var was = 0.0; var sum = vec3f(0.0);
  for (var i = 0u; i < u32(SIDE.z); i++) {
    let s = textureLoad(past, vec3u(g.xy, i), 0); let to = depthOf(f32(i) + 1.0); let wide = (to - was) * len; let gone = exp(-s.a * wide); was = to;
    var share = wide; if (s.a > 1e-6) { share = (1.0 - gone) / s.a; } sum += s.rgb * left * share; left *= gone; textureStore(out, vec3u(g.xy, i), vec4f(sum, left));
  }
}
