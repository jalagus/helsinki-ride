// Lights every point of the picture once, whatever drew it.
#include "lib/world.wgsl"
#include "lib/surface.wgsl"
#include "lib/dots.wgsl"
#include "lib/light.wgsl"
@group(0) @binding(0) var<uniform> frame: Frame;
@group(1) @binding(0) var colour: texture_2d<f32>;
@group(1) @binding(1) var glow: texture_2d<f32>;
@group(1) @binding(2) var direction: texture_2d<u32>;
@group(1) @binding(3) var matter: texture_2d<u32>;
@group(1) @binding(4) var number: texture_2d<u32>;
@group(1) @binding(5) var depth: texture_depth_2d;
@group(1) @binding(6) var out: texture_storage_2d<rgba16float, write>;
@compute @workgroup_size(8, 8) fn light(@builtin(global_invocation_id) g: vec3u) {
  let size = textureDimensions(depth); if (any(g.xy >= size)) { return; } let i = vec2i(g.xy); let d = textureLoad(depth, i, 0); if (d <= 0.0) { textureStore(out, i, vec4f(0.0, 0.0, 0.0, 1.0)); return; }
  let s = kept(textureLoad(colour, i, 0), textureLoad(glow, i, 0), textureLoad(direction, i, 0).r, textureLoad(matter, i, 0).r, textureLoad(number, i, 0).r); textureStore(out, i, lit(s, wayTo(vec2f(g.xy) + 0.5, d), vec2f(g.xy) + 0.5));
}
