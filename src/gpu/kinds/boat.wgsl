// Boats under way: sun shines through their sails, and lamps are lit at night (src/world/sailing.ts). `own`: how bright lamps are, where the sun is (3), its light (3).
#include "lib/kind.wgsl"
/** `uv`: is it a sail, and is it a lamp. */
fn laid(c: Corner, _t: Thing, q: Point) -> Point { var p = q; p.uv = vec2f(mine(c, 0u, 0u), mine(c, 0u, 1u)); return p; }
fn surface(p: Point) -> Surface {
  var s = plainSurface(p); let l = looks[p.look]; s.rough = mix(s.rough, 0.85, p.uv.x); let sun = normalize(l.own[0].yzw); s.glow += s.colour * vec3f(1.0, 0.95, 0.84) * l.own[1].xyz * (0.24 * p.uv.x * max(-dot(p.normal, sun), 0.0)) + vec3f(1.0, 0.72, 0.42) * p.uv.y * l.own[0].x; return s;
}
