// How light meets skin, hair and cloth: what lib/light.wgsl does for them besides the usual. As `SOFT_SKIN` and `HAIR_LIGHT` in src/game/head.ts, and Three's nap. None of the three has varnish or metal, so those numbers say other things.

/** One way square to `n`, the same for whoever asks. */
fn aside(n: vec3f) -> vec3f { return normalize(select(vec3f(n.z, 0.0, -n.x), vec3f(0.0, n.z, -n.y), abs(n.y) > 0.7)); }

/** Which way hair is combed, `comb`, square to `n`, and by how much the band of light on it is shifted, kept in `coat`, `coatRough` and `thin`: `hairShine` reads them. */
fn combed(q: Surface, comb: vec3f, shift: f32) -> Surface {
  var s = q; let a = aside(s.normal); let turn = floor(fract(atan2(dot(comb, cross(s.normal, a)), dot(comb, a)) / 6.2831853) * 4096.0); s.model = HAIR; s.metal = 0.0; s.coat = floor(turn / 64.0) / 63.0; s.coatRough = (turn - 64.0 * floor(turn / 64.0)) / 63.0; s.thin = shift + 0.5; return s;
}

/** Colour and roughness of the nap: `thin` is how strong it is. CLOTH: `metal` says how pale it is, 0 for nearly the colour of the cloth. SKINNED: the bloom on the rider's skin, which passers-by do not have, if `metal` is not 0. */
struct Nap { tint: vec3f, rough: f32 }
fn napOf(s: Surface) -> Nap {
  if (s.model == CLOTH) { if (s.metal > 0.0) { return Nap(mix(s.colour, vec3f(1.0), s.metal) * s.thin, 0.45); } return Nap((s.colour + 0.05) * s.thin, 0.5); }
  if (s.model == SKINNED && s.metal > 0.0) { return Nap(vec3f(1.0, 0.552, 0.392) * 0.12, 0.6); } return Nap(vec3f(0.0), 0.5);
}
/** The same surface without what these numbers would mean elsewhere. */
fn peeled(q: Surface) -> Surface { var s = q; if (s.model == CLOTH || s.model == SKINNED || s.model == HAIR) { s.metal = 0.0; s.coat = 0.0; } if (s.model == GLAZED) { s.coat = 0.0; } return s; }

/** Light passes a little way through skin: the edge of a shadow on it is soft and red. To be added to the sun's share, `sun` being what of it arrives. */
fn skinGlow(s: Surface, l: vec3f, sun: vec3f) -> vec3f {
  let straight = dot(s.normal, l); let through = saturate((straight + vec3f(0.26, 0.12, 0.08)) / vec3f(1.26, 1.12, 1.08)); return s.thin * max(vec3f(0.0), pow(through, vec3f(1.5)) - saturate(straight)) * sun * s.colour * PER_PI;
}
/** Light runs along hair in a band across the combing, a pale one and a deeper one in the colour of the hair. To be added to the sun's share. */
fn hairShine(s: Surface, v: vec3f, l: vec3f, sun: vec3f) -> vec3f {
  let n = s.normal; let a = aside(n); let turn = (round(s.coat * 63.0) * 64.0 + round(s.coatRough * 63.0) + 0.5) / 4096.0 * 6.2831853; let comb = a * cos(turn) + cross(n, a) * sin(turn); let shift = s.thin - 0.5;
  let mid = normalize(l + v); let lit_ = smoothstep(-0.15, 0.55, dot(n, l)); let p = dot(normalize(comb + n * (shift - 0.12)), mid); let q = dot(normalize(comb + n * (shift + 0.16)), mid);
  return lit_ * sun * (0.014 * pow(max(0.0, 1.0 - p * p), 60.0) + (s.colour * 0.35 + 0.002) * pow(max(0.0, 1.0 - q * q), 14.0));
}
