// Railings of bridges: plain metal, but its bars are thinner than a point from some way off (src/world/thin.ts).
#include "lib/kind.wgsl"
const THIN_LIST = 0u; const BARS = 4u;
#include "lib/thin.wgsl"
fn laid(c: Corner, t: Thing, p: Point) -> Point { return thinned(c, t, p); }
fn surface(p: Point) -> Surface { if (!THIN && (looks[p.look].marks & BARS) != 0u && coverOf(p) < 0.999) { discard; } return plainSurface(p); }
