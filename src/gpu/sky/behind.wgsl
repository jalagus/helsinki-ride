// The sky as the eye sees it, behind everything: the painting, the sun's disc and the glow round it, stars and the moon.
#include "sky/lookup.wgsl"
@group(0) @binding(0) var<uniform> heaven: Heaven;
@group(0) @binding(1) var skyMap: texture_2d<f32>;
@group(0) @binding(2) var auroraMap: texture_2d<f32>;
@group(0) @binding(3) var skyBy: sampler;
struct Back { @builtin(position) at: vec4f, @location(0) way: vec3f }
/** Depth 0 is where nothing stands. */
@vertex fn vs(@builtin(vertex_index) i: u32) -> Back { let p = vec2f(f32(i32(i & 1u) * 4 - 1), f32(i32(i >> 1u) * 4 - 1)); return Back(vec4f(p, 0.0, 1.0), heaven.ahead.xyz + heaven.across.xyz * p.x + heaven.up.xyz * p.y); }

fn h2(p: vec2f) -> f32 { var q = fract(p.xyx * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
fn soft(p: vec2f) -> f32 { let i = floor(p); var f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h2(i), h2(i + vec2f(1.0, 0.0)), f.x), mix(h2(i + vec2f(0.0, 1.0)), h2(i + 1.0), f.x), f.y); }
fn clearAt(d: vec3f, lod: f32) -> f32 { return textureSampleLevel(skyMap, skyBy, skySpot(d), max(lod - heaven.coarser, 0.0)).a; }

fn seen(d: vec3f) -> vec3f {
  var c = skyAt(d, 0.0); let to = dot(d, heaven.sun); let sunny = ramp(0.99992, 0.99997, to);
  // Cloud in front hides the disc.
  if (sunny > 0.0) { c += heaven.disc * sunny * pow(clearAt(d, 0.0), 3.0); }
  // Round the sun the air itself is bright: a narrow glow from thin haze, and a wide one that fades out over some twenty degrees. Clouds in front dim it.
  let off = sqrt(max(2.0 - 2.0 * to, 0.0));
  if (off < 2.0 && heaven.disc.r > 0.0) { c += heaven.disc * (0.011 * exp(-off / 0.026) + 0.0024 * exp(-off / 0.085) + 0.0009 * exp(-off / 0.26) + 0.0004 * exp(-off / 0.60)) * clearAt(d, 2.0); }
  if (heaven.stars > 0.0 && d.y > 0.0) {
    let open = clearAt(d, 0.0); let clear = open * open * heaven.stars;
    // Stars on the faces of a cube around us, one in a few hundred squares.
    let a = abs(d); var f = d.xy / d.z + 13.0; if (a.y > a.x && a.y > a.z) { f = d.xz / a.y; } else if (a.x > a.z) { f = d.zy / d.x + 7.0; } f *= 130.0;
    let i = floor(f); let at = f - i - 0.25 - 0.5 * vec2f(h2(i + 3.1), h2(i + 8.7)); let r = h2(i);
    let star = step(0.955, r) * pow(max((r - 0.955) / 0.045, 0.0), 5.0) + 0.05 * step(0.93, r); let twinkle = exp(-dot(at, at) * 190.0);
    c += clear * star * twinkle * 0.9 * mix(vec3f(1.0, 0.80, 0.62), vec3f(0.72, 0.85, 1.0), h2(i + 5.0)) * ramp(0.0, 0.25, d.y);
    // The moon, a little larger than life, with its dark seas.
    if (dot(d, heaven.moon) > 0.86) {
      let u = normalize(cross(heaven.moon, vec3f(0.0, 1.0, 0.0))); let v = cross(u, heaven.moon); let q = vec2f(dot(d, u), dot(d, v)) / 0.0125; let l = length(q); let sea = 0.6 * soft(q * 2.1 + 4.0) + 0.4 * soft(q * 5.0 + 9.0);
      c = mix(c, vec3f(0.62, 0.60, 0.54) * (1.0 - 0.50 * ramp(0.45, 0.68, sea)) * (1.0 - 0.18 * l * l), ramp(1.0, 0.94, l) * clear);
      c += (vec3f(0.020, 0.024, 0.032) * exp(-l * 0.55) + vec3f(0.0045, 0.0055, 0.0080) * exp(-l * 0.10)) * clear;
    }
  }
  return mix(c, heaven.below, ramp(0.0, -0.02, d.y));
}
@fragment fn fs(b: Back) -> @location(0) vec4f { return vec4f(seen(normalize(b.way)), 0.0); }
