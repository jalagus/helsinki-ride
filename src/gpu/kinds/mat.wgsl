// What lies on sports grounds: worn paint, artificial turf, turf in other colours, rubber, and the pitch at Lehtisaari with its lines. A port of src/world/mats.ts and src/world/north/kentta.ts. Change both together.
// `own`: how high the floodlights hang, how strong they are, and where up to seven of them stand (x, z).
#include "lib/kind.wgsl"
#include "lib/glsl.wgsl"
#include "lib/grain.wgsl"
const TURF = 1u; const DYED = 2u; const RUBBER = 3u; const PITCH = 4u;
const LINES = array<vec4f, 7>(vec4f(3.8, 2.2, 53.8, 2.2), vec4f(3.8, 32.2, 53.8, 32.2), vec4f(3.8, 2.2, 3.8, 32.2), vec4f(53.8, 2.2, 53.8, 32.2), vec4f(28.8, 2.2, 28.8, 32.2), vec4f(14.8, 2.2, 14.8, 32.2), vec4f(42.8, 2.2, 42.8, 32.2));
/** `more`: place on the map; the pitch has metres of its own in `uv`. */
fn laid(c: Corner, _t: Thing, q: Point) -> Point { var p = q; p.more = vec4f(select(c.at.xz, c.uv, looks[c.look].layer == PITCH), 0.0, 0.0); return p; }
fn worn_(c0: vec3f, p: vec2f, mid: f32) -> vec3f { var c = c0; let worn = cloud(vec3f(p * 9.0, 2.0)) * 0.6 + mix(0.5, cloud(vec3f(p * 60.0, 5.0)), mid) * 0.4; c *= 0.72 + 0.32 * (1.0 - rise(0.45, 0.85, worn)) + 0.06 * cloud(vec3f(p * 0.8, 3.0)); return c; }
fn turf_(c0: vec3f, p: vec2f, close: f32, mid: f32) -> vec3f { var c = c0;
  let wide = cloud(vec3f(p * 0.30, 1.0)); let big = cloud(vec3f(p * 0.045, 4.0)); let tuft = mix(0.5, cloud(vec3f(p.x * 95.0, p.y * 210.0, 3.0)), close); let clump = mix(0.5, cloud(vec3f(p.x * 26.0, p.y * 38.0, 6.0)), mid); let streak = cloud(vec3f(p.x * 0.9, p.y * 6.5, 11.0));
  let q = vec2f(p.x * 0.788 + p.y * 0.616, p.y * 0.788 - p.x * 0.616); let lane = rise(-0.03, 0.03, sin(q.y * 1.571));
  c *= 0.66 + 0.26 * wide + 0.20 * big + 1.1 * (tuft - 0.5) + 0.7 * (clump - 0.5) + 0.18 * streak + 0.07 * lane; c = mix(c, c.g * vec3f(1.05, 1.02, 0.62), 0.28 * rise(0.45, 0.8, streak * 0.6 + big * 0.5)); c = mix(c, vec3f(0.05, 0.055, 0.045), 0.30 * close * rise(0.62, 0.8, cloud(vec3f(p * 160.0, 7.0)))); return c;
}
fn dyed_(c0: vec3f, p: vec2f, close: f32, mid: f32) -> vec3f { var c = c0;
  let wide = cloud(vec3f(p * 0.30, 1.0)); let tuft = mix(0.5, cloud(vec3f(p.x * 95.0, p.y * 210.0, 3.0)), close); let clump = mix(0.5, cloud(vec3f(p.x * 26.0, p.y * 38.0, 6.0)), mid); let streak = cloud(vec3f(p.x * 0.9, p.y * 5.5, 11.0));
  c *= 0.80 + 0.22 * wide + 0.7 * (tuft - 0.5) + 0.35 * (clump - 0.5) + 0.12 * streak; c = mix(c, vec3f(0.62, 0.60, 0.54), 0.10 * rise(0.35, 0.8, streak * 0.5 + wide * 0.5) + 0.20 * close * rise(0.70, 0.85, cloud(vec3f(p * 170.0, 7.0)))); return c;
}
/** Grains of rubber in three shades, pressed darker where people tread, with sand blown over it and joints between the lengths it was laid in. */
fn rubber_(colour: vec3f, vMat: vec2f, wide: f32) -> vec3f { var base = colour;
  let px = wide; let close = rise(0.014, 0.003, px); let mid = rise(0.09, 0.02, px); let grain = cloud(vec3f(vMat * 150.0, 2.0)); let fleck = cloud(vec3f(vMat * 95.0, 8.0)); let patchy = cloud(vec3f(vMat * 0.55, 5.0)); let stain = cloud(vec3f(vMat * 3.1, 9.0)); let blot = mix(0.5, cloud(vec3f(vMat * 17.0, 4.0)), mid);
  var c = base; c *= mix(1.0, 0.62 + 0.76 * grain, close); c = mix(c, vec3f(0.055, 0.06, 0.055), close * 0.6 * rise(0.66, 0.74, fleck)); c = mix(c, vec3f(0.50, 0.49, 0.44), close * 0.45 * rise(0.30, 0.24, fleck));
  c *= 0.80 + 0.26 * patchy + 0.20 * blot; c = mix(c, vec3f(0.33, 0.30, 0.24), 0.42 * rise(0.55, 0.85, stain) * rise(0.35, 0.7, patchy));
  let joint = abs(fract(vMat.x / 3.7 + vMat.y * 0.036) - 0.5) * 3.7; c *= 1.0 - 0.35 * rise(1.838 - px, 1.846, joint) * rise(0.03, 0.006, px); base = c; return base;
}
fn marks(p: vec2f, px: f32) -> f32 {
  var ink = 0.0; let w = max(px * 0.7, 0.004); for (var i = 0u; i < 7u; i++) { let l = LINES[i]; let d = l.zw - l.xy; let k = saturate(dot(p - l.xy, d) / dot(d, d)); ink = max(ink, 1.0 - smoothstep(0.05 - w, 0.05 + w, length(p - l.xy - d * k))); } return ink;
}
/** Pile brushed one way and the other, black grains between the blades, and lines woven in. */
fn pitch_(colour: vec3f, vPlay: vec2f, wide_: f32) -> vec3f { var base = colour;
  let p = vPlay; let px = wide_; let close = rise(0.02, 0.003, px); let mid = rise(0.10, 0.02, px); let wide = cloud(vec3f(p * 0.35, 1.0)); let tuft = mix(0.5, cloud(vec3f(p.x * 95.0, p.y * 210.0, 3.0)), close); let grain = mix(0.5, cloud(vec3f(p * 160.0, 7.0)), close);
  let clump = mix(0.5, cloud(vec3f(p.x * 26.0, p.y * 38.0, 6.0)), mid); let streak = cloud(vec3f(p.x * 0.9, p.y * 6.5, 11.0)); let foot = max(exp(-dot(p - vec2f(7.0, 17.2), p - vec2f(7.0, 17.2)) / 14.0), exp(-dot(p - vec2f(50.6, 17.2), p - vec2f(50.6, 17.2)) / 14.0));
  let lane = rise(-0.02, 0.02, sin(p.x * 1.571)); var c = base * (0.70 + 0.30 * wide + 1.1 * (tuft - 0.5) + 0.75 * (clump - 0.5) + 0.26 * streak + 0.09 * lane); c = mix(c, c.g * vec3f(1.05, 1.02, 0.62), 0.35 * rise(0.45, 0.8, streak)); c = mix(c, vec3f(0.05, 0.055, 0.045), (0.30 + 0.35 * foot) * rise(0.42, 0.85, 0.6 * grain + 0.4 * clump)); c *= 1.0 - 0.22 * foot;
  let seam = rise(0.012 + px, 0.0, abs(fract(p.x / 4.0) - 0.5) * 4.0 - 1.985); var ink = 0.0;
  ink = max(ink, marks(p, px));
  { let e = abs(length(p - vec2f(28.8, 17.2)) - 5.5); let w = max(px * 0.7, 0.004); ink = max(ink, 1.0 - rise(0.05 - w, 0.05 + w, e)); }
  base = mix(c, vec3f(0.74, 0.76, 0.70) * (0.86 + 0.2 * tuft), ink * (0.86 - 0.25 * rise(0.6, 0.9, wide))); return base;
}
fn pile(p: vec2f) -> f32 { return 0.005 * cloud(vec3f(p.x * 26.0, p.y * 38.0, 6.0)) + 0.0022 * cloud(vec3f(p.x * 95.0, p.y * 210.0, 3.0)); }
fn grains(p: vec2f) -> f32 { return 0.0016 * cloud(vec3f(p * 150.0, 2.0)); }

