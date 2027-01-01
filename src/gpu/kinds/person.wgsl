// A whole person, told apart by the part of the body: a port of `personMaterial` in src/game/person.ts. Change both together.
// `uv` is `aPart`: which part, and the share along it. `more`: the place in the pose they were sculpted in, and how much the arm moves it.
#include "lib/kind.wgsl"
#include "lib/people.wgsl"
#include "kinds/body.wgsl"
#include "lib/worn.wgsl"
const SKIN_ = 0; const FACE = 1; const EYES = 2; const HAIRS = 3; const TOP = 4; const UNDER = 5; const BOTTOM = 6; const SOCK = 7; const SHOE = 8; const SOLE = 9; const BAG = 10; const CAP = 11; const HAND = 12;
/** The player on foot: their own head is in the way of the eye. In the shade it stays, for that is drawn by plain.wgsl. */
const HEADLESS = 1u;
/** The first bone of the arms. */
const ARMS = 13u;

fn laid(c: Corner, _t: Thing, q: Point) -> Point {
  var p = q; let part = mine(c, 0u, 0u); p.uv = vec2f(part, mine(c, 0u, 1u)); let joints = word(c.more); let weights = unpack4x8unorm(word(c.more + 1u)); var arm = 0.0; for (var j = 0u; j < 4u; j++) { if (((joints >> (8u * j)) & 255u) >= ARMS) { arm += weights[j]; } }
  p.more = vec4f(c.at - vec3f(mine(c, 1u, 0u), mine(c, 1u, 1u), mine(c, 1u, 2u)), arm); let k = i32(part + 0.5); if (!MIRROR && (looks[c.look].marks & HEADLESS) != 0u && (k == FACE || k == EYES || k == HAIRS || k == CAP)) { p.at = vec4f(0.0, 0.0, 0.0, 1.0); } return p;
}
var<private> look_: u32;
/** The colour of a part. */
fn colourOf(part: i32) -> vec3f { return row(looks[look_].paper + u32(part)).rgb; }

