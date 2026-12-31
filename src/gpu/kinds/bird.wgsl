// Gulls (src/game/life.ts) and the birds on the water (src/game/waterfowl.ts), whose shaders these are. Change both together.
// Lists of a corner: roughness and metal; share in the turning of neck and head, sort of part (1 wing, 2 leg) and its side; which plumage. Rows of a piece: beat of a gull's wings; pose; movement.
// `own`: where the head turns (3), where the neck does (3), length of the inner wing, rows of feathers to a metre and round the body.
#include "lib/kind.wgsl"
#include "lib/glsl.wgsl"
const GULL = 1u;
fn nod(q: vec3f, a: f32, t: f32) -> vec3f { let p = vec3f(q.x, q.y * cos(a) - q.z * sin(a), q.y * sin(a) + q.z * cos(a)); return vec3f(p.x * cos(t) + p.z * sin(t), p.y, p.z * cos(t) - p.x * sin(t)); }
fn shaped(c: Corner, _t: Thing, was: bool) -> Corner {
  let l = looks[c.look]; var o = c; var p = c.at; var n = c.normal;
  if ((l.marks & GULL) != 0u) { let beat = piece(c, 0u, was).x; let out_ = max(0.0, abs(p.x) - 0.04); let far = max(0.0, out_ - 0.26); o.at.y += out_ * 0.95 * beat - far * (0.55 + 0.75 * beat); return o; }
  let part = vec4f(mine(c, 1u, 0u), mine(c, 1u, 1u), mine(c, 1u, 2u), mine(c, 1u, 3u)); let pose = piece(c, 1u, was); let move_ = piece(c, 2u, was);
  if (part.z < 0.5) {
    let h = l.own[0].xyz; let q = vec3f(l.own[0].w, l.own[1].xy); p = h + nod(p - h, pose.y * part.y, pose.w * part.y); n = nod(n, pose.y * part.y, pose.w * part.y); p = q + nod(p - q, pose.x * part.x, pose.z * part.x); n = nod(n, pose.x * part.x, pose.z * part.x);
  } else if (part.z < 1.5) {
    let away = abs(p.x) - 0.045; let h = l.own[1].z; let a1 = 0.12 + 0.85 * move_.y; let a2 = a1 - 0.35 + 0.55 * move_.y; let i = min(away, h); let e = max(away - h, 0.0);
    p = vec3f(part.w * (0.045 + (i * cos(a1) + e * cos(a2)) * move_.x), p.y + (i * sin(a1) + e * sin(a2)) * move_.x, mix(-0.05, p.z, move_.x)); let a = select(a1, a2, away > h); n = vec3f(-part.w * sin(a), cos(a), 0.0) * sign(n.y + 1e-4);
  } else { let a = 0.55 * sin(move_.w + select(0.0, 3.1416, part.w > 0.0)) * step(0.01, abs(move_.w)); let q = vec3f(0.036 * part.w, 0.03, -0.01); p = q + nod(p - q, a, 0.0) * move_.z; }
  o.at = p; o.normal = n; return o;
}
fn laid(c: Corner, _t: Thing, q: Point) -> Point { var p = q; p.uv = vec2f(mine(c, 0u, 0u), mine(c, 0u, 1u)); p.more = vec4f(c.at, mine(c, 2u, 0u)); return p; }
fn surface(p: Point) -> Surface {
  var s = plainSurface(p); /* Wings are sheets whose light goes by the side of the face, as in WebGL: seen from a little below they are not dark. */ s.normal = select(-turnedAway, turnedAway, front); let l = looks[p.look]; s.rough = p.uv.x; s.metal = p.uv.y; let u = p.more.xyz; let mark = floor(p.more.w + 0.5); let round_ = atan2(u.x, u.y + 0.06);
  // Feathers lie in rows like tiles, each a little different; drawn only while they are wide enough to see.
  var q = vec2f(u.z * l.own[1].w + 0.45 * sin(round_ * 5.0 + u.z * 19.0), round_ * l.own[2].x + 0.5 * sin(u.z * 31.0)); let seen = 1.0 - smoothstep(0.25, 0.8, max(fwidth(q.x), fwidth(q.y)));
  // White below, lit by what comes through the thin feathers from above.
  if ((l.marks & GULL) != 0u) { if (!front) { s.colour = vec3f(0.34, 0.35, 0.36) + 0.2 * s.colour; s.normal = turnedAway; } return s; }
  q.y += 0.5 * wrap1(floor(q.x), 2.0); let cell = floor(q); let f = fract(q) - 0.5; let own_ = fract(sin(dot(cell, vec2f(12.99, 78.23))) * 43758.5); let d = length(vec2f(f.x - 0.10 + 0.10 * own_, f.y * 1.15 + 0.12 * (own_ - 0.5)));
  if (mark == 1.0) { s.colour *= 1.0 - 0.14 * seen * (0.5 + 0.5 * sin(u.z * 780.0 + 6.0 * sin(round_ * 17.0) + 3.0 * sin(u.z * 60.0))) - 0.07 * seen * own_; }
  else if (mark == 2.0) { s.colour *= mix(0.80, mix(1.18, 0.42 + 0.42 * own_, rise(0.52, 0.16, length(vec2f(f.x * 0.75, f.y * 1.35 + 0.18 * (own_ - 0.5))))) * (0.88 + 0.24 * fract(own_ * 7.3)), seen); }
  else if (mark == 3.0) { s.colour *= mix(0.86, mix(0.42, 1.0, rise(0.08, 0.24, abs(f.x - 0.05 - 0.5 * f.y * f.y))) * (1.0 + 0.35 * rise(0.32, 0.45, f.x)), seen); }
  else if (mark == 4.0) { let g = saturate(-dot(p.normal, normalize(p.way))); s.colour = mix(vec3f(0.010, 0.035, 0.085), s.colour * 1.5, rise(0.15, 0.75, g)); }
  else if (mark == 5.0) { s.colour *= 1.0 - (0.05 * seen * rise(0.40, 0.60, d) + 0.03 * own_ * seen) * rise(0.10, 0.18, u.y) * rise(0.12, 0.0, u.z) * step(u.y, 0.36); }
  return s;
}
