// What the rider wears, and their bottles and the tape on the bars: the panels are those of `cloth` in src/game/bikeModel.ts, change them together. Folds, pockets and seams are drawn here alone; places and widths are those of `jersey` and `bibs` in src/game/body.ts.
#include "lib/kind.wgsl"
#include "lib/people.wgsl"
#include "kinds/body.wgsl"
#include "lib/worn.wgsl"
const JERSEY = 0u; const BIB = 1u; const TAPE = 2u; const SOCK = 3u; const SHOE = 4u; const BOTTLE = 5u;
/** Where the corner was sculpted. */
fn laid(c: Corner, _t: Thing, q: Point) -> Point { var p = q; p.more = vec4f(c.at, 0.0); return p; }
fn surface(p: Point) -> Surface {
  let q = p.more.xyz; let l = looks[p.look]; let alongBy = fwidth(q.y * 0.73 + q.z * 0.68); let px = length(fwidth(q)) * 0.5 + 1e-5; var base = p.colour; var gH = 0.0; let near = 1.0 - rise(1.5, 5.0, length(p.way)); let X = abs(q.x); let side = sign(q.x);
  let knit = sin(q.x * 2600.0) * sin((q.y + q.z) * 2600.0) * near; var w = Worn(0.0, 0.0); gH += 0.00006 * knit; base *= 0.97 + 0.05 * knit; var thread = 0.0; var rough = 0.0;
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
    // Bent over the bars it is drawn tight across the shoulder blades, and what is left over lies in the waist, at the armpits and in the sleeves.
    let armT = ((X - 0.160) * 0.048 - (q.y - 1.362) * 0.237 + (q.z - 0.102) * 0.151) / 0.0812; let sleeve = rise(0.135, 0.160, X) * rise(0.02, 0.12, armT); let behind = rise(0.03, -0.03, ahead); let body = (1.0 - sleeve) * torso;
    let c_ = vec2f(X, along); let here = lot(3.0 + side, 1.0); if (body > 0.0) {
      if (behind > 0.5) { w = folded(w, tuck(c_, vec2f(0.152, 0.262), vec2f(0.080, 0.205), 0.008, 0.0095, 0.0034)); w = folded(w, tuck(c_, vec2f(0.158, 0.225), vec2f(0.105, 0.160 + 0.02 * here), 0.007, 0.0110, 0.0028)); }
      // Where hip and belly fold.
      else { let b_ = vec2f(ahead, along); w = folded(w, tuck(b_, vec2f(0.005, 0.085), vec2f(0.190, 0.120), -0.010, 0.0120, 0.0046)); w = folded(w, tuck(b_, vec2f(0.000, 0.045), vec2f(0.170, 0.060), -0.008, 0.0110, 0.0040)); w = folded(w, tuck(b_, vec2f(0.110, 0.275), vec2f(0.035, 0.190), 0.010, 0.0110, 0.0032)); } }
    if (sleeve > 0.0) { let a_ = vec2f(round_(X - 0.17 - 0.05 * armT, q.z - 0.10 - 0.15 * armT, 0.05), armT * 0.285); let f = folded(tuck(a_, vec2f(-0.070, 0.045), vec2f(0.035, 0.095), 0.006, 0.0085, 0.0034), tuck(a_, vec2f(-0.072, 0.085), vec2f(0.015, 0.125), 0.005, 0.0100, 0.0026)); w = folded(w, Worn(f.h * sleeve, f.hollow * sleeve)); }
    // Three pockets: cloth doubled, drawn down by what is in them, an elastic edge that stands off, and the seams between.
    let wide = rise(0.116, 0.112, X) * behind * torso; let pocket = wide * rise(0.0, 0.012, along) * rise(0.130 + e, 0.130 - e, along); let edge = wide * rise(0.116 - e, 0.116 + e, along) * rise(0.130 + e, 0.130 - e, along);
    let gape = wide * rise(0.1295 - e, 0.1310, along) * rise(0.1400, 0.1312, along); let mid = (X - 0.0375) * step(0.02, along); let middle = step(X, 0.0375); w = folded(w, Worn(0.0, gape * 0.90)); base *= 1.0 - 0.30 * gape;
    w = folded(w, Worn(0.0, pocket * max(0.80 * rise(0.0052, 0.0, abs(mid)), 0.55 * rise(0.104, 0.114, X))));
    base *= 1.0 - 0.07 * edge * (0.6 + 0.4 * sin(q.x * 1800.0) * near); thread = max(thread, wide * stitched(along - 0.1165, q.x, px));
    // Seams where sleeve and panels are sewn on, the gripper at the end of the sleeve.
    w = folded(w, seam((armT - 0.03) * 0.285 + (X - 0.150) * 0.35 + 9.0 * step(X, 0.118), px)); let cuff = sleeve * rise(0.515, 0.520, armT); w = folded(w, Worn(0.0, sleeve * 0.55 * rise(0.012, 0.0, abs(armT - 0.515)))); base *= 1.0 - 0.10 * cuff * (0.5 + 0.5 * sin((q.y - q.z) * 1100.0) * near);
    let panel = X + 0.04 * sin(along * 9.0) - 0.1295; if (along < 0.281) { w = folded(w, seam(panel, px)); }
    // The side panels are a net: small holes in rows.
    let net = sides * rise(0.281, 0.275, along) * near * rise(0.0016, 0.0006, px); let cell = fract(vec2f(q.z + q.y, q.y - q.z) * 260.0) - 0.5; base *= 1.0 - 0.45 * net * rise(0.30, 0.16, length(cell));
  } else if (l.layer == BIB) {
    // Black cloth that is stretched: panels sewn flat, a shine where it is tightest, rings where hip and thigh fold, and the gripper.
    let t = (X - 0.085) * 0.05 + q.z; if (q.z > -0.24) { let hip = vec2f(X, q.y - 0.35 * (q.z + 0.14)); w = folded(w, tuck(hip, vec2f(0.045, 0.985), vec2f(0.150, 1.010), 0.008, 0.0100, 0.0030)); }
    let back = rise(-0.12, -0.17, q.z); let sewn = seam(X - 0.066 - 0.35 * max(0.0, q.y - 0.98), px); w = folded(w, Worn(sewn.h, sewn.hollow * back)); let flank = seam(q.y - 0.935 - 0.28 * (q.z + 0.1) - 0.05 * t, px); w = folded(w, Worn(flank.h, flank.hollow * step(0.10, X)));
    w = folded(w, Worn(0.0, 0.5 * back * rise(0.007, 0.0, X))); base = base * 1.25 + 0.0035 * back; rough = -0.10 * rise(0.55, 0.85, n3(q * 9.0 + 3.0));
  } else if (l.layer == TAPE) { gH = 0.0012 * rise(0.3, 0.7, abs(fract((q.x * 0.8 + q.y + q.z) * 46.0) - 0.5) * 2.0); }
  var s = plainSurface(p); let kit = l.layer >= SOCK;
  if (kit) {
    gH = 0.0; var c = p.colour; let bright = max(c.r, max(c.g, c.b));
    if (l.layer == SOCK) {
      // Ribbed, with two thin rings below the edge; it wrinkles where the ankle bends and takes the dust of the road. Knee and shin are those of the sculpt (`KNEE`, `ANKLE` in src/game/body.ts).
      let o = vec3f(X, q.y, q.z) - vec3f(0.1141, 0.7795, 0.1745); let t = dot(o, vec3f(0.0039, -0.3948, -0.1703)) / 0.1849; let a = atan2(o.x, o.z * 0.918 - o.y * 0.396); let rib = sin(a * 44.0) * near * rise(0.0016, 0.0006, px); let e = px * 2.5;
      let ring = rise(0.0060 + e, 0.0060 - e, abs(t - 0.700)) + rise(0.0035 + e, 0.0035 - e, abs(t - 0.722)); c = mix(c, select(vec3f(0.035, 0.040, 0.050), vec3f(0.50), bright < 0.2), 0.85 * saturate(ring)); c *= 0.95 + 0.06 * rib; let k_ = vec2f(a * 0.040, t * 0.43); w = tuck(k_, vec2f(-0.110, 0.392), vec2f(0.060, 0.404), 0.004, 0.0060, 0.0024); w = folded(w, tuck(k_, vec2f(0.110, 0.412), vec2f(-0.050, 0.420), 0.004, 0.0060, 0.0022)); w = folded(w, Worn(0.0, 0.5 * rise(0.010, 0.0, abs(t - 0.668)) ));
      c *= mix(vec3f(1.0), vec3f(0.80, 0.77, 0.71), 0.65 * rise(0.86, 1.02, t) * n3(q * 60.0)); s.colour = c; s.rough = 0.92; gH = 0.0003 * rib; s.model = CLOTH; s.metal = 0.2; s.thin = 0.06; s = worn(s, w);
    } else if (l.layer == SHOE) {
      // A stiff shoe as racers wear: a darker cup at the heel, a dial, rows of holes, a worn toe. In the shoe's own measures (`upperOf` in src/game/anatomy.ts).
      let y = q.y + 0.0385; let z = q.z + 0.045; let e = px * 1.5; let cup = rise(-0.030 + e, -0.030 - e, z + 0.35 * (y - 0.03)); let top = rise(0.046, 0.052, y); let dial = rise(0.0115 + e, 0.0115 - e, length(vec2f(q.x + 0.004, z - 0.066))) * top; let foot = rise(0.030 + e, 0.027 - e, y);
      let cell = fract(vec2f(z * 1.0, y) * 150.0) - 0.5; let holes_ = rise(0.30, 0.18, length(cell)) * rise(0.085, 0.080, z) * rise(0.030, 0.035, z) * rise(0.036, 0.040, y) * (1.0 - top) * rise(0.0016, 0.0006, px); let scuff = rise(0.55, 0.85, n3(q * vec3f(60.0, 90.0, 60.0))) * rise(0.10, 0.16, z);
      let strap = rise(0.0016 + e, 0.0004, abs(abs(z - 0.112 + 0.25 * q.x) - 0.0125)) * rise(0.036, 0.042, y); let split = rise(0.0012 + e, 0.0004, abs(z + 0.030 + 0.35 * (y - 0.03)));
      c = mix(c, vec3f(0.030, 0.032, 0.036), max(max(0.92 * cup, 0.95 * dial), 0.9 * foot)); c *= 1.0 - 0.75 * holes_; c *= mix(vec3f(1.0), vec3f(0.66, 0.62, 0.56), saturate(0.55 * scuff + 0.50 * rise(0.046, 0.022, y) * n3(q * 90.0))); s.colour = c * (1.0 - 0.45 * max(strap, split));
      s.open = 1.0 - 0.5 * max(strap, max(split, holes_)); s.rough = min(1.0, s.rough + 0.25 * scuff); s.coat *= 1.0 - 0.6 * scuff; gH = 0.0008 * n3(q * 55.0);
    } else {
    // Bottles: cloudy plastic with a printed band, a dark cap and a pale spout. Their places are those in src/game/bikeModel.ts.
    let first = q.z > 0.015; let axis = select(vec3f(0.0, 0.9565, -0.2918), vec3f(0.0, 0.6574, 0.7536), first); let o = q - select(vec3f(0.0, 0.52, -0.10), vec3f(0.0, 0.525, 0.13), first); let h = dot(o, axis); let e = px * 1.5; let level = rise(-0.01, -0.02, h);
    c = mix(c * vec3f(0.90, 0.93, 0.93), c * vec3f(0.72, 0.78, 0.77), level); let print = rise(-0.062 - e, -0.062 + e, h) * rise(-0.004 + e, -0.004 - e, h); let slant = step(0.5, fract((h + atan2(o.x, o.z * axis.y - o.y * axis.z) * 0.020) * 26.0)); c = mix(c, mix(vec3f(0.045, 0.065, 0.085), vec3f(0.42, 0.20, 0.05), slant * step(-0.030, h)), print * 0.92);
    let cap = rise(0.056 - e, 0.056 + e, h); c = mix(c, vec3f(0.020), cap * rise(0.092 + e, 0.092 - e, h)); s.rough = mix(0.34, 0.5, cap); s.open = 1.0 - 0.5 * rise(0.0040, 0.0, abs(h - 0.056)) - 0.35 * rise(0.012, 0.0, abs(h - 0.045)); s.colour = c * (0.93 + 0.10 * n3(q * 40.0)); }
  }
  // Less nap than WebGL gives it: it lay over every fold like wax. `napOf` in lib/people.wgsl.
  s.normal = bumped(p.normal, p.way, gH + w.h, 9.0, 22.0); if (kit) { return s; } s.colour = mix(base, base * 0.55 + 0.02, thread * 0.8); s.rough = clamp(s.rough + rough, 0.05, 1.0); s.model = CLOTH; s.metal = 0.25; s.thin *= 0.42; return worn(s, w);
}
