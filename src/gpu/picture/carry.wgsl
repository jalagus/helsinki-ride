// A picture taken along to another size, for the past of the blending when the window changes: starting it afresh would flash the whole screen.
#include "lib/whole.wgsl"
@group(0) @binding(0) var picture: texture_2d<f32>;
@group(0) @binding(1) var by: sampler;
@group(0) @binding(2) var<uniform> size: vec4f; // 1 over the new size
@fragment fn main(@builtin(position) at: vec4f) -> @location(0) vec4f { return textureSampleLevel(picture, by, at.xy * size.xy, 0.0); }
