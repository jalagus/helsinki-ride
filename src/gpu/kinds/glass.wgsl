// Panes one looks through: of shelters, padel courts and cars. Those of cars are tinted by the colour of their corners and darken what lies behind by how clear the paint is (src/world/cars.ts).
#include "lib/kind.wgsl"
const TINTED_ = 1u;
/** `more.x`: how clear the paint of the corner is, for tinted ones. */
fn laid(c: Corner, _t: Thing, q: Point) -> Point { var p = q; p.more = vec4f(select(1.0, mineHalf(c, 0u).x, (looks[c.look].marks & TINTED_) != 0u), 0.0, 0.0, 0.0); return p; }
fn surface(p: Point) -> Surface { if ((looks[p.look].marks & TINTED_) != 0u && !front) { discard; } var s = plainSurface(p); s.alpha *= p.more.x; return s; }
/** Laid over with its colour as it is (`adds` in table.ts). What a tinted pane mirrors is there in full, however clear it is; a plain one gives only its share of everything. Small shadows dim it in haze.wgsl, together with what lies behind. */
@fragment fn clear_(p: Point, @builtin(front_facing) f: bool) -> @location(0) vec4f {
  front = f; let s = done(p); let c = lit(s, p.way, p.at.xy).rgb; if ((looks[p.look].marks & TINTED_) == 0u) { return vec4f(c * s.alpha, s.alpha); }
  var edge = 1.0 - abs(dot(s.normal, normalize(p.way))); edge *= edge; return vec4f(c, mix(s.alpha, 1.0, edge * edge));
}
