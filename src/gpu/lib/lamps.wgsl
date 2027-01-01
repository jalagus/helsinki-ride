// Street lamps, lamps in underpasses and the one on the helmet: after `LIGHT` in src/world/lamplight.ts and Three's spot light. Needs `frame`.
const LAMP_REACH = 26.0;
struct Lamps {
  mid: vec2f, half: f32, spare: f32, // of the map
  head: vec3f, power: f32, ahead: vec3f, spare2: f32, // the helmet's lamp, from the eye the shadows are laid round
  bores: array<vec4f, 32>, // underpasses, the nearest first, two each: mouth and direction; length, half width, ceiling and floor
  cars: array<vec4f, 16>, // the nearest, two each: the middle between their lamps, power; the way they look, metres back to the red ones
}
/** What street lamps throw on a surface at `p`, of white. */
fn streetAt(p: vec3f, n: vec3f) -> vec3f {
  if (frame.lamps <= 0.001) { return vec3f(0.0); } let m = textureSampleLevel(streetMap, plainBy, (p.xz - lamps.mid) / (2.0 * lamps.half) + 0.5, 0.0); let l = vec3f((m.r - 0.5) * 2.0 * LAMP_REACH, max(m.a * 64.0 - p.y, -3.0), (m.g - 0.5) * 2.0 * LAMP_REACH);
  return vec3f(1.0, 0.66, 0.36) * (m.b * m.b * (0.12 + 0.88 * max(dot(n, normalize(l + vec3f(0.0, 0.01, 0.0))), 0.0)) * smoothstep(-2.5, 0.5, l.y) * frame.lamps);
}
/** Inside an underpass little of the sky is left, and lamps on the ceiling burn all day. `lamp` is what they throw on white, `tube` the light of a lamp itself. */
struct Bore { sky: f32, lamp: vec3f, tube: vec3f }
/** How much of the mouth's light gets `d` metres in, for an opening as wide as a disc of radius `r`: the share of the view it still fills. */
fn inward(d: f32, r: f32) -> f32 { let m = max(d, 0.0); return 1.0 - m / sqrt(m * m + r * r); }
fn boreAt(p: vec3f, n: vec3f) -> Bore {
  for (var i = 0; i < 16; i++) {
    let a = lamps.bores[i * 2]; let b = lamps.bores[i * 2 + 1]; if (b.x < 0.5) { break; } let d = p.xz - a.xy; let q = vec2f(dot(d, a.zw), dot(d, vec2f(-a.w, a.z)));
    if (p.y > b.z + 0.03 || p.y < b.w - 0.2 || abs(q.y) > b.y + 0.05 || q.x < -0.5 || q.x > b.x + 0.5) { continue; }
    let deep = min(q.x, b.x - q.x); let s = q.x - 6.0 * floor(q.x / 6.0) - 3.0; let to = vec3f(a.z, 0.0, a.w) * -s + vec3f(-a.w, 0.0, a.z) * -q.y + vec3f(0.0, b.z - 0.12 - p.y, 0.0); let near = max(dot(to, to), 1e-6);
    let e = (0.14 + 0.86 * max(dot(n, to / sqrt(near)), 0.0)) * 9.0 / (near + 0.9) * smoothstep(-0.5, 0.6, max(deep, 0.0)) * mix(1.0, 0.34, frame.lamps);
    // Light comes in by both mouths: what looks towards one gets more of it than what looks away. Concrete hands some of it on, so it reaches a third further than the plain view.
    let r = 1.3 * sqrt(2.0 * b.y * max(b.z - b.w, 1.0) / 3.1416); let out = dot(n.xz, a.zw); let held = 0.02 + inward(q.x, r) * (0.5 - 0.5 * out) + inward(b.x - q.x, r) * (0.5 + 0.5 * out);
    return Bore(mix(1.0, held, smoothstep(-0.5, 0.8, deep)), vec3f(1.0, 0.86, 0.66) * e, select(vec3f(0.0), vec3f(1.0, 0.88, 0.70) * 5.0 * mix(1.0, 0.3, frame.lamps), abs(q.y) < 0.10 && abs(s) < 0.62 && p.y > b.z - 0.10));
  }
  return Bore(1.0, vec3f(0.0), vec3f(0.0));
}
/** The helmet's lamp: which way it is, and its light on a surface square to it. */
struct Beam { l: vec3f, light: vec3f }
fn helmet(way: vec3f, n: vec3f) -> Beam {
  if (lamps.power <= 0.0) { return Beam(vec3f(0.0, 1.0, 0.0), vec3f(0.0)); } let to = lamps.head - way - frame.seat; let d = max(length(to), 1e-3); let l = to / d; let fade = saturate(1.0 - pow(d / 80.0, 4.0));
  let beam = saturate((dot(-l, lamps.ahead) - 0.78999) / 0.21001); let c = vec3f(1.0, 0.8796, 0.7157) * (lamps.power * beam * beam * beam * beam * fade * fade / max(pow(d, 1.5), 0.01)); return Beam(l, c / (1.0 + max(0.0, dot(n, l)) * c.r / 3.0));
}
/** One dipped headlamp of a car on a surface square to it, `p` metres from it: brightest just below a level line, hardly anything above, and that line climbs to the right, where the kerb is. */
fn dipped(p: vec3f, to: vec3f, right: vec3f, up: vec3f) -> f32 {
  let f = dot(p, to); if (f <= 0.05) { return 0.0; } let u = dot(p, right) / f; let v = dot(p, up) / f; let level = -0.010 + clamp(0.22 * (u - 0.02), 0.0, 0.035); let under = (v - level) / 0.030; let below = 1.0 - smoothstep(-0.006, 0.010, v - level);
  return mix(0.012, 1.0, below) * exp(-u * u / 0.17) * smoothstep(0.05, 0.6, f) / pow(1.0 + under * under, 0.75);
}
/** What the lamps of cars throw on a surface: the light itself and the way it comes, of the nearest eight; and what their tail lamps add, red and of no certain way. */
struct Cars { l: vec3f, light: vec3f, red: vec3f }
fn headlamps(p: vec3f, n: vec3f, soft: f32) -> Cars {
  var sum = vec3f(0.0); var all = 0.0; var red = 0.0;
  for (var i = 0; i < 8; i++) {
    let a = lamps.cars[i * 2]; let b = lamps.cars[i * 2 + 1]; if (a.w <= 0.0) { continue; } let q = p - a.xyz; let f = dot(q, b.xyz); let far = dot(q, q); if (far > 4900.0) { continue; } let right = normalize(vec3f(-b.z, 0.0, b.x)); let side = dot(q, right);
    if (f > 0.0 && abs(side) < 1.5 + 1.3 * f) {
      let up = cross(right, b.xyz); let fade = saturate(1.0 - far / 4900.0);
      for (var k = 0; k < 2; k++) { let w = q - right * (1.24 * f32(k) - 0.62); let d = length(w); let l = -w / d; let much = a.w * fade * dipped(w, b.xyz, right, up) * 620.0 / pow(d + 0.6, 1.6) * mix(saturate(dot(n, l)), 0.5, soft); sum += l * much; all += much; }
    } else if (b.w > 0.0 && f < -b.w && far < 200.0) { let w = q + b.xyz * b.w; let d = length(w); red += a.w * mix(saturate(dot(n, -w / d)) + 0.08, 0.5, soft) * 0.34 / (d * d + 0.5) * smoothstep(0.0, 0.5, -f - b.w) * smoothstep(14.0, 8.0, d); }
  }
  // Nothing near the lamps burns out: what falls there is held back, as with the helmet's.
  return Cars(normalize(sum + n * 1e-4), vec3f(1.0, 0.93, 0.80) * (all / (1.0 + all / 2.6)), vec3f(1.0, 0.05, 0.02) * red);
}
