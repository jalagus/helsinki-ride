// The light that lamps of cars and trams throw on the road, and the soft light round the lamps themselves: added to the lit picture. As in src/world/beams.ts, but for the colour of the ground, which WebGL leaves out. Above Low the nearest are lamps (lib/lamps.wgsl), and only those further off a patch.
#include "lib/world.wgsl"
/** In alpha: a trace of cover, by which haze.wgsl knows that light was added here and dims it by small shadows together with the ground behind, as WebGL does. */
const ADDED = 0.0005;
@group(0) @binding(0) var<uniform> frame: Frame;
/** Colours of what was drawn: light shows only what is there. */
@group(1) @binding(0) var colour: texture_2d<f32>;
struct Beam { @builtin(position) at: vec4f, @location(0) p: vec3f }
@vertex fn cone(@location(0) at: vec3f, @location(1) uv: vec2f, @location(2) power: f32) -> Beam { return Beam(frame.view * vec4f(at - frame.eye, 1.0), vec3f(uv, power)); }
/** Two lobes that widen with distance, brightest a few metres ahead, with the soft edge of a dipped beam. */
@fragment fn thrown(v: Beam) -> @location(0) vec4f {
  let p = v.p; let d = 1.6 + p.y * 25.4 - 2.1; let x = p.x * (1.3 + 3.4 * p.y); let w = 0.55 + 0.13 * d; let l = (x - 0.62) / w; let r = (x + 0.62) / w;
  let lobes = exp(-l * l) + exp(-r * r); let far = d / 7.5; let along = smoothstep(0.0, 1.6, d) / (1.0 + far * far) * (1.0 - smoothstep(0.55, 1.0, p.y)); let side = 1.0 - smoothstep(0.6, 1.0, abs(p.x));
  return vec4f(textureLoad(colour, vec2i(v.at.xy), 0).rgb * vec3f(1.0, 0.93, 0.80) * 0.57 * lobes * along * side * p.z, ADDED);
}
struct Halo { @builtin(position) at: vec4f, @location(0) p: vec2f, @location(1) tint: vec3f }
/** Drawn a little nearer than the lamp, so that the car's own nose does not cut it. */
@vertex fn halo(@builtin(vertex_index) i: u32, @location(0) spot: vec4f, @location(1) tint: vec3f) -> Halo {
  let corners = array<vec2f, 6>(vec2f(-1.0, -1.0), vec2f(1.0, -1.0), vec2f(1.0, 1.0), vec2f(-1.0, -1.0), vec2f(1.0, 1.0), vec2f(-1.0, 1.0)); let p = corners[i]; var way = spot.xyz - frame.eye;
  way -= normalize(way) * min(0.6, 0.3 * dot(way, frame.ahead)); way += (normalize(frame.across) * p.x + normalize(frame.up) * p.y) * spot.w; return Halo(frame.view * vec4f(way, 1.0), p, tint);
}
@fragment fn glow(v: Halo) -> @location(0) vec4f { let r = length(v.p); let f = max(1.0 - r, 0.0); return vec4f(v.tint * f * f * (0.07 + 0.55 * exp(-60.0 * r * r) + 0.9 * exp(-420.0 * r * r)), ADDED); }
