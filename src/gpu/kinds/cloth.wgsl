// Knitted cloth of the rider and tape on the bars: a port of `cloth` in src/game/bikeModel.ts. Change both together.
#include "lib/kind.wgsl"
#include "lib/people.wgsl"
#include "kinds/body.wgsl"
const JERSEY = 0u; const BIB = 1u; const TAPE = 2u;
/** Where the corner was sculpted. */
fn laid(c: Corner, _t: Thing, q: Point) -> Point { var p = q; p.more = vec4f(c.at, 0.0); return p; }
fn surface(p: Point) -> Surface {
  let q = p.more.xyz; let l = looks[p.look]; let alongBy = fwidth(q.y * 0.73 + q.z * 0.68); var base = p.colour; var gH: f32; let near = 1.0 - rise(1.5, 5.0, length(p.way));
  let weave = sin(q.x * 2600.0) * sin((q.y + q.z) * 2600.0) * near; var folds = 0.0; if (l.layer != TAPE) { folds = crease(q * 1.5); }
  gH = select(0.0038, 0.0016, l.layer == BIB) * folds + 0.00006 * weave; base *= 0.91 + 0.15 * folds + 0.05 * weave;
  if (l.layer == JERSEY) {
    // Dark side panels, a pale chest band with a thin stripe, and a zip line down the back seam.
    let along = (q.y - 1.085) * 0.73 + (q.z + 0.195) * 0.68;
    let torso = step(1.0, q.y); let e = 0.7 * alongBy;
    let sides = rise(0.128, 0.131, abs(q.x) + 0.04 * sin(along * 9.0)) * step(abs(q.x), 0.24);
    base = mix(base, base * 0.16, sides * torso * rise(0.281 + e, 0.281 - e, along));
    let band = rise(0.280 - e, 0.280 + e, along) * rise(0.337 + e, 0.337 - e, along) * torso; let line = rise(0.347 - e, 0.347 + e, along) * rise(0.354 + e, 0.354 - e, along) * torso;
    base = mix(base, vec3f(0.82), max(band, line) * rise(0.180 + e, 0.180 - e, abs(q.x)));
    let hem = step(along, -0.014 + 0.064 * rise(-0.24, 0.12, q.z)) * torso; base = mix(base, vec3f(0.03), hem);
    let up = (q.y - 1.448) * 0.892 + (q.z - 0.180) * 0.452; let ahead = (q.z + 0.195) * 0.73 - (q.y - 1.085) * 0.68; let neck = step(-0.007, up) * step(abs(q.x), 0.085);
    base = mix(base, base * 0.16, neck);
    let open_ = step(0.05, ahead) * torso * near; base = mix(base, vec3f(0.03), 0.85 * step(0.05, ahead) * torso * rise(0.0032, 0.0022, abs(q.x))); base *= 1.0 - open_ * (0.10 * rise(0.0095, 0.0080, abs(q.x)) + 0.35 * rise(0.0016, 0.0, abs(abs(q.x) - 0.0085)));
    gH += open_ * 0.0010 * rise(0.0045, 0.0025, abs(q.x)) * (0.6 + 0.4 * sin(up * 2600.0));
  } else if (l.layer == TAPE) { gH = 0.0012 * rise(0.3, 0.7, abs(fract((q.x * 0.8 + q.y + q.z) * 46.0) - 0.5) * 2.0); }
  // The nap is half way from the colour of the cloth to white: `napOf` in lib/people.wgsl.
  var s = plainSurface(p); s.colour = base; s.normal = bumped(p.normal, p.way, gH, 6.0, 14.0); s.model = CLOTH; s.metal = 0.5; return s;
}
