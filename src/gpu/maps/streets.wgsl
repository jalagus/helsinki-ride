// The streets round the viewer as lines, see streets.ts: every point learns how far it lies from the middle of the nearest lane, and how old the surface is there.
#include "lib/whole.wgsl"
/** A stretch of a line: its ends from the middle of the map; `how`: age, metres by which others go before it, and how likely cars stand still at either end, below 0 where none drive; of a cut as maps/cuts.ts has it. `map`: 1 over half its width, metres of a point. */
struct Lane { @location(0) ends: vec4f, @location(1) how: vec4f }
@group(0) @binding(0) var<uniform> map: vec4f;
struct Spot { @builtin(position) at: vec4f, @location(0) place: vec2f, @location(1) @interpolate(flat) ends: vec4f, @location(2) @interpolate(flat) how: vec4f }
/** How far a line counts, metres: as wide as any carriageway is beside its lane. */
const WIDE = 9.0;
@vertex fn line(@builtin(vertex_index) v: u32, l: Lane) -> Spot {
  let a = l.ends.xy; let b = l.ends.zw; let long = max(length(b - a), 1e-4); let on = (b - a) / long; let u = f32(v & 1u); let s = f32(v >> 1u) * 2.0 - 1.0;
  let p = mix(a - on * WIDE, b + on * WIDE, u) + vec2f(-on.y, on.x) * s * WIDE; return Spot(vec4f(p * map.x, 0.0, 1.0), p, l.ends, l.how);
}
/** The same close round a cut or a seam. */
@vertex fn strip(@builtin(vertex_index) v: u32, l: Lane) -> Spot {
  let a = l.ends.xy; let b = l.ends.zw; let long = length(b - a); let on = select(vec2f(1.0, 0.0), (b - a) / max(long, 1e-4), long > 1e-3); let u = f32(v & 1u); let s = f32(v >> 1u) * 2.0 - 1.0;
  let p = mix(a - on * 1.3, b + on * 1.3, u) + vec2f(-on.y, on.x) * s * 1.5; return Spot(vec4f(p * map.x, 0.0, 1.0), p, l.ends, l.how);
}
/** And round a tree, as far as its leaves fall. */
@vertex fn round(@builtin(vertex_index) v: u32, l: Lane) -> Spot { let p = l.ends.xy + l.how.x * (vec2f(f32(v & 1u), f32(v >> 1u)) * 2.0 - 1.0); return Spot(vec4f(p * map.x, 0.0, 1.0), p, l.ends, l.how); }
struct Out { @location(0) colour: vec4f, @builtin(frag_depth) far: f32 }
/** How far along it the nearest point of a line lies, from 0 to 1, and how far off. */
fn off(s: Spot) -> vec2f { let d = s.ends.zw - s.ends.xy; let t = saturate(dot(s.place - s.ends.xy, d) / max(dot(d, d), 1e-6)); return vec2f(t, length(s.place - s.ends.xy - d * t)); }
/** The nearest line wins, by its depth; past the end of a lane there are no tracks, or they would run round it in rings. Streets and paths are kept apart: one that crosses the other must not change its asphalt. */
@fragment fn street(s: Spot) -> Out { let d = off(s); if (d.y > WIDE) { discard; } let past = sqrt(max(d.y * d.y - beside(s) * beside(s), 0.0)); return Out(vec4f(select(1.0, d.y / 4.0, s.how.z >= 0.0 && past < 0.6), s.how.x, 0.0, saturate(mix(s.how.z, s.how.w, d.x))), (d.y + s.how.y) / 16.0); }
@fragment fn path(s: Spot) -> Out { let d = off(s); if (d.y > WIDE) { discard; } return Out(vec4f(0.0, 0.0, s.how.x, 1.0), d.y / 16.0); }
/** Metres to the edge of a cut, below 0 within it. */
@fragment fn cut(s: Spot) -> Out {
  let d = s.ends.zw - s.ends.xy; let long = length(d); let p = s.place - 0.5 * (s.ends.xy + s.ends.zw); var e = length(p) - s.how.x;
  if (s.how.z < 0.5) { let on = d / max(long, 1e-4); let q = abs(vec2f(dot(p, on), dot(p, vec2f(-on.y, on.x)))) - vec2f(0.5 * long, s.how.x); e = length(max(q, vec2f(0.0))) + min(max(q.x, q.y), 0.0); }
  if (e > 0.5) { discard; } return Out(vec4f(saturate(e + 0.5), s.how.y, 0.0, 0.0), (e + 2.0) / 4.0);
}
/** Metres across a line, with a sign, so that it can be made to wander later. */
fn beside(s: Spot) -> f32 { let d = s.ends.zw - s.ends.xy; return dot(s.place - s.ends.xy, vec2f(-d.y, d.x)) / max(length(d), 1e-4); }
/** What it is ends half a metre from it, the metres go on a little: between a point that knows and one that does not they would pass through 0 again. */
@fragment fn seam(s: Spot) -> Out { let d = off(s).y; if (d > 0.8) { discard; } return Out(vec4f(0.0, 0.0, saturate(beside(s) + 0.5), select(0.0, s.how.x / 255.0, d < 0.46)), d); }
@fragment fn drain(s: Spot) -> Out { let d = off(s).y; if (d > 0.8) { discard; } return Out(vec4f(0.0, 0.0, saturate(beside(s) + 0.5), select(0.0, 1.0, d < 0.46)), d); }
/** Metres to where wheels go on a path. */
@fragment fn wheel(s: Spot) -> Out { let d = off(s).y; if (d > 1.0) { discard; } return Out(vec4f(0.0, 0.5 * d, 0.0, 0.0), d); }
/** From a half under the middle of a crown to 1 where its leaves fall no more. */
@fragment fn tree(s: Spot) -> Out { let d = length(s.place - s.ends.xy) / s.how.x; if (d > 1.0) { discard; } return Out(vec4f(0.0, 0.5 + 0.5 * d, 0.0, 0.0), d); }
/** Where there is no line: no lane, and neither new nor old. And where there is neither cut nor seam. */
@fragment fn none() -> @location(0) vec4f { return vec4f(1.0, 0.5, 0.5, 0.0); }
@fragment fn bare() -> @location(0) vec4f { return vec4f(1.0, 1.0, 1.0, 0.0); }
