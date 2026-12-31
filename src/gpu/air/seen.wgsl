// What air does to a point of the picture. Needs `airMap` (one single cell: the air is clear) and `skyBy`-like `airBy`, which stops at the edges.
#include "air/cells.wgsl"
fn airThere() -> bool { return textureDimensions(airMap).x > 1u; }
/** Light from the air up to depth z (rgb), and what share of the light from there arrives (alpha). A cell holds the way to its far side. */
fn airTo(uv: vec2f, z: f32) -> vec4f {
  let k = cellOf(z) - 1.0; let first = textureSampleLevel(airMap, airBy, vec3f(uv, (max(k, 0.0) + 0.5) / SIDE.z), 0.0); return select(first, mix(vec4f(0.0, 0.0, 0.0, 1.0), first, k + 1.0), k < 0.0);
}
