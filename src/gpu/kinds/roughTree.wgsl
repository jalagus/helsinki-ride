// Trees of the rough world: a heap or a cone each, broken up into tufts (`trees` in src/world/sketchDraw.ts). Change both together.
#include "lib/kind.wgsl"
#include "lib/glsl.wgsl"
@group(2) @binding(0) var gone: texture_2d<f32>;
#include "lib/rough.wgsl"
fn tuftAt(i: vec3f) -> f32 { return fract(sin(dot(wrap3(i, vec3f(289.0)), vec3f(12.99, 78.23, 37.72))) * 43758.55); }
fn tufts(p: vec3f) -> f32 { let i = floor(p); var f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(tuftAt(i), tuftAt(i + vec3f(1.0, 0.0, 0.0)), f.x), mix(tuftAt(i + vec3f(0.0, 1.0, 0.0)), tuftAt(i + vec3f(1.0, 1.0, 0.0)), f.x), f.y), mix(mix(tuftAt(i + vec3f(0.0, 0.0, 1.0)), tuftAt(i + vec3f(1.0, 0.0, 1.0)), f.x), mix(tuftAt(i + vec3f(0.0, 1.0, 1.0)), tuftAt(i + vec3f(1.0, 1.0, 1.0)), f.x), f.y), f.z); }
/** No two alike: every corner a little further out or in. */
fn shaped(c: Corner, t: Thing, _was: bool) -> Corner { var o = c; o.at *= 0.86 + 0.34 * fract(sin(dot(c.at, vec3f(12.9, 78.2, 37.7)) + dot(origin(t).xz, vec2f(3.1, 5.7))) * 43758.5); return o; }
fn laid(c: Corner, t: Thing, q: Point) -> Point { var p = q; p.more = vec4f(turnedBy(t, c.at) + origin(t), c.at.y); return p; }
fn holes(p: Point) -> f32 { return select(0.0, 1.0, left(p)); }
fn surface(p: Point) -> Surface {
  var s = plainSurface(p); let vTuft = p.more; var base = s.colour;
  let broad = length(fwidth(vTuft.xyz)); let tuft = mix(0.5, tufts(vTuft.xyz * vec3f(0.9, 1.3, 0.9)), rise(2.4, 0.5, broad)); let leaf = mix(0.5, tufts(vTuft.xyz * 3.1), rise(0.8, 0.15, broad));
  base *= (0.30 + 1.40 * rise(0.15, 0.85, tuft)) * (0.60 + 0.80 * leaf) * (0.80 + 0.28 * vTuft.w);
  if (!left(p)) { discard; } s.colour = base; return s;
}
