// Relief from a height that a kind works out for each point, as `BUMP` in src/world/surfaces.ts.
#include "lib/glsl.wgsl"
/** `h` metres above the surface at `way` from the eye. It fades from `near` to `far` metres off. Ask for it where every point comes by, not behind a test. */
fn bumped(n: vec3f, way: vec3f, h: f32, near: f32, far: f32) -> vec3f {
  let sx = dpdx(way); let sy = -dpdy(way); let hx = dpdx(h); let hy = -dpdy(h); let r1 = cross(sy, n); let r2 = cross(n, sx); let det = dot(sx, r1);
  var grad = sign(det) * (hx * r1 + hy * r2) * (1.0 - rise(near, far, length(way)));
  // Edges between surfaces shall not make a wild spike.
  let most = abs(det) * 1.4; let size = length(grad); if (size > most) { grad *= most / size; } return normalize(abs(det) * n - grad);
}
