// How much of the sun reaches a place: three rings of shadow map round the viewer, as src/world/sunShadow.ts has them for WebGL (its comments say why), and the shade of clouds. Needs `frame` and lib/lights.wgsl.
struct Ring {
  way: mat4x4f, // from metres round the eye to the map: across, down, depth (1 nearest to the sun)
  ends: vec4f, // metres ahead of the eye: where it begins, ends, begins to fade; width of a shadow's edge, as a share of the map
  more: vec4f, // share of the map a metre takes; depth of a metre; metres to step off the surface; bias in depth
}
struct Rings { all: array<Ring, 3>, soft: vec4f /* blur of an edge per metre from what casts it, points across the map, number of the frame below 64 */ }

#include "lib/clouds.wgsl"

fn sunHere(ring: i32, at: vec3f) -> f32 { return textureSampleCompareLevel(ringMap, ringBy, at.xy, ring, at.z); }
fn onDisk(i: f32, many: f32, phi: f32) -> vec2f { let a = i * 2.399963229728653 + phi; return vec2f(cos(a), sin(a)) * sqrt((i + 0.5) / many); }
/** `at`: the point in the picture, whose pattern of samples is another in every frame. */
fn ringAt(ring: i32, place: vec3f, at: vec2f) -> f32 {
  let r = rings.all[ring]; var p = (r.way * vec4f(place, 1.0)).xyz; p.z += r.more.w; if (any(p.xy < vec2f(0.0)) || any(p.xy > vec2f(1.0)) || p.z < 0.0) { return 1.0; }
  let phi = dots(at + 5.588238 * rings.soft.z) * 6.2831853; var wide = r.ends.w;
  if (ring < 2) {
    // Sharp close to what casts it: is something at least so many metres nearer to the sun in the way, over as wide a ring as its shade would be soft?
    let soft = r.more.x * rings.soft.x; let a = onDisk(1.0, 2.0, phi + 1.3); let b = vec2f(-a.y, a.x); let d = r.more.y;
    let near = 1.0 - 0.5 * (sunHere(ring, p + vec3f(a * soft, d) * 2.5) + sunHere(ring, p + vec3f(-a * soft, d) * 2.5)); let far = 1.0 - 0.5 * (sunHere(ring, p + vec3f(b * soft, d) * 9.0) + sunHere(ring, p + vec3f(-b * soft, d) * 9.0));
    wide = max(wide, soft * (2.5 * near + 9.0 * far));
  }
  var sum = 0.0; for (var i = 0; i < 5; i++) { sum += sunHere(ring, vec3f(p.xy + onDisk(f32(i), 5.0, phi) * wide, p.z)); } return sum * 0.2;
}
/** The share of direct light at a place, given as the way from the eye. */
fn sunAt(from_: vec3f, n: vec3f, at: vec2f) -> f32 {
  let way = from_ + frame.seat; let deep = dot(way, frame.gaze); var s = 1.0;
  for (var i = 2; i >= 0; i--) { let r = rings.all[i]; if (deep >= r.ends.x && deep < r.ends.y) { s = mix(ringAt(i, way + n * (0.022 + r.more.z), at), s, smoothstep(r.ends.z, r.ends.y, deep)); } }
  return s * cloudShade(way.xz + frame.eye.xz);
}
/** Sunlight that has come through leaves: `dim` is lost per metre between here and the first leaf on its way. The map is asked at places further and further towards the sun, the fewer the longer the way. */
fn sunThrough(from_: vec3f, dim: vec3f, at: vec2f) -> vec3f {
  let way = from_ + frame.seat; let deep = dot(way, frame.gaze); if (deep >= rings.all[2].ends.y) { return vec3f(1.0); } let slow = min(dim.r, min(dim.g, dim.b)); let turn = dots(at + 5.588238 * rings.soft.z + 13.0);
  let ring = select(select(2, 1, deep < rings.all[1].ends.y), 0, deep < rings.all[0].ends.y); let r = rings.all[ring]; var sum = vec3f(0.0);
  for (var k = 0; k < 6; k++) {
    let far = 0.05 - log(1.0 - 0.985 * (f32(k) + turn) / 6.0) / slow; let a = 2.39996 * f32(k) + 6.2832 * turn; let p = (r.way * vec4f(way + frame.sun * far, 1.0)).xyz;
    // What has gone from leaf to leaf comes from a little to all sides.
    sum += sunHere(ring, vec3f(p.xy + vec2f(cos(a), sin(a)) * max(0.7 / rings.soft.y, r.more.x * 0.10 * min(far, 2.0)), p.z)) * dim / slow * exp(-(dim - slow) * far);
  } return sum / 6.0 * cloudShade(way.xz + frame.eye.xz);
}