fn surface(q: Point) -> Surface {
  var s = plainSurface(q); let l = looks[q.look]; let p = q.more.xy; let px = length(fwidth(p)); let close = rise(0.02, 0.003, px); let mid = rise(0.10, 0.02, px); var rise_ = vec2f(0.0);
  switch (l.layer) {
    case TURF: { s.colour = turf_(s.colour, p, close, mid); } case DYED: { s.colour = dyed_(s.colour, p, close, mid); } case RUBBER: { s.colour = rubber_(s.colour, p, px); } case PITCH: { s.colour = pitch_(s.colour, p, px); } default: { s.colour = worn_(s.colour, p, mid); }
  }
  let e = select(0.004, 0.003, l.layer == RUBBER); let seen = rise(3.0 * e, 0.6 * e, px);
  if (l.layer != 0u && seen > 0.0) { if (l.layer == RUBBER) { let h = grains(p); rise_ = vec2f(h - grains(p + vec2f(e, 0.0)), h - grains(p + vec2f(0.0, e))); } else { let h = pile(p); rise_ = vec2f(h - pile(p + vec2f(e, 0.0)), h - pile(p + vec2f(0.0, e))); } s.normal = normalize(s.normal + vec3f(rise_.x, 0.0, rise_.y) / e * seen); }
  // Light of the masts on what lies on the field: through the lamp map alone, light this strong would draw a bank of fog.
  let high = l.own[0].x; var falls = 0.0; for (var i = 1u; i < 8u; i++) { let w = l.own[i >> 1u]; let at = select(w.xy, w.zw, (i & 1u) == 1u); if (high > 0.0 && any(at != vec2f(0.0))) { let to = vec3f(at - p, high); let d = length(to); falls += high / (d * d * d) * select(1.0, smoothstep(-2.0, 6.0, to.y), l.layer == PITCH); } }
  if (l.layer != RUBBER) { s.glow += s.colour * select(vec3f(1.0, 0.93, 0.82), vec3f(1.0, 0.90, 0.74), l.layer == PITCH) * falls * l.own[0].y * frame.lamps; } return s;
}
