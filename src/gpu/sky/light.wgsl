// The light a painted sky gives, as a cube with a smaller side for each step of roughness: a mirror first, a dull surface last. After Three's PMREMGenerator (0.188), so that both renderers light alike.
#include "sky/lookup.wgsl"
struct Lit { below: vec3f, rough: f32, much: vec2f, share: f32, lod: f32 } // what the ground sends back; how much of the sky's cast is taken out (`EVENED` in src/world/sky.ts) and how blue it is left
@group(0) @binding(0) var<uniform> heaven: Heaven;
@group(0) @binding(1) var skyMap: texture_2d<f32>;
@group(0) @binding(2) var auroraMap: texture_2d<f32>;
@group(0) @binding(3) var skyBy: sampler;
@group(0) @binding(4) var<uniform> lit: Lit;
@group(0) @binding(5) var<storage, read_write> even: array<vec4f>;
@group(0) @binding(6) var cube: texture_storage_2d_array<rgba16float, write>;
@group(0) @binding(7) var before: texture_cube<f32>;
@group(0) @binding(8) var after: texture_cube<f32>;

/** What to multiply the sky's light by. A camera is set for the light of the day, so shade looks only a little cool: most of the cast of the whole sky's
 * light on level ground is taken out, the same share of every colour, so that no colour can come out on top that was not there. */
@compute @workgroup_size(1) fn evened() {
  var sum = vec3f(0.0); for (var i = 0; i < 128; i++) { sum += textureSampleLevel(skyMap, skyBy, vec2f(fract(f32(i) * 0.3819660), pow((f32(i) + 0.5) / 128.0, 0.25)), 0.0).rgb; }
  let light = sum / 128.0; let l = luma(light); let k = pow(vec3f(l) * mix(vec3f(1.0, 0.97, 1.06), vec3f(0.84, 0.97, 1.17), lit.much.y) / max(light, vec3f(1e-6)), vec3f(lit.much.x));
  even[0] = vec4f(k * l / max(luma(light * k), 1e-6), 1.0);
}

fn facing(side: u32, p: vec2f) -> vec3f {
  switch (side) { case 0u: { return vec3f(1.0, -p.y, -p.x); } case 1u: { return vec3f(-1.0, -p.y, p.x); } case 2u: { return vec3f(p.x, 1.0, p.y); } case 3u: { return vec3f(p.x, -1.0, -p.y); } case 4u: { return vec3f(p.x, -p.y, 1.0); } default: { return vec3f(-p.x, -p.y, -1.0); } }
}
/** The sky all round, with lit ground below. */
@compute @workgroup_size(8, 8) fn around(@builtin(global_invocation_id) id: vec3u) {
  let size = f32(textureDimensions(cube).x); var c = vec3f(0.0);
  // The painting is six times as fine: take some points of it, not one.
  for (var i = 0; i < 9; i++) { let d = normalize(facing(id.z, (vec2f(id.xy) + (vec2f(f32(i % 3), f32(i / 3)) + 0.5) / 3.0) / size * 2.0 - 1.0)); c += mix(skyAt(d, 0.0) * even[0].rgb, lit.below, ramp(0.0, -0.02, d.y)); }
  textureStore(cube, id.xy, id.z, vec4f(c / 9.0, 1.0));
}

fn turned(bits: u32) -> f32 { return f32(reverseBits(bits)) * 2.3283064365386963e-10; }
const LOOKS = 256u;
/** Smooth surfaces: many looks round the mirrored way, each as wide as what it stands for. */
@compute @workgroup_size(8, 8) fn sharp(@builtin(global_invocation_id) id: vec3u) {
  let n = normalize(facing(id.z, (vec2f(id.xy) + 0.5) / f32(textureDimensions(cube).x) * 2.0 - 1.0));
  if (lit.rough < 0.001) { textureStore(cube, id.xy, id.z, vec4f(textureSampleLevel(before, skyBy, n, 0.0).rgb, 1.0)); return; }
  let a2 = lit.rough * lit.rough * lit.rough * lit.rough; let up = select(vec3f(1.0, 0.0, 0.0), vec3f(0.0, 0.0, 1.0), abs(n.z) < 0.999); let t = normalize(cross(up, n)); let b = cross(n, t); var sum = vec3f(0.0); var all = 0.0;
  for (var i = 0u; i < LOOKS; i++) {
    let x = f32(i) / f32(LOOKS); let q = 1.0 / (1.0 - x + a2 * x); let nl = (1.0 - x - a2 * x) * q; if (nl <= 0.0) { continue; }
    let phi = 6.2831853 * turned(i); let l = n * nl + (t * cos(phi) + b * sin(phi)) * 2.0 * lit.rough * lit.rough * sqrt(x * (1.0 - x)) * q;
    sum += textureSampleLevel(before, skyBy, l, max(log2(a2 * q) + lit.lod, 0.0)).rgb * nl; all += nl;
  }
  textureStore(cube, id.xy, id.z, vec4f(sum / all, 1.0));
}
/** Dull ones: every point of a small copy of the sky, weighed. */
@compute @workgroup_size(8, 8) fn dull(@builtin(global_invocation_id) id: vec3u) {
  let size = textureDimensions(cube); if (any(id.xy >= size)) { return; } let n = normalize(facing(id.z, (vec2f(id.xy) + 0.5) / f32(size.x) * 2.0 - 1.0)); let a2 = lit.rough * lit.rough * lit.rough * lit.rough; var sum = vec3f(0.0); var all = 0.0;
  for (var side = 0; side < 3; side++) { for (var y = 0; y < 16; y++) { for (var x = 0; x < 16; x++) {
    let uv = (vec2f(f32(x), f32(y)) + 0.5) / 8.0 - 1.0; var d = vec3f(1.0, uv); if (side == 1) { d = vec3f(uv.x, 1.0, uv.y); } if (side == 2) { d = vec3f(uv, 1.0); }
    // Of two opposite points only the one in front of the surface counts.
    let near = inverseSqrt(1.0 + dot(uv, uv)); var nl = dot(n, d); if (nl < 0.0) { d = -d; } nl = abs(nl) * near; let k = 1.0 + a2 + (a2 - 1.0) * nl; let w = nl * near * near * near / (k * k);
    sum += textureSampleLevel(before, skyBy, d, lit.lod).rgb * w; all += w;
  } } }
  textureStore(cube, id.xy, id.z, vec4f(sum / all, 1.0));
}
/** On the way from one light to the next. */
@compute @workgroup_size(8, 8) fn between(@builtin(global_invocation_id) id: vec3u) {
  let size = textureDimensions(cube).x; let d = facing(id.z, (vec2f(id.xy) + 0.5) / f32(size) * 2.0 - 1.0); let level = log2(256.0 / f32(size));
  textureStore(cube, id.xy, id.z, mix(textureSampleLevel(before, skyBy, d, level), textureSampleLevel(after, skyBy, d, level), lit.share));
}
