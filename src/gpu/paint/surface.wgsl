// Surfaces with real relief: stones, bricks, planks and so on. First pass: colour, height, roughness. Height is kept in full, relief.wgsl reads it.
#include "lib/pattern.wgsl"
#include "lib/layers.wgsl"
#include "lib/painting.wgsl"
#include "lib/whole.wgsl"

/** What a stone in asphalt is made of, by its random number: mostly grey granite, some dark hornblende, a few red ones and a few of white quartz. */
fn chip(r: f32) -> vec3f {
  let k = fract(r * 13.0); let t = fract(r * 41.0); if (k < 0.10) { return vec3f(0.102, 0.103, 0.106) * (0.85 + 0.4 * t); } if (k < 0.15) { return vec3f(0.215, 0.172, 0.152) * (0.85 + 0.3 * t); } if (k > 0.985) { return vec3f(0.33, 0.325, 0.31); }
  return mix(vec3f(0.150, 0.148, 0.146), vec3f(0.228, 0.223, 0.214), t);
}
/** Colour, and height from 0 to 1. Roughness goes out separately. */
fn surface(uv: vec2f, rough: ptr<function, f32>) -> vec4f {
  var c = vec3f(0.5); var h = 0.5; (*rough) = 0.9;
  let m = uv * own.span;
  let mottle = fbm(uv, 5.0, 1.0); let grain = vn(uv, vec2f(512.0), 2.0); let fine = vn(uv, vec2f(210.0), 5.0);
  if (own.layer == ASPHALT) {
    // Stones of 8 to 11 mm packed in grey binder with few larger ones, their tops rolled into one plane and worn flat. Close in tone: what one sees is their relief in the light more than their colour. Not as WebGL paints it.
    let a = cells(uv, vec2f(122.0), 1.0, 0.95); let b = cells(uv, vec2f(196.0), 4.0, 0.95); let d = cells(uv, vec2f(370.0), 9.0, 0.95);
    let big = rise(0.04, 0.15, a.y - 0.08 * fract(a.z * 5.0)) * step(0.80, a.z); let small = rise(0.04, 0.17, b.y - 0.07 * fract(b.z * 5.0)) * step(0.16, b.z); let tiny = rise(0.03, 0.22, d.y) * step(0.30, d.z);
    h = 0.20 + 0.12 * grain; c = vec3f(0.106, 0.104, 0.102) * (0.8 + 0.4 * grain);
    c = mix(c, chip(d.z), tiny * 0.75); h = mix(h, 0.44 + 0.14 * fract(d.z * 7.0), tiny);
    c = mix(c, chip(b.z), small * 0.90); h = mix(h, 0.70 + 0.16 * fract(b.z * 7.0), small);
    c = mix(c, chip(a.z), big * 0.95); h = mix(h, 0.82 + 0.10 * fract(a.z * 7.0), big); c *= 0.93 + 0.14 * grain;
    (*rough) = 0.94 - 0.16 * max(big, 0.8 * small);
  } else if (own.layer == COBBLE) {
    // Granite setts in rows, no two quite the same width.
    let n = vec2f(12.0, 13.0); var p = uv * n; let row = floor(p.y); p.x += h21(vec2f(wrap1(row, 13.0), 3.0));
    p.x += 0.10 * sin(uv.x * 6.2832 * 3.0 + row * 2.1); p.y += 0.05 * sin(uv.x * 6.2832 * 5.0 + 1.0);
    let id = wrap2(floor(p), n); let q = (fract(p) - 0.5) / n * own.span; let r = h21(id + 2.0); let r2 = h21(id + 8.0);
    let half_ = own.span / n * 0.5 - vec2f(0.005, 0.005) - 0.004 * vec2f(r, r2); let e = smoothBox(q, half_, 0.020) + 0.004 * (fine - 0.5) + 0.003 * (vn(uv, vec2f(60.0), 3.0) - 0.5);
    let top = 1.0 - exp(-max(e, 0.0) * 95.0); let stone = rise(-0.001, 0.0015, e);
    h = stone * (0.20 + top * (0.62 + 0.14 * r) + 0.06 * (vn(uv, vec2f(90.0), 9.0) - 0.5) + dot(q, vec2f(r2 - 0.5, r - 0.5)) * 1.6) + (1.0 - stone) * (0.13 * fine);
    var g = mix(vec3f(0.27, 0.265, 0.26), vec3f(0.40, 0.37, 0.345), r); g = mix(g, vec3f(0.37, 0.265, 0.23), step(0.72, r2)); g = mix(g, vec3f(0.17, 0.175, 0.18), step(0.88, r));
    g *= 0.78 + 0.5 * step(0.55, vn(uv, vec2f(330.0), 4.0)) * grain + 0.25 * fine;
    c = mix(vec3f(0.150, 0.135, 0.110) * (0.6 + 0.9 * grain), g * (0.72 + 0.28 * top), stone); (*rough) = mix(0.98, 0.62 + 0.2 * fine, stone);
  } else if (own.layer == PAVER) {
    let n = vec2f(4.0, 6.0); var p = uv * n; p.x += 0.5 * wrap1(floor(p.y), 2.0); let id = wrap2(floor(p), n); let q = (fract(p) - 0.5) / n * own.span; let r = h21(id + 1.0);
    let e = smoothBox(q, own.span / n * 0.5 - 0.003, 0.006); let stone = rise(-0.0005, 0.001, e); let pit = rise(0.10, 0.02, cells(uv, vec2f(120.0), 2.0, 1.0).x) * step(0.4, vn(uv, vec2f(60.0), 7.0));
    h = stone * (0.45 + 0.36 * rise(0.0, 0.006, e) + 0.07 * r + 0.05 * fine + dot(q, vec2f(r - 0.5, fract(r * 7.0) - 0.5)) * 0.6 - 0.12 * pit) + (1.0 - stone) * 0.12 * grain;
    c = mix(vec3f(0.33, 0.315, 0.29), vec3f(0.42, 0.40, 0.37), r) * (0.80 + 0.22 * fine + 0.22 * grain) * (0.82 + 0.3 * mottle) * (1.0 - 0.45 * pit);
    c = mix(vec3f(0.12, 0.11, 0.09) * (0.7 + 0.6 * grain), c, stone); c = mix(c, vec3f(0.09, 0.11, 0.045), (1.0 - stone) * rise(0.5, 0.65, mottle)); (*rough) = 0.86;
  } else if (own.layer == GRAVEL) {
    let a = cells(uv, vec2f(58.0), 1.0, 1.0); let b = cells(uv, vec2f(130.0), 6.0, 1.0); let big = rise(0.02, 0.34, a.y) * step(0.62, a.z); let small = rise(0.02, 0.36, b.y);
    h = 0.15 + 0.35 * small * (0.4 + 0.6 * b.z) + 0.55 * big * (0.6 + 0.4 * fract(a.z * 9.0)) + 0.12 * (mottle - 0.5);
    var s1 = mix(vec3f(0.36, 0.33, 0.29), vec3f(0.50, 0.46, 0.41), fract(a.z * 17.0)); let s2 = mix(vec3f(0.25, 0.225, 0.19), vec3f(0.45, 0.41, 0.35), b.z);
    s1 = mix(s1, vec3f(0.42, 0.31, 0.26), step(0.8, fract(a.z * 31.0)));
    c = mix(mix(vec3f(0.27, 0.235, 0.18), s2, small), s1, rise(0.1, 0.4, big)) * (0.75 + 0.3 * mottle + 0.2 * fine);
  } else if (own.layer == TURF) {
    let a = straws(uv, 58.0, 1.0, 1.3, 0.11); let b = straws(uv, 80.0, 5.0, 1.2, 0.13); let d = straws(uv, 44.0, 9.0, 1.4, 0.08);
    let clump = fbm(uv, 9.0, 3.0);
    let soil = vec3f(0.075, 0.058, 0.038) * (0.6 + 0.8 * grain);
    c = soil; h = 0.10 * fine;
    let g1 = mix(vec3f(0.085, 0.125, 0.030), vec3f(0.16, 0.20, 0.060), b.y); let g2 = mix(vec3f(0.10, 0.155, 0.036), vec3f(0.20, 0.235, 0.075), a.y); let g3 = mix(vec3f(0.30, 0.26, 0.13), vec3f(0.15, 0.20, 0.06), step(0.35, d.y));
    if (b.z > 0.0) { c = g1 * (0.4 + 0.75 * b.x); h = 0.18 + 0.25 * b.x * b.z; }
    if (a.z > 0.15) { c = g2 * (0.45 + 0.75 * a.x); h = 0.36 + 0.34 * a.x * a.z; }
    if (d.z > 0.30) { c = g3 * (0.5 + 0.7 * d.x); h = 0.55 + 0.35 * d.x * d.z; }
    h = h * 0.8 + 0.2 * clump; c *= 0.6 + 0.8 * clump; (*rough) = 0.95;
  } else if (own.layer == LITTER) {
    let a = straws(uv, 34.0, 1.0, 1.3, 0.055); let b = straws(uv, 44.0, 5.0, 1.2, 0.065); let t = straws(uv, 7.0, 9.0, 0.95, 0.045); let leaf = straws(uv, 13.0, 13.0, 0.34, 0.20);
    let moss = rise(0.50, 0.62, fbm(uv, 6.0, 4.0)); let mc = cells(uv, vec2f(95.0), 3.0, 1.0);
    c = vec3f(0.095, 0.066, 0.040) * (0.55 + 0.9 * grain); h = 0.12 + 0.15 * fine;
    if (b.z > 0.0) { c = mix(vec3f(0.16, 0.095, 0.050), vec3f(0.24, 0.16, 0.085), b.y) * (0.5 + 0.6 * b.x); h = 0.22 + 0.10 * b.x; }
    if (a.z > 0.2) { c = mix(vec3f(0.20, 0.115, 0.055), vec3f(0.30, 0.20, 0.11), a.y) * (0.5 + 0.6 * a.x); h = 0.32 + 0.12 * a.x; }
    c = mix(c, mix(vec3f(0.055, 0.085, 0.018), vec3f(0.14, 0.175, 0.045), mc.z) * (0.4 + 0.9 * rise(0.0, 0.4, mc.y)), moss); h = mix(h, 0.45 + 0.28 * rise(0.0, 0.5, mc.y) + 0.1 * mottle, moss);
    if (leaf.z > 0.72) { c = mix(vec3f(0.27, 0.16, 0.06), vec3f(0.34, 0.25, 0.10), leaf.y) * (0.7 + 0.35 * leaf.x); h = 0.62 + 0.15 * leaf.x; }
    if (t.z > 0.80) { c = vec3f(0.17, 0.135, 0.105) * (0.55 + 0.6 * t.x) * (0.7 + 0.5 * fine); h = 0.66 + 0.34 * t.x; }
  } else if (own.layer == ROCK) {
    // Ice-smoothed granite with cracks, lichen and coarse crystals.
    let w = uv + 0.05 * vec2f(vn(uv, vec2f(4.0), 2.0), vn(uv, vec2f(4.0), 6.0)); let swell = fbm(w, 3.0, 1.0); let ridge = 1.0 - abs(2.0 * fbm(w, 5.0, 8.0) - 1.0);
    let cr = cells(w + 0.13 * vec2f(fbm(uv, 6.0, 2.0), fbm(uv, 6.0, 41.0)), vec2f(2.0, 3.0), 3.0, 1.0); let crack = rise(0.010, 0.0, cr.y) * rise(0.66, 0.80, vn(uv, vec2f(5.0), 12.0));
    h = 0.55 * swell + 0.22 * ridge + 0.09 * fbm(uv, 40.0, 5.0) + 0.05 * cr.z + 0.02 * fine + 0.1; h -= 0.32 * crack;
    let k = cells(uv, vec2f(330.0), 2.0, 1.0);
    c = mix(vec3f(0.235, 0.225, 0.215), vec3f(0.40, 0.36, 0.335), fbm(uv, 7.0, 6.0)); c = mix(c, vec3f(0.40, 0.29, 0.255), rise(0.45, 0.75, fbm(uv, 4.0, 22.0)) * 0.6);
    c *= 0.70 + 0.55 * k.z; c = mix(c, vec3f(0.085), step(0.86, fract(k.z * 11.0)) * 0.6);
    let lichen = rise(0.60, 0.66, fbm(uv, 13.0, 14.0)); let l2 = rise(0.62, 0.70, fbm(uv, 17.0, 31.0));
    c = mix(c, vec3f(0.42, 0.43, 0.36) * (0.8 + 0.3 * grain), lichen * 0.65); c = mix(c, vec3f(0.10, 0.10, 0.095), l2 * 0.6);
    c *= (1.0 - 0.7 * crack) * (0.72 + 0.45 * swell); (*rough) = 0.80;
  } else if (own.layer == BARKPINE) {
    // Old pine: long thick plates between furrows that part and meet again, each plate built of thin layers that have come off in part.
    let w = uv + vec2f(0.030, 0.014) * (vec2f(fba(uv, vec2f(9.0, 7.0), 2.0), fba(uv, vec2f(7.0, 9.0), 6.0)) - 0.5) * 2.0;
    let a = abs(fba(w, vec2f(11.0, 4.0), 3.0) - 0.5); let b = abs(vn(w, vec2f(16.0, 6.0), 12.0) - 0.5); let across = abs(fba(w, vec2f(8.0, 13.0), 21.0) - 0.5);
    let deep = min(a * 1.5, min(b * 0.62 + 0.012, across * 1.7 + 0.03 + 0.10 * vn(uv, vec2f(9.0, 7.0), 30.0))); let plate = rise(0.004, 0.060, deep);
    let pile = fba(w, vec2f(15.0, 17.0), 8.0) * 5.0 + plate * 1.4; let step_ = floor(pile); let rim = fract(pile); let sheet = (step_ + rise(0.0, 0.16, rim)) / 6.4;
    h = 0.04 + plate * (0.34 + 0.62 * sheet) + 0.05 * (vn(uv, vec2f(220.0, 40.0), 4.0) - 0.5) + 0.03 * (grain - 0.5);
    let inner = mix(vec3f(0.070, 0.045, 0.032), vec3f(0.15, 0.088, 0.058), vn(uv, vec2f(40.0, 24.0), 5.0)); let fresh = vec3f(0.34, 0.205, 0.135); let old = mix(vec3f(0.20, 0.165, 0.14), vec3f(0.31, 0.27, 0.24), h21(vec2f(wrap1(step_, 7.0), 3.0)));
    c = mix(old, fresh, rise(0.42, 0.05, rim) * 0.55 + 0.45 * rise(0.52, 0.70, fbm(uv, 7.0, 15.0))); c = mix(inner, c, rise(0.10, 0.62, plate));
    c *= 0.70 + 0.30 * fine + 0.26 * vn(uv, vec2f(300.0, 60.0), 9.0); c = mix(c, vec3f(0.40, 0.42, 0.36), 0.40 * plate * rise(0.58, 0.70, fbm(uv, 15.0, 40.0))); (*rough) = 0.95;
  } else if (own.layer == BARKFLAKE) {
    // Upper pine: orange skin as thin as paper, peeling in sheets.
    let w = uv + 0.035 * (vec2f(fbm(uv, 9.0, 2.0), fbm(uv, 9.0, 6.0)) - 0.5); let pile = fba(w, vec2f(9.0, 13.0), 4.0) * 7.0; let rim = fract(pile); let k = h21(vec2f(wrap1(floor(pile), 9.0), 2.0)); let curl = rise(0.0, 0.10, rim) * rise(1.0, 0.72, rim);
    h = 0.35 + 0.12 * k + 0.22 * curl + 0.30 * (fbm(uv, 24.0, 7.0) - 0.5);
    c = mix(vec3f(0.34, 0.180, 0.095), vec3f(0.42, 0.255, 0.155), 0.30 + 0.25 * k + 0.35 * fine); c = mix(c, vec3f(0.255, 0.205, 0.165), 0.75 * rise(0.52, 0.72, fbm(uv, 8.0, 19.0))); c *= (0.80 + 0.22 * mottle + 0.16 * grain) * 1.0; (*rough) = 0.80;
  } else if (own.layer == BARKSCALE) {
    // Spruce: small thin scales, loose at some of their edges and grown together at others.
    let w = uv + 0.040 * (vec2f(fbm(uv, 14.0, 2.0), fbm(uv, 14.0, 6.0)) - 0.5) + 0.012 * (vec2f(fbm(uv, 50.0, 3.0), fbm(uv, 50.0, 8.0)) - 0.5); let a = cells(w, vec2f(15.0, 17.0), 3.0, 1.0); let b = cells(w, vec2f(37.0, 41.0), 9.0, 1.0);
    let loose = rise(0.30, 0.62, vn(uv, vec2f(31.0, 37.0), 14.0)); let sheet = mix(1.0, rise(0.0, 0.20, a.y + 0.08 * (fine - 0.5)), loose); let small = rise(0.0, 0.25, b.y) * step(0.35, b.z);
    h = 0.10 + sheet * (0.30 + 0.30 * a.z) + 0.16 * small * b.z + 0.40 * (fbm(uv, 22.0, 5.0) - 0.5);
    c = mix(vec3f(0.115, 0.088, 0.070), vec3f(0.205, 0.168, 0.138), a.z * 0.4 + 0.3 * b.z + 0.3 * fine); c = mix(vec3f(0.110, 0.066, 0.046), c, rise(0.1, 0.5, h)); c = mix(c, vec3f(0.22, 0.235, 0.19), 0.45 * rise(0.50, 0.72, fbm(uv, 26.0, 33.0))); c *= 0.72 + 0.34 * grain + 0.22 * mottle; (*rough) = 0.95;
  } else if (own.layer == BARKRIDGE) {
    // Maple and lime: narrow ridges that run up the trunk, part and join.
    let w = uv + vec2f(0.024, 0.0) * (fba(uv, vec2f(7.0, 8.0), 2.0) - 0.5) * 2.0; let a = abs(fba(w, vec2f(13.0, 3.0), 3.0) - 0.5); let b = abs(vn(w, vec2f(22.0, 5.0), 11.0) - 0.5);
    let ridge = rise(0.0, 0.095, min(a * 1.35, b * 0.55 + 0.02)); let split = rise(0.10, 0.0, abs(vn(w, vec2f(26.0, 19.0), 17.0) - 0.5)) * rise(0.5, 0.7, vn(uv, vec2f(20.0, 15.0), 27.0)) * ridge;
    h = 0.06 + 0.72 * sqrt(ridge) - 0.16 * split + 0.20 * (fba(uv, vec2f(60.0, 14.0), 5.0) - 0.5) + 0.04 * grain;
    c = mix(vec3f(0.060, 0.050, 0.042), mix(vec3f(0.165, 0.145, 0.12), vec3f(0.27, 0.245, 0.215), vn(w, vec2f(26.0, 8.0), 7.0)), rise(0.08, 0.75, ridge)); c = mix(c, vec3f(0.42, 0.44, 0.36), 0.5 * ridge * rise(0.57, 0.68, fbm(uv, 13.0, 44.0)));
    c *= (0.78 + 0.26 * vn(uv, vec2f(260.0, 50.0), 9.0) + 0.16 * mottle) * (1.0 - 0.3 * split); (*rough) = 0.95;
  } else if (own.layer == BARKBIRCH) {
    // Birch: white skin in bands round the trunk, short dark slits, curls where it peels, and black scars.
    let w = uv + vec2f(0.0, 0.010) * (fba(uv, vec2f(6.0, 9.0), 2.0) - 0.5); let band = fba(w, vec2f(3.0, 38.0), 4.0); let peel = fba(w, vec2f(4.0, 13.0), 9.0) * 5.0; let rim = fract(peel);
    var q = w * vec2f(9.0, 46.0); let row = floor(q.y); q.x += h21(vec2f(row, 4.0)) * 9.0; let id = wrap2(vec2f(floor(q.x), row), vec2f(9.0, 46.0)); let r2 = h22(id + 6.0); let len_ = 0.10 + 0.34 * r2.x; let slit = rise(1.0, 0.55, length((fract(q) - vec2f(0.5)) / vec2f(len_, 0.10 + 0.16 * r2.y))) * step(0.55, h21(id + 2.0));
    let k = cells(w + 0.05 * (vec2f(fbm(uv, 12.0, 3.0), fbm(uv, 12.0, 8.0)) - 0.5), vec2f(3.0, 5.0), 3.0, 0.9); let scar = rise(0.17, 0.10, k.x * (1.0 + 0.5 * fine)) * step(0.62, k.z); let torn = rise(0.62, 0.70, fbm(uv, 24.0, 12.0)) * rise(0.24, 0.12, k.x) * step(0.45, k.z);
    let black = max(scar, torn); let curl = rise(0.93, 1.0, rim);
    h = 0.55 + 0.22 * (band - 0.5) + 0.26 * curl - 0.18 * slit + black * (0.35 * (fbm(uv, 30.0, 6.0) - 0.5) - 0.12);
    c = mix(vec3f(0.60, 0.57, 0.52), vec3f(0.76, 0.735, 0.69), band); c = mix(c, vec3f(0.70, 0.56, 0.44), 0.40 * rise(0.0, 0.10, rim) * rise(0.24, 0.10, rim)); c = mix(c, vec3f(0.50, 0.50, 0.46), 0.45 * rise(0.5, 0.75, fba(uv, vec2f(5.0, 9.0), 25.0)));
    c = mix(c, vec3f(0.15, 0.125, 0.11), slit * 0.85); c = mix(c, vec3f(0.075, 0.066, 0.060) * (0.7 + 0.9 * fine), black); c *= 0.90 + 0.14 * grain; (*rough) = 0.72;
  } else if (own.layer == SAND) {
    // Loose dry sand that many feet have been through: old prints run together into hollows with soft rims, clods where it was damp, a few pebbles.
    let dent = fbm(uv, 6.0, 3.0); let low = trodden(uv + 0.030 * (vec2f(fbm(uv, 13.0, 31.0), fbm(uv, 13.0, 32.0)) - 0.5), 9.0, 2.0, 0.62, 0.42) + 0.6 * trodden(uv + 0.37 + 0.024 * (vec2f(fbm(uv, 19.0, 33.0), fbm(uv, 19.0, 34.0)) - 0.5), 14.0, 9.0, 0.5, 0.42); let clod = cells(uv + 0.02 * vec2f(fine, grain), vec2f(64.0), 6.0, 1.0).x; let lumps = fbm(uv, 26.0, 11.0);
    h = 0.58 + 0.62 * (dent - 0.5) + 0.40 * low + 0.34 * (lumps - 0.5) + 0.055 * rise(0.5, 0.1, clod) * rise(0.45, 0.7, vn(uv, vec2f(9.0), 4.0)) + 0.025 * grain;
    c = mix(vec3f(0.59, 0.51, 0.39), vec3f(0.73, 0.655, 0.53), 0.5 * fine + 0.5 * dent) * (0.84 + 0.30 * grain) * (1.0 + 0.09 * clamp(low, -1.0, 0.5));
    let st = cells(uv, vec2f(58.0), 5.0, 1.0); let shell = rise(0.20, 0.12, st.x * (1.0 + 0.8 * fine)) * step(0.955, st.z);
    c = mix(c, mix(vec3f(0.36, 0.33, 0.30), vec3f(0.76, 0.73, 0.68), fract(st.z * 91.0)), shell); h += 0.13 * shell;
  } else if (own.layer == PLANKS || own.layer == BOARDS) {
    let deck = own.layer == PLANKS; let q = select(uv, uv.yx, deck); let n = select(8.0, 16.0, deck); let wide = (select(own.span.x, own.span.y, deck)) / n;
    let k = q.x * n; let id = floor(k); let f = (fract(k) - 0.5) * wide; let r = h21(vec2f(id, 4.0));
    let g = vec2f(q.x, fract(q.y + r)); let ring = vn(g, vec2f(90.0, 5.0), id * 3.0 + 1.0); let fibre = vn(g, vec2f(420.0, 7.0), 3.0); let knot = rise(0.30, 0.05, length((fract(vec2f(k, g.y * 7.0)) - vec2f(0.3 + 0.4 * r, 0.5)) * vec2f(1.0, 1.6))) * step(0.72, h21(vec2f(id, floor(g.y * 7.0) + 2.0)));
    if (deck) {
      let e = rise(0.0, 0.005, wide * 0.5 - 0.004 - abs(f)); let split = rise(0.03, 0.0, abs(vn(g, vec2f(24.0, 3.0), id) - 0.5)) * step(0.5, r);
      h = e * (0.72 + 0.1 * r + 0.14 * ring * fibre - 0.2 * split); c = mix(vec3f(0.30, 0.275, 0.24), vec3f(0.42, 0.375, 0.315), r) * (0.62 + 0.35 * ring + 0.30 * fibre) * (1.0 - 0.5 * split);
      let nail = rise(0.006, 0.004, length(vec2f(abs(f) - 0.035, (fract(q.y * 4.0) - 0.5) * own.span.x / 4.0))); c = mix(c, vec3f(0.12, 0.10, 0.09), nail); c *= 0.25 + 0.75 * e; (*rough) = 0.85;
    } else {
      // Board on board: every other one stands proud.
      let over = step(0.5, fract(id * 0.5 + 0.25)); let lip = select(wide * 0.5, wide * 0.5 + 0.0, over > 0.5); let e = select(1.0, rise(0.0, 0.004, wide * 0.5 - abs(f)), over > 0.5);
      h = mix(0.18, 0.85, over * e) + 0.05 * ring + 0.04 * fibre + 0.02 * r - 0.04 * knot; c = vec3f(0.5) * (0.88 + 0.10 * ring + 0.10 * fibre) * (0.93 + 0.12 * r) * (1.0 - 0.16 * knot);
      let butt = rise(0.004, 0.0, abs(fract(q.y + r) - 0.5) * own.span.y); h -= 0.3 * butt * lip; c *= 1.0 - 0.5 * butt; (*rough) = 0.72;
    }
  } else if (own.layer == GRANITE) {
    let k = cells(uv, vec2f(150.0), 2.0, 1.0); let k2 = cells(uv, vec2f(260.0), 8.0, 1.0);
    c = mix(vec3f(0.33, 0.325, 0.32), vec3f(0.50, 0.475, 0.455), k.z); c = mix(c, vec3f(0.44, 0.33, 0.29), step(0.80, fract(k.z * 7.0)) * 0.5); c = mix(c, vec3f(0.10), step(0.82, k2.z) * 0.75); c *= 0.8 + 0.35 * mottle;
    h = 0.5 + 0.35 * (fbm(uv, 24.0, 3.0) - 0.5) + 0.25 * (fine - 0.5) + 0.12 * (k.z - 0.5); (*rough) = 0.70;
  } else if (own.layer == BRICK) {
    let n = vec2f(8.0, 24.0); var p = uv * n; let row = floor(p.y); p.x += 0.5 * wrap1(row, 2.0) + 0.02 * (h21(vec2f(row, 1.0)) - 0.5); let id = wrap2(floor(p), n); let q = (fract(p) - 0.5) / n * own.span; let r = h21(id + 1.0); let r2 = h21(id + 5.0);
    let chip = vn(uv, vec2f(130.0), 3.0); let e = smoothBox(q + 0.0016 * (vec2f(r, r2) - 0.5), own.span / n * 0.5 - 0.0062, 0.003) + 0.0022 * (chip - 0.62); let face = rise(-0.0006, 0.0010, e);
    let pit = rise(0.70, 0.92, vn(uv, vec2f(260.0), 8.0)); let fold = vn(uv, vec2f(26.0, 240.0), 9.0);
    h = mix(0.16 + 0.10 * fine + 0.05 * grain, 0.74 + 0.10 * r + 0.10 * rise(0.0, 0.004, e) + 0.05 * fold - 0.10 * pit + dot(q, vec2f(r2 - 0.5, 0.0)) * 0.5, face);
    var t = vec3f(0.5) * (0.84 + 0.28 * r) * (0.80 + 0.26 * fine + 0.18 * fold); t = mix(t, t * vec3f(0.84, 0.81, 0.83), step(0.90, r2)); t = mix(t, t * vec3f(1.07, 1.01, 0.95), step(0.7, fract(r * 9.0))); t *= 1.0 - 0.22 * pit; t = mix(t, vec3f(0.46, 0.45, 0.43), rise(0.66, 0.85, fbm(uv, 11.0, 15.0)) * 0.22);
    c = mix(vec3f(0.42, 0.405, 0.38) * (0.72 + 0.4 * grain), t, face); (*rough) = mix(0.97, 0.84, face);
  } else if (own.layer == RENDER) {
    // Spatter-dash render: blobs of mortar thrown at the wall.
    let a = cells(uv, vec2f(105.0), 1.0, 1.0); let b = cells(uv, vec2f(190.0), 5.0, 1.0); let blob = rise(0.62, 0.05, a.x) * rise(0.35, 0.75, a.z + 0.3 * (fbm(uv, 16.0, 3.0) - 0.5)); let small = rise(0.6, 0.1, b.x) * b.z;
    h = 0.18 + 0.50 * blob + 0.26 * small + 0.12 * (mottle - 0.5) + 0.05 * grain; c = vec3f(0.5) * (0.86 + 0.12 * h + 0.10 * fine + 0.10 * mottle); (*rough) = 0.96;
  } else if (own.layer == SMOOTH) {
    let trowel = vn(uv + 0.03 * vn(uv, vec2f(5.0), 2.0), vec2f(9.0, 34.0), 3.0); let pore = rise(0.17, 0.06, cells(uv, vec2f(190.0), 2.0, 1.0).x) * step(0.86, cells(uv, vec2f(190.0), 2.0, 1.0).z);
    let cr = cells(uv + 0.03 * fbm(uv, 8.0, 4.0), vec2f(5.0, 4.0), 7.0, 1.0); let hair = rise(0.004, 0.0, cr.y) * rise(0.60, 0.72, vn(uv, vec2f(5.0), 3.0));
    h = 0.55 + 0.20 * (trowel - 0.5) + 0.35 * (fbm(uv, 30.0, 2.0) - 0.5) + 0.12 * (fine - 0.5) - 0.40 * pore - 0.35 * hair; c = vec3f(0.5) * (0.905 + 0.05 * trowel + 0.10 * mottle + 0.05 * grain) * (1.0 - 0.25 * pore) * (1.0 - 0.18 * hair); (*rough) = 0.88;
  } else if (own.layer == TILES) {
    // Double-wave concrete tiles, each row lying on the one below.
    let n = vec2f(8.0); let p = uv * n; let row = floor(p.y); let id = wrap2(floor(p), n); let f = fract(p); let r = h21(id + 1.0); let x = fract(f.x * 2.0);
    let wave = pow(0.5 + 0.5 * cos((x - 0.5) * 6.2832), 0.8); let side = rise(0.02, 0.0, min(f.x, 1.0 - f.x)); let front = rise(0.0, 0.05, f.y);
    h = (0.16 + 0.48 * wave + 0.30 * (1.0 - f.y)) * (0.25 + 0.75 * front) - 0.10 * side + 0.02 * fine + 0.015 * r;
    c = vec3f(0.5) * (0.78 + 0.34 * r) * (0.80 + 0.25 * fine + 0.12 * grain) * (0.72 + 0.28 * front) * (1.0 - 0.3 * side); c = mix(c, vec3f(0.20, 0.22, 0.13), rise(0.52, 0.70, fbm(uv, 9.0, 6.0) + 0.12 * (1.0 - wave)) * 0.6); (*rough) = 0.83;
  } else if (own.layer == FELT) {
    let f = abs(fract(uv.x * 3.0) - 0.5) * 1.0; let lap = rise(0.46, 0.462, f); let seal = rise(0.012, 0.0, abs(f - 0.46)); let k = cells(uv, vec2f(330.0), 1.0, 1.0);
    h = 0.30 + 0.24 * k.z * rise(0.0, 0.3, k.y) + 0.30 * lap + 0.35 * (fbm(uv, 6.0, 2.0) - 0.5); c = vec3f(0.5) * (0.60 + 0.6 * k.z) * (0.75 + 0.45 * mottle) * (1.0 - 0.45 * seal); (*rough) = 0.95;
  } else if (own.layer == SEAM) {
    let f = abs(fract(uv.x * 4.0) - 0.5) * own.span.x / 4.0; let up = rise(0.012, 0.007, f); let pan = vn(uv, vec2f(8.0, 5.0), 2.0);
    let cross_ = rise(0.006, 0.002, abs(fract(uv.y * 1.0 + 0.37 * floor(uv.x * 4.0)) - 0.5) * own.span.y);
    h = 0.12 + 0.80 * up + 0.05 * pan + 0.06 * cross_; c = vec3f(0.5) * (0.86 + 0.16 * pan + 0.12 * mottle) * (1.0 - 0.14 * cross_); c = mix(c, c * vec3f(0.93, 0.84, 0.74), rise(0.62, 0.78, fbm(uv, 14.0, 9.0)) * 0.3); (*rough) = 0.48 + 0.15 * mottle;
  } else {
    // Washed concrete: river stones showing at the face.
    let a = cells(uv, vec2f(82.0), 1.0, 1.0); let b = cells(uv, vec2f(170.0), 5.0, 1.0); let big = rise(0.04, 0.32, a.y); let small = rise(0.03, 0.3, b.y) * step(0.5, b.z);
    h = 0.15 + 0.7 * sqrt(big) * (0.65 + 0.35 * a.z) + 0.15 * small * (1.0 - big); var s = mix(vec3f(0.36, 0.34, 0.32), vec3f(0.64, 0.60, 0.55), fract(a.z * 7.0)); s = mix(s, vec3f(0.44, 0.33, 0.28), step(0.80, fract(a.z * 19.0)));
    c = mix(vec3f(0.44, 0.43, 0.41) * (0.75 + 0.3 * grain), s, rise(0.1, 0.5, big)); (*rough) = 0.80;
  }
  return vec4f(max(c, vec3f(0.0)), saturate(h));
}

struct Made { @location(0) colour: vec4f, @location(1) height: vec4f, @location(2) rough: vec4f }
@fragment fn fs(@builtin(position) at: vec4f) -> Made {
  var rough = 0.0; let c = surface(at.xy / own.size, &rough);
  // Dark colours keep more steps when stored as square roots.
  return Made(vec4f(sqrt(c.rgb), c.a), vec4f(c.a), vec4f(rough));
}
