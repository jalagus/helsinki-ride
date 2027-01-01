// Houses of the rough world: boxes with windows by storeys and bays, as far as their height tells (`houses` and `storeysOf` in src/world/sketchDraw.ts).
// WebGL draws them simpler, on purpose. They have to pass for facade.wgsl when real blocks take their place: after changing windows there, compare both (docs/webgpu.md).
// Balconies are painted on the wall, for from 600 m one sees no depth: parapets in their colour, glass above them or the shade of the next one (`hungAs` in src/world/sketch.ts says how they hang).
// Lists of a corner: metres along its wall and up, below 0 on roofs; bay (below 0 on a workplace, 0 without windows), storey, height of the lowest one, number of the house; colour of its parapets and how they hang.
#include "lib/kind.wgsl"
#include "lib/glsl.wgsl"
@group(2) @binding(0) var gone: texture_2d<f32>;
#include "lib/rough.wgsl"
fn laid(c: Corner, _t: Thing, q: Point) -> Point { var p = q; p.uv = mineHalf(c, 0u).xy; p.more = mineHalf(c, 1u); p.own = mineHalf(c, 2u); return p; }
fn chance(p: vec2f) -> f32 { return fract(sin(dot(p, vec2f(12.9898, 78.233))) * 43758.5453); }
/** How much of a stretch `w` wide round x is open, where of every 1 the part from a to b is: the mean itself, so rows of windows fade into their own colour with distance and never shimmer. */
fn share(x: vec2f, w: vec2f, a: vec2f, b: vec2f) -> vec2f { let lo = x - w * 0.5; let hi = x + w * 0.5; return ((floor(hi) - floor(lo)) * (b - a) + clamp(fract(hi), a, b) - clamp(fract(lo), a, b)) / w; }
fn surface(p: Point) -> Surface {
  var s = plainSurface(p); let work = p.more.x < 0.0; let size = max(abs(p.more.xy), vec2f(1.0)); let x = vec2f(p.uv.x, p.uv.y - p.more.z) / size; let w = clamp(fwidth(x), vec2f(1e-3), vec2f(40.0)); if (!left(p)) { discard; }
  // The paint of a real roof is laid over felt, tiles or sheet metal, which are darker than white.
  if (p.normal.y > 0.3) { s.colour *= ROOF; return s; }
  if (p.uv.y < 0.0 || p.more.x == 0.0) { return s; }
  // Half the width of a window, its sill and its head: the mean of what facade.wgsl gives houses of all ages.
  let half_ = select(0.92, size.x * 0.5 - 0.25, work); let sill = select(0.95, size.y * 0.28, work); let head = select(2.43, size.y * 0.82, work);
  let some = share(x, w, vec2f(0.5 - half_ / size.x, sill / size.y), vec2f(0.5 + half_ / size.x, head / size.y)); let open = some.x * some.y * step(0.0, x.y);
  let bars = select(0.22, 0.14, work); let glass = open * (1.0 - bars); let cell = floor(x); let id = chance(cell + floor(p.more.w * 97.0));
  // Balconies: which bays and storeys have one, and how much of the point is parapet and how much the opening above it.
  var rail = 0.0; var above = 0.0; var shut = 0.0; var pane = 0.0; var lamp = 0.0;
  if (p.own.w > 0.5) {
    let k = u32(p.own.w + 0.5) - 1u; let every = f32(2u + (k & 1u)); let from_ = 1.0 + f32((k >> 1u) & 3u); let wide = 0.5 * (0.6 + 0.12 * f32((k >> 3u) & 3u)); let there = 0.25 * f32(1u + ((k >> 5u) & 3u)); let glazed_ = f32((k >> 7u) & 7u) / 7.0;
    let up = x.y + 0.28 / size.y; let edge = 1.25 / size.y; let bay = vec2f(x.x / every, up); let wide_ = vec2f(w.x / every, w.y);
    // They stand out 1.5 m: looked at along the wall their sides hide some of it, too, up to the next one.
    let aside = clamp(1.5 * dot(p.way.xz, vec2f(-p.normal.z, p.normal.x)) / max(-dot(p.way.xz, p.normal.xz), 1e-3) / size.x, 2.0 * wide - every, every - 2.0 * wide); let row_ = vec2f(1.5 - wide + min(aside, 0.0), 1.5 + wide + max(aside, 0.0)) / every;
    let low = share(bay, wide_, vec2f(row_.x, 0.0), vec2f(row_.y, edge)); let high = share(bay, wide_, vec2f(row_.x, edge), vec2f(row_.y, 1.0)); let far_ = smoothstep(0.35, 1.3, max(w.x, w.y)); let who = chance(floor(bay) * 7.0 + floor(p.more.w * 53.0));
    let has = smoothstep(from_ - w.y * 0.5 - 1e-3, from_ + w.y * 0.5, up) * mix(step(who, there), there, far_); rail = low.x * low.y * has; above = high.x * high.y * has; shut = above * mix(step(fract(who * 31.0), glazed_), glazed_, far_);
    lamp = mix(5.0 * step(0.80, fract(who * 57.0)), 1.0, far_); // one in five has a lamp
    if (k >= 1024u) { pane = rail; rail = 0.0; } // a parapet of glass: what is behind it shows through, darker and tinted
  }
  // Each window is lit or not until several share a point; then all glow with the mean.
  let far = smoothstep(0.35, 1.3, max(w.x, w.y)); let on = mix(step(0.55, fract(id * 13.7)) * mix(0.55, 1.45, fract(id * 29.0)), 0.45, far);
  let warm = mix(vec3f(1.0, 0.60, 0.29), vec3f(1.0, 0.75, 0.48), mix(fract(id * 19.0), 0.5, far)); let day = clamp(1.18 - frame.lamps, 0.05, 1.0);
  s.colour = mix(s.colour, mix(vec3f(0.012), select(vec3f(0.26, 0.22, 0.19), vec3f(0.055, 0.06, 0.065), work), bars), open);
  // By day, as in homes.wgsl: a third of the flats light with blinds and nets, a third half drawn, a third dark, and all the mean once several share a point. The sun adds to what hangs behind the glass.
  let flat_ = fract(chance(vec2f(floor(x.x / 2.5), cell.y) + floor(p.more.w * 97.0)) * 131.0); let pale = mix(select(select(0.09, 0.21, flat_ < 0.68), 0.49, flat_ < 0.35), 0.265, far) * f32(!work && frame.melts.y > 0.5); let hung = pale * (vec3f(0.640, 0.650, 0.650) * day + 0.50 * max(dot(p.normal, frame.sun), 0.0) * saturate(1.15 - frame.lamps));
  s.glow += glass * (hung + select(1.0, 0.0, pale > 0.0) * ROOM * vec3f(0.105, 0.12, 0.135) * day + ROOM * ( select(warm, vec3f(1.0, 0.76, 0.50) * 0.72, work) * on * frame.lamps));
  // A window lies deep in its wall: less sun and sky reach its frame.
  s.shade = mix(1.0, 0.55, open); s.open = mix(1.0, 0.72, open); s.metal = glass; s.rough = mix(s.rough, 0.05, glass);
  // Under the next balcony there is less of both, and glass hides the windows behind it but for a few with a lamp of their own: what one sees is the pale balcony, as `lounge()` in homes.wgsl has it in the mean.
  s.shade *= 1.0 - 0.55 * above; s.open *= 1.0 - 0.30 * above;
  s.colour = mix(s.colour, vec3f(0.035, 0.043, 0.044), shut); s.glow = mix(s.glow, vec3f(0.130, 0.134, 0.132) * clamp(1.0 - frame.lamps, 0.03, 1.0) + vec3f(1.0, 0.62, 0.30) * 0.014 * lamp * frame.lamps, shut); s.metal = mix(s.metal, 0.85, shut); s.rough = mix(s.rough, 0.05, shut);
  s.colour = mix(s.colour, vec3f(0.035, 0.043, 0.044), pane); s.glow = mix(s.glow, (vec3f(0.55) + 0.85 * p.own.rgb) * 0.088 * clamp(1.0 - frame.lamps, 0.03, 1.0), pane); s.metal = mix(s.metal, 0.9, pane); s.rough = mix(s.rough, 0.05, pane);
  s.colour = mix(s.colour, p.own.rgb, rail); s.glow *= 1.0 - rail; s.metal *= 1.0 - rail; s.rough = mix(s.rough, 0.85, rail); s.shade = mix(s.shade, 1.0, rail); s.open = mix(s.open, 1.0, rail);
  return glazed(s, vec3f(0.13, 0.14, 0.15));
}
/** What a room gives back of the light in it, in the mean: furniture, curtains, the dark further in. */
const ROOM = 0.27;
const ROOF = 0.74;
