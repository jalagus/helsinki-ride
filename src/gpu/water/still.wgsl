// What lies in the mirror of the water, from the view drawn below its surface. Needs `shot`, `water`, `mirror` (mirror.wgsl, with smaller copies), `mirrorDepth`, `mirrorBy`. As STILL in src/world/waterMirror.ts.
#include "water/data.wgsl"
/** Where a place, counted from the eye, is in that view: from the top left, and metres ahead. The eye is as far below the water as the real one is above it, so whatever stands above is looked up turned over. */
fn mirrorSpot(way: vec3f) -> vec3f { let p = vec3f(way.x, 2.0 * (water.still.x - shot.eye.y) - way.y, way.z); let z = dot(p, shot.ahead.xyz); return vec3f(0.5 + 0.5 * dot(p, shot.across.xyz) / (shot.across.w * shot.across.w * z * WIDER), 0.5 - 0.5 * dot(p, shot.up.xyz) / (shot.up.w * shot.up.w * z * WIDER), z); }
fn mirrorMetres(uv: vec2f) -> f32 { let size = vec2f(textureDimensions(mirrorDepth)); let d = textureLoad(mirrorDepth, vec2i(clamp(uv * size, vec2f(0.0), size - 1.0)), 0); return select(0.0, 0.2 / max(d, 1e-9), d > 0.0); }
/** What lies in direction `r` from the point of the water `w`, counted from the eye and `far` metres from it: light times its share, and the share of it that is not sky. `sigma`: how strongly waves too small to see roughen the water. */
fn stillAt(w: vec3f, far: f32, r: vec3f, sigma: f32) -> vec4f {
  let c = mirrorSpot(w); if (c.z <= 0.0) { return vec4f(0.0); }
  // How far off it is there, or the ripples would shift what stands at the shore as much as what is behind the bay.
  var near = 1e9; for (var i = 0; i < 3; i++) { let m = mirrorMetres(c.xy - vec2f(0.0, (f32(i) - 1.0) * (0.004 + sigma * 0.06))); if (m > 0.0) { near = min(near, m); } }
  let away = clamp(select((near / c.z - 1.0) * far, 2000.0, near >= 1e9), 0.3, 3000.0);
  // Smeared upright by the small waves, the more the further it stands from the water's edge.
  var sum = vec4f(0.0); var all_ = 0.0; let step_ = 0.65 * sigma; let dot_ = 1.0 / vec2f(textureDimensions(mirror));
  // The five looks lie a little elsewhere in each frame, which blend into one: lit windows used to come out as a row of blocks.
  let stir = ign(vec2f(c.x, 1.0 - c.y) * shot.size.xy, shot.frame) - 0.5;
  for (var i = -2; i <= 2; i++) {
    var q = r; q.y = abs(q.y + (f32(i) + stir) * step_) + 0.0005; let p = mirrorSpot(w + normalize(q) * away); if (p.z <= 0.0) { continue; }
    let smear = step_ * away / p.z * 0.8; let k = select(select(0.07, 0.24, abs(i) == 1), 0.38, i == 0); all_ += k; let at = clamp(p.xy, vec2f(0.002), vec2f(0.998));
    // Bent upwards by a ripple, this may point at the near bank, which lies before the water there and cannot be in its mirror image: then it is sky.
    let z = mirrorMetres(at); if (z <= 0.0 || z > c.z * 0.92) { sum += textureSampleGrad(mirror, mirrorBy, at, vec2f(max(dot_.x, smear * 0.15), 0.0), vec2f(0.0, max(dot_.y, smear))) * k; } // sideways it stays sharp
  }
  return select(vec4f(0.0), sum / all_ * water.still.y, all_ > 0.0);
}
