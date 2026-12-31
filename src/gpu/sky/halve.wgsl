// The next smaller copy of a picture or of the six sides of a cube: each point the mean of four.
@group(0) @binding(0) var large: texture_2d_array<f32>;
@group(0) @binding(1) var by: sampler;
@group(0) @binding(2) var small: texture_storage_2d_array<rgba16float, write>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let size = textureDimensions(small); if (any(id.xy >= size)) { return; } textureStore(small, id.xy, id.z, textureSampleLevel(large, by, (vec2f(id.xy) + 0.5) / vec2f(size), id.z, 0.0));
}
