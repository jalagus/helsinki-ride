// Trees close by: leaves, needles and the wood that carries them, as `nearMaterials` in src/world/plants.ts. Change both together.
#include "lib/kind.wgsl"
@group(2) @binding(0) var<uniform> how: Woods;
@group(2) @binding(1) var colours: texture_2d_array<f32>;
@group(2) @binding(2) var reliefs: texture_2d_array<f32>;
@group(2) @binding(3) var lumps: texture_2d_array<f32>;
@group(2) @binding(4) var map: texture_2d<f32>;
@group(2) @binding(5) var facing: texture_2d<f32>;
#include "kinds/relief.wgsl"
#include "plants/woods.wgsl"

const TWIGS = 2u; // `FLAG.leaf.twigs`
/** The strip of leaves: how many pictures side by side, how many of them have directions too, and where shoots of needles and bark begin (`COLUMN` in src/world/foliage.ts). */
/** `DENSE` in plants.ts. */ const DENSE = 0.12; const SIZE = 1024.0 /* points up a picture at its finest, whatever lies on the card */; const COLUMNS = 8.0; const LEAVES = 6.0; const UNIT = 3.0; const BARK = 6.0;

/** On Low: how much sun reaches leaves on the far and on the near side of the crown, how much sky those below and above, and how much of both the wood of conifers. One set for all kinds, measured with QUALITY=low AWAY=17 tools/alike.mjs. */
const LOW_SUN = vec2f(0.19, 0.51); const LOW_SKY = vec2f(0.28, 0.61); const LOW_WOOD = vec2f(0.62, 0.52); const LOW_TRUNK = vec2f(0.92, 0.80); const LOW_PINE = 1.18; /* tufts of pine are open, and let more of both in */

/** `more`: metres round and up the wood, and round it as a whole; for leaves, x to z are not used. `own`: what it is (see `Wood`), a number of the tree's own, how high its foot stands, and how high the tree is. */
fn laid(c: Corner, t: Thing, q: Point) -> Point {
  var p = q; let at = origin(t); let tall = length(vec3f(t.x.y, t.y.y, t.z.y)); let own_ = fract(sin(dot(at.xz, vec2f(12.99, 78.23))) * 4375.5); let round_ = 6.2832 * c.wall.z * length(vec3f(t.x.x, t.y.x, t.z.x)); let trunk = (u32(c.own.x + 0.5) & 8u) != 0u;
  p.own = vec4f(select(LEAFLET, c.own.x, c.wall.w > 0.5), own_, at.y, tall); p.more = vec4f(c.wall.x * select(round_, 1.0, trunk), c.wall.y * tall + own_ * 7.0, round_, 0.0); return p;
}
fn moved(c: Corner, t: Thing, way: vec3f, time: f32) -> vec3f { return swayed(t, way, time, select(1.0, 0.0, c.wall.w > 0.5 && c.own.x < LEAFLET)); }
/** As WebGL's shade has it: the bare picture, neither sharpened nor thickened. */
/** Only the sprays of spruce are so open that their small copies would let all the sun through. */
fn holes(p: Point) -> f32 { let a = textureSample(map, smooth_, p.uv).a; let fine = log2(max(fwidth(p.uv.y) * SIZE, 1.0)); return a * (1.0 + select(0.0, DENSE * max(0.0, fine - 0.8), sprayAt(p.uv))); }
/** A spray of spruce or one of its shoots, by its place in the strip: `SPRAY` in plants.ts. */
fn sprayAt(uv: vec2f) -> bool { let c = uv.x * COLUMNS; return uv.y < 0.5 && c < BARK && wrap1(c, UNIT) >= 0.5 && wrap1(c, UNIT) < 1.0; }

