// Builds the picture at the screen's full size from smaller ones, each taken from a slightly different place inside its points, blended with the frames before, found again through the movement of the camera and of what moves. Alpha: how much has been gathered for each point.
// After STEADY in src/world/post.ts, line by line: `uv` counts from the foot here as well, and only what reads a picture turns it over. All places are metres from the eye as it is now, which numbers of 32 bits hold exactly wherever in the world that is.
#include "picture/shot.wgsl"
#include "lib/whole.wgsl"
const ROLLERS = 12;
struct Roller { at: vec4f, box: vec4f, was: vec4f, up: vec4f }
struct Steps { was: mat4x4f, inBike: mat4x4f, wasInBike: mat4x4f, bikeStep: mat4x4f, eyeWas: vec3f, busy: f32, keep: f32, rollers: f32, spare: vec2f, roll: array<Roller, ROLLERS> }
@group(0) @binding(0) var<uniform> shot: Shot;
@group(0) @binding(1) var<uniform> steps: Steps;
@group(0) @binding(2) var fresh: texture_2d<f32>;
@group(0) @binding(3) var past: texture_2d<f32>; // the blended picture of the frame before
@group(0) @binding(4) var freshWas: texture_2d<f32>;
@group(0) @binding(5) var motion: texture_2d<f32>;
@group(0) @binding(6) var by: sampler;

/** Whether a wheel stands between two places, given as the bike sees them. */
fn hidden(a: vec3f, b: vec3f) -> bool {
  var d = b - a; if (abs(d.x) < 1e-5) { d.x = 1e-5; } let s = (vec2f(-0.03, 0.03) - a.x) / d.x; let t0 = max(min(s.x, s.y), 0.0); let t1 = min(max(s.x, s.y), 1.0); if (t0 >= t1) { return false; }
  for (var i = 0; i < 2; i++) { let o = a.yz - vec2f(0.34, select(0.5, -0.5, i == 0)); let t = clamp(-dot(o, d.yz) / max(dot(d.yz, d.yz), 1e-6), t0, t1); if (length(o + d.yz * t) < 0.35) { return true; } } return false;
}
// As bright as it will look, so that small bright spots weigh the same by night as by day.
fn squeeze(l: vec3f) -> vec3f { let c = l * shot.exposure * 1.5; return c / (1.0 + max(c.r, max(c.g, c.b))); }
fn release(c: vec3f) -> vec3f { return c / max(1.0 - max(c.r, max(c.g, c.b)), 1e-3) / (shot.exposure * 1.5); }
fn toY(c: vec3f) -> vec3f { return vec3f(dot(c, vec3f(0.25, 0.5, 0.25)), dot(c, vec3f(0.5, 0.0, -0.5)), dot(c, vec3f(-0.25, 0.5, -0.25))); }
fn fromY(c: vec3f) -> vec3f { let t = c.x - c.z; return vec3f(t + c.y, c.x + c.z, t - c.y); }
fn pastAt(uv: vec2f) -> vec4f { return textureSampleLevel(past, by, vec2f(uv.x, 1.0 - uv.y), 0.0); }
/** Sharp sampling with five reads, so that repeated blending does not soften the picture. */
fn before(uv: vec2f) -> vec3f {
  let p = shot.out.zw; let at = uv * shot.out.xy; let m = floor(at - 0.5) + 0.5; let f = at - m; let w0 = f * (-0.5 + f * (1.0 - 0.5 * f)); let w1 = 1.0 + f * f * (-2.5 + 1.5 * f); let w2 = f * (0.5 + f * (2.0 - 1.5 * f)); let w3 = f * f * (-0.5 + 0.5 * f); let w12 = w1 + w2;
  let t0 = (m - 1.0) * p; let t3 = (m + 2.0) * p; let t12 = (m + w2 / w12) * p;
  let c = vec4f(pastAt(vec2f(t12.x, t0.y)).rgb, 1.0) * w12.x * w0.y + vec4f(pastAt(vec2f(t0.x, t12.y)).rgb, 1.0) * w0.x * w12.y + vec4f(pastAt(t12).rgb, 1.0) * w12.x * w12.y + vec4f(pastAt(vec2f(t3.x, t12.y)).rgb, 1.0) * w3.x * w12.y + vec4f(pastAt(vec2f(t12.x, t3.y)).rgb, 1.0) * w12.x * w3.y;
  return max(c.rgb / c.a, vec3f(0.0));
}
fn now(uv: vec2f) -> vec3f { return toY(squeeze(textureSampleLevel(fresh, by, vec2f(uv.x, 1.0 - uv.y), 0.0).rgb)); }
/** Point `i` of a picture as large as the world is drawn; what lies outside is the edge. */
fn spot(i: vec2i) -> vec2i { let last = vec2i(shot.size.xy) - 1; let c = clamp(i, vec2i(0), last); return vec2i(c.x, last.y - c.y); }
fn ring(i: i32) -> vec2i { return vec2i(i % 3 - 1, i / 3 - 1); }