fn surface(p: Point) -> Surface {
  // Widths first: they may not be asked for behind a test.
  let q = p.more.xyz; let qx = dpdx(q); let qy = dpdy(q); let broad = abs(qx) + abs(qy); let wide = abs(qx.x + qx.y + qx.z) + abs(qy.x + qy.y + qy.z); let armBy = fwidth(p.more.w); let ribs = fwidth(atan2(abs(q.x) - 0.103, q.z + 0.045) * 26.0);
  look_ = p.look; let l = looks[p.look]; let uKind = l.own[0]; let uFace = l.own[1]; let uEye = l.own[2].xyz; let uSeam = vec2f(l.own[2].w, l.own[3].x); let part = i32(p.uv.x + 0.5); let t = p.uv.y;
  var w = Worn(0.0, 0.0); var gOpen = 1.0; let pw = length(broad) * 0.5 + 1e-5;
  var gH = 0.0; var gSkin = 0.0; var gHair = 0.0; var gShift = 0.0; var gComb = vec3f(0.0, 1.0, 0.0); var gSheen = 0.0; var gRough = 0.85;
  let near = 1.0 - rise(1.5, 5.0, length(p.way)); let X = abs(q.x); var c = colourOf(part); 
  let f = q - vec3f(0.000, 0.068, -0.204);
  if (part == SKIN_ || part == FACE || part == HAND) {
    gSkin = 0.8; gRough = 0.50; c = paintSkin(c, q, near, &gH);
    if (part == FACE) {
      c = paintFace(c, f, colourOf(HAIRS), uFace.x, uFace.y, uFace.z, near, &gH);
      gRough += 0.10 * rise(0.05, 0.02, abs(X - 0.045)) - 0.12 * rise(0.03, 0.0, length(f.xy - vec2f(0.0, 1.56)));
      c = livedSkin(c, f, 1.0 - uFace.y, near); let deep = 0.5 * faceHollow(f); gOpen = 1.0 - deep; c = mix(c, c + vec3f(0.0, 0.05, 0.07) * dot(c, vec3f(0.33)), deep * 1.6); gSkin = max(0.8, lightThrough(f));
      let s = uFace.w * scalp(f); c = mix(c, colourOf(HAIRS) * 0.85, s * 0.94); gSkin *= 1.0 - s; gRough = mix(gRough, 0.8, s);
    } else if (part == HAND) {
      // Knuckles are redder, nails paler; cyclists' gloves end half way down the fingers.
      c *= mix(vec3f(1.0), vec3f(1.05, 0.84, 0.80), 0.55 * rise(0.36, 0.44, t) * rise(0.56, 0.46, t) + 0.35 * rise(0.8, 1.0, t));
      let glove = uKind.w * step(t, 0.62) * step(0.02, t); c = mix(c, vec3f(0.012), glove); gSkin *= 1.0 - glove; gRough = mix(gRough, 0.75, glove);
    } else { let hairs = rise(0.72, 0.95, n3(vec3f(q.x * 700.0 + q.y * 90.0, q.y * 150.0, q.z * 700.0))) * near * (1.0 - uFace.y);
      // Limbs: knees and elbows redder and rougher, the shin paler, veins faint under the skin, everywhere uneven.
      let knee = rise(0.060, 0.015, abs(q.y - 0.520)) * rise(0.02, 0.05, q.z); let elbow = rise(0.045, 0.010, abs(q.y - 1.165)) * rise(-0.03, -0.055, q.z); let big = n3(q * 11.0) - 0.5; let vein = rise(0.10, 0.0, abs(n3(vec3f(q.x * 26.0, q.y * 9.0, q.z * 26.0)) - 0.5)) * near;
      c *= mix(vec3f(1.0), vec3f(1.04, 0.84, 0.79), 0.55 * max(knee, elbow)) * (1.0 + 0.10 * big) * mix(vec3f(1.0), vec3f(0.95, 0.985, 1.0), 0.45 * vein); c *= 1.0 - 0.15 * hairs; gRough += 0.10 * max(knee, elbow) + 0.10 * big; gH += 0.0005 * vein + 0.0010 * n3(vec3f(q.x * 30.0, q.y * 12.0, q.z * 30.0));
      c *= mix(vec3f(1.0), vec3f(1.04, 0.84, 0.78), saturate(0.9 * (n3(q * vec3f(24.0, 15.0, 24.0)) - 0.35))); gOpen = 1.0 - 0.40 * max(knee * rise(0.35, 0.60, n3(q * 46.0)), rise(0.030, 0.0, abs(q.y - 0.515)) * rise(0.0, -0.03, q.z) * 0.8); } // the hollow of the knee
  } else if (part == EYES) {
    var e = normalize(vec3f(X, f.yz) - vec3f(0.03150, 1.58850, 0.29450)); e.x *= sign(q.x); let look = e.xy - uEye.yz - vec2f(sign(q.x) * -0.03, 0.0); let r = length(look) * 0.0121;
    let white = vec3f(0.44, 0.425, 0.405) * (0.72 + 0.25 * rise(0.75, 0.3, abs(e.x))); let iris = mix(c, vec3f(dot(c, vec3f(0.33))), 0.35) * (0.35 + 0.75 * n3(vec3f(atan2(look.y, look.x) * 9.0, r * 300.0, 1.0))) * (0.7 + 0.6 * rise(0.002, 0.005, r));
    c = mix(iris, white, rise(0.0055, 0.0060, r)); c *= 1.0 - 0.75 * rise(0.0008, 0.0, abs(r - 0.0056)); c = mix(vec3f(0.004), c, rise(0.0021, 0.0025, r));
    // The upper lid throws a shade on the eye, and comes down over it in a blink.
    c *= mix(1.0, 0.34, rise(-0.16, 0.27, e.y)) * (1.0 - 0.3 * rise(0.45, 0.9, abs(e.x))); let edge = 0.335 - 0.10 * e.x * e.x - 0.84 * uEye.x; let lid = rise(edge - 0.012, edge + 0.012, e.y); c *= 1.0 - 0.6 * rise(edge - 0.10, edge - 0.02, e.y); c = mix(c, colourOf(FACE) * 0.72, lid); // the lid hides the top of the iris, or the eye stares
    gRough = mix(0.08, 0.6, lid);
  } else if (part == HAIRS) {
    gHair = 1.0; let a = atan2(f.x, f.z - 0.165); let fine_ = n3(vec3f(a * 60.0, f.y * 22.0, length(f.xz) * 30.0)); let hair = n3(vec3f(a * 210.0, f.y * 40.0, 7.0));
    c *= 1.0; c = mix(c, vec3f(0.36, 0.35, 0.34), uFace.z * 0.6 * rise(0.45, 0.75, n3(vec3f(a * 40.0, f.y * 9.0, 2.0))));
    c = colourOf(HAIRS) * combing(f, pw); gOpen = 0.90;
    gH = 0.00012 * fine_ * near; gRough = 0.92; { var away = f - vec3f(0.0, 1.74, 0.165); let nn = p.normal; away = turned(things[looks[p.look].first], away); gComb = normalize(away - nn * dot(away, nn)); gShift = (t - 0.5) * 0.5 + 0.15 * (hair - 0.5) * rise(0.0012, 0.0004, pw); gShift = mix(gShift, 0.0, 0.6);
      // The sky gives a broad sheen across the combing, over the crown; WebGL has only the sun's.
      let up_ = normalize(vec3f(0.0, 1.0, 0.0) - 0.8 * normalize(p.way)); let slip = dot(gComb, up_); let sheen = exp(-slip * slip * 9.0) * rise(-0.1, 0.7, nn.y + 0.35); c = c * (0.86 + 0.75 * sheen) + 0.010 * sheen;
      // Single hairs stand off at the outline, and the hairline is no edge: what is painted on the scalp goes on beneath.
      let wisp = n3(vec3f(a * 120.0, f.y * 30.0, f.z * 30.0)); let turned_ = abs(dot(nn, normalize(p.way))); let brim = f.y - hairline(abs(atan2(f.x, f.z - 0.212))); let tuft = n3(vec3f(a * 17.0, 3.0, f.y * 6.0)); let lock = n3(vec3f(a * 52.0 + 2.5 * tuft, 5.0, f.y * 14.0)); let cut_ = 0.021 * tuft * (0.35 + 0.65 * lock) + 0.007 * wisp * lock - 0.004; // a few hairs together, no two bunches alike in length and breadth
      if ((turned_ < 0.26 * wisp && nn.y < 0.7) || (uFace.w > 0.5 && uFace.y < 0.5 && f.z > 0.24 && abs(brim) < 0.018 && brim < cut_)) { discard; } } gSheen = 0.0;
  } else if (part == TOP) {
    let armhole = X - max(uSeam.x + 0.014, uSeam.x + 0.444 * (uSeam.y - q.y) - 0.064); let sleeve = step(0.0, armhole); let weave = sin(q.x * 2400.0) * sin((q.y + q.z) * 2400.0) * near * rise(1.6, 0.5, wide * 2400.0); gSheen = 0.12; gRough = 0.86;
    gH = 0.00005 * weave; c *= 0.97 + 0.03 * weave;
    let px = max(broad.x, max(broad.y, broad.z)); let along_ = dot(vec2f(X, q.y) - uSeam, vec2f(0.406, -0.914)); let down = select(1.44 - q.y, along_ + 0.025, sleeve > 0.5); c *= 1.0 - 0.22 * rise(0.0022 + px, 0.0008, abs(armhole)) * rise(0.02, 0.004, px);
    // How loose it sits: a quilted jacket hardly folds, a coat heavily, the rider's kit only where they bend.
    var loose = 0.85; var heavy = 0.15; if (uKind.y == 1.0) { loose = 0.0; } else if (uKind.y == 2.0) { loose = 0.80; heavy = 1.0; } else if (uKind.y == 3.0) { loose = 1.0; heavy = 0.0; } if (uKind.x == 4.0) { loose = 0.45; }
    let own_ = uSeam.y * 90.0 + c.r * 50.0; if (loose > 0.0) { if (sleeve < 0.5) { w = trunkFolds(q, uSeam, loose, heavy, own_); } else { w = sleeveFolds(q, uSeam.x + 0.444 * (uSeam.y - q.y), along_, loose, heavy, own_); } w.hollow *= mix(0.7, 1.0, min(loose, 1.0)); } w = folded(w, seam(armhole, pw));
    if (uKind.x == 1.0) { c = mix(c, colourOf(UNDER), mix(rise(0.42 - px * 20.0, 0.48 + px * 20.0, abs(fract(down * 26.0) - 0.5) * 2.0 * 0.62 + 0.14), 0.5, rise(0.008, 0.02, px)) * step(0.06, down)); }
    else if (uKind.x == 2.0) { let g = vec2f((select(q.x, q.z, sleeve > 0.5)) * 13.0, down * 13.0); let k = mix(rise2(vec2f(0.46 - px * 13.0), vec2f(0.54 + px * 13.0), abs(fract(g) - 0.5) * 2.0), vec2f(0.5), rise(0.015, 0.04, px)); let n = rise2(vec2f(0.93), vec2f(0.97), abs(fract(g + 0.25) - 0.5) * 2.0) * rise(0.004, 0.0015, px); c = mix(c, colourOf(UNDER), (k.x + k.y) * 0.42); c = mix(c, vec3f(0.7), max(n.x, n.y) * 0.4); }
    else if (uKind.x == 3.0 && q.z > 0.0) { let g = vec2f(q.x, q.y - 1.275); let ring = rise(0.004, 0.002, abs(length(g) - 0.055)); let bars = step(length(g), 0.048) * step(0.5, fract(g.y * 55.0)) * step(abs(g.x), 0.05); c = mix(c, colourOf(UNDER), max(ring, bars) * (0.75 + 0.25 * n3(q * 300.0))); }
    else if (uKind.x == 4.0) {
      let e = px * 0.7; let band = rise(1.280 - e, 1.280 + e, q.y) * rise(1.337 + e, 1.337 - e, q.y); let line = rise(1.347 - e, 1.347 + e, q.y) * rise(1.354 + e, 1.354 - e, q.y); let body = rise(e, -e, armhole); c = mix(c, c * 0.16, body * rise(0.1340 - e, 0.1340 + e, X + 0.03 * sin((q.y - 0.92) * 9.0) - 0.012) * rise(1.281 + e, 1.281 - e, q.y)); c = mix(c, vec3f(0.82), max(band, line) * body * rise(0.188 + e, 0.188 - e, X) * rise(0.24 + armBy, 0.24, p.more.w)); // ends where the cloth follows the arm, or it is drawn out into patches when the arm is raised
      c = mix(c, vec3f(0.03), rise(0.979 + e, 0.979 - e, q.y - 0.016 * rise(-0.06, 0.09, q.z)) * body); c = mix(c, c * 0.16, rise(1.493 - e, 1.493 + e, q.y + 0.25 * (q.z + 0.03)) * rise(0.084 + e, 0.084 - e, length(vec2f(X, q.z + 0.036)))); gSheen = 0.5;
    }
    if (uKind.y == 1.0) { gRough = 0.46; gSheen = 0.05; // down between two seams: each roll stands out, and small creases run away from the thread
      let roll = select(fract(t * 3.2 + 0.5), fract(q.y * 11.0 + 0.5), sleeve < 0.5 || p.more.w < 0.5); let arch = 1.0 - pow(abs(2.0 * roll - 1.0), 3.0); let low = 1.0 - arch; let pucker = n3(vec3f(q.x * 95.0, q.y * 16.0, q.z * 95.0)); let big = n3(vec3f(q.x * 21.0, q.y * 11.0, q.z * 21.0));
      gH += 0.0070 * arch * (0.75 + 0.5 * big) - 0.0030 * low * pucker; w = folded(w, Worn(0.0, saturate(0.85 * low * low + 0.55 * low * rise(0.45, 0.8, pucker)))); gRough += 0.16 * (big - 0.5); }
    if (uKind.y == 2.0) { gRough = 0.92; gSheen = 0.20; gH = gH * 0.5 + 0.00025 * n3(q * 700.0) * near; c *= 0.9 + 0.2 * n3(q * vec3f(500.0, 700.0, 500.0)) * near; }
    if (q.z > 0.0 && sleeve < 0.5) {
      if (uKind.y == 1.0) { let zip = rise(0.0040, 0.0025, abs(q.x)); c = mix(c, vec3f(0.20) * (0.6 + 0.4 * sin(q.y * 2400.0)), zip * near); }
      if (uKind.y == 2.0) { let b = vec2f(q.x - 0.004, (fract(q.y * 7.0) - 0.5) / 7.0); c = mix(c, vec3f(0.03), rise(0.0095, 0.0080, length(b)) * step(0.8, q.y)); c *= 1.0 - 0.5 * rise(0.0025, 0.001, abs(q.x - 0.022)); }
      if (uKind.y == 3.0 && uFace.y < 0.5) { let b = vec2f(q.x - 0.004, (fract(q.y * 11.0) - 0.5) / 11.0); c = mix(c, vec3f(0.55), rise(0.0058, 0.0048, length(b))); c *= 1.0 - 0.35 * rise(0.0020, 0.0008, abs(q.x - 0.022)); }
      if (uKind.x == 4.0) { let flap = rise(0.0095, 0.0080, X); let zip = rise(0.0030, 0.0022, X); let pull = step(abs(q.y - 1.462), 0.011) * rise(0.0036, 0.0028, X); c *= 1.0 - 0.10 * flap - 0.18 * near * rise(0.0012, 0.0004, abs(X - 0.0088)); c = mix(c, vec3f(0.03) * (1.0 + 1.2 * step(0.5, fract(q.y * 330.0)) * near), zip * 0.85); c = mix(c, vec3f(0.35), pull); gH += 0.0006 * flap + 0.0010 * pull; }
    }
  } else if (part == BOTTOM) {
    w = legFolds(q, select(1.0, 0.25, uKind.z == 2.0), c.b * 70.0 + uSeam.x * 40.0); if (uKind.z == 0.5) { w = pleats(vec2f(round_(q.x, q.z, 0.20), q.y * 0.25), vec2f(0.03, 1.0), 0.040, 0.0065, 4.0, rise(0.98, 0.72, q.y)); } let fold = 1.0 - w.hollow; let side = rise(0.0035, 0.0015, abs(q.z + 0.004)) * step(0.05, X); gSheen = 0.07;
    if (uKind.z == 1.0) {
      // Denim: slanting twill, worn pale on the thighs and knees, stitched at the seams.
      let twill = sin((q.y * 0.8 + atan2(q.x - sign(q.x) * 0.1, q.z) * 0.08) * 2600.0) * near; let faded = rise(0.35, 0.95, t) * rise(1.35, 0.75, t) * rise(-0.01, 0.06, q.z) + 0.35 * rise(0.2, 0.5, t) * rise(0.0, -0.07, q.z) * rise(1.0, 0.5, t);
      c = mix(c, c * 1.9 + 0.035, faded * 0.42 + 0.10 * (fold - 0.8)); c *= 0.94 + 0.10 * twill + 0.14 * (n3(q * vec3f(260.0, 60.0, 260.0)) - 0.5); c = mix(c, vec3f(0.30, 0.17, 0.06), 0.55 * near * rise(0.0012, 0.0005, abs(abs(q.z + 0.004) - 0.005)) * step(0.05, X) * step(0.0, sin(q.y * 1500.0)));
      gRough = 0.9;
    } else if (uKind.z == 2.0) { gSheen = 0.12; gRough = 0.7; }
    gH -= 0.0012 * side; c *= 1.0 - 0.25 * side;
  } else if (part == SOCK) { { let a = atan2(X - 0.103, q.z + 0.045) * 26.0; let w = rise(1.2, 0.3, ribs); gH = 0.0005 * abs(sin(a)) * w; c *= 1.0 - 0.10 * w * rise(0.35, 0.0, abs(sin(a))); } gRough = 0.95; }
  else if (part == SHOE) {
    let laces = rise(0.56, 0.60, t) * rise(0.90, 0.86, t) * step(0.0, q.z) * rise(0.30, 0.55, abs(fract((q.z - 0.04 + q.y * 0.55) * 105.0) - 0.5) * 2.0) * rise(0.024, 0.021, abs(X - 0.108)) * step(uKind.z, 1.5); c = mix(c, mix(c, vec3f(0.75), 0.7), laces); c *= 0.94 + 0.10 * n3(q * 60.0); gH = 0.0; gRough = select(0.68, 0.46, uKind.z > 1.5);
    c *= 1.0 - 0.45 * step(uKind.z, 1.5) * rise(0.0020, 0.0008, abs(q.z + 0.032 - q.y * 0.6)) * step(t, 0.7);
  } else if (part == SOLE) { gRough = 0.75; c *= mix(0.45, 1.0, rise(0.0, 0.12, t)) * (0.85 + 0.15 * n3(q * 60.0)); }
  else if (part == BAG) { gRough = 0.72; w = tuck(vec2f(q.z, q.y), vec2f(-0.14, 1.00), vec2f(0.05, 0.90), 0.02, 0.016, 0.0035); gH = 0.00006 * sin(q.x * 1900.0) * sin(q.y * 1900.0) * near; c *= 0.94 + 0.12 * n3(q * 90.0); }
  else { gRough = 0.88; gH = 0.00006 * sin(q.x * 2200.0) * sin(q.y * 2200.0) * near; let seam = rise(0.0016, 0.0006, min(X, abs(X * 0.86 - abs(f.z - 0.22) * 0.5))) * step(1.65, f.y); c *= 1.0 - 0.3 * seam; }
  
  var s = plainSurface(p); s.colour = c; s.rough = gRough; s.normal = bumped(p.normal, p.way, gH + w.h, 9.0, 24.0); s.open = gOpen; s.metal = 0.0; s.model = CLOTH; s.thin = gSheen; if (gHair > 0.5) { return combed(s, gComb, gShift); } if (w.hollow > 0.0) { s = worn(s, w); } if (gSkin > 0.0) { s.model = SKINNED; s.thin = gSkin; } return s;
}
