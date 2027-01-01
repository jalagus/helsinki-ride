diagnostic(off, derivative_uniformity); // only the layer decides which way is taken here, and that is the same for a whole mesh
// Water above the sea: ponds and garden pools, the brook, and the pool with blue tiles. After src/world/ponds.ts, brook.ts and `Pool` in north/didrichsen.ts; what the first two mirror is the STILL_WATER of src/world/skyView.ts.
#include "lib/kind.wgsl"
#include "picture/shot.wgsl"
#include "lib/grain.wgsl"
#include "water/still.wgsl"
@group(2) @binding(0) var<uniform> shot: Shot;
@group(2) @binding(1) var<uniform> water: Water;
@group(2) @binding(2) var mirror: texture_2d<f32>;
@group(2) @binding(3) var mirrorDepth: texture_depth_2d;
@group(2) @binding(4) var mirrorBy: sampler;
/** Layers of the kind 'water' (LAYER in src/draw/kinds.ts); 0 and 1 are ponds and pools without a stream. */
const BROOK = 2u; const TILED = 3u;

/** Here and there the wind makes a pond shiver. */
fn shiver(p: vec2f) -> f32 { let t = frame.time; return ramp(0.35, 0.7, cloud(vec3f(p * 0.06, t * 0.05))) * (cloud(vec3f(p.x * 1.7 + t * 0.5, p.y * 2.3, t * 0.35)) * 0.6 + cloud(vec3f(p.x * 4.3 + t * 0.9, p.y * 5.7, t * 0.6)) * 0.3); }
/** Ripples of the brook run downstream. */
fn running(p: vec2f) -> f32 { let t = frame.time; return cloud(vec3f(p.x * 5.0, p.y * 2.6 - t * 1.9, t * 0.7)) * 0.6 + cloud(vec3f(p.x * 13.0 + 3.0, p.y * 7.0 - t * 3.4, t * 1.3)) * 0.3 + cloud(vec3f(p.x * 31.0, p.y * 17.0 - t * 5.0, t * 2.0)) * 0.1; }
fn lapping(p: vec2f) -> f32 { let t = frame.time; return cloud(vec3f(p * 1.7, t * 0.35)) * 0.65 + cloud(vec3f(p * 4.1 + 7.0, t * 0.6)) * 0.3 + cloud(vec3f(p * 9.0, t)) * 0.08; }
/** The net of light on the floor of a pool. */
fn net(p: vec2f) -> f32 { let t = frame.time; let a = cloud(vec3f(p * 2.1, t * 0.45)); let b = cloud(vec3f(p.yx * 2.7 + 5.0, t * 0.55 + 3.0)); return pow(1.0 - abs(a - b), 14.0); }

/** Where on its sheet a point lies: there WebGL lays the pattern of the wind, and numbers are smaller, so finer, than in the world.
 * `own.x` is the height of the water, by which it knows whether the view from below is its own. */
fn laid(c: Corner, t: Thing, q: Point) -> Point { var p = q; p.more = vec4f(c.at, 0.0); p.own.x = turnedBy(t, c.at).y + origin(t).y; return p; }

fn surface(p: Point) -> Surface {
  var s = plainSurface(p); let l = looks[p.look]; let away = length(p.way); let eye = p.way / away; let run = p.uv; let edge = 1.0 - abs(dot(eye, p.normal));
  if (l.layer == TILED) {
    // Bottom and sides are worked out for each point from the way the eye looks, so nothing is dug into the ground. `own`: the way of its x axis, width, depth; length.
    let axis = l.own[0].xy; let size = vec3f(l.own[0].zw, l.own[1].x); let h = lapping(run); let bend = (vec2f(lapping(run + vec2f(0.05, 0.0)), lapping(run + vec2f(0.0, 0.05))) - h) / 0.05;
    let d = refract(vec3f(dot(eye.xz, axis), eye.y, dot(eye.xz, vec2f(-axis.y, axis.x))), normalize(vec3f(-bend.x * 0.10, 1.0, -bend.y * 0.10)), 0.75); let inv = 1.0 / (abs(d) + 1e-4);
    let tx = select(run.x, size.x - run.x, d.x > 0.0) * inv.x; let tz = select(run.y, size.z - run.y, d.z > 0.0) * inv.z; let ty = size.y * inv.y; let t = min(ty, min(tx, tz)); let q = vec3f(run.x, 0.0, run.y) + d * t;
    let tile = select(select(q.xy, q.zy, t == tx), q.xz, t == ty) / 0.15; let wide = fwidth(tile) + 0.05; let f = abs(fract(tile) - 0.5); let line = vec2f(ramp(0.5 - wide.x, 0.5, f.x), ramp(0.5 - wide.y, 0.5, f.y)); let grout = max(line.x, line.y) * ramp(0.7, 0.2, max(wide.x, wide.y));
    let c = mix(vec3f(0.16, 0.62, 0.86), vec3f(0.50, 0.80, 0.90), grout * 0.55) * select(0.80, 1.0, t == ty) * (0.82 + 0.55 * net(q.xz) * exp(q.y * 0.3)); s.colour = mix(vec3f(0.05, 0.45, 0.76), c, exp(-t * 0.13));
    let e = 0.04; let g = (vec2f(lapping(run + vec2f(e, 0.0)), lapping(run + vec2f(0.0, e))) - h) / e * 0.028 * ramp(45.0, 5.0, away); s.normal = normalize(vec3f(-g.x * axis.x + g.y * axis.y, 1.0, -g.x * axis.y - g.y * axis.x));
  } else if (l.layer == BROOK) {
    let e = 0.02; let h = running(run); let g = (vec2f(running(run + vec2f(e, 0.0)), running(run + vec2f(0.0, e))) - h) / e * 0.045 * ramp(40.0, 4.0, away);
    let px = dpdx(p.way); let py = dpdy(p.way); let ux = dpdx(run); let uy = dpdy(run); let det = ux.x * uy.y - uy.x * ux.y; if (abs(det) > 1e-9) { s.normal = normalize(s.normal - normalize(px * uy.y - py * ux.y) * sign(det) * g.x - normalize(py * ux.x - px * uy.x) * sign(det) * g.y); }
    // It thins out over the sand along an uneven line.
    s.alpha = (mix(0.50, 0.80, ramp(0.55, 0.1, abs(run.x))) + 0.4 * pow(1.0 - abs(dot(eye, s.normal)), 4.0)) * ramp(0.94, 0.62, abs(run.x) + 0.30 * (cloud(vec3f(run * 2.7, 1.0)) - 0.5));
  } else {
    let e = 0.06; let at = p.more.xz; let g = (vec2f(shiver(at + vec2f(e, 0.0)), shiver(at + vec2f(0.0, e))) - shiver(at)) / e * 0.05 * ramp(90.0, 6.0, away); s.normal = normalize(s.normal - vec3f(g.x, 0.0, g.y));
    s.alpha += (1.0 - s.alpha) * pow(1.0 - abs(dot(eye, s.normal)), 4.0);
  }
  return s;
}

