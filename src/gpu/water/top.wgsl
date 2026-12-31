// The depth as it is, before the surface of ponds is drawn into it (top.ts).
#include "lib/whole.wgsl"
@group(0) @binding(0) var depth: texture_depth_2d;
@fragment fn main(@builtin(position) at: vec4f) -> @builtin(frag_depth) f32 { return textureLoad(depth, vec2i(at.xy), 0); }
