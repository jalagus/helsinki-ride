// What the water mirrors, made ready to be read: haze between the water and what stands there, and the light multiplied by its share (1, or 0 where there is only sky), so that smaller copies blend rightly with the sky. As RESOLVE in src/world/waterMirror.ts.
#include "picture/shot.wgsl"
#include "sky/lookup.wgsl"
#include "water/data.wgsl"
@group(0) @binding(0) var<uniform> shot: Shot;
@group(0) @binding(1) var<uniform> water: Water;
@group(0) @binding(2) var seen: texture_2d<f32>;
@group(0) @binding(3) var seenDepth: texture_depth_2d;
@group(0) @binding(4) var<uniform> heaven: Heaven;
@group(0) @binding(5) var skyMap: texture_2d<f32>;
@group(0) @binding(6) var auroraMap: texture_2d<f32>;
@group(0) @binding(7) var skyBy: sampler;
@group(0) @binding(8) var out: texture_storage_2d_array<rgba16float, write>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let size = textureDimensions(out); if (any(g.xy >= size)) { return; } let d = textureLoad(seenDepth, g.xy, 0); if (d <= 0.0) { textureStore(out, g.xy, 0u, vec4f(0.0)); return; }
  // From the eye below the surface upwards. `high`: how far the real one is above it.
  let q = (vec2f(g.xy) + 0.5) / vec2f(size) * 2.0 - 1.0; var ray = shot.ahead.xyz + (shot.across.xyz * q.x - shot.up.xyz * q.y) * WIDER; ray.y = -ray.y; let len = length(ray); let high = shot.eye.y - water.still.x;
  let dist = max(metres(d) - high / max(ray.y, 1e-4), 0.0) * len; ray /= len; let top = max(ray.y, 0.0) * dist; let k = select((1.0 - exp(-top / 160.0)) * 160.0 / max(top, 1e-4), 1.0, top < 0.5);
  let c = mix(min(textureLoad(seen, g.xy, 0).rgb, vec3f(12.0)), skyAt(normalize(vec3f(ray.x, max(ray.y, 0.0) + 0.045, ray.z)), 6.0), 1.0 - exp(-pow(shot.haze * dist * k, 1.15))); textureStore(out, g.xy, 0u, vec4f(c, 1.0));
}
