// Reading the pictures of surfaces (paint/), as `SURFACE_GLSL` and `LUMP_GLSL` in src/world/textures.ts do. Whoever includes this has `colours`, `reliefs` and `lumps` in group 2, and `how` with
// `deep` (1 full relief, 0 flat) and `fine` (below 1 for sharper copies). All reading is with widths handed in, so it may stand behind any test.
#include "lib/glsl.wgsl"
#include "lib/layers.wgsl"
struct Surf { colour: vec3f, normal: vec3f, height: f32, rough: f32, open: f32, lit: f32, shift: vec2f }
/**
 * Finds the point the eye really sees on the relief at `p` metres, looking along `eye` (across, up, into the surface), and whether the sun, at `sun`, reaches it.
 * `roam`: where a pattern without a grid is taken from; below 0 for what is laid.
 */
fn readSurface(layer: i32, p: vec2f, px: vec2f, py: vec2f, eye: vec3f, sun: vec3f, away: f32, roam: vec2f) -> Surf {
  let span = SPAN[layer]; let l = f32(layer); var uv = p / span.xy; let dx = how.fine * px / span.xy; let dy = how.fine * py / span.xy; var s: Surf; s.shift = vec2f(0.0); s.lit = 1.0;
  // Where a pattern has no fixed grid, move it about so that it never visibly repeats.
  var a = vec2f(0.0); var b = vec2f(0.0); var mixed = 0.0;
  if (roam.x >= 0.0) { let k = roam.x * 9.0; let i = floor(k); a = sin(vec2f(3.0, 7.0) * i) * 5.3; b = sin(vec2f(3.0, 7.0) * (i + 1.0)) * 5.3; mixed = rise(0.35, 0.65, fract(k)); if (mixed > 0.5) { let t = a; a = b; b = t; mixed = 1.0 - mixed; } }
  var deep = select(how.deep * span.z * (1.0 - rise(12.0, 32.0, away)), 0.0, span.z < 0.01);
  if (span.z > 0.1) { deep *= 0.6 * rise(0.15, 0.65, eye.z); } // relief this deep would smear into threads where it is seen edgewise
  if (deep > 0.0004 && eye.z > 0.03) {
    let edge = select(0.10, 0.45, span.z > 0.1); let slope = eye.xy / max(eye.z, edge) * deep / span.xy; let steps = mix(22.0, 9.0, eye.z); let layerH = 1.0 / steps; var h = 1.0; var was = 1.0; var seen = textureSampleGrad(colours, smooth_, uv + a, i32(l), dx, dy).a; var before = seen;
    for (var i = 0; i < 22 && seen < h; i++) { was = h; before = seen; h -= layerH; seen = textureSampleGrad(colours, smooth_, uv + a + slope * (1.0 - h), i32(l), dx, dy).a; }
    let k = select((was - before) / max((was - before) + (seen - h), 1e-4), 0.0, was == h); h = mix(was, h, saturate(k));
    s.shift = slope * (1.0 - h) * span.xy; uv += slope * (1.0 - h);
    if (sun.z > 0.02) {
      // Walk towards the sun over the relief; anything higher on the way casts a shadow here.
      let to = sun.xy / max(sun.z, select(0.08, 0.30, span.z > 0.1)) * deep / span.xy; var block = 0.0;
      for (var i = 1; i <= 8; i++) { var t = f32(i) / 8.0; t *= t; block = max(block, (textureSampleGrad(colours, smooth_, uv + a + to * t * (1.0 - h), i32(l), dx, dy).a - (h + t * (1.0 - h))) * 7.0 * (1.2 - t)); }
      s.lit = 1.0 - saturate(block) * (1.0 - rise(10.0, 28.0, away));
    }
  }
  var c = textureSampleGrad(colours, smooth_, uv + a, i32(l), dx, dy); var r = textureSampleGrad(reliefs, smooth_, uv + a, i32(l), dx, dy);
  if (mixed > 0.01) {
    let c2 = textureSampleGrad(colours, smooth_, uv + b, i32(l), dx, dy); let r2 = textureSampleGrad(reliefs, smooth_, uv + b, i32(l), dx, dy);
    // Of asphalt each stone is one or the other whole: half of both would be a cloud without stones.
    if (layer == ASPHALT) { mixed = rise(-0.06, 0.06, mixed - 0.5 + 0.9 * (c2.a - c.a) * min(mixed * 4.0, 1.0)); } c = mix(c, c2, mixed); r = mix(r, r2, mixed);
  }
  let n = r.xy * 2.0 - 1.0; s.normal = vec3f(n, sqrt(max(1.0 - dot(n, n), 0.05))); s.colour = c.rgb * c.rgb; s.height = c.a; s.rough = r.z; s.open = r.w;
  return s;
}
/** Relief larger than single stones: slope across and up, height, hollow. */
fn lump(kind: i32, p: vec2f, px: vec2f, py: vec2f) -> vec4f {
  let R = mat2x2f(0.788, 0.616, -0.616, 0.788); let l = f32(kind);
  let a = textureSampleGrad(lumps, smooth_, p / 8.0, i32(l), px / 8.0, py / 8.0); var b = textureSampleGrad(lumps, smooth_, R * p / 13.0 + 0.37, i32(l), R * px / 13.0, R * py / 13.0);
  { let part = (b.xy * R) * 0.615; b.x = part.x; b.y = part.y; } b.z *= 1.2;
  return vec4f(a.xy + b.xy, a.z + b.z, max(a.w, b.w));
}
