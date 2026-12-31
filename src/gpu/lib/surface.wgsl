// What a kind's shader is given and what it answers, and how the answer is kept until the light pass reads it. Matches `MATTER` in src/gpu/matter.ts.

/** A point of a surface, as every kind's `surface()` gets it. Metres and directions are the world's. */
struct Point {
  @builtin(position) at: vec4f, // in the picture, from the top left; z is the depth, 1 near and 0 far
  @location(0) way: vec3f, // from the eye to the point: exact near by, so take widths and derivatives from this
  @location(1) normal: vec3f, // length 1, and turned to the viewer (not on leaves)
  @location(2) colour: vec3f, // of the material × corner × thing, linear; without the material's own picture
  @location(3) uv: vec2f,
  @location(4) more: vec4f, // by what the corners have: `aWall` as it is, or the three shares of `aBed`
  @location(5) @interpolate(flat) own: vec4f, // `aStyle` as style, texture, seed; or `aClass` in x
  @location(6) place: vec3f, // in the world. Of a tree of the rough world: where it stands
  @location(7) before: vec3f, // from the eye of the picture before to where the point was then
  @location(8) @interpolate(flat) share: f32, // of a change from one model to another: the frame of the kind sees to it
  @location(9) @interpolate(flat) look: u32, // its line in `looks`
}

// How light meets it, for lib/light.wgsl.
const PLAIN = 0u; const LEAF = 1u; const CLOTH = 2u; const SKINNED = 3u; const HAIR = 4u; const WATERBED = 5u; const UNLIT = 6u;
// A tree's picture: `shade` is exp(-metres of crown crossed towards the sun / 2), `coat` how far to step out of the picture towards the sun, in shares of 16 m. Blades, and petals.
const FARLEAF = 7u; const GRASS = 8u; const BLOOM = 9u;
// Plates of signs: after dark light that falls on them straight is held back, the more the stronger it is, or the lamp on the helmet would burn their colours out.
const PLATED = 10u;
// Walls with panes, and panes: `metal` is the share of glass here, `colour` that of what shows through or beside it, whole, and `glazed()` keeps the colour glass mirrors where others have varnish. Mixed into one, panes in the sun lost most of what is behind them and joints got pale edges. No lamp shows on glass, as it does on real metal.
const GLAZED = 11u;

struct Surface {
  colour: vec3f, // linear
  alpha: f32, // for what is cut out or seen through
  normal: vec3f, // length 1
  rough: f32, metal: f32,
  coat: f32, coatRough: f32, // clear varnish
  thin: f32, // how much light comes through a leaf, or the nap of cloth
  shade: f32, // the share of direct light that its own relief lets in (`gLit`)
  open: f32, // the share of the sky that its own hollows let in (`gOpen`)
  glow: vec3f, // light it gives, linear, in the units of the sun's
  model: u32,
}

// Four numbers in 32 bits each cost a card half of what four bytes of colour do: so all six targets fit into the 32 bytes that every machine has.
fn fold(n: vec3f) -> vec2f { let p = n.xy / (abs(n.x) + abs(n.y) + abs(n.z)); return select((1.0 - abs(p.yx)) * select(vec2f(-1.0), vec2f(1.0), p >= vec2f(0.0)), p, n.z >= 0.0); }
fn unfold(e: vec2f) -> vec3f { var n = vec3f(e, 1.0 - abs(e.x) - abs(e.y)); if (n.z < 0.0) { n = vec3f((1.0 - abs(e.yx)) * select(vec2f(-1.0), vec2f(1.0), e >= vec2f(0.0)), n.z); } return normalize(n); }
fn part(v: f32, bits: u32, at: u32) -> u32 { let m = (1u << bits) - 1u; return u32(saturate(v) * f32(m) + 0.5) << at; }
fn whole(w: u32, bits: u32, at: u32) -> f32 { let m = (1u << bits) - 1u; return f32((w >> at) & m) / f32(m); }

struct Kept {
  @location(0) colour: vec4f, // a: open
  @location(1) glow: vec4f,
  @location(2) direction: u32, // normal 2 × 14, model 4
  @location(3) matter: u32, // roughness 8, metal 4, coat 6, shade 8, thin 6
  @location(4) number: u32, // look 16, roughness of the coat 6
  @location(5) motion: vec2f, // how far the point has moved by itself since the frame before, in the picture's -1 to 1, y up: 0 for all that stands still, whatever the eye does
}
fn keep(s: Surface, look: u32, motion: vec2f) -> Kept {
  let d = fold(s.normal) * 0.5 + 0.5; return Kept(vec4f(s.colour, s.open), vec4f(s.glow, 1.0), part(d.x, 14u, 0u) | part(d.y, 14u, 14u) | (s.model << 28u),
    part(s.rough, 8u, 0u) | part(s.metal, 4u, 8u) | part(s.coat, 6u, 12u) | part(s.shade, 8u, 18u) | part(s.thin, 6u, 26u), (look & 0xffffu) | part(s.coatRough, 6u, 16u), motion);
}
/** The colour in which a GLAZED surface mirrors, up to 0.5: 6 bits each, finest in the dark. */
fn glazed(q: Surface, tint: vec3f) -> Surface { var s = q; let t = sqrt(saturate(tint * 2.0)); s.model = GLAZED; s.coat = t.r; s.coatRough = t.g; s.thin = t.b; return s; }
fn tintOf(s: Surface) -> vec3f { let t = vec3f(s.coat, s.coatRough, s.thin); return t * t * 0.5; }
fn kept(colour: vec4f, glow: vec4f, d: u32, m: u32, n: u32) -> Surface {
  return Surface(colour.rgb, 1.0, unfold(vec2f(whole(d, 14u, 0u), whole(d, 14u, 14u)) * 2.0 - 1.0), whole(m, 8u, 0u), whole(m, 4u, 8u), whole(m, 6u, 12u), whole(n, 6u, 16u), whole(m, 6u, 26u), whole(m, 8u, 18u), colour.a, glow.rgb, d >> 28u);
}
