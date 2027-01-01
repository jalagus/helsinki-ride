// A tree from one of its sides, drawn twice as large and then halved (spruces needle by needle, four times as large): its colours, or the way its leaves face. Rows count from the foot, as in every picture of the game.
#include "lib/whole.wgsl"
#include "lib/glsl.wgsl"
struct View { turn: vec2f, /** What leaves are multiplied by. */ even: f32, frame: f32, deep: f32, /** Height of the strip of leaves in points. */ tall: f32, /** 1 for a spruce. */ spruce: f32 }
@group(0) @binding(0) var<uniform> own: View;
@group(0) @binding(1) var map: texture_2d<f32>;
@group(0) @binding(2) var by: sampler;
@group(0) @binding(3) var large: texture_2d<f32>;
@group(0) @binding(4) var rear: texture_2d<f32>;

struct Point { @builtin(position) at: vec4f, @location(0) uv: vec2f, @location(1) colour: vec3f, @location(2) normal: vec3f, @location(3) place: vec3f, @location(4) soft: f32, @location(5) under: f32, /** which bark, and how far up the trunk; 9 on branches */ @location(6) @interpolate(flat) kind: i32, @location(7) up: f32 }
fn turned(p: vec3f) -> vec3f { return vec3f(p.x * own.turn.x + p.z * own.turn.y, p.y, p.z * own.turn.x - p.x * own.turn.y); }
/** `bark`: how far up, which bark, below 0 on trunks. */
@vertex fn corner(@location(0) at: vec3f, @location(1) normal: vec3f, @location(2) uv: vec2f, @location(3) colour: vec4f, @location(4) bark: vec4f) -> Point { return placed(at, normal, uv, colour, bark); }
fn placed(at: vec3f, normal: vec3f, uv: vec2f, colour: vec4f, bark: vec4f) -> Point {
  var o: Point; let p = turned(at); o.place = p; o.normal = turned(normal); o.uv = uv; o.colour = colour.rgb; o.soft = colour.a; o.under = 1.0; o.kind = clamp(i32(bark.y + 0.5), 0, 4); o.up = select(9.0, bark.x, bark.z < 0.0);
  if (o.soft < 0.5 && bark.z < 0.0) { o.under = mix(1.0, under(o.kind, bark.x), SKY); }
  // From 10 m before it, 0.1 to 20 m deep; the foot in the first row.
  o.at = vec4f(p.x / (own.frame * 0.5), -((p.y + 0.04) / own.frame * 2.0 - 1.0), (10.0 - p.z - 0.1) / 19.9, 1.0); return o;
}
/** A needle of one twig among all: `foot` and length, which way it grows, where it faces, its colour; behind the last three stands the way out of the crown. It faces as the cards do, round and outwards, for that is what the light of far trees was fitted to. */
@vertex fn needle(@location(0) at: vec3f, @location(2) uv: vec2f, @location(3) colour: vec4f, @location(5) foot: vec4f, @location(6) up: vec4f, @location(7) face: vec4f, @location(8) tint: vec4f) -> Point {
  let place = foot.xyz + (cross(up.xyz, face.xyz) * at.x + up.xyz * at.y + face.xyz * at.z) * foot.w; let heart = foot.xyz + up.xyz * foot.w * 0.45;
  return placed(place, normalize((place - heart) * 0.7 / foot.w + vec3f(up.w, face.w, tint.w)), uv, vec4f(colour.rgb * tint.rgb, 2.0), vec4f(0.0, 0.0, 9.0, 0.0));
}
/** How much of `under` goes into the colour of a trunk: fitted beside the middle model, in sun and under a cloud. */
const SKY = 0.90;
/**
 * Bark as it is close by: the mean colours of the `bark*` layers of textures.ts, less what their relief shades of itself (birch 7 %, the others 18 to 24 %), put together as in kinds/leaf.wgsl (and plants.ts); branches are darker than there, most of all in pines, for neither leaves nor needles shade them here. The strip of leaves gives only the pattern, `t` (STRIP is its mean), and the
 * colours of the model are left out, as they are there. Change all of them together; tools/alike.mjs measures trunks by themselves.
 */
const BARE = array<vec3f, 5>(vec3f(0.202, 0.161, 0.132), vec3f(0.280, 0.170, 0.125), vec3f(0.133, 0.109, 0.088), vec3f(0.142, 0.130, 0.111), vec3f(0.575, 0.550, 0.507));
fn barkOf(kind: i32, up: f32, t: vec3f) -> vec3f {
  var c = BARE[kind]; if (kind == 0) { c = mix(c, BARE[1], rise(0.28, 0.62, up)); } if (kind == 4) { c = mix(BARE[3] * 0.6, c, rise(0.0, 0.05, up)) * mix(vec3f(0.83), vec3f(0.66, 0.65, 0.60), rise(0.05, 0.40, up)); } if (up > 8.0) { c *= select(0.58, 0.36, kind == 0); }
  return c * mix(vec3f(1.0), vec3f(0.90, 0.96, 0.84), rise(0.10, 0.0, up)) * mix(vec3f(1.0), t / select(0.34, 0.58, kind == 4 && up < 8.0), 0.6);
}
/** A broad crown takes the sky from its own trunk, the more the nearer to the leaves. */
/** So does a spruce: close by its trunk lies in the shade of its boughs, and where they leave it bare it must not shine. */
fn under(kind: i32, up: f32) -> f32 { return select(select(mix(0.80, 0.30, rise(0.02, 0.30, up)), mix(0.80, 0.25, rise(0.02, 0.14, up)), own.spruce > 0.5), 1.0, (kind < 3 && own.spruce < 0.5) || up > 8.0); }

