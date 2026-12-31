// The map of the ground round the viewer, see around.ts. First its classes seen from above; then every point learns of the nearest border of its own surface, by jumps that get shorter.
#include "lib/whole.wgsl"
@group(1) @binding(0) var<uniform> piece: vec4f; // where its middle lies from that of the map, and 1 over half its width
@group(1) @binding(2) var<storage, read> clusters: array<vec4u>;
#include "lib/heap.wgsl"
struct Step { jump: i32, far: f32, broad: f32 }
@group(0) @binding(0) var<uniform> own: Step;
@group(0) @binding(1) var classes: texture_2d<f32>;
@group(0) @binding(2) var seeds: texture_2d<f32>;

struct Above { @builtin(position) at: vec4f, @location(0) @interpolate(flat) class_: f32 }
/** The highest ground shows. South is in the first row, as WebGL has it. */
@vertex fn above(@builtin(vertex_index) v: u32, @builtin(instance_index) k: u32) -> Above {
  let c = clusterAt(k); if (v >= c.many * 3u) { return Above(vec4f(0.0, 0.0, 0.0, 1.0), 0.0); }
  let a = c.corners + cornerOf(c, v) * c.stride; let p = word(a); let q = word(a + 1u); let at = piece.xyz + c.start + vec3f(f32(p & 0xffffu), f32(p >> 16u), f32(q & 0xffffu)) * c.step;
  var more = a + 3u; if ((c.has & 3u) != 0u) { more++; } if ((c.has & 4u) != 0u) { more += 6u; } var class_ = 0.0; if ((c.has & 8u) != 0u) { class_ = f32(word(more) >> 24u); }
  // Paint lies on the road, so it does not count as a surface of its own.
  if (class_ == 16.0) { class_ = 1.0; } return Above(vec4f(at.x * piece.w, at.z * piece.w, (299.0 - at.y) / 399.0, 1.0), class_);
}
@fragment fn classed(a: Above) -> @location(0) vec4f { return vec4f((a.class_ + 1.0) / 255.0, 0.0, 0.0, 1.0); }

fn classAt(p: vec2i) -> f32 { return textureLoad(classes, clamp(p, vec2i(0), vec2i(textureDimensions(classes)) - 1), 0).r; }
/** Points at a border: how far off it is, own class, and that across. Beyond the edge of the map there is nothing. */
@fragment fn seed(@builtin(position) at: vec4f) -> @location(0) vec4f {
  let p = vec2i(at.xy); let a = classAt(p); var b = a;
  for (var i = 0; i < 4; i++) { let o = classAt(p + vec2i(select(select(0, -1, i == 1), 1, i == 0), select(select(0, -1, i == 3), 1, i == 2))); if (o != a && o > 0.0) { b = o; } }
  if (a > 0.0 && b != a) { return vec4f(128.0 / 255.0, 128.0 / 255.0, a, b); } return vec4f(0.0);
}
@fragment fn jump(@builtin(position) at: vec4f) -> @location(0) vec4f {
  let p = vec2i(at.xy); let mine = classAt(p); var best = 1e9; var o = vec4f(0.0); let size = vec2i(textureDimensions(seeds));
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    let off = vec2i(x, y) * own.jump; let q = p + off; if (any(q < vec2i(0)) || any(q >= size)) { continue; }
    let s = textureLoad(seeds, q, 0); if (s.b == 0.0 || (s.b != mine && s.a != mine)) { continue; }
    let d = floor(s.rg * 255.0 + 0.5) - 128.0 + vec2f(off); let l = dot(d, d); if (l < best && max(abs(d.x), abs(d.y)) < 120.0) { best = l; o = vec4f((d + 128.0) / 255.0, s.ba); }
  } }
  return o;
}
@fragment fn far(@builtin(position) at: vec4f) -> @location(0) vec4f {
  let p = vec2i(at.xy); let mine = classAt(p); let s = textureLoad(seeds, p, 0); if (s.b == 0.0) { return vec4f(mine, 0.0, 1.0, 1.0); }
  let d = floor(s.rg * 255.0 + 0.5) - 128.0; let away = length(d) + select(-0.5, 0.5, s.b == mine);
  return vec4f(mine, select(s.b, s.a, s.b == mine), saturate(away * own.far), saturate(away * own.broad));
}
