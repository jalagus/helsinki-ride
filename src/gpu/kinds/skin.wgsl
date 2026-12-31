// The rider's skin, painted by its place on the body: a port of `skinMaterial` in src/game/bikeModel.ts. Change both together.
#include "lib/kind.wgsl"
#include "lib/people.wgsl"
#include "kinds/body.wgsl"
/** Where the corner was sculpted. */
fn laid(c: Corner, _t: Thing, q: Point) -> Point { var p = q; p.more = vec4f(c.at, 0.0); return p; }
fn surface(p: Point) -> Surface {
  let q = p.more.xyz; let l = looks[p.look]; let uHair = l.own[0].rgb; let uBeard = l.own[0].w; var gH = 0.0; var gHair = 0.0; var gSkin = 1.0;
  var c = paintSkin(p.colour, q, 1.0 - rise(1.5, 5.0, length(p.way)), &gH); let near = 1.0 - rise(1.5, 5.0, length(p.way));
  
  if (q.y > 1.44 && q.z > 0.08) { c = paintFace(c, q, uHair, uBeard, step(uBeard, 0.0), 0.0, near, &gH); gHair = scalp(q); c = mix(c, uHair * 0.7, gHair); gSkin = 1.0 - gHair; }
  else {
    // Fine hairs on shins and forearms, redder elbows and knees, veins and freckles where the sun gets at it.
    let hairs = rise(0.80, 0.93, n3(vec3f(q.x * 420.0, q.y * 70.0, q.z * 420.0))) * near * step(0.01, uBeard);
    c *= 1.0 - 0.13 * hairs - 0.05 * rise(0.72, 0.9, n3(q * 260.0)) * near;
    c *= mix(vec3f(1.0), vec3f(1.05, 0.86, 0.82), step(1.06, q.y) * step(q.y, 1.22) * rise(0.24, 0.27, abs(q.x)) * 0.5);
  }
  
  var s = plainSurface(p); s.colour = c; s.rough = mix(s.rough, 0.75, gHair); s.normal = bumped(p.normal, p.way, gH, 2.0, 5.0); s.model = SKINNED; s.thin = gSkin; s.metal = 1.0; return s;
}
