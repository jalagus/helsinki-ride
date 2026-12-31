// What the sea mirrors of what is on the screen. Needs `shot`, `dry` and `bed` (light and depth of the world without the sea) and `smooth_`.
/** Metres ahead of what stands at a place in the picture, without the sea. */
fn bedAt(uv: vec2f) -> f32 { let d = textureLoad(bed, vec2i(clamp(uv * shot.size.xy, vec2f(0.0), shot.size.xy - 1.0)), 0); return select(metres(d), NOTHING, d <= 0.0); }
fn dryAt(uv: vec2f) -> vec3f { return textureSampleLevel(dry, smooth_, uv, 0.0).rgb; }
/** Where a place, counted from the eye, is in the picture: from the top left, and metres ahead. */
fn spotOf(p: vec3f) -> vec3f { let z = dot(p, shot.ahead.xyz); return vec3f(0.5 + 0.5 * dot(p, shot.across.xyz) / (shot.across.w * shot.across.w * z), 0.5 - 0.5 * dot(p, shot.up.xyz) / (shot.up.w * shot.up.w * z), z); }
/** Follow a mirrored ray across the picture, at most so many metres. Where it meets something, and how much to trust that. It finds only what is on the screen and in full view, so it stands in where there is no view from below. */
fn found(p: vec3f, d: vec3f, most: f32, at: vec2f) -> vec3f {
  var t = 0.4 + 0.02 * dot(p, shot.ahead.xyz); var last = 0.0; let jit = 0.75 + 0.5 * ign(vec2f(at.x, shot.size.y - at.y), shot.frame);
  for (var i = 0; i < 26; i++) {
    if (t > most) { break; } var c = spotOf(p + d * t * jit); if (c.z <= 0.0 || any(c.xy < vec2f(0.0)) || any(c.xy > vec2f(1.0))) { break; }
    let gap = c.z - bedAt(c.xy);
    if (gap > 0.0 && gap < max(2.5, (t - last) * 2.2)) {
      var lo = last; var hi = t; for (var k = 0; k < 5; k++) { let m = (lo + hi) * 0.5; c = spotOf(p + d * m * jit); if (c.z > bedAt(c.xy)) { hi = m; } else { lo = m; } }
      // At the sides little of the mirror image is on the picture: let it go early.
      return vec3f(c.xy, ramp(0.0, 0.22, c.x) * ramp(1.0, 0.78, c.x) * ramp(0.0, 0.06, c.y));
    }
    last = t; t *= 1.32;
  }
  return vec3f(0.0);
}
