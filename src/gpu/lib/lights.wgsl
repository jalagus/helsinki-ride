// All that light needs to know of the world, as `Lights` in lights.ts binds it: the light pass and glass read the same. Binding 0 belongs to whoever draws.
#include "lib/sun.wgsl"
#include "sky/lookup.wgsl"
#include "sky/shine.wgsl"
#include "lib/open.wgsl"
@group(3) @binding(1) var<uniform> rings: Rings;
@group(3) @binding(2) var ringMap: texture_depth_2d_array;
@group(3) @binding(3) var ringBy: sampler_comparison;
@group(3) @binding(4) var<uniform> heaven: Heaven;
@group(3) @binding(5) var skyMap: texture_2d<f32>;
@group(3) @binding(6) var auroraMap: texture_2d<f32>;
@group(3) @binding(7) var skyBy: sampler;
@group(3) @binding(8) var skyShine: texture_cube<f32>;
@group(3) @binding(9) var glossTable: texture_2d<f32>; // how much a surface mirrors, by roughness and slant: gloss.ts
@group(3) @binding(10) var<uniform> open: Open;
@group(3) @binding(11) var openMap: texture_2d_array<f32>;
@group(3) @binding(12) var openLand: texture_2d<f32>;
@group(3) @binding(13) var flowMap: texture_3d<f32>;
@group(3) @binding(14) var plainBy: sampler;
@group(3) @binding(15) var streetMap: texture_2d<f32>;
@group(3) @binding(16) var<uniform> lamps: Lamps;
@group(3) @binding(17) var pastMap: texture_2d<f32>; // the picture before with its haze; a: metres
#include "lib/lamps.wgsl"
#include "lib/past.wgsl"

/** What is seen of the sky at a place: x how much of it, yzw which way the open part lies; and what is thrown back there. */
struct Around { sky: vec4f, flow: Flow }
fn aroundAt(p: vec3f) -> Around {
  let away = p.xz - open.mid; let h = p.y - textureSampleLevel(openLand, plainBy, ((away + open.half) / GRID + 0.5) / vec2f(textureDimensions(openLand)), 0.0).r; let l = levelOf(h); let uv = away / (2.0 * open.half) + 0.5; let a = i32(l);
  var v = mix(textureSampleLevel(openMap, plainBy, uv, a, 0.0), textureSampleLevel(openMap, plainBy, uv, min(a + 1, 5), 0.0), fract(l)); v = vec4f(v.x, v.yzw * 2.0 - 1.0);
  v = mix(v, vec4f(1.0, 0.0, 0.5, 0.0), saturate(max(max(max(abs(uv.x - 0.5), abs(uv.y - 0.5)) * 2.0 - 0.97, 0.0) / 0.03, (h - 45.0) / 25.0)));
  let q = (p.xz - open.at) / (FLOW * GRID) + 0.5; let real = open.flow * smoothstep(0.49, 0.42, max(abs(q.x - 0.5), abs(q.y - 0.5))); var f = Flow(vec3f(0.0), vec3f(0.0), vec3f(0.0), vec3f(0.0), 0.0);
  if (real > 0.0) { f = flowIn(flowMap, plainBy, q, l); f.mean *= open.gain; f.r *= open.gain; f.g *= open.gain; f.b *= open.gain; f.real = real; } return Around(v, f);
}
/** Sunny grass turns white walls green; eyes make much less of that than a camera does. */
fn lessGreen(c: vec3f) -> vec3f { return vec3f(c.r, min(c.g, mix(max(c.r, c.b), c.g, 0.35)), c.b); }
