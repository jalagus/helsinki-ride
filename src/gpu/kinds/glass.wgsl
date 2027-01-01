// Panes one looks through: of shelters, padel courts and cars. Those of cars are tinted by the colour of their corners and darken what lies behind by how clear the paint is (src/world/cars.ts).
#include "lib/kind.wgsl"
#include "lib/grain.wgsl"
const TINTED_ = 1u;
/** `more.x`: how clear the paint of the corner is, for tinted ones; then the place on the car. */
fn laid(c: Corner, _t: Thing, q: Point) -> Point { var p = q; p.more = vec4f(select(1.0, mineHalf(c, 0u).x, (looks[c.look].marks & TINTED_) != 0u), c.at); return p; }
fn surface(p: Point) -> Surface { if ((looks[p.look].marks & TINTED_) != 0u && !front) { discard; } var s = plainSurface(p); s.alpha *= p.more.x; if ((looks[p.look].marks & TINTED_) == 0u) { return s; }
  // A film of dust on the panes of cars, which the sun lights: thick low down and in the corners the wipers leave, in streaks at the sides. Only the renderer of our own has it.
  let at = p.more.yzw; let speckled = cloud(at * 46.0) * 0.5 + cloud(at * vec3f(9.0, 13.0, 9.0)) * 0.5; var film = (0.030 + 0.075 * speckled) * mix(1.5, 0.7, saturate((at.y - 0.85) * 2.2)); film *= 0.7;
  if (at.z > 0.15 && p.more.x < 0.6 && abs(at.x) < 0.80) { let reach = min(length(vec2f(at.x - 0.10, (at.y - 0.92) * 1.55)), length(vec2f(at.x + 0.56, (at.y - 0.92) * 1.55))); film *= mix(0.30, 1.35, smoothstep(0.58, 0.61, reach)); film += 0.035 * (1.0 - smoothstep(0.0, 0.012, abs(reach - 0.60))); }
  s.colour = mix(s.colour, vec3f(0.34, 0.325, 0.295), film); s.alpha = mix(s.alpha, 1.0, film); return s; }
/** Laid over with its colour as it is (`adds` in table.ts). What a tinted pane mirrors is there in full, however clear it is; a plain one gives only its share of everything. Small shadows dim it in haze.wgsl, together with what lies behind. */
@fragment fn clear_(p: Point, @builtin(front_facing) f: bool) -> @location(0) vec4f {
  front = f; let s = done(p); let c = lit(s, p.way, p.at.xy).rgb; if ((looks[p.look].marks & TINTED_) == 0u) { return vec4f(c * s.alpha, s.alpha); }
  var edge = 1.0 - abs(dot(s.normal, normalize(p.way))); edge *= edge; return vec4f(c, mix(s.alpha, 1.0, edge * edge));
}
