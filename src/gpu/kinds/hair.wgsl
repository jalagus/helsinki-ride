// Hair of the rider, whose shape is not painted by person.wgsl: a port of `hairMaterial` in src/game/head.ts. Change both together.
#include "lib/kind.wgsl"
#include "kinds/body.wgsl"
/** Where the corner was sculpted. */
fn laid(c: Corner, _t: Thing, q: Point) -> Point { var p = q; p.more = vec4f(c.at, 0.0); return p; }
fn surface(p: Point) -> Surface {
  let q = p.more.xyz; let a = atan2(q.x, q.z - 0.165); let strand = n3(vec3f(a * 60.0, q.y * 22.0, length(q.xz) * 30.0)); var s = plainSurface(p); s.colour *= combing(q, length(fwidth(q)) * 0.5 + 1e-5); s.open = 0.9; s.normal = bumped(p.normal, p.way, 0.0002 * strand, 3.0, 9.0); return s;
}