/** What is in bright sun has a warm tint that film bleaches out, but that shows as pink where only a small part is thrown back. */
fn bleached(c: vec3f) -> vec3f { let k = min(c, vec3f(4.0)); let l = luma(k); return mix(k, vec3f(l), 0.9 * ramp(0.15, 0.8, l)); }


@fragment fn clear_(p: Point) -> @location(0) vec4f {
  let s = done(p); if (looks[p.look].layer >= BROOK) { return vec4f(lit(s, p.way, p.at.xy).rgb, s.alpha); }
  let far = length(p.way); let v = -p.way / far; let n = s.normal; let l = frame.sun; let nl = saturate(dot(n, l)); let nv = saturate(dot(n, v)); let sun = frame.light * sunAt(p.way, n, p.at.xy) * nl; var r = reflect(-v, n); r.y = abs(r.y);
  let known = water.still.y > 0.0 && abs(water.still.x - p.own.x) < 0.05; let lone = select(1.0, 1.0 - water.still.y, known);
  // The sky as light is `ambient` times as strong as the one seen in the picture, as in WebGL. Without that ponds on Low, which have nothing else to mirror, were far too dark.
  // Without a view of its own (Low, Medium, or water at another level) a pond would show bare sky down to its rim: what stands on the banks is dark. `lone` is how much that view is missing.
  let bank = mix(1.0, mix(0.10, 1.0, ramp(0.10, 0.50, r.y)), lone); var image = skyGloss(v, n, s.coatRough); var soft = skyLight(n) * s.colour;
  // How much of the sky the place sees, and what hides it: as in `lit()`. Soft light and mirror image each in their own way.
  if (open.on > 0.0) {
    let here = aroundAt(p.place + n * 2.6 * (1.0 - abs(n.y))); let sky = here.sky; let f = here.flow; let free = saturate((sky.x * 0.5 + dot(sky.yzw, n) + 0.04) / (0.5 + 0.5 * n.y + 0.04));
    var m = saturate((sky.x * 0.5 + dot(sky.yzw, r) + 0.06) / (0.5 + 0.5 * max(r.y, 0.0) + 0.06)); m *= m * mix(ramp(-0.10, 0.50, r.y), 1.0, ramp(0.55, 0.92, sky.x));
    soft = mix(soft * (vec3f(0.235, 0.215, 0.185) + 0.79 * free), max(soft - s.colour * open.ground * (0.5 - 0.5 * n.y), vec3f(0.0)) * free + s.colour * max(lessGreen(f.mean + 2.0 * along(f, n)), f.mean * 0.25), f.real);
    // The mean of all around counts sunlit walls and ground; at the water's edge it is mostly the shady side of trees.
    image = image * (mix(0.10, 0.0, f.real) + mix(0.90, 1.0, f.real) * m) + lessGreen(max(f.mean + 3.0 * along(f, r), f.mean * 0.25)) * f.real * (1.0 - m) * mix(1.0, 0.3, lone);
  }
  image = bleached(image) * bank;
  // Water has one surface: only the clear coat mirrors. First the sky, bright where the picture shows that part of it open; before it what stands round the water, from the view below its surface; and before that what is near on the screen.
  // On the screen that is the finished picture of the frame before, as in WebGL: raw light lacks its small shadows, and a house in the pond was too bright.
  var near = Found(vec3f(0.0), 0.0, false, 0.0); if (water.how.y > 0.0) { near = seek(p.way + n * 0.06, r, p.at.xy, 24); } if (near.sky) { image = mix(image, bleached(near.light) * bank, near.sure); }
  if (known) { let m = stillAt(p.way, far, r, 0.012); image = image * (1.0 - m.a) + bleached(m.rgb); }
  if (!near.sky) { image = mix(image, bleached(near.light), near.sure); }
  let below = s.colour * sun * PER_PI * (1.0 - schlick(vec3f(0.04), 1.0, saturate(dot(v, normalize(l + v))))) + soft + sun * mirrorOf(l, v, n, vec3f(0.04), 1.0, s.rough);
  let e = glossAt(s.coatRough, nv); return vec4f(below * (1.0 - s.coat * schlick(vec3f(0.04), 1.0, nv)) + s.coat * (sun * mirrorOf(l, v, n, vec3f(0.04), 1.0, s.coatRough) + image * (0.04 * e.x + e.y)), s.alpha);
}
