// What lawns, verges and meadows are made of from place to place, shared by the ground and the blades on it: other grasses, clover, moss, dry slopes, bare earth, and what the mower leaves. Reads the numbers of maps/lawns.ts as `yards`.
// WebGL has none of it: there a lawn is the even one of land.wgsl, and over some ten metres both have the same colour on average (`EVEN_LAWN`).
struct Yard { /** Metres to what a mower goes round, up to 1; to worn ground, up to 2. */ kept: f32, worn: f32, /** 1 under the middle of a crown. */ shade: f32, /** Metres to a strip of gravel along a house, up to 2. */ gravel: f32, /** Metres to a street, a house and a path, up to 40. */ street: f32, home: f32, path: f32 }
const AWAY = Yard(1.0, 2.0, 0.0, 2.0, 40.0, 40.0, 40.0);
const PITCHES = 8; const TOWN = 16452; const TOWN_SIDE = 256; const NEAR_SIDE = 1024;
fn four(i: i32) -> vec4f { return unpack4x8unorm(yards[i]); }
/** Blended between four points of a map that is `n` wide. */
fn between(first: i32, n: i32, at: vec2f) -> vec4f { let p = clamp(at * f32(n) - 0.5, vec2f(0.0), vec2f(f32(n) - 1.001)); let i = vec2i(p); let f = p - vec2f(i); let o = first + i.y * n + i.x; return mix(mix(four(o), four(o + 1), f.x), mix(four(o + n), four(o + n + 1), f.x), f.y); }
fn yardAt(p: vec2f) -> Yard {
  var y = AWAY; var q = p - how.far; var r = max(abs(q.x), abs(q.y)); if (r >= 316.0) { return y; }
  // Towards the rim of a map what it knows fades away: nothing may begin at one distance.
  let town = mix(between(TOWN, TOWN_SIDE, vec2f(q.x, -q.y) / 640.0 + 0.5), vec4f(1.0), rise(240.0, 315.0, r)) * 40.0; y.street = town.r; y.home = town.g; y.path = town.b;
  q = p - how.near; r = max(abs(q.x), abs(q.y)); if (r >= 62.0 || i32(arrayLength(&yards)) < TOWN + TOWN_SIDE * TOWN_SIDE + NEAR_SIDE * NEAR_SIDE) { return y; }
  let near_ = mix(between(TOWN + TOWN_SIDE * TOWN_SIDE, NEAR_SIDE, vec2f(q.x, -q.y) / 128.0 + 0.5), vec4f(1.0), rise(44.0, 61.0, r)); y.kept = near_.r; y.worn = near_.g * 2.0; y.shade = 1.0 - near_.b; y.gravel = near_.a * 2.0; return y;
}
/** 1 where no blades stand on the ground: on Low, and slowly further off. `EVEN_LAWN` and its like are for ground and blades together. */
fn unbladed(far: f32) -> f32 { return select(rise(35.0, 95.0, far), 1.0, i32(arrayLength(&yards)) < TOWN + TOWN_SIDE * TOWN_SIDE + NEAR_SIDE * NEAR_SIDE); }
/** How far something that would be a meadow is mown, from 0 to 1: beside streets and houses, in an uneven line. */
fn mown(y: Yard, big: vec4f, mid: vec4f) -> f32 { return rise(25.0, 9.0, min(y.street + 3.0, y.home) + 14.0 * (mid.b - 0.5) + 10.0 * (big.r - 0.5)); }
/** Lighter and darker where a mower went up and down: on pitches. -1 to 1. */
fn stripes(p: vec2f) -> f32 {
  let many = i32(bitcast<f32>(yards[0])); var o = 0.0;
  for (var i = 0; i < min(many, PITCHES); i++) { let k = 4 + i * 8; let d = p - vec2f(bitcast<f32>(yards[k]), bitcast<f32>(yards[k + 1])); let on = vec2f(bitcast<f32>(yards[k + 2]), bitcast<f32>(yards[k + 3])); let l = dot(d, on); let c = dot(d, vec2f(on.y, -on.x));
    let in_ = rise(1.5, 0.0, abs(l) - bitcast<f32>(yards[k + 4])) * rise(1.5, 0.0, abs(c) - bitcast<f32>(yards[k + 5])); o += in_ * clamp(sin(l * 0.571) * 6.0, -1.0, 1.0); } // 5.5 m each
  return o;
}
/** Metres to where turf ends, below 0 beyond it. Where nothing holds the edge of a path grass has crept over it, here by a hand's breadth or two, there not at all: on the path's side as on that of the grass. `m` as `around()` has it. */
fn turfEnd(m: vec4f, p: vec2f) -> f32 {
  let a = i32(m.x); let b = i32(m.y); let own = turf(a) && bare_(b); if (!own && !(turf(b) && bare_(a))) { return m.z; } if (m.z > 0.9) { return m.z; }
  let l = textureSampleLevel(noise, smooth_, p * 0.055 + 0.41, 0.0); let s = textureSampleLevel(noise, smooth_, p * 0.42 + 0.17, 0.0); let over = 0.36 * rise(0.45, 0.68, l.g) * (0.55 + 0.9 * (s.g - 0.2)) + 0.10 * (s.b - 0.5); return m.z + select(-over, over, own);
}
fn turf(k: i32) -> bool { return k == 0 || k == 6 || k == 7; }
fn bare_(k: i32) -> bool { return k == 2 || k == 5 || k == 13; }
/** One pattern out of three, the large here, the small there, so that no size of patch repeats. */
fn sized(large: f32, middle: f32, small: f32, k: f32) -> f32 { return select(mix(middle, small, k * 2.0 - 1.0), mix(large, middle, k * 2.0), k < 0.5); }
/** `tint` multiplies the green; `earth`, `clover`, `moss`, `dry`, `coarse`: how much of each there is. */
struct Lawn { tint: vec3f, earth: f32, clover: f32, moss: f32, dry: f32, coarse: f32 }
/** What keeps the mean of a lawn. */
const EVEN_LAWN = vec3f(1.094, 1.072, 1.100);
/** The same for the blades of a meadow. */
const EVEN_MEADOW = vec3f(1.215, 1.065, 1.135);
/** `south`: how steeply the ground falls that way. `rim`: metres to the nearest other surface, and its class. `n`: noise of a few metres, between `mid` and `fine`. */
fn lawnAt(p: vec2f, y: Yard, south: f32, rim: vec2f, big: vec4f, mid: vec4f, fine: vec4f, n: vec4f) -> Lawn {
  var o: Lawn; let k1 = rise(0.34, 0.66, 0.5 * mid.a + 0.5 * big.a); let k2 = rise(0.36, 0.64, 0.6 * mid.b + 0.4 * big.r);
  // Much used along edges and by the corners people cut: thinner and drier there.
  let used = max(rise(1.6, 0.1, rim.x), rise(1.4, 0.2, y.worn));
  o.moss = rise(0.52, 0.72, 0.62 * sized(mid.r, n.r, fine.g, k2) + 0.20 * big.b + 0.36 * sqrt(y.shade) - 0.5 * max(south, 0.0));
  o.dry = rise(0.46, 0.72, 0.80 * sized(mid.g, n.b, fine.b, k1) + 0.16 * big.g + 0.9 * south + 0.10 * used - 0.10 * y.shade) * (1.0 - o.moss);
  o.clover = rise(0.52, 0.575, 0.86 * sized(mid.a, n.g, fine.b, k2) + 0.14 * mid.r) * (1.0 - 0.8 * o.dry) * (1.0 - o.moss);
  o.coarse = rise(0.55, 0.62, sized(n.a, fine.r, fine.a, k1)) * (1.0 - o.clover) * (1.0 - o.moss);
  // Worn where feet go, round trunks and before benches; and in a band of changing width beside paths nothing holds in.
  let ragged = 0.55 * (fine.g - 0.5) + 0.30 * (fine.b - 0.5); var worn = rise(0.42, 0.02, y.worn + ragged); let k = i32(rim.y);
  if (bare_(k) || k == 1) { let wide = 0.04 + 0.85 * rise(0.47, 0.72, 0.6 * n.b + 0.4 * mid.g); worn = max(worn, rise(wide, wide * 0.35, rim.x + 0.5 * ragged)); }
  o.earth = max(worn, 0.8 * rise(0.66, 0.74, 0.5 * n.r + 0.5 * mid.r - 0.10 * big.r));
  // They differ in how light they are, hardly in hue: a lawn of many greens looks dyed.
  var c = vec3f(1.0); c = mix(c, vec3f(1.14, 1.10, 1.06), o.dry); c = mix(c, vec3f(0.79, 0.90, 0.88), o.clover); c = mix(c, vec3f(0.90, 0.92, 0.80), o.moss); c = mix(c, vec3f(0.79, 0.85, 0.84), 0.8 * o.coarse);
  o.tint = c * (0.84 + 0.32 * sized(mid.g, n.g, fine.r, k2)) * EVEN_LAWN * (1.0 + 0.10 * stripes(p)); return o;
}
