// A tree from one of its sides, drawn twice as large and then halved: its colours, or the way its leaves face. Rows count from the foot, as in every picture of the game.
#include "lib/whole.wgsl"
#include "lib/glsl.wgsl"
struct View { turn: vec2f, /** What leaves are multiplied by. */ even: f32, frame: f32, deep: f32, /** Height of the strip of leaves in points. */ tall: f32 }
@group(0) @binding(0) var<uniform> own: View;
@group(0) @binding(1) var map: texture_2d<f32>;
@group(0) @binding(2) var by: sampler;
@group(0) @binding(3) var large: texture_2d<f32>;
@group(0) @binding(4) var rear: texture_2d<f32>;

struct Point { @builtin(position) at: vec4f, @location(0) uv: vec2f, @location(1) colour: vec3f, @location(2) normal: vec3f, @location(3) place: vec3f, @location(4) soft: f32, @location(5) under: f32 }
fn turned(p: vec3f) -> vec3f { return vec3f(p.x * own.turn.x + p.z * own.turn.y, p.y, p.z * own.turn.x - p.x * own.turn.y); }
/** `bark`: how far up, which bark, below 0 on trunks. */
@vertex fn corner(@location(0) at: vec3f, @location(1) normal: vec3f, @location(2) uv: vec2f, @location(3) colour: vec4f, @location(4) bark: vec4f) -> Point {
  var o: Point; let p = turned(at); o.place = p; o.normal = turned(normal); o.uv = uv; o.colour = colour.rgb; o.soft = colour.a; o.under = 1.0;
  if (o.soft < 0.5 && bark.z < 0.0) { o.under = under(i32(bark.y + 0.5), bark.x) * select(1.0, 0.85, bark.y > 3.5); }
  // From 10 m before it, 0.1 to 20 m deep; the foot in the first row.
  o.at = vec4f(p.x / (own.frame * 0.5), -((p.y + 0.04) / own.frame * 2.0 - 1.0), (10.0 - p.z - 0.1) / 19.9, 1.0); return o;
}
/** A broad crown takes the sky from its own trunk, the more the nearer to the leaves. */
fn under(kind: i32, up: f32) -> f32 { return select(mix(0.80, 0.30, rise(0.02, 0.30, up)), 1.0, kind < 3 || up > 8.0); }

/**
 * The leaf at this point, or nothing. Leaves seen edgewise are left out. `thinned`: also the points at a leaf's rim, those with a neighbour in their square of four that is no leaf. WebGL
 * loses them because it takes derivatives behind a test, which may give anything; `EVEN` in plants.ts was measured on such crowns, so here it is a rule and the same on every card.
 */
fn leaf(p: Point, thinned: bool) -> vec4f {
  var t = textureSample(map, by, p.uv); let fine = log2(max(fwidth(p.uv.y) * own.tall, 1.0)); let face = normalize(cross(dpdx(p.place), dpdy(p.place)));
  t.a *= 1.0 + 0.20 * max(0.0, fine); let none = select(0.0, 1.0, t.a < 0.42); let rim = thinned && abs(dpdxFine(none)) + abs(dpdyFine(none)) > 0.5;
  if (none > 0.5 || (p.soft > 0.5 && (rim || abs(face.z) < 0.15))) { discard; } return t;
}
fn deepOf(p: Point) -> f32 { return saturate(p.place.z / (2.0 * own.deep) + 0.5); }
@fragment fn colours(p: Point) -> @location(0) vec4f { let t = leaf(p, true); return vec4f(sqrt(min(vec3f(1.0), t.rgb * p.colour * p.under * mix(1.0, own.even, step(0.5, p.soft)))), 1.0); }
@fragment fn facings(p: Point) -> @location(0) vec4f { let t = leaf(p, false); return vec4f(normalize(p.normal).xy * 0.5 + 0.5, deepOf(p), 1.0); }
@fragment fn behind(p: Point) -> @location(0) vec4f { let t = leaf(p, false); return vec4f(deepOf(p)); }

@fragment fn halved(@builtin(position) at: vec4f) -> @location(0) vec4f { let i = first(at); return (textureLoad(large, i, 0) + textureLoad(large, i + vec2i(1, 0), 0) + textureLoad(large, i + vec2i(0, 1), 0) + textureLoad(large, i + vec2i(1, 1), 0)) * 0.25; }
/** Only leaves count where some are found; where there are none it is as if a leaf without thickness hung at the trunk. */
@fragment fn joined(@builtin(position) at: vec4f) -> @location(0) vec4f {
  let i = first(at); var s = vec4f(0.0); var n = 0.0; for (var k = 0; k < 4; k++) { let p = i + vec2i(k & 1, k >> 1u); let t = textureLoad(large, p, 0); if (t.a > 0.5) { s += vec4f(t.rgb, textureLoad(rear, p, 0).r); n += 1.0; } }
  if (n > 0.0) { return s / n; } return vec4f(0.5);
}
/** The views stand above one another in one layer, each as high as it is wide. */
fn first(at: vec4f) -> vec2i { let n = vec2i(textureDimensions(large)) / 2; let i = vec2i(at.xy); return vec2i(i.x, i.y % n.y) * 2; }
