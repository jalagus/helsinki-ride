/** One triangle over the whole picture. The first row of a picture is where `uv.y` is 0, as WebGL has it. */
@vertex fn all(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { return vec4f(f32(i32(i & 1u) * 4 - 1), f32(i32(i >> 1u) * 4 - 1), 0.0, 1.0); }
