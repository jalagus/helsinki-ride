// Houses of the rough world: boxes with rows of dark windows (`houses` in src/world/sketchDraw.ts). Change both together.
// List of a corner: metres along its wall and up; below 0 on roofs.
#include "lib/kind.wgsl"
#include "lib/glsl.wgsl"
@group(2) @binding(0) var gone: texture_2d<f32>;
#include "lib/rough.wgsl"
fn laid(c: Corner, _t: Thing, q: Point) -> Point { var p = q; p.uv = mineHalf(c, 0u).xy; return p; }
fn surface(p: Point) -> Surface {
  var s = plainSurface(p); let vRow = p.uv; var base = s.colour; let fwidth_ = fwidth(vec2f(vRow.x / 3.2, (vRow.y - 0.6) / 3.0)); if (!left(p)) { discard; }
  if (vRow.y >= 0.0) { let w = vec2f(vRow.x / 3.2, (vRow.y - 0.6) / 3.0); let f = fract(w); let e = fwidth_ + 0.02; let in_ = rise(0.24 - e.x, 0.24 + e.x, f.x) * rise(0.76 + e.x, 0.76 - e.x, f.x) * rise(0.34 - e.y, 0.34 + e.y, f.y) * rise(0.80 + e.y, 0.80 - e.y, f.y);
  base = mix(base, vec3f(0.055, 0.065, 0.075), in_ * step(0.0, vRow.y - 0.6) * rise(0.9, 0.3, max(e.x, e.y))); } s.colour = base; return s;
}
