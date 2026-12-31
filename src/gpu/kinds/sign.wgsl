// Signs: plates by the street (cut out, bare aluminium behind), what is printed on tram stops, and boards that always shine. src/world/signs.ts, platformDraw.ts and trams.ts. Change both together.
// List of a corner: how strongly it shines once the street lamps are lit.
#include "lib/kind.wgsl"
@group(2) @binding(0) var map: texture_2d<f32>;
const PLATE = 1u; const LIT = 2u; const ON = 4u;
fn laid(c: Corner, _t: Thing, q: Point) -> Point { var p = q; p.more = vec4f(mine(c, 0u, 0u), 0.0, 0.0, 0.0); return p; }
fn surface(p: Point) -> Surface {
  var s = plainSurface(p); let marks = looks[p.look].marks; let t = textureSample(map, smooth_, p.uv); s.colour *= t.rgb; s.alpha *= t.a;
  if ((marks & PLATE) != 0u) { s.model = PLATED; }
  if ((marks & PLATE) != 0u && !front) { s.colour = vec3f(0.36, 0.37, 0.38); s.metal = 0.6; } if ((marks & LIT) != 0u) { s.glow += s.colour * p.more.x * frame.lamps; } if ((marks & ON) != 0u) { s.glow *= t.rgb; } return s;
}
