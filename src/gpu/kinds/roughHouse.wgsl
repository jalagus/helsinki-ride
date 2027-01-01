// Houses of the rough world: boxes with windows by storeys and bays, as far as their height tells (`houses` and `storeysOf` in src/world/sketchDraw.ts).
// WebGL draws them simpler, on purpose. They have to pass for facade.wgsl when real blocks take their place: after changing windows there, compare both (docs/webgpu.md).
// Lists of a corner: metres along its wall and up, below 0 on roofs; bay (below 0 on a workplace, 0 without windows), storey, height of the lowest one, number of the house.
#include "lib/kind.wgsl"
#include "lib/glsl.wgsl"
@group(2) @binding(0) var gone: texture_2d<f32>;
#include "lib/rough.wgsl"
fn laid(c: Corner, _t: Thing, q: Point) -> Point { var p = q; p.uv = mineHalf(c, 0u).xy; p.more = mineHalf(c, 1u); return p; }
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
  // Each window is lit or not until several share a point; then all glow with the mean.
  let far = smoothstep(0.35, 1.3, max(w.x, w.y)); let on = mix(step(0.55, fract(id * 13.7)) * mix(0.55, 1.45, fract(id * 29.0)), 0.45, far);
  let warm = mix(vec3f(1.0, 0.60, 0.29), vec3f(1.0, 0.75, 0.48), mix(fract(id * 19.0), 0.5, far)); let day = clamp(1.18 - frame.lamps, 0.05, 1.0);
  s.colour = mix(s.colour, mix(vec3f(0.012), select(vec3f(0.26, 0.22, 0.19), vec3f(0.055, 0.06, 0.065), work), bars), open);
  // By day, as in homes.wgsl: a third of the flats light with blinds and nets, a third half drawn, a third dark, and all the mean once several share a point. The sun adds to what hangs behind the glass.
  let flat_ = fract(chance(vec2f(floor(x.x / 2.5), cell.y) + floor(p.more.w * 97.0)) * 131.0); let pale = mix(select(select(0.09, 0.21, flat_ < 0.68), 0.49, flat_ < 0.35), 0.265, far) * f32(!work && frame.melts.y > 0.5); let hung = pale * (vec3f(0.640, 0.650, 0.650) * day + 0.50 * max(dot(p.normal, frame.sun), 0.0) * saturate(1.15 - frame.lamps));
  s.glow += glass * (hung + select(1.0, 0.0, pale > 0.0) * ROOM * vec3f(0.105, 0.12, 0.135) * day + ROOM * ( select(warm, vec3f(1.0, 0.76, 0.50) * 0.72, work) * on * frame.lamps));
  // A window lies deep in its wall: less sun and sky reach its frame.
  s.shade = mix(1.0, 0.55, open); s.open = mix(1.0, 0.72, open); s.metal = glass; s.rough = mix(s.rough, 0.05, glass); return glazed(s, vec3f(0.13, 0.14, 0.15));
}
/** What a room gives back of the light in it, in the mean: furniture, curtains, the dark further in. */
const ROOM = 0.27;
const ROOF = 0.74;
