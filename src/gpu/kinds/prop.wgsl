// Street furniture and all else that ages: grain and grey in wood, bloom on zinc, chipped paint and rust, grime from the ground up. A port of `freshProp` in src/world/propKit.ts. Change both together.
// Lists of a corner: `aStuff` (roughness, metal, sort: 1-3 wood by the way its grain runs, 4 zinc, 5 paint, 6 hulls, 7 cloth); `aThin` for bars; `aHome`, whose bicycle it belongs to. `own`: the eye's place and metres round it (`uEye`).
#include "lib/kind.wgsl"
#include "lib/bump.wgsl"
#include "lib/grain.wgsl"
const WORLD = 1u; const AFLOAT = 2u; const BARS = 4u; const HOME = 16u; const THIN_LIST = 1u;
#include "lib/thin.wgsl"
/** Things stand apart by where they are, so that no two age alike. */
fn seedOf(c: Corner, t: Thing) -> f32 { return select(0.0, fract(t.x.w * 0.137 + t.z.w * 0.311) * 40.0, (looks[c.look].flags & LOOSE) != 0u); }
fn shaped(c: Corner, t: Thing, was: bool) -> Corner {
  let marks = looks[c.look].marks; if ((marks & (AFLOAT | HOME)) == 0u) { return c; } var o = c;
  if ((marks & HOME) != 0u) { let eye = looks[c.look].own[0]; if (distance(vec2f(mine(c, 2u, 0u), mine(c, 2u, 1u)), eye.xy) < eye.z) { o.at = vec3f(0.0, -1000.0, 0.0); } }
  if ((marks & AFLOAT) != 0u) {
    // Moored boats rise, nod and roll a little, each in its own time; masts swing the furthest.
    let time = frame.time - select(0.0, frame.dt, was); let seed = seedOf(c, t); let roll = 0.017 * sin(time * 1.35 + seed) + 0.009 * sin(time * 2.1 + seed * 1.7); let nod = 0.006 * sin(time * 1.7 + seed * 2.3);
    o.at += vec3f(-c.at.y * roll, c.at.x * roll + c.at.z * nod + 0.022 * sin(time * 1.1 + seed * 0.6), -c.at.y * nod);
  } return o;
}
fn laid(c: Corner, t: Thing, q: Point) -> Point { var p = q; p.more = vec4f(c.at, seedOf(c, t)); let s = unpack4x8unorm(word(listOf(c, 0u))); p.own = vec4f(s.x, s.y, round(s.z * 255.0), 0.0); return thinned(c, t, p); }
fn surface(q: Point) -> Surface {
  let marks = looks[q.look].marks; if (!THIN && (marks & BARS) != 0u && coverOf(q) < 0.999) { discard; }
  let vOwn = q.more.xyz; let vSeed = q.more.w; let vStuff = q.own.xyz; let inWorld = (marks & WORLD) != 0u; var base = q.colour; var propRough: f32; var propMetal: f32; var propRelief: f32;
  let kind = i32(vStuff.z + 0.5); let p = vOwn + vSeed; propRough = vStuff.x; propMetal = vStuff.y; propRelief = 0.0;
  let px = length(fwidth(vOwn)); let close = rise(0.02, 0.003, px); let near = rise(0.12, 0.02, px); var c = base;
  let broad = cloud(p * 2.3); let mid = mix(0.5, cloud(p * 11.0), near); let fine = mix(0.5, cloud(p * 70.0), close);
  if (kind >= 1 && kind <= 3) {
    let g = select(select(p.xzy, p.xyz, kind == 3), p.zyx, kind == 1); // the grain runs along the last one
    let ring = cloud(vec3f(g.xy * 34.0, g.z * 1.6)); let hair = mix(0.5, cloud(vec3f(g.xy * 210.0, g.z * 5.0)), close); let crack = close * rise(0.80, 0.90, cloud(vec3f(g.xy * 95.0, g.z * 2.2)));
    c *= 0.72 + 0.34 * ring + 0.24 * hair; c = mix(c, vec3f(dot(c, vec3f(0.34))) * vec3f(1.12, 1.08, 1.0), 0.18 + 0.45 * rise(0.35, 0.8, broad)); c *= 1.0 - 0.6 * crack;
    propRough = clamp(0.86 - 0.22 * ring, 0.4, 1.0); propRelief = (0.55 * hair + 0.45 * ring - crack) * 0.0012;
  } else if (kind == 4) {
    c *= 0.80 + 0.22 * mid + 0.14 * fine + 0.10 * broad; propRough = clamp(vStuff.x + 0.35 * (mid - 0.45), 0.2, 0.9);
  } else if (kind == 5) {
    let chip = near * rise(0.74, 0.79, 0.62 * cloud(p * 24.0) + 0.38 * broad + 0.05 * fine); c *= 0.90 + 0.12 * broad + 0.08 * mid;
    c = mix(c, vec3f(0.115, 0.052, 0.026) * (0.6 + 0.8 * fine), chip * 0.85); propRough = mix(clamp(vStuff.x + 0.22 * (mid - 0.4), 0.12, 1.0), 0.95, chip); propMetal *= 1.0 - chip; propRelief = -chip * 0.0006;
  } else if (kind == 6) {
    // Weed and scum at the waterline, chalky higher up.
    let foul = rise(0.13, 0.0, vOwn.y + 0.07 * (cloud(vOwn * vec3f(3.0, 9.0, 3.0)) - 0.5)); c *= 0.93 + 0.1 * broad; c = mix(c, vec3f(0.045, 0.055, 0.022), foul * 0.85); propRough = mix(vStuff.x + 0.12 * (broad - 0.4), 0.9, foul);
  } else if (kind == 7) { let weave = mix(0.5, 0.5 + 0.5 * sin(vOwn.x * 900.0) * sin((vOwn.y + vOwn.z) * 900.0), rise(0.004, 0.001, px)); c *= 0.78 + 0.2 * broad + 0.2 * weave; }
  else { c *= 0.94 + 0.09 * broad; propRough = clamp(vStuff.x + 0.16 * (mid - 0.45), 0.05, 1.0); }
  // Splashes and dust off the ground.
  if (!inWorld && kind != 6 && kind != 7) { let dirt = rise(0.42, 0.0, vOwn.y + 0.25 * (mid - 0.5)) * 0.55; c = mix(c, vec3f(0.13, 0.115, 0.095), dirt * (0.55 + 0.45 * mid)); propRough = mix(propRough, 0.95, dirt); propMetal *= 1.0 - dirt; }
  base = c;
  var s = plainSurface(q); s.colour = base; s.rough = propRough; s.metal = propMetal; s.normal = bumped(q.normal, q.way, propRelief, 1e6, 2e6); return s;
}
