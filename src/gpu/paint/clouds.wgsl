// Billows for the clouds in a block that repeats: soft shapes in red, ever smaller round cells in the others. One slice at a time.
#include "lib/glsl.wgsl"
#include "lib/painting.wgsl"
#include "lib/whole.wgsl"

fn h33(p0: vec3f) -> vec3f { var p = p0; p = fract(p * vec3f(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
fn grad(p: vec3f, n: f32) -> f32 {
  let i = floor(p); let f = fract(p); let u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0); var s = 0.0;
  for (var k = 0; k < 8; k++) { let o = vec3f(f32(k & 1), f32((k >> 1) & 1), f32(k >> 2)); let g = h33(wrap3(i + o, vec3f(n)) + 3.0) * 2.0 - 1.0; let w = mix(1.0 - u, u, o); s += dot(g, f - o) * w.x * w.y * w.z; }
  return s;
}
fn cells3(p: vec3f, n: f32) -> f32 {
  let i = floor(p); let f = fract(p); var d = 9.0;
  for (var x = -1; x <= 1; x++) { for (var y = -1; y <= 1; y++) { for (var z = -1; z <= 1; z++) { let o = vec3f(f32(x), f32(y), f32(z)); let r = o + h33(wrap3(i + o, vec3f(n)) + 17.0) - f; d = min(d, dot(r, r)); } } }
  return 1.0 - min(sqrt(d), 1.0);
}
fn balls(p: vec3f, n: f32) -> f32 { return cells3(p * n, n) * 0.625 + cells3(p * n * 2.0, n * 2.0) * 0.25 + cells3(p * n * 4.0, n * 4.0) * 0.125; }
fn billows(p: vec3f) -> vec4f { var a = 0.0; var k = 1.0; var n = 4.0; for (var i = 0; i < 5; i++) { a += k * grad(p * n, n); k *= 0.55; n *= 2.0; }
  let r4 = balls(p, 4.0); a = saturate(0.5 + a * 0.62);
  return vec4f(saturate((a - (r4 - 1.0) * 0.55) / 1.55 * 1.25), balls(p, 6.0), balls(p, 12.0), balls(p, 24.0));
}
@fragment fn fs(@builtin(position) at: vec4f) -> @location(0) vec4f { return billows(vec3f(at.xy, f32(own.layer) + 0.5) / own.size); }
