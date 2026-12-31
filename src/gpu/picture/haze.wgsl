// Haze and mist between the eye and all that stands, after COMPOSE in src/world/post.ts. Alpha of what it makes: metres to each point, for the blending of frames and for mirrors.
#include "picture/shot.wgsl"
#include "sky/lookup.wgsl"
#include "lib/whole.wgsl"
@group(0) @binding(0) var<uniform> shot: Shot;
@group(0) @binding(1) var lit: texture_2d<f32>;
@group(0) @binding(2) var depth: texture_depth_2d;
@group(0) @binding(3) var noise: texture_2d<f32>;
@group(0) @binding(4) var round_: sampler;
@group(0) @binding(5) var<uniform> heaven: Heaven;
@group(0) @binding(6) var skyMap: texture_2d<f32>;
@group(0) @binding(7) var auroraMap: texture_2d<f32>;
@group(0) @binding(8) var skyBy: sampler;
@group(0) @binding(9) var airMap: texture_3d<f32>;
@group(0) @binding(10) var airBy: sampler;
@group(0) @binding(11) var hollow: texture_2d<f32>;
@group(0) @binding(12) var bounced: texture_2d<f32>;
@group(0) @binding(13) var dry: texture_2d<f32>;
@group(0) @binding(14) var bed: texture_depth_2d;
@group(0) @binding(15) var top: texture_depth_2d;
#include "air/seen.wgsl"
#include "picture/closed.wgsl"

/** How much there is between two heights of something that thins out upwards, `tall` metres to the next e-th part: a mean along the way. */
fn between(a: f32, b: f32, tall: f32, same: f32) -> f32 { if (abs(b - a) < same) { return exp(-a / tall); } return (exp(-a / tall) - exp(-b / tall)) * tall / (b - a); }

@fragment fn main(@builtin(position) at: vec4f) -> @location(0) vec4f {
  let spot = vec2i(at.xy); let raw = textureLoad(depth, spot, 0); let near_ = max(raw, textureLoad(top, spot, 0)); let toward = rayTo(at.xy * shot.size.zw); let len = length(toward); let ray = toward / len; let sky = raw <= 0.0; let dist = select(metres(near_) * len, NOTHING, sky); // to the surface of ponds, not to their bed
  let own = textureLoad(lit, spot, 0); var c = max(own.rgb, vec3f(0.0));
  // Glass and ponds were laid over finished light. As in WebGL, small shadows are to dim both at once, by the share of the two: so what they did to the ground behind is taken back first. Both were worked out for the surface of ponds (water/top.ts).
  // Over the sea, which small shadows do not touch, only what was laid over it is dimmed.
  if (own.a > 0.0 && !sky) {
    let half = clamp(at.xy, vec2f(1.0), shot.size.xy - 1.0) * shot.size.zw; let near = textureSampleLevel(hollow, skyBy, half, 0.0); let a = min(own.a, 1.0);
    if (textureLoad(bed, spot, 0) == raw) { let was = textureLoad(dry, spot, 0); let b = max(was.rgb, vec3f(0.0)); let thrown = textureSampleLevel(bounced, skyBy, half, 0.0).rgb; c = closed(max(c + (1.0 - a) * (b - closed(b, was.a, near, thrown)), vec3f(0.0)), mix(was.a, 1.0, a), near, thrown); }
    else { c = mix(c, closed(c, 1.0, near, vec3f(0.0)), a); }
  }
  // Haze thins out with height and takes its colour from the sky behind it.
  if (!sky) {
    let top = shot.eye.y + ray.y * dist; let k = between(shot.eye.y, top, 160.0, 0.5); let haze = 1.0 - exp(-pow(shot.haze * dist * k, 1.15));
    var far = notGreen(skyAt(normalize(vec3f(ray.x, max(ray.y, 0.0) + 0.045, ray.z)), 6.0));
    // Towards a low sun the haze is lit from behind.
    let to = max(dot(ray, shot.sun), 0.0); far += shot.light * (0.030 * pow(to, 10.0) + 0.045 * pow(to, 60.0)) * ramp(0.0, 0.08, shot.sun.y) * ramp(0.75, 0.30, shot.sun.y); far = notGreen(far);
    // Far off no colour is strong: light from all round mixes with it on its way. The stronger it is, the more it loses.
    let most = max(c.r, max(c.g, c.b)); let strong = (most - min(c.r, min(c.g, c.b))) / max(most, 1e-4);
    c = mix(c, vec3f(luma(c)), (1.0 - exp(-dist * k / 1300.0)) * mix(0.18, 0.88, ramp(0.25, 0.70, strong))); c = mix(c, far, haze);
    // Mist beyond the reach of the block of air, or all of it where there is none: it lies low, in patches that drift.
    let from_ = select(0.0, min(REACH * len, dist), airThere());
    if (shot.mist > 0.0 && dist > from_) {
      let end = shot.eye + ray * mix(from_, dist, 0.75); let patches = 0.35 + 1.3 * ramp(0.30, 0.70, textureSampleLevel(noise, round_, end.xz * 0.0021 + shot.time * 0.0006, 0.0).r);
      c = mix(c, far * 0.92, 0.86 * (1.0 - exp(-shot.mist * patches * 0.0075 * between(max(shot.eye.y + ray.y * from_, 0.0), max(top, 0.0), 4.5, 0.05) * (dist - from_))));
    }
  }
  if (airThere()) { let air = airTo(at.xy * shot.size.zw, select(dist / len, REACH, sky)); c = c * air.a + air.rgb; }
  // A bank of fog all round. Light from the whole sky is mixed in it until it is nearly grey, so its colour does not depend on what lies behind.
  if (shot.bank > 0.0) {
    let all = (skyAt(vec3f(0.64, 0.42, 0.64), 7.0) + skyAt(vec3f(-0.64, 0.42, 0.64), 7.0) + skyAt(vec3f(0.64, 0.42, -0.64), 7.0) + skyAt(vec3f(-0.64, 0.42, -0.64), 7.0)) * 0.25 + shot.light * 0.035 * ramp(0.0, 0.3, shot.sun.y);
    let fog = mix(vec3f(luma(all)) * vec3f(0.99, 1.0, 1.02), all, 0.18) * 1.15 * mix(0.88, 1.08, ramp(-0.4, 0.6, ray.y)); let deep = shot.bank * min(dist, 1e4); c = mix(fog, c, exp(-min(deep * deep, 60.0)));
  }
  return vec4f(min(c, vec3f(80.0)), min(dist, 30000.0));
}
