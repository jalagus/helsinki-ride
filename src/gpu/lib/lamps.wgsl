// Street lamps, lamps in underpasses and the one on the helmet: after `LIGHT` in src/world/lamplight.ts and Three's spot light. Needs `frame`.
const LAMP_REACH = 26.0;
struct Lamps {
  mid: vec2f, half: f32, spare: f32, // of the map
  head: vec3f, power: f32, ahead: vec3f, spare2: f32, // the helmet's lamp, from the eye the shadows are laid round
  bores: array<vec4f, 32>, // underpasses, the nearest first, two each: mouth and direction; length, half width, ceiling and floor
}
/** What street lamps throw on a surface at `p`, of white. */
fn streetAt(p: vec3f, n: vec3f) -> vec3f {
  if (frame.lamps <= 0.001) { return vec3f(0.0); } let m = textureSampleLevel(streetMap, plainBy, (p.xz - lamps.mid) / (2.0 * lamps.half) + 0.5, 0.0); let l = vec3f((m.r - 0.5) * 2.0 * LAMP_REACH, max(m.a * 64.0 - p.y, -3.0), (m.g - 0.5) * 2.0 * LAMP_REACH);
  return vec3f(1.0, 0.66, 0.36) * (m.b * m.b * (0.12 + 0.88 * max(dot(n, normalize(l + vec3f(0.0, 0.01, 0.0))), 0.0)) * smoothstep(-2.5, 0.5, l.y) * frame.lamps);
}
/** Inside an underpass little of the sky is left, and lamps on the ceiling burn all day. `lamp` is what they throw on white, `tube` the light of a lamp itself. */
struct Bore { sky: f32, lamp: vec3f, tube: vec3f }
fn boreAt(p: vec3f, n: vec3f) -> Bore {
  for (var i = 0; i < 16; i++) {
    let a = lamps.bores[i * 2]; let b = lamps.bores[i * 2 + 1]; if (b.x < 0.5) { break; } let d = p.xz - a.xy; let q = vec2f(dot(d, a.zw), dot(d, vec2f(-a.w, a.z)));
    if (p.y > b.z + 0.03 || p.y < b.w - 0.2 || abs(q.y) > b.y + 0.05 || q.x < -0.5 || q.x > b.x + 0.5) { continue; }
    let deep = min(q.x, b.x - q.x); let s = q.x - 6.0 * floor(q.x / 6.0) - 3.0; let to = vec3f(a.z, 0.0, a.w) * -s + vec3f(-a.w, 0.0, a.z) * -q.y + vec3f(0.0, b.z - 0.12 - p.y, 0.0); let near = max(dot(to, to), 1e-6);
    let e = (0.14 + 0.86 * max(dot(n, to / sqrt(near)), 0.0)) * 9.0 / (near + 0.9) * smoothstep(-0.5, 0.6, max(deep, 0.0)) * mix(1.0, 0.34, frame.lamps);
    return Bore(0.12 + 0.88 * exp(-max(deep + 0.5, 0.0) / 2.2), vec3f(1.0, 0.86, 0.66) * e, select(vec3f(0.0), vec3f(1.0, 0.88, 0.70) * 5.0 * mix(1.0, 0.3, frame.lamps), abs(q.y) < 0.10 && abs(s) < 0.62 && p.y > b.z - 0.10));
  }
  return Bore(1.0, vec3f(0.0), vec3f(0.0));
}
/** The helmet's lamp: which way it is, and its light on a surface square to it. */
struct Beam { l: vec3f, light: vec3f }
fn helmet(way: vec3f, n: vec3f) -> Beam {
  if (lamps.power <= 0.0) { return Beam(vec3f(0.0, 1.0, 0.0), vec3f(0.0)); } let to = lamps.head - way - frame.seat; let d = max(length(to), 1e-3); let l = to / d; let fade = saturate(1.0 - pow(d / 80.0, 4.0));
  let c = vec3f(1.0, 0.8796, 0.7157) * (lamps.power * smoothstep(0.78999, 1.0, dot(-l, lamps.ahead)) * fade * fade / max(pow(d, 1.5), 0.01)); return Beam(l, c / (1.0 + max(0.0, dot(n, l)) * c.r / 3.0));
}
