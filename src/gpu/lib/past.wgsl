// What a smooth surface mirrors, looked for in the picture of the frame before, whose alpha holds how far away each point was: `MIRROR` in src/world/skyView.ts. The sea looks for itself (water/found.wgsl).
/** Its picture is of use: frames are blended, and this one follows the last. */
fn pastSeen() -> bool { return frame.blended > 0.5 && frame.cut < 0.5; }
struct InPast { uv: vec2f, some: bool }
fn inPast(q: vec4f) -> InPast { let uv = q.xy / q.w * vec2f(0.5, -0.5) + 0.5; return InPast(uv, q.w > 0.1 && all(uv >= vec2f(0.0)) && all(uv <= vec2f(1.0))); }
fn pastAt(uv: vec2f) -> vec4f { return textureSampleLevel(pastMap, plainBy, uv, 0.0); }
fn rim(uv: vec2f) -> f32 { let e = smoothstep(vec2f(0.0), vec2f(0.10), uv) * smoothstep(vec2f(0.0), vec2f(0.10), 1.0 - uv); return e.x * e.y; }
/** What was found, how far to trust it, and whether it is the sky: then something out of the picture may stand before it. `met`: 1 where the way really ends on what is seen there, 0 where it goes by behind it, out of sight. */
struct Found { light: vec3f, sure: f32, sky: bool, met: f32 }
/** From a point, `way` from the eye, along d, in so many steps, each longer than the last: 18 reach 65 m, 24 reach 400 m. */
fn seek(way: vec3f, d: vec3f, at: vec2f, steps: i32) -> Found {
  let p = way + frame.step; var t = 0.35 * (0.8 + 0.4 * fract(52.9829189 * fract(dot(at + 5.588238 * (1.0 + frame.count % 64.0), vec2f(0.06711056, 0.00583715))))); var was = 0.0; let none = Found(vec3f(0.0), 0.0, false, 0.0);
  for (var i = 0; i < min(steps, 32); i++) {
    var q = p + d * t; var c = inPast(frame.before * vec4f(q, 1.0)); if (!c.some) { return none; } let far = length(q); let gap = far - pastAt(c.uv).a;
    // The distance is kept in 16 bits, half a metre a step from 512 m on: less than a step is no hit, or far water finds itself and mirrors no cloud.
    if (gap > max(0.02, far / 1024.0) && gap < max(0.6, (t - was) * 1.6)) {
      var lo = was; var hi = t; for (var k = 0; k < 5; k++) { let m = (lo + hi) * 0.5; q = p + d * m; c = inPast(frame.before * vec4f(q, 1.0)); if (length(q) > pastAt(c.uv).a) { hi = m; } else { lo = m; } }
      let left = length(q) - pastAt(c.uv).a; return Found(min(pastAt(c.uv).rgb, vec3f(12.0)), rim(c.uv), false, 1.0 - smoothstep(1.0, 2.0, left / ((t - was) * 0.06 + 0.05 + far / 512.0)));
    }
    was = t; t *= 1.36;
  }
  // Nothing in the way: the sky, if that part of it is in the picture.
  let c = inPast(frame.before * vec4f(d, 0.0)); if (!c.some) { return none; } let s = pastAt(c.uv); if (s.a <= 29000.0) { return none; } return Found(min(s.rgb, vec3f(12.0)), rim(c.uv), true, 1.0);
}
/** The colour, and how far to trust it: for glass and varnish. */
fn mirrored(way: vec3f, d: vec3f, at: vec2f) -> vec4f {
  // What goes by behind something may not take that one's colour.
  let f = seek(way, d, at, 18); if (f.sure > 0.0) { return vec4f(f.light, f.sure * f.met); }
  // Perhaps it ends on something further off than the steps went. Left out, panes showed a bright stand-in for the sky there, torn along the outline of far houses and trees.
  let p = way + frame.step; var c = inPast(frame.before * vec4f(d, 0.0)); if (!c.some) { return vec4f(0.0); } var s = pastAt(c.uv);
  for (var k = 0; k < 2; k++) { c = inPast(frame.before * vec4f(p + d * min(s.a, 30000.0), 1.0)); if (!c.some) { return vec4f(0.0); } s = pastAt(c.uv); }
  return vec4f(min(s.rgb, vec3f(12.0)), rim(c.uv) * smoothstep(50.0, 75.0, s.a));
}
