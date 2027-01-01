// All of a car but its paint and glass, lamps and wheels among it (`solidMaterial` in src/world/cars.ts), parked bicycles (src/game/parkedBikes.ts), and the metal of monuments (src/world/monuments.ts), whose shaders these are. Change both together.
// Lists of a corner: roughness, metal, and light it gives or whose colour it has; `aHub`: a wheel's middle and height, or, with -1, a stroke on the number plate. Rows of a piece: turn of the wheels, lamps lit, plate, steering; colour of the paint; of the saddle.
#include "lib/kind.wgsl"
#include "lib/glsl.wgsl"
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
  p.more = vec4f(matter, 0.0); if ((marks & ROLLS) != 0u) { let hub = vec2f(mine(c, 1u, 0u), mine(c, 1u, 1u)); p.uv = vec2f(0.0); if (hub.y > 0.0) { p.uv = vec2f(c.at.y - hub.y + 0.004, c.at.z - hub.x); p.more.w = hub.y; p.own = vec4f(turned(thingOf(c), vec3f(1.0, 0.0, 0.0)), 0.0); } } if ((marks & WORN) != 0u) { p.more = vec4f(c.at, 0.0); p.uv = matter.xy; } return p;
}
fn hash3(p: vec3f) -> f32 { return fract(sin(dot(p, vec3f(12.99, 78.23, 37.72))) * 43758.55); }
fn soft3(p: vec3f) -> f32 {
  let i = floor(p); var f = fract(p); f = f * f * (3.0 - 2.0 * f); let o = vec2f(0.0, 1.0);
  return mix(mix(mix(hash3(i), hash3(i + o.yxx), f.x), mix(hash3(i + o.xyx), hash3(i + o.yyx), f.x), f.y), mix(mix(hash3(i + o.xxy), hash3(i + o.yxy), f.x), mix(hash3(i + o.xyy), hash3(i + o.yyy), f.x), f.y), f.z);
}
fn surface(p: Point) -> Surface {
  let by = length(vec2f(fwidth(p.uv.x), fwidth(p.uv.y)));
  // Through rims and windows one looks at the backs of things.
  if (!front && (looks[p.look].flags & FRONTS) != 0u) { discard; }
  var s = plainSurface(p); if ((looks[p.look].marks & WORN) == 0u) { s.rough = p.more.x; s.metal = p.more.y; s.glow += s.colour * p.more.z; if (p.more.w < 0.1) { return s; }
    // Wheels: what WebGL leaves plain. `uv` turns with them, `more.w` is the radius of the tyre.
    let r = length(p.uv) / p.more.w; let a = atan2(p.uv.y, p.uv.x); let px = by / p.more.w; let grime = soft3(vec3f(p.uv * 31.0, 1.0)) * 0.6 + soft3(vec3f(p.uv * 110.0, 5.0)) * 0.4;
    if (s.metal < 0.05 && s.rough > 0.8 && s.colour.r > 0.004) {
      // Rubber. Blocks only on the face that runs on the road, which the way it looks tells from the side; that is smooth and dull, with three fine rings, and a little brown where it meets the tread.
      let tread = rise(0.62, 0.40, abs(dot(normalize(p.normal), p.own.xyz))) * step(0.9, r); let cut_ = rise(0.10, 0.04, abs(fract(a * 11.5) - 0.5)) * rise(0.016, 0.006, px) * tread; let fade = rise(0.010, 0.004, px);
      let ring = (rise(0.004 + px, 0.001, abs(r - 0.765)) + rise(0.003 + px, 0.001, abs(r - 0.870)) + 0.8 * rise(0.003 + px, 0.001, abs(r - 0.905))) * fade; s.colour = mix(s.colour * 1.5, vec3f(0.062, 0.055, 0.047), saturate((0.16 + 0.34 * rise(0.86, 0.98, r)) * (0.5 + grime) + 0.25 * tread)); s.colour *= 1.0 - 0.30 * saturate(ring) - 0.50 * cut_; s.open = 1.0 - 0.3 * saturate(ring) - 0.5 * cut_; s.rough = 0.92;
    } else if (s.metal > 0.45) {
      // Rims and brakes: brown dust from the pads, thickest towards the hub and where spokes meet the edge; the lip is scuffed.
      let pads = saturate((0.30 + 0.45 * rise(0.42, 0.16, r) + 0.30 * rise(0.55, 0.64, r)) * (0.25 + 1.2 * grime)); s.colour = mix(s.colour, vec3f(0.060, 0.050, 0.041), pads * 0.75); s.rough = mix(s.rough, 0.75, pads); s.metal *= 1.0 - 0.7 * pads; s.rough += 0.14 * step(0.655, r) * hash3(vec3f(floor(a * 70.0), 1.0, 2.0));
    } return s; }
  let at = p.more.xyz; let worn = soft3(at * 3.1) * 0.6 + soft3(at * vec3f(17.0, 5.0, 17.0)) * 0.4; s.colour *= 0.72 + 0.52 * worn; if (p.uv.x > 0.85) { s.colour *= 0.7 + 0.6 * soft3(at * 140.0); } s.rough = clamp(p.uv.x + (worn - 0.5) * 0.3, 0.08, 1.0); s.metal = p.uv.y; return s;
}
