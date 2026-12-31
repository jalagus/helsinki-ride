// The sky's colour in any direction, for everything that needs it: haze, water, mirrors. Whoever includes this declares, in groups of its own,
//   var<uniform> heaven: Heaven;  var skyMap: texture_2d<f32>;  var auroraMap: texture_2d<f32>;  var skyBy: sampler;
// and binds `numbers`, `panorama`, `aurora` and `by` of sky/sky.ts. They last as long as the sky does, so their groups never have to be made again.
#include "sky/common.wgsl"
struct Heaven {
  sun: vec3f, aurora: f32, // towards the sun or, at night, the moon; strength of the northern lights
  moon: vec3f, stars: f32,
  disc: vec3f, ambient: f32, // the sun's disc; what to multiply the sky's light on surfaces by
  below: vec3f, coarser: f32, // how many halvings the painting is smaller than its full size: `lod` always counts from that
  across: vec4f, up: vec4f, ahead: vec4f, // the way the eye looks: `ahead`, and as far as the picture's edge to the right and up
}

/** Where a direction lies in the painting: finer towards the horizon, which is its first row. */
fn skySpot(d: vec3f) -> vec2f { return vec2f(atan2(d.z, d.x) * 0.15915494 + 0.5, sqrt(saturate(d.y))); }
fn skyAt(d: vec3f, lod: f32) -> vec3f {
  let uv = skySpot(d); let fine = max(lod - heaven.coarser, 0.0); let s = textureSampleLevel(skyMap, skyBy, vec2f(uv.x, clamp(uv.y, 0.002, 0.998)), fine); var c = s.rgb;
  // Straight up all columns of the painting meet in one point: go over to the mean of what lies round it.
  if (d.y > 0.9975) { var m = vec3f(0.0); for (var i = 0; i < 8; i++) { m += textureSampleLevel(skyMap, skyBy, vec2f((f32(i) + 0.5) / 8.0, 0.9988), fine).rgb; } c = mix(c, m / 8.0, ramp(0.9975, 0.9994, d.y)); }
  // Northern lights shine behind the clouds (curtains.wgsl; only in the northern half).
  if (heaven.aurora > 0.0 && d.z < 0.0) { c += textureSampleLevel(auroraMap, skyBy, vec2f(uv.x * 2.0, uv.y), max(lod - 2.0, 0.0)).rgb * heaven.aurora * s.a * sqrt(s.a); }
  return c;
}
/** For haze and mist: between a yellow and a blue sky the mean is green, which air never is, and mist before a low sun is peach, not yellow. */
fn notGreen(c: vec3f) -> vec3f { return vec3f(c.r, min(c.g, 0.515 * (c.r + c.b)), c.b); }
