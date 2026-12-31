// All of a car but its paint and glass, lamps and wheels among it (`solidMaterial` in src/world/cars.ts), parked bicycles (src/game/parkedBikes.ts), and the metal of monuments (src/world/monuments.ts), whose shaders these are. Change both together.
// Lists of a corner: roughness, metal, and light it gives or whose colour it has; `aHub`: a wheel's middle and height, or, with -1, a stroke on the number plate. Rows of a piece: turn of the wheels, lamps lit, plate, steering; colour of the paint; of the saddle.
#include "lib/kind.wgsl"
const ROLLS = 1u; const WITH_PAINT = 2u; const WORN = 4u;
/** The strokes of nine letters and nine figures: seven to each. */
const STROKES = array<u32, 18>(119u, 57u, 121u, 113u, 118u, 30u, 56u, 115u, 62u, 6u, 91u, 79u, 102u, 109u, 125u, 7u, 127u, 111u);
fn stroke(hub: f32, plate: f32) -> bool { let n = u32(hub + 0.5); let at = n / 8u; let r = fract(sin(plate * 12.9898 + f32(at) * 78.233) * 4375.5453); return ((STROKES[min(8u, u32(r * 9.0)) + select(9u, 0u, at < 3u)] >> (n - at * 8u)) & 1u) == 1u; }
fn rolled(q: vec3f, hub: f32, roll: vec4f) -> vec3f { var c = cos(roll.x); var s = sin(roll.x); let v = vec3f(q.x, c * q.y - s * q.z, s * q.y + c * q.z); if (hub < 0.0) { return v; } c = cos(roll.w); s = sin(roll.w); return vec3f(c * v.x + s * v.z, v.y, c * v.z - s * v.x); }
fn shaped(c: Corner, _t: Thing, was: bool) -> Corner {
  if ((looks[c.look].marks & ROLLS) == 0u) { return c; } var o = c; let hub = vec2f(mine(c, 1u, 0u), mine(c, 1u, 1u)); if (hub.y == 0.0) { return c; } let roll = piece(c, 0u, was);
  if (hub.y > 0.0) { let mid = vec3f(sign(c.at.x) * 0.70, hub.y - 0.004, hub.x); o.at = mid + rolled(c.at - mid, hub.x, roll); o.normal = rolled(c.normal, hub.x, roll); } else if (!stroke(hub.x, roll.z)) { o.at = vec3f(0.0, 0.4, 0.0); } return o;
}
fn laid(c: Corner, _t: Thing, q: Point) -> Point {
  var p = q; let marks = looks[c.look].marks; var matter = vec3f(mine(c, 0u, 0u), mine(c, 0u, 1u), 0.0); if ((marks & (ROLLS | WITH_PAINT)) != 0u) { matter.z = mine(c, 0u, 2u); }
  if ((marks & ROLLS) != 0u) { matter.z *= piece(c, 0u, false).y; } if ((marks & WITH_PAINT) != 0u) { if (matter.z > 1.5) { p.colour = piece(c, 2u, false).rgb; } else if (matter.z > 0.5) { p.colour = piece(c, 1u, false).rgb; } matter.z = 0.0; }
  p.more = vec4f(matter, 0.0); if ((marks & WORN) != 0u) { p.more = vec4f(c.at, 0.0); p.uv = matter.xy; } return p;
}
fn hash3(p: vec3f) -> f32 { return fract(sin(dot(p, vec3f(12.99, 78.23, 37.72))) * 43758.55); }
fn soft3(p: vec3f) -> f32 {
  let i = floor(p); var f = fract(p); f = f * f * (3.0 - 2.0 * f); let o = vec2f(0.0, 1.0);
  return mix(mix(mix(hash3(i), hash3(i + o.yxx), f.x), mix(hash3(i + o.xyx), hash3(i + o.yyx), f.x), f.y), mix(mix(hash3(i + o.xxy), hash3(i + o.yxy), f.x), mix(hash3(i + o.xyy), hash3(i + o.yyy), f.x), f.y), f.z);
}
fn surface(p: Point) -> Surface {
  // Through rims and windows one looks at the backs of things.
  if (!front && (looks[p.look].flags & FRONTS) != 0u) { discard; }
  var s = plainSurface(p); if ((looks[p.look].marks & WORN) == 0u) { s.rough = p.more.x; s.metal = p.more.y; s.glow += s.colour * p.more.z; return s; }
  let at = p.more.xyz; let worn = soft3(at * 3.1) * 0.6 + soft3(at * vec3f(17.0, 5.0, 17.0)) * 0.4; s.colour *= 0.72 + 0.52 * worn; if (p.uv.x > 0.85) { s.colour *= 0.7 + 0.6 * soft3(at * 140.0); } s.rough = clamp(p.uv.x + (worn - 0.5) * 0.3, 0.08, 1.0); s.metal = p.uv.y; return s;
}