/**
 * The leaf at this point, or nothing. Leaves seen edgewise are left out. `thinned`: also the points at a leaf's rim, those with a neighbour in their square of four that is no leaf. WebGL
 * loses them because it takes derivatives behind a test, which may give anything; `EVEN` in plants.ts was measured on such crowns, so here it is a rule and the same on every card.
 */
fn leaf(p: Point, thinned: bool) -> vec4f {
  var t = textureSample(map, by, p.uv); let fine = log2(max(fwidth(p.uv.y) * own.tall, 1.0)); let face = normalize(cross(dpdx(p.place), dpdy(p.place)));
  t.a *= 1.0 + 0.20 * max(0.0, fine); let none = select(0.0, 1.0, t.a < 0.42); let edge = abs(dpdxFine(none)) + abs(dpdyFine(none)); let rim = thinned && edge > 0.5;
  if (none > 0.5 || (p.soft > 0.5 && (rim || (p.soft < 1.5 && abs(face.z) < 0.15)))) { discard; } return t;
}
fn deepOf(p: Point) -> f32 { return saturate(p.place.z / (2.0 * own.deep) + 0.5); }
@fragment fn colours(p: Point) -> @location(0) vec4f { let t = leaf(p, p.soft < 1.5); return vec4f(sqrt(min(vec3f(1.0), select(barkOf(p.kind, p.up, t.rgb) * p.under, t.rgb * p.colour * own.even, p.soft > 0.5))), 1.0); }
@fragment fn facings(p: Point) -> @location(0) vec4f { let t = leaf(p, false); return vec4f(normalize(p.normal).xy * 0.5 + 0.5, deepOf(p), 1.0); }
@fragment fn behind(p: Point) -> @location(0) vec4f { let t = leaf(p, false); return vec4f(deepOf(p)); }

/** The mean of a square of so many points a side, at most four. */
fn mean(i: vec2i, wide: i32) -> vec4f { var s = vec4f(0.0); for (var k = 0; k < min(wide * wide, 16); k++) { s += textureLoad(large, i + vec2i(k % wide, k / wide), 0); } return s / f32(wide * wide); }
/** Beside a trunk its colour goes on, without covering anything there: in the smaller copies, and at its rim, a thin one would otherwise mix with the dark ground of the picture, and a white birch far off turn grey. With leaves that near the dark stays, for it stands for the depth of the crown. */
fn smaller(at: vec4f, wide: i32) -> vec4f {
  let n = vec2i(textureDimensions(large)) / wide; let here = vec2i(at.xy); let i = vec2i(here.x, here.y % n.y) * wide; let own_ = mean(i, wide); if (own_.a > 0.99) { return own_; } var bark = vec4f(0.0);
  for (var k = 1; k <= 8; k++) { for (var s = 0; s < 2; s++) { let t = mean(i + vec2i(wide * k * (2 * s - 1), 0), wide); if (t.a > 0.0 && t.g > t.r) { return own_; } if (t.a > 0.99 && bark.a == 0.0) { bark = t; } } }
  return vec4f(select(own_.rgb, bark.rgb, bark.a > 0.0), own_.a);
}
@fragment fn halved(@builtin(position) at: vec4f) -> @location(0) vec4f { return smaller(at, 2); }
@fragment fn quartered(@builtin(position) at: vec4f) -> @location(0) vec4f { return smaller(at, 4); }
/** Only leaves count where some are found; where there are none it is as if a leaf without thickness hung at the trunk. */
@fragment fn joined(@builtin(position) at: vec4f) -> @location(0) vec4f {
  let i = first(at); var s = vec4f(0.0); var n = 0.0; for (var k = 0; k < 4; k++) { let p = i + vec2i(k & 1, k >> 1u); let t = textureLoad(large, p, 0); if (t.a > 0.5) { s += vec4f(t.rgb, textureLoad(rear, p, 0).r); n += 1.0; } }
  if (n > 0.0) { return s / n; } return vec4f(0.5);
}
/** The views stand above one another in one layer, each as high as it is wide. */
fn first(at: vec4f) -> vec2i { let n = vec2i(textureDimensions(large)) / 2; let i = vec2i(at.xy); return vec2i(i.x, i.y % n.y) * 2; }
