// Where things stand that matter to the grass, seen from above, see lawns.ts: each writes how far off it is, and of all the least stays.
/** `map`: 1 over half the map's width, and as many metres round a line as hear of it. */
@group(0) @binding(0) var<uniform> map: vec4f;
struct Spot { @builtin(position) at: vec4f, @location(0) place: vec2f, @location(1) @interpolate(flat) ends: vec4f, @location(2) @interpolate(flat) how: vec2f }
@vertex fn strip(@builtin(vertex_index) v: u32, @location(0) ends: vec4f, @location(1) how: vec2f) -> Spot {
  let a = ends.xy; let b = ends.zw; let long = length(b - a); let on = select(vec2f(1.0, 0.0), (b - a) / max(long, 1e-4), long > 1e-3); let wide = select(map.y + how.y, how.y, how.x == 1.0); let u = f32(v & 1u); let s = f32(v >> 1u) * 2.0 - 1.0;
  let p = mix(a - on * wide, b + on * wide, u) + vec2f(-on.y, on.x) * s * wide; return Spot(vec4f(p * map.x, 0.0, 1.0), p, ends, how);
}
/** Near: metres, of 1, to what a mower goes round; of 2, to worn ground; 0 by a trunk to 1 at the edge of its crown; of 2, to gravel. Far: of 40, to a street, a house, a path. */
@fragment fn mark(s: Spot) -> @location(0) vec4f {
  let d = s.ends.zw - s.ends.xy; let t = saturate(dot(s.place - s.ends.xy, d) / max(dot(d, d), 1e-6)); let off = length(s.place - s.ends.xy - d * t); let e = max(off - s.how.y, 0.0); var o = vec4f(1.0);
  switch (i32(s.how.x)) { case 0: { o.r = e; } case 1: { o.b = off / s.how.y; } case 2, 4: { o.g = e / 2.0; } case 3: { o.a = e / 2.0; } case 5: { o.r = e / 40.0; } case 6: { o.g = e / 40.0; } default: { o.b = e / 40.0; } } return o;
}
