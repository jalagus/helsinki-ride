// People behind glass: drivers of cars (src/game/driver.ts) and passengers of trams (src/game/passengers.ts), whose shaders these are. Change both together.
// Rows of a piece: colour of skin, of hair, of legs, and for passengers who they are: long hair or not, and a number of their own. `own`: how far the body leans; then the light in the tram, and a clock.
#include "lib/kind.wgsl"
const PASSENGER = 1u;
/** Heads turn about the neck, now and then, to look at something else. */
fn look(c: Corner, h: f32, was: bool) -> vec2f {
  let me = piece(c, 3u, was).y; let at = (looks[c.look].own[1].y - select(0.0, frame.dt, was)) * 0.11 + me * 7.3; let k = floor(at); let f = smoothstep(0.0, 0.10, at - k); let r = fract(sin(vec2f(k, k + 1.0) * 12.9898 + me * 78.233) * 43758.5453); let a = (mix(r.x, r.y, f) - 0.5) * 1.3 * smoothstep(0.555, 0.66, h); return vec2f(cos(a), sin(a));
}
fn twist(v: vec3f, l: vec2f) -> vec3f { return vec3f(l.x * v.x + l.y * v.z, v.y, l.x * v.z - l.y * v.x); }
fn shaped(c: Corner, _t: Thing, was: bool) -> Corner {
  if ((looks[c.look].marks & PASSENGER) == 0u) { return c; } var o = c; let part = mine(c, 0u, 0u);
  if (c.at.y > 0.55 && abs(c.at.x) < 0.13) { let l = look(c, c.at.y, was); o.normal = twist(c.normal, l); if (abs(part - 2.0) > 0.5) { let neck = vec3f(0.0, 0.0, looks[c.look].own[0].x - 0.085); o.at = neck + twist(c.at - neck, l); } }
  // Of long and short hair only one is there.
  let long = piece(c, 3u, was).x > 0.5; if ((abs(part - 1.0) < 0.5 && long) || (abs(part - 4.0) < 0.5 && !long)) { o.at = vec3f(0.0, 0.3, -0.05); } return o;
}
fn laid(c: Corner, _t: Thing, q: Point) -> Point {
  var p = q; let l = looks[c.look]; let guest = (l.marks & PASSENGER) != 0u; let part = mine(c, 0u, 0u); p.more = vec4f(c.at - vec3f(0.0, 0.0, l.own[0].x), 0.0); p.own.x = part;
  if (part < 0.5) { p.colour = piece(c, 0u, false).rgb; } else if (part < 1.5 || (guest && part > 3.5 && part < 4.5)) { p.colour = piece(c, 1u, false).rgb; } else if (part > 2.5) { if (!guest) { p.colour = vec3f(0.022, 0.026, 0.036); } else if (part < 3.5) { p.colour = piece(c, 2u, false).rgb; } else { p.colour = vec3f(0.03); } }
  return p;
}
fn surface(p: Point) -> Surface {
  var s = plainSurface(p); let head = p.more.xyz; let px = length(fwidth(head)) + 1e-4; let part = p.own.x; let l = looks[p.look]; if ((l.marks & PASSENGER) == 0u) { return s; }
  if (part < 0.5 && head.z > -0.02 && head.y > 0.6) {
    let x = abs(head.x); let lid = length((vec2f(x, head.y) - vec2f(0.031, 0.737)) / vec2f(0.0145, 0.0062)); let iris = length(vec2f(x, head.y) - vec2f(0.031, 0.737));
    s.colour = mix(s.colour, vec3f(0.60, 0.57, 0.53), 1.0 - smoothstep(0.8, 1.2, lid)); s.colour = mix(s.colour, vec3f(0.035, 0.026, 0.02), (1.0 - smoothstep(0.0052 - px * 0.5, 0.0058 + px * 0.5, iris)) * (1.0 - smoothstep(0.9, 1.2, lid)));
    let brow = (1.0 - smoothstep(0.0025, 0.0055, abs(head.y - 0.7605 + max(0.0, x - 0.034) * 0.35))) * smoothstep(0.012, 0.018, x) * (1.0 - smoothstep(0.044, 0.052, x)); s.colour *= 1.0 - 0.62 * brow;
    let lips = (1.0 - smoothstep(0.004, 0.008, abs(head.y - 0.682))) * (1.0 - smoothstep(0.017, 0.024, x)); s.colour = mix(s.colour, s.colour * vec3f(0.78, 0.50, 0.48), lips);
  }
  if (abs(part - 1.0) < 0.5 || abs(part - 4.0) < 0.5) { let a = atan2(head.x, head.z + 0.09); s.colour *= 0.72 + 0.34 * sin(a * 61.0 + sin(head.y * 40.0) * 1.3) * sin(a * 23.0 + head.y * 31.0) + 0.28 * smoothstep(0.70, 0.86, head.y); }
  // Inside a tram there is less of the sky than out in the street.
  s.glow = s.colour * vec3f(1.0, 0.88, 0.70) * l.own[1].x * (0.30 + 0.35 * saturate(p.normal.y * 0.5 + 0.5)); s.colour *= 0.62; return s;
}