@fragment fn main(@builtin(position) place: vec4f) -> @location(0) vec4f {
  let vUv = vec2f(place.x, shot.out.y - place.y) * shot.out.zw; let texel = shot.size.zw; let jitter = vec2f(-shot.shake.x, shot.shake.y);
  // Where this point lies among the points that were really drawn this time.
  let at = vUv * shot.size.xy; let zoom = texel * shot.out.xy; let mid = vec2i(floor(at - jitter)); let off = vec2f(mid) + 0.5 + jitter - at;
  var near9: array<vec3f, 9>; var mean = vec3f(0.0); var sq = vec3f(0.0); var near = 1e9; var nearest = mid;
  for (var i = 0; i < 9; i++) { let s = textureLoad(fresh, spot(mid + ring(i)), 0); let q = toY(squeeze(s.rgb)); near9[i] = q; mean += q; sq += q * q; if (s.a < near) { near = s.a; nearest = mid + ring(i); } }
  mean /= 9.0; let dev = sqrt(max(sq / 9.0 - mean * mean, vec3f(0.0)));
  var w = normalize(shot.ahead.xyz + shot.across.xyz * (vUv.x * 2.0 - 1.0) + shot.up.xyz * (vUv.y * 2.0 - 1.0)) * near; let l = (steps.inBike * vec4f(w, 1.0)).xyz; var body = 0.0;
  // Low down only the wheels move along: the road beside them, which may rise a little, stays behind.
  let low = l.y < 0.16; if (abs(l.x) < select(0.42, 0.035 + max(l.y - 0.07, 0.0) * 1.2, low) && l.y > 0.03 && l.y < 1.85 && abs(l.z) < select(0.95, 0.72, low)) { w = (steps.bikeStep * vec4f(w, 1.0)).xyz; body = 1.0; }
  // Cars and trams: where this point of them was a moment ago.
  var rolls = false;
  if (body == 0.0 && near < 140.0) { for (var i = 0; i < min(i32(steps.rollers), ROLLERS); i++) {
    let r = steps.roll[i]; let d = w.xz - r.at.xy; let m = vec2f(dot(d, vec2f(r.at.w, -r.at.z)), dot(d, r.at.zw)); if (abs(m.x) > r.box.x || abs(m.y) > r.box.y || w.y < r.box.z || w.y > r.box.z + r.box.w) { continue; }
    w = vec3f(r.was.x + r.was.w * m.x + r.was.z * m.y, w.y + r.up.x, r.was.y - r.was.z * m.x + r.was.w * m.y); rolls = true; break;
  } }
  // The road that a wheel has just left was not to be seen before: what the last picture shows there is the tyre.
  var bared = body == 0.0 && !rolls && l.y < 0.4 && dot(l.xz, l.xz) < 16.0 && hidden((steps.wasInBike * vec4f(steps.eyeWas, 1.0)).xyz, (steps.wasInBike * vec4f(w, 1.0)).xyz) && !hidden((steps.inBike * vec4f(0.0, 0.0, 0.0, 1.0)).xyz, l);
  var q = steps.was * vec4f(w, 1.0); var uv = q.xy / q.w * 0.5 + 0.5;
  // Whatever else moves by itself says how far; what a box above has followed is done.
  if (body == 0.0 && !rolls) { let m = textureLoad(motion, spot(nearest), 0).xy; if (any(m != vec2f(0.0))) { uv -= m * 0.5; rolls = true; } }
  var had = select(0.0, pastAt(uv).a, steps.keep > 0.0);
  if (bared) {
    // Road like it lies beside the tyre and was in view: that is a better start than one grainy frame, which left a pale strip behind the wheel.
    let aside = 0.085 * vec3f(steps.inBike[0][0], steps.inBike[1][0], steps.inBike[2][0]); let eye = (steps.wasInBike * vec4f(steps.eyeWas, 1.0)).xyz;
    for (var e = 0; e < 2 && bared; e++) { let b = w + select(-aside, aside, e == 0); if (hidden(eye, (steps.wasInBike * vec4f(b, 1.0)).xyz)) { continue; } w = b; q = steps.was * vec4f(w, 1.0); uv = q.xy / q.w * 0.5 + 0.5; had = select(0.0, min(pastAt(uv).a, 4.0), steps.keep > 0.0); bared = false; }
  }
  if (q.w <= 0.0 || any(uv < vec2f(0.0)) || any(uv > vec2f(1.0)) || bared) { had = 0.0; }
  if (had > 0.0 && body == 0.0) {
    // Someone or something moving stood in front of this a moment ago: all that was drawn here then was nearer. (Among leaves some of it was not.)
    let o = vec2i(uv * shot.size.xy); var was = 0.0; for (var i = 0; i < 9; i++) { was = max(was, textureLoad(freshWas, spot(o + ring(i)), 0).a); } if (was > 0.01 && was < distance(w, steps.eyeWas) * 0.97 - 0.12) { had = 0.0; }
  }
  // At rest the rider keeps still like everything else, and may be built up as finely.
  let limb = body * steps.busy;
  // With nothing to build on, spread this frame's points smoothly; otherwise each point counts only right around itself.
  let narrow = mix(1.9, 1.5 * zoom.x * zoom.x + 0.6, saturate(had / 1.5)); var all = 0.0; var wide = 0.0; var c = vec3f(0.0); var smooth_ = c;
  for (var i = 0; i < 9; i++) { let d = off + vec2f(ring(i)); let r2 = dot(d, d); let k = exp(-r2 * narrow); let g = exp(-r2 * 1.7); c += near9[i] * k; all += k; smooth_ += near9[i] * g; wide += g; }
  c /= all; smooth_ /= wide;
  // One frame alone has stairs along its edges: average along the edge instead of across it.
  let slope = vec2f(near9[2].x + 2.0 * near9[5].x + near9[8].x - near9[0].x - 2.0 * near9[3].x - near9[6].x, near9[6].x + 2.0 * near9[7].x + near9[8].x - near9[0].x - 2.0 * near9[1].x - near9[2].x); let steep = length(slope);
  if (steep > mix(0.12, 0.05, limb)) {
    var along = vec2f(-slope.y, slope.x) / steep; along = clamp(along / max(min(abs(along.x), abs(along.y)), 0.14), vec2f(-5.0), vec2f(5.0)) * texel; let here = (at - jitter) * texel;
    let close = 0.5 * (now(here - along * 0.17) + now(here + along * 0.17)); var far = 0.5 * close + 0.25 * (now(here - along * 0.5) + now(here + along * 0.5));
    // Swinging legs are always seen in one frame alone, and their long steep edges have long steps.
    if (limb > 0.0) { far = 0.6 * far + 0.2 * (now(here - along) + now(here + along)); }
    let r = abs(far - mean) / max(dev * 1.6, vec3f(1e-4)); smooth_ = mix(smooth_, select(far, close, max(r.x, max(r.y, r.z)) > 1.0), smoothstep(mix(0.12, 0.05, limb), mix(0.3, 0.14, limb), steep));
  }
  let o = off * zoom; let got = max(exp(-dot(o, o) * 1.6), 0.03); var sum = got;
  if (had > 0.0) {
    // What was there before must be believable now. A picture that stands still may keep finer things than one frame can show.
    let still = 1.0 - smoothstep(0.0, 6.0, length((uv - vUv) * shot.out.xy)); var h = toY(squeeze(before(uv))); let d = h - mean; let r = abs(d) / max(dev * mix(1.35, 2.1, still), vec3f(1e-4)); let beyond = max(r.x, max(r.y, r.z));
    // Something moved here: start again from a smooth picture of this frame. Limbs swing by themselves, so there the past is no guide at all; leaves need it, being made of grain.
    if (beyond > 1.0) { let gone = saturate((beyond - 1.0) * mix(0.6, 1.6, limb)); h = mix(mean + d / beyond, smooth_, mix(0.5, 1.0, limb) * gone); had *= mix(1.0, 0.55, gone); c = mix(c, smooth_, gone); }
    // On the rider an edge may look believable and yet be where the leg was a moment ago.
    if (limb > 0.0) { let other = smoothstep(0.03, 0.12, abs(h.x - smooth_.x)); h = mix(h, smooth_, other); c = mix(c, smooth_, other); }
    sum = had + got; c = mix(h, c, got / sum);
  }
  return vec4f(min(release(max(fromY(c), vec3f(0.0))), vec3f(80.0)), min(sum, steps.keep));
}
