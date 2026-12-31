// Laid and poured ground: platforms of trams (paving), skate places in concrete and wood, slabs round pools. A port of src/world/platformDraw.ts, skateDraw.ts and ponds.ts. Change both together.
// List of a corner: `aAt`, metres along the platform, across it from its kerb (-1 on its sides), and up.
#include "lib/kind.wgsl"
#include "lib/glsl.wgsl"
#include "lib/grain.wgsl"
const PAVING = 0u; const CONCRETE = 1u; const WOOD = 2u; const POOLSIDE = 3u;
fn laid(c: Corner, _t: Thing, q: Point) -> Point { var p = q; p.more = vec4f(c.at, c.normal.y); if (looks[c.look].layer == PAVING) { p.more = vec4f(mine(c, 0u, 0u), mine(c, 0u, 1u), mine(c, 0u, 2u), 0.0); } return p; }
/** How much of a point lies in joints this wide that come round every so many metres; `w` is how wide the point is. */
fn joint(x: f32, w: f32, every: f32, wide: f32) -> f32 { let d = abs(fract(x / every + 0.5) - 0.5) * every; let v = max(w, 1e-4); return saturate((wide * 0.5 - d) / v + 0.5) * min(1.0, wide / v); }
fn paving(vAt: vec3f, W: vec3f) -> vec3f { var base: vec3f;
  let q = vAt.xy; let p = vec3f(vAt.x, vAt.z, vAt.y); var c: vec3f; let px = max(length(W.xy), 1e-4); let close = rise(0.012, 0.002, px); let far = rise(0.08, 0.35, px);
    let wide = cloud(p * 0.6); let speck = mix(0.5, grit(floor(p * 260.0)), close); let mottle = cloud(p * 5.0);
    if (vAt.y < -0.5) { c = vec3f(0.40, 0.385, 0.36) * (0.80 + 0.25 * mottle + 0.2 * (speck - 0.5)); c *= 1.0 - 0.6 * joint(vAt.x, W.x, 1.0, 0.010); }
    else {
      let row = floor(q.y / 0.30); let run = q.x + 0.30 * wrap1(row, 2.0); let tone = grit(vec3f(floor(run / 0.60), row, 7.0)); var slab = select(select(vec3f(0.42, 0.405, 0.375), vec3f(0.33, 0.325, 0.315), tone < 0.74), vec3f(0.255, 0.255, 0.258), tone < 0.38);
      slab = mix(slab, vec3f(0.325, 0.32, 0.31), 0.35 + 0.5 * far); slab *= 1.0 - 0.62 * max(joint(q.y, W.y, 0.30, 0.008), joint(run, W.x, 0.60, 0.008));
      let kerb = vec3f(0.46, 0.445, 0.42) * (1.0 - 0.55 * joint(q.x, W.x, 1.0, 0.008)); let strip = vec3f(0.085, 0.088, 0.09) * (1.0 + 0.9 * joint(q.x, W.x, 0.05, 0.02) * close) * (1.0 - 0.4 * joint(q.x, W.x, 0.30, 0.006));
      let w = max(W.y, 1e-4); let k = rise(0.40 - w, 0.40 + w, q.y); let b = rise(0.95 - w, 0.95 + w, q.y) * (1.0 - rise(1.25 - w, 1.25 + w, q.y));
      c = mix(kerb, slab, k); c = mix(c, strip, b); c *= 1.0 - 0.5 * (joint(q.y - 0.40, W.y, 40.0, 0.010));
      c *= 0.84 + 0.18 * wide + 0.14 * mottle + 0.16 * (speck - 0.5);
    }
    base = c; return base;
}
fn poured(p: vec3f, up: f32, c0: vec3f, wide_: vec3f, timber: bool) -> vec3f {
  let px = length(wide_); let close = rise(0.02, 0.003, px); let mid = rise(0.12, 0.02, px); var c = c0;
  if (timber) { let grain = mix(0.5, cloud(vec3f(p.x * 60.0, p.y * 8.0, p.z * 9.0)), close); let wide = cloud(p * 1.4); c *= 0.74 + 0.30 * wide + 0.22 * (grain - 0.5) + 0.10 * cloud(p * 9.0); }
  else {
    let wide = cloud(p * 0.55); let some = cloud(p * 3.1); let fine = mix(0.5, cloud(p * 34.0), mid); let pore = close * rise(0.80, 0.90, cloud(p * 120.0)); c *= 0.80 + 0.20 * wide + 0.12 * some + 0.10 * (fine - 0.5) - 0.18 * pore;
      let j = abs(fract(p.xz * mat2x2f(0.9239, 0.3827, -0.3827, 0.9239) / 4.5) - 0.5) * 4.5; if (up > 0.985) { c *= 1.0 - 0.32 * rise(2.240 - px, 2.246, max(j.x, j.y)) * rise(0.05, 0.01, px); }
  }
  return c * (1.0 - 0.16 * rise(0.99, 0.80, up) * (0.4 + 0.6 * cloud(vec3f(p.x * 5.0, p.y * 1.2, p.z * 5.0)))); // rolled and rubbed
}
/** Light slabs, 60 cm each. */
fn poolside(vSlab: vec3f, colour: vec3f, w: vec2f) -> vec3f { var base = colour;
  let q = vSlab.xz / 0.6; let f = abs(fract(q) - 0.5); let joint = max(rise(0.488 - w.x, 0.494 + w.x, f.x) * min(1.0, 0.02 / max(w.x, 1e-4)), rise(0.488 - w.y, 0.494 + w.y, f.y) * min(1.0, 0.02 / max(w.y, 1e-4)));
  base *= (0.86 + 0.18 * cloud(vec3f(floor(q) * 3.7, 2.0)) + 0.14 * (cloud(vec3f(vSlab.xz * 2.1, 5.0)) - 0.5)) * (1.0 - 0.45 * joint); return base;
}
fn surface(p: Point) -> Surface {
  var s = plainSurface(p); let at = p.more.xyz; let w = fwidth(at);
  switch (looks[p.look].layer) { case PAVING: { s.colour = paving(at, w); } case POOLSIDE: { s.colour = poolside(at, s.colour, w.xz / 0.6); } default: { s.colour = poured(at, p.more.w, s.colour, w, looks[p.look].layer == WOOD); } } return s;
}