fn surface(p: Point) -> Surface {
  var s = plainSurface(p); let b = woodOf(p.own.x); let real = (looks[p.look].marks & TWIGS) != 0u; let tall = p.own.w; let away = length(p.way);
  // Everything that asks its neighbours comes first. Upwards counts up here, as in WebGL.
  let e1 = dpdx(p.way); let e2 = -dpdy(p.way); var q = select(p.more.xy, p.uv, b.soft); var px = dpdx(q); var py = -dpdy(q); let fine = log2(max(fwidth(p.uv.y) * SIZE, 1.0));
  let spray = sprayAt(p.uv); let t = textureSampleBias(map, smooth_, p.uv, select(-0.8, -1.5, spray)); let tilt_ = textureSample(facing, smooth_, vec2f(p.uv.x * COLUMNS / LEAVES, p.uv.y)).xy * 2.0 - 1.0;
  // Small copies of the picture average the gaps away; lift alpha so crowns do not thin out. Needles stay loose, or their tufts would close up into leaves;
  // brushes of needles too small to see one by one have no edge: they thin out into the air.
  // The flat sprays of spruce do have an edge, and it shows from afar where one bough ends and the next begins: feathered, the whole crown turned to gauze.
  let column = p.uv.x * COLUMNS; let brush = p.uv.y < 0.5 && wrap1(column, UNIT) < 1.0 && column < BARK; let feather = select(0.0, 0.85 * rise(0.8, 2.2, fine), brush && !spray);
  let alpha = t.a * mix(1.0 + select(select(0.20, 0.16, brush), DENSE, spray) * max(0.0, fine - 0.8), 1.0, feather); let edge = saturate((alpha - 0.42) / max(fwidth(alpha), 1e-4) + 0.5);
  if (mix(edge, min(1.0, alpha * 1.35), feather) <= drift(p.at.xy)) { discard; }
  // Sprays right before the eye melt away, and so do those seen from the edge, which would show that they are flat.
  if (b.soft && !real) { let clear_ = select(rise(0.3, 1.1, away), rise(1.0, 3.6, away), tall > 3.2) * rise(0.04, 0.30, abs(dot(normalize(cross(e1, e2)), p.way / away))); if (clear_ <= drift(p.at.yx + 31.7)) { discard; } }
  // Leaves and twigs right before the eye dissolve: a branch low over the way would otherwise hide the rider. Trunks never do, nor what grows no higher than a hedge.
  if (!b.trunk) { let room = mix(min(how.room, 0.7), how.room, rise(1.4, 2.8, p.place.y - p.own.z)); if (drift(p.at.yx + 23.0) >= rise(room * 0.55, room, away)) { discard; } }

  let N = p.normal; let r1 = cross(e2, N); let r2 = cross(N, e1); s.model = LEAF; s.thin = select(0.0, 1.0, b.soft);
  if (b.soft) {
    let T = normalize(r1 * px.x + r2 * py.x + 1e-9); let B = normalize(r1 * px.y + r2 * py.y + 1e-9); let tilt = tilt_ * (1.0 - rise(18.0, 60.0, away));
    s.normal = normalize(N + (T * tilt.x + B * tilt.y) * 0.95); s.colour *= t.rgb; s.alpha = 1.0;
    // On Low a crown has few, large cards and nobody works out how much sky they see: it lets light through that the leaves left out would have kept, and stood there twice as bright as on Ultra and as its own picture, a few metres on.
    // So the crown as a whole gives the shade: from where a leaf hangs in it, its normal points out of the crown.
    if (how.deep < 0.5) { s.shade = mix(LOW_SUN.x, LOW_SUN.y, rise(-0.7, 0.8, dot(N, frame.sun))); s.open = mix(LOW_SKY.x, LOW_SKY.y, rise(-0.6, 0.9, N.y)); if (brush && wrap1(column, 1.0) < 0.5) { s.shade *= LOW_PINE; s.open *= LOW_PINE; } }
    return s;
  }
  // The number of times the pattern goes round is chosen here: chosen at the corners, it would shear the bark wherever two rings of a tapering trunk differ. One number melts into the next.
  if (b.trunk) { let round_ = p.more.z; let wide = select(select(0.9, 0.6, b.kind == 2), 0.8, b.kind > 2); px.x *= round_; py.x *= round_; q.x *= max(1.0, floor(round_ / wide + 0.5 + 0.16 * (drift(p.at.xy + 11.3) - 0.5))) * wide; }
  let T = normalize(r1 * px.x + r2 * py.x + 1e-9); let B = normalize(r1 * px.y + r2 * py.y + 1e-9); let up = select(9.0, (p.more.y - p.own.y * 7.0) / tall, b.trunk);
  let eye = p.way / away; let e = vec3f(dot(eye, T), dot(eye, B), max(-dot(eye, N), 0.02)); let sun = vec3f(dot(frame.sun, T), dot(frame.sun, B), dot(frame.sun, N)); let still_ = vec2f(-1.0);
  let skin_ = array<i32, 5>(BARKPINE, BARKFLAKE, BARKSCALE, BARKRIDGE, BARKBIRCH)[clamp(b.kind, 0, 4)]; var w = readSurface(skin_, q, px, py, e, sun, away, still_);
  // Pines turn orange and thin-skinned higher up, plate by plate. Old birches are black and furrowed at the foot.
  if ((b.kind == 0 && up > 0.26) || (b.kind == 4 && up < 0.12)) {
    var u = readSurface(select(BARKRIDGE, BARKFLAKE, b.kind == 0), q, px, py, e, sun, away, still_); if (b.kind == 4) { u.colour *= vec3f(0.62, 0.60, 0.58); }
    let k = select(rise(-0.06, 0.06, 0.62 - up * 11.0 - 0.55 * u.colour.r - 0.5 * w.colour.r + 0.12 * sin(q.x * 15.7 + p.own.y * 9.0)), rise(-0.05, 0.05, (up - 0.44) * 2.6 + 0.45 - w.height), b.kind == 0);
    w.colour = mix(w.colour, u.colour, k); w.normal = mix(w.normal, u.normal, k); w.lit = mix(w.lit, u.lit, k); w.open = mix(w.open, u.open, k); w.rough = mix(w.rough, u.rough, k);
  }
  // With the nose to the trunk: the same bark again, six times smaller, as its grain.
  let nose = rise(2.2, 0.5, away);
  if (nose > 0.0) {
    let k = 6.0 / SPAN[skin_].xy; let at = (q + w.shift) * k; let g = textureSampleGrad(colours, smooth_, at, skin_, px * k, py * k).a; let n = textureSampleGrad(reliefs, smooth_, at, skin_, px * k, py * k).xy * 2.0 - 1.0;
    w.colour *= mix(1.0, 0.62 + 0.70 * g, nose); w.normal = normalize(w.normal + vec3f(n * 0.55 * nose, 0.0));
  }
  // Grown birches are greyer than their bark seen by itself: lichen and dust, and less of the white the higher up it is hidden.
  var c = w.colour * (0.86 + 0.28 * p.own.y) * select(select(1.0, mix(0.80, 0.62, rise(0.05, 0.40, up)), b.kind == 4), 0.70, up > 8.0);
  // Green algae low down, mostly on the shaded side.
  c = mix(c, c * vec3f(0.66, 0.86, 0.42), rise(0.10, 0.0, up) * rise(0.75, 0.25, w.height) * (0.35 + 0.45 * rise(0.3, -0.6, -N.z)));
  s.colour = c; s.alpha = 1.0; s.rough = w.rough; s.shade = w.lit; s.open = mix(1.0, w.open, 0.9) * under(b.kind, up); s.normal = normalize(N * w.normal.z + T * w.normal.x * 1.2 + B * w.normal.y * 1.2);
  // `under` shades the wood of broad crowns; for conifers the sky view does that, which Low has not.
  if (how.deep < 0.5 && b.kind < 3) { let by = select(LOW_WOOD, LOW_TRUNK, b.trunk); s.shade *= by.x; s.open *= by.y; } return s;
}
