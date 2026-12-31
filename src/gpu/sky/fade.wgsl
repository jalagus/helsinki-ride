// The newest sky laid over the one in view, thinly: the strength comes from the blending of the pipeline.
@group(0) @binding(0) var draft: texture_2d<f32>;
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { return vec4f(f32(i32(i & 1u) * 4 - 1), f32(i32(i >> 1u) * 4 - 1), 0.0, 1.0); }
@fragment fn fs(@builtin(position) at: vec4f) -> @location(0) vec4f { return textureLoad(draft, vec2u(at.xy), 0); }
