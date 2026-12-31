// Half size. Light that lit surfaces throw on each other, gathered from what is on screen; alpha: metres, for `spread`, which evens it out. After BOUNCE and SPREAD in src/world/post.ts.
#include "lib/whole.wgsl"
@group(0) @binding(0) var<uniform> shot: Shot;
@group(0) @binding(1) var depth: texture_depth_2d;
@group(0) @binding(2) var lit: texture_2d<f32>;
#include "picture/near.wgsl"
@fragment fn main(@builtin(position) at: vec4f) -> @location(0) vec4f {
  let spot = placeOf(at); let here = snap(spot / ceil(shot.size.xy * 0.5)); let z = depthAt(here); var sum = vec3f(0.0);
  if (z < 250.0) {
    let p = viewAt(here, z); let e = edgesAt(here, z, p); let n = normalize(cross(e.x, e.y)); let turn = ign(spot + 3.7, shot.frame); let jitter = ign(spot + 41.0, shot.frame); let radius = 3.0 + z * 0.06; let span = min(radius / (z * tans() * 2.0), vec2f(0.30));
    for (var s = 0; s < 6; s++) { for (var k = 0; k < 4; k++) {
      let a = (f32(s) + turn) * 1.0471976; let q = (f32(k) + jitter) / 4.0; let uv = snap(here + vec2f(cos(a), sin(a)) * span * (q * q + 0.02)); if (any(uv < vec2f(0.0)) || any(uv > vec2f(1.0))) { continue; } let d = depthAt(uv); if (d > 400.0) { continue; }
      let o = viewAt(uv, d) - p; let len = length(o) + 1e-4; let far = len / radius * 1.6; let w = max(dot(n, o / len) - 0.06, 0.0) / (1.0 + far * far); sum += min(textureLoad(lit, spotOf(uv), 0).rgb, vec3f(6.0)) * w;
    } }
  }
  return vec4f(sum / 24.0, min(z, 60000.0));
}

@group(0) @binding(0) var image: texture_2d<f32>;
@group(0) @binding(1) var by: sampler;
/** Which way: 0 along the rows, 1 across them. */
override DOWN = 0;
@fragment fn spread(@builtin(position) at: vec4f) -> @location(0) vec4f {
  let p = 1.0 / vec2f(textureDimensions(image)); let uv = at.xy * p; let along = select(vec2f(p.x, 0.0), vec2f(0.0, p.y), DOWN == 1); let m = textureSampleLevel(image, by, uv, 0.0); var sum = m.rgb; var w = 1.0;
  for (var i = -4; i <= 4; i++) { if (i == 0) { continue; } let s = textureSampleLevel(image, by, uv + along * f32(i) * 1.5, 0.0); let e = exp(-f32(i * i) * 0.09 - abs(s.a - m.a) / (0.03 * m.a + 0.05)); sum += s.rgb * e; w += e; }
  return vec4f(sum / w, m.a);
}
