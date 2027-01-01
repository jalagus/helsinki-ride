// The sea, in one pass over the picture: each point looks along its ray for the water's surface and shows what is mirrored there and what shines through from below. As in COMPOSE of src/world/post.ts, up to the haze.
// It reads the light and depth of the dry world and writes both anew, so that haze, glass and the blending of frames meet the water like anything else.
#include "picture/shot.wgsl"
#include "sky/lookup.wgsl"
#include "picture/closed.wgsl"
#include "lib/whole.wgsl"
#include "water/swell.wgsl"
#include "water/still.wgsl"
#include "water/found.wgsl"
@group(0) @binding(0) var<uniform> shot: Shot;
@group(0) @binding(1) var<uniform> water: Water;
@group(0) @binding(2) var dry: texture_2d<f32>;
@group(0) @binding(3) var bed: texture_depth_2d;
@group(0) @binding(4) var noise: texture_2d<f32>;
@group(0) @binding(5) var waves: texture_2d_array<f32>;
@group(0) @binding(6) var round_: sampler; // for both of these
@group(0) @binding(7) var shore: texture_2d<f32>;
@group(0) @binding(8) var smooth_: sampler;
@group(0) @binding(9) var<uniform> heaven: Heaven;
@group(0) @binding(10) var skyMap: texture_2d<f32>;
@group(0) @binding(11) var auroraMap: texture_2d<f32>;
@group(0) @binding(12) var skyBy: sampler;
@group(0) @binding(13) var hollow: texture_2d<f32>;
@group(0) @binding(14) var bounced: texture_2d<f32>;
@group(0) @binding(15) var mirror: texture_2d<f32>;
@group(0) @binding(16) var mirrorDepth: texture_depth_2d;
@group(0) @binding(17) var mirrorBy: sampler;

const LEVEL = 0.02; // the still sea, metres
/** Where the wind blows to, as WIND in src/world/waves.ts. */
override WIND_X = 0.62; override WIND_Z = -0.7846;
/** Squares of waves laid out turned (cosine, sine), 1 / metres, and how much steeper they get by being pressed together: the long ones at 83 and 121 m, those of the middle at 21 and 34, the short ones at 5.3, 8.6 and 1.6. */
const LONG1 = vec4f(0.985585, -0.169182, 0.0120482, 1.0); const LONG2 = vec4f(0.973666, 0.227978, 0.0082645, 0.685950);
const MID1 = vec4f(0.9690, -0.2470, 0.047619, 1.0); const MID2 = vec4f(0.9063, 0.4226, 0.029412, 0.6176); const SHORT1 = vec4f(0.9553, 0.2957, 0.188679, 1.0); const SHORT2 = vec4f(0.8910, -0.4540, 0.116279, 0.6163); const TINY = vec4f(0.8251, 0.5650, 0.625, 3.3125);

/** How far the place on the water moves from one point of the picture to the next, to the right and down. */
var<private> px: vec2f; var<private> py: vec2f;
/** The noise that all surfaces share, `many` times a metre. */
fn speck(q: vec2f, many: f32) -> vec4f { return textureSampleGrad(noise, round_, q, px * many, py * many); }
/** The same along and across the wind, squeezed differently. */
fn streaks(q: vec2f, many: vec2f) -> vec4f { let w = vec2f(WIND_X, WIND_Z); let o = vec2f(-w.y, w.x); return textureSampleGrad(noise, round_, q * many, vec2f(dot(px, w), dot(px, o)) * many, vec2f(dot(py, w), dot(py, o)) * many); }

/** One square of waves laid out turned and stretched: height, slopes east and south, mean square of the slopes. */
fn laid(layer: i32, p: vec2f, l: vec4f) -> vec4f { let r = mat2x2f(l.x, -l.y, l.y, l.x); let w = textureSampleGrad(waves, round_, r * p * l.z, layer, r * px * l.z, r * py * l.z); return vec4f(w.x, (w.yz * r) * l.w, w.w * l.w * l.w); }
fn high(p: vec2f, lod: f32) -> f32 { return textureSampleLevel(waves, round_, mat2x2f(LONG1.x, -LONG1.y, LONG1.y, LONG1.x) * p * LONG1.z, 0, lod).r + textureSampleLevel(waves, round_, mat2x2f(LONG2.x, -LONG2.y, LONG2.y, LONG2.x) * p * LONG2.z, 0, lod).r; }

/** Metres to land, below zero on it, and metres of open water upwind. Beyond the map there is open sea. */
fn shoreAt(place: vec2f) -> vec2f {
  let p = place - water.shore.xy; let half = water.shore.z; let o = max(max(abs(p.x), abs(p.y)) - half, 0.0); let s = textureSampleLevel(shore, smooth_, clamp(p / (2.0 * half) + 0.5, vec2f(0.001), vec2f(0.999)), 0.0).rg;
  return vec2f(s.x + o, mix(s.y, 7000.0, ramp(0.0, 900.0, o)));
}
/** Waves that have turned towards the beach and rise before they run up it: height above still water. */
fn surfAt(p: vec2f, land: vec2f, time: f32) -> f32 {
  if (land.x > 16.0 || land.x < -4.5) { return 0.0; } let n = textureSampleLevel(noise, round_, p * 0.013, 0.0).r; let m = textureSampleLevel(noise, round_, p * 0.021 + time * 0.006, 0.0).r; let s = max(land.x, -1.0);
  let c = 0.5 + 0.5 * cos(6.2831853 * (time / 3.7 + 1.15 * pow(s + 1.4, 0.72) * 0.42 + 2.6 * n));
  return (0.012 + 0.078 * ramp(60.0, 3000.0, land.y)) * (0.35 + 1.1 * ramp(0.35, 0.65, m)) * (c * c * mix(1.0, c, 0.7) - 0.18) * ramp(16.0, 2.5, s) * ramp(-4.5, -2.0, land.x);
}
fn surf(p: vec2f, land: vec2f) -> f32 { return surfAt(p, land, shot.time); }

/** How much of the slopes too small to see lies between one flash and the next, and not within each. */
const TILTED = 0.96;
/** Small faces flash one by one. So each patch of water a few points wide has a tilt of its own, by chance but with the spread that such waves have: the sun's path falls apart into flashes, close together in its middle and single ones at its sides.
 * Once the sheet of light as a whole was broken up by a pattern, and on calm water, where it is strongest, it stayed a solid white beam. Two sizes blend into each other with distance. Each part has a mean square of 1. */
fn facets(p: vec2f, time: f32) -> vec2f {
  let o = log2(max(sqrt(length(px) * length(py)) * 3.2, 0.03)); let k = floor(o); let f1 = exp2(-k) * 0.040; let t = o - k; let go = vec2f(time * 0.16, -time * 0.11); var sum = vec2f(0.0);
  for (var i = 0; i < 2; i++) { let f = f1 * select(1.0, 0.5, i == 1); let drift = go * select(1.0, 0.7, i == 1); let a = textureSampleLevel(noise, round_, p * f + drift, 0.0); let b = textureSampleLevel(noise, round_, p.yx * f * 1.31 - drift + 0.37, 0.0); sum += vec2f(a.g - 0.49 + a.b - 0.498, b.g - 0.49 + b.b - 0.498) * select(1.0 - t, t, i == 1); }
  return sum / (0.216 * sqrt(1.0 - 2.0 * t + 2.0 * t * t));
}
/** What a light is worth on water of slope `s`, whose smaller waves have slopes with the mean square `wide`. `h`: halfway between the ways to the light and to the eye. */
fn flash(h: vec3f, v: vec3f, s: vec2f, wide: f32, sigma: f32) -> f32 {
  let tilt = -h.xz / max(h.y, 0.02) - s; return exp(-dot(tilt, tilt) / wide) / (3.14159 * wide) * (0.02 + 0.98 * pow(1.0 - saturate(dot(h, v)), 5.0)) / (4.0 * max(v.y, 0.35 * sigma + 0.02) * pow(max(h.y, 0.1), 4.0));
}
/** What lies under a place on the water, `rel` from the eye: where it is in the picture, metres of water on the way there, and below the surface.
 * Light bends on entering, so that even far off one looks down at half a right angle at least. Followed straight on, a low line of sight ran through metres of water above a bed that lay a hand's breadth down, and the shallows were as dark as the deep a step from the shore. */
fn sunk(rel: vec3f, v: vec3f, s: vec2f, hit: f32, deep: f32, land: f32, fine: bool) -> vec4f {
  var t = 0.0; var was = 0.0; var gap0 = 0.0; var c = spotOf(rel);
  // At the foot of the picture the bed it would show lies below the edge: there, little by little, the line goes straight on.
  let d = normalize(mix(refract(-v, normalize(vec3f(-s.x * 0.7, 1.0, -s.y * 0.7)), 0.75), -v, ramp(0.58, 0.92, c.y))); if (land > 90.0) { return vec4f(c.xy, 60.0, 40.0); }
  let many = select(6, 11, fine); let grow = select(2.4, 1.6, fine); t = 0.05;
  for (var i = 0; i < min(many, 11); i++) {
    let p = rel + d * t; c = spotOf(p); let there = bedAt(c.xy); let gap = c.z - there;
    if (gap >= 0.0 || c.y > 1.0) {
      // Something before the water, and not in it: what lies behind is not in the picture, nor what is below its edge, so here it is taken as if light did not bend.
      if (c.y > 1.0 || there * length(rel) / max(dot(rel, shot.ahead.xyz), 1e-3) < hit * 0.985 - 0.02) { c = spotOf(rel); let u = min(deep, max(was, 0.5 * deep)); return vec4f(c.xy, u, max(-d.y * u, 0.0)); }
      let u = mix(was, t, clamp(gap0 / max(gap0 + gap, 1e-5), 0.0, 1.0)); c = spotOf(rel + d * u); return vec4f(c.xy, u, max(-d.y * u, 0.0));
    }
    gap0 = -gap; was = t; t *= grow;
  }
  return vec4f(c.xy, max(t, 3.0), max(-d.y * t, 2.0));
}
/** What boats leave behind them: slopes, foam, and how much smaller waves are flattened. */
fn wakes(p: vec2f) -> vec4f {
  var sum = vec4f(0.0);
  for (var i = 0; i < min(i32(water.how.z), WAKES); i++) {
    let b0 = water.boatAt[i]; let is = water.boatIs[i]; let d = p - b0.xy; let back = -dot(d, b0.zw); let reach = 14.0 + is.x * 15.0; if (back < -is.y * 1.1 || back > reach) { continue; }
    let side = vec2f(-b0.w, b0.z); let past = max(back, 0.0); let b = dot(d, side) - (water.boatMore[i].x + is.w * past) * past; let a = back + is.y; let o = abs(b); let arm = is.z * 0.55 + a * mix(0.33, 0.21, ramp(4.0, 9.0, is.x)); if (o > arm + 5.0) { continue; }
    let old = saturate(back / reach); let fade = (1.0 - old) * (1.0 - old) * ramp(0.0, 2.0, a); let strong = clamp(is.x / 7.0, 0.0, 1.3);
    // The two arms, made of short waves side by side, and the round waves that follow slow boats.
    let wide = 0.7 + a * 0.035; let q = (o - arm) / wide; let long_ = 0.9 + 0.35 * is.x; let pack = exp(-q * q); let wave = sin((o - arm * 0.75) * 6.2831853 / long_ + a * 0.25);
    let out_ = side * select(0.86, -0.86, b < 0.0) - b0.zw * -0.5; let inside = ramp(arm, arm * 0.5, o); let k = 9.81 / max(is.x * is.x, 3.0); let slope = out_ * pack * wave * 0.34 * strong * fade + b0.zw * inside * cos(back * k) * 0.05 * min(1.0, strong * 1.6) * fade;
    // Churned water behind the stern, smooth afterwards; a white moustache at the bow.
    let trail = is.z * (0.75 + 0.022 * max(back, 0.0)); let t = exp(-b * b / (trail * trail)) * ramp(-is.y * 0.95, -is.y * 0.7, -is.y * 2.0 + a); let n = speck(p * 0.23 + 0.05 * sin(shot.time * 0.5), 0.23).b * 0.5 + speck(p * 0.71, 0.71).b * 0.3 + speck(p * 2.3, 2.3).b * 0.2;
    let churn = t * exp(-max(back - is.y, 0.0) / (2.0 + is.x * 1.7)) * ramp(3.4, 5.5, is.x);
    let off = (o - arm * 0.86) / (0.20 + 0.045 * a); let bow = exp(-off * off) * exp(-a / (0.8 + is.x * 0.42)) * ramp(1.5, 7.0, is.x) * ramp(0.1, 0.8, a);
    sum = vec4f(sum.xy + slope, max(sum.z, max(ramp(0.66 - 0.36 * churn, 0.80 - 0.22 * churn, n) * min(1.0, 0.25 + churn), bow * ramp(0.32, 0.62, n))), max(sum.w, t * fade * 0.85));
  }
  return sum;
}
/** Ripples of birds on the water: a narrow fan of small waves behind those that swim, rings round those that splash. */
fn paddled(p: vec2f) -> vec2f {
  var sum = vec2f(0.0);
  for (var i = 0; i < min(i32(water.how.w), FOWLS); i++) {
    let d = p - water.fowl[i].xy; let go = water.fowl[i].zw; let big = water.fowlIs[i].x; let r = length(d); let v = length(go); if (r > 4.0 * big + 1.0) { continue; }
    if (v > 0.05) {
      let f = go / v; let g = vec2f(-f.y, f.x); let a = 0.20 * big - dot(d, f); let b = dot(d, g); let o = abs(b); let arm = 0.05 * big + a * 0.34; let q = (o - arm) / (0.05 * big + 0.09 * max(a, 0.0));
      let fade = ramp(0.0, 0.12 * big, a) * exp(-a / (1.15 * big)) * min(1.0, v / 0.35); sum += (g * sign(b) * 0.86 + f * 0.5) * exp(-q * q) * sin((o - arm * 0.7) * 6.2831853 / (0.13 * sqrt(big))) * 0.30 * fade;
    }
    let rings = max(water.fowlIs[i].y, 0.10); sum += d / max(r, 0.05) * sin(r * 34.0 / sqrt(big) - shot.time * 7.0) * 0.26 * rings * exp(-r / ((0.35 + 0.7 * rings) * big)) * ramp(0.05, 0.2, r);
  }
  return sum;
}

/** `depth` as the matter pictures have it. */
struct Wet { @location(0) lit: vec4f, @builtin(frag_depth) depth: f32 }

@fragment fn sea(@builtin(position) at: vec4f) -> Wet {
  let spot = vec2i(at.xy); let uv = at.xy * shot.size.zw; let raw = textureLoad(bed, spot, 0); let own = textureLoad(dry, spot, 0); let toward = rayTo(uv); let len = length(toward); let ray = toward / len; let eye = shot.eye; let time = shot.time;
  let sky = raw <= 0.0; let dist = select(metres(raw) * len, NOTHING, sky); let fine = water.how.x > 0.0; var hit = select(1e9, (LEVEL - eye.y) / ray.y, ray.y < -0.0002);
  // How fast the place looked at changes from point to point; taken on the flat sea, where it is smooth, and on the ground.
  let flat_ = ray.xz * min(hit, 60000.0); px = dpdx(flat_); py = dpdy(flat_); let ground = ray * dist; let gx = dpdx(ground.xz); let gy = dpdy(ground.xz); let half = clamp(at.xy, vec2f(1.0), shot.size.xy - 1.0) * shot.size.zw;
  let height = eye.y + ground.y; let damp = !sky && dist < 400.0 && height < 0.3; let reach = select(dist, 90000.0, sky);
  // Small shadows and thrown light here for all that stands, also far from water: ponds and glass are laid over it, and must not get the light that was worked out for what lies behind them. From here on the alpha of `lit` says how much of a point is covered by such things, whose own soft light `haze` still has to dim.
  var c = max(own.rgb, vec3f(0.0)); if (!sky) { c = closed(c, own.a, textureSampleLevel(hollow, smooth_, half, 0.0), textureSampleLevel(bounced, smooth_, half, 0.0).rgb); }
  // Most of the picture has no water in it. Crests stand at most half a metre high.
  if (!damp && (ray.y >= -0.0002 || (LEVEL + 0.6 - eye.y) / ray.y > reach)) { return Wet(vec4f(c, 0.0), raw); }

  // Stone and sand stay dark where the waves have just been.
  if (damp) {
    let place = ground.xz + eye.xz; c *= mix(0.86, 1.0, ramp(0.05, 0.17, height + 0.05 * (textureSampleGrad(noise, round_, place * 0.23, gx * 0.23, gy * 0.23).b - 0.5)));
    // Where a wave has just drawn back a film of water is left, which mirrors the sky until it has sunk in.
    if (dist < 120.0 && height > 0.0) {
      let land = shoreAt(place); var film = 0.0; for (var k = 0; k < 5; k++) { let ago = f32(k) * 0.55; film = max(film, ramp(-0.004, 0.012, 0.022 + surfAt(place, land, time - ago) - height) * (1.0 - ago / 2.9)); }
      film *= ramp(120.0, 70.0, dist); let f = 0.02 + 0.98 * pow(1.0 - max(-ray.y, 0.0), 5.0); c = mix(c * (1.0 - 0.22 * film), skyAt(normalize(vec3f(ray.x, abs(ray.y) + 0.02, ray.z)), 2.5), film * f * 0.85);
    }
  }

  var land = vec2f(400.0, 7000.0); if (hit < 1e8) { land = shoreAt(flat_ + eye.xz); } var tall = swell(land.x, land.y); let rise = 0.32 * tall + 0.10 * ramp(16.0, 6.0, land.x) * ramp(-9.0, -5.0, land.x);
  var first = 1e9; if (ray.y < -0.0002) { first = max((LEVEL + rise - eye.y) / ray.y, 0.0); } var level = LEVEL;
  if (fine && first < min(dist, 260.0) && rise > 0.01) {
    // Near the viewer crests stand up and hide what is behind them: walk along the ray until it is below the water.
    let end = min((LEVEL - rise - eye.y) / ray.y, first + 70.0); var t = first; var was = first; var gap0 = 1.0; let lod = log2(max(length(px) * 3.1, 1.0)); let stand = ramp(260.0, 110.0, first); var under = false;
    for (var i = 0; i <= 12; i++) {
      t = mix(first, end, f32(i) / 12.0); let p = eye.xz + ray.xz * t; var s = land; if (land.x < 24.0) { s = shoreAt(p); } let gap = eye.y + ray.y * t - LEVEL - (high(p, lod) * swell(s.x, s.y) + surf(p, s)) * stand;
      if (gap < 0.0) { t = mix(was, t, gap0 / (gap0 - gap)); under = true; break; } was = t; gap0 = gap;
    }
    if (under) { hit = t; level = eye.y + ray.y * t; land = shoreAt(eye.xz + ray.xz * hit); }
  }
  if (hit >= reach) { return Wet(vec4f(c, 0.0), raw); }

  let v = -ray; let rel = ray * hit; let p = rel.xz + eye.xz; let wind = vec2f(WIND_X, WIND_Z); let across = vec2f(-wind.y, wind.x); let calm = water.shore.w;
  // Gusts roughen the water in patches that travel with the wind; between them lie smoother streaks.
  let gust = ramp(0.34, 0.66, 0.65 * speck((p - wind * time * 4.0) * 0.00147, 0.00147).r + 0.35 * speck((p.yx - wind.yx * time * 3.0) * 0.0051, 0.0051).r);
  let streak = ramp(0.30, 0.52, textureSampleLevel(noise, round_, vec2f(dot(p, wind) * 0.0009, dot(p, across) * 0.0063) + 0.3 * textureSampleLevel(noise, round_, p * 0.0011, 2.0).rg, 1.0).r);
  let open = ramp(20.0, 1500.0, land.y); var blow = mix(0.6, 1.0, open) * (0.50 + 0.70 * gust) * mix(mix(0.45, 0.8, open), 1.0, streak);
  // Towards evening and until the morning the wind dies down where land is near. A breath of it still wanders over the smooth water and leaves patches of ripples.
  let breath = ramp(0.50, 0.58, 0.62 * speck((p - wind * time * 0.7) * vec2f(0.0052, 0.0088), 0.0088).g + 0.38 * speck((p.yx - wind.yx * time * 0.9) * 0.027, 0.027).b); let lee = 1.0 - ramp(250.0, 2200.0, land.y); blow *= 1.0 - mix(0.86, 0.35, breath) * calm * lee;
  tall = swell(land.x, land.y); let wake = wakes(p);
  let mid = (0.16 + 0.84 * ramp(60.0, 1300.0, land.y)) * ramp(-1.0, 9.0, land.x) * mix(1.0, blow, 0.6) * (1.0 - 0.6 * wake.w); let small = (0.30 + 0.70 * ramp(0.0, 400.0, land.y)) * ramp(-2.0, 3.0, land.x) * blow * (1.0 - wake.w);
  let a = laid(0, p, LONG1); let a2 = laid(0, p, LONG2); let b = laid(1, p, MID1); let c1 = laid(2, p, SHORT1); var s = (a.yz + a2.yz) * tall + b.yz * mid + c1.yz * small;
  // Waves too small to be seen one by one still scatter light: this is the mean square of their slopes.
  var blur = (max(a.w - dot(a.yz, a.yz), 0.0) + max(a2.w - dot(a2.yz, a2.yz), 0.0)) * tall * tall + max(b.w - dot(b.yz, b.yz), 0.0) * mid * mid + max(c1.w - dot(c1.yz, c1.yz), 0.0) * small * small + 0.0005 + 0.0045 * blow * blow * (1.0 - wake.w);
  if (fine) {
    let b2 = laid(1, p, MID2); let c2 = laid(2, p, SHORT2); s = (a.yz + a2.yz) * tall + (b.yz * 0.9 + b2.yz * 0.6) * mid + (c1.yz * 0.92 + c2.yz * 0.62) * small; blur += max(b2.w - dot(b2.yz, b2.yz), 0.0) * mid * mid * 0.36 + max(c2.w - dot(c2.yz, c2.yz), 0.0) * small * small * 0.38;
    if (hit < 60.0) { let e = laid(2, p, TINY); let k = 0.50 * small * ramp(60.0, 25.0, hit); s += e.yz * k; blur += max(e.w - dot(e.yz, e.yz), 0.0) * k * k * 0.7; }
  }
  if (hit < 70.0) { s += paddled(p) * ramp(70.0, 40.0, hit) * ramp(0.10, 0.03, max(length(px), length(py))); }
  var run = 0.0;
  if (land.x < 16.0 && hit < 400.0) {
    let e = vec2f(0.35, 0.0); run = surf(p, land); let to = (vec2f(shoreAt(p + vec2f(2.0, 0.0)).x, shoreAt(p + vec2f(0.0, 2.0)).x) - land.x) / 2.0;
    s += to * (surf(p, land + e) - surf(p, land - e)) / (2.0 * e.x) * ramp(400.0, 100.0, hit);
  }
  s += wake.xy; let sigma = sqrt(blur); var n = normalize(vec3f(-s.x, 1.0, -s.y));
  // At grazing angles only the wave faces turned towards us are seen, so far water mirrors the sky well above the horizon.
  let low = max(dot(n, v), 0.0); let us = normalize(v.xz + 1e-5); n = normalize(n + vec3f(us.x, 0.0, us.y) * sigma * 0.95 * exp(-low * low / (blur * 3.0 + 1e-4)) + v * max(0.0, 0.015 - dot(n, v)));
  let facing = saturate(dot(n, v)); let f = 0.02 + 0.98 * pow(1.0 - facing, 5.0 * exp(-2.69 * sigma)) / (1.0 + 22.7 * pow(sigma, 1.5)); var r = reflect(-v, n); r.y = abs(r.y) + 0.004; r = normalize(r);
  var image = skyAt(r, clamp(1.2 + sigma * 22.0, 1.2, 4.5)); var hidden = 0.0;
  if (water.how.y > 0.0) {
    // Whatever stands or moves there from the view drawn below the surface. Without that view, from the picture itself, which lacks what the thing in front hides: people came in pieces, a swan's bill as a long bar.
    let below = water.still.y > 0.0 && abs(water.still.x - LEVEL) < 0.05; var lacks = 1.0; if (below) { let m = stillAt(rel, hit, r, sigma); image = image * (1.0 - m.a) + m.rgb; hidden = m.a; lacks = 1.0 - water.still.y; }
    if (lacks > 0.0) {
      var q = reflect(-v, normalize(vec3f(-s.x * 0.55, 1.0, -s.y * 0.55) + vec3f(us.x, 0.0, us.y) * sigma * 0.30)); q.y = abs(q.y); let there = found(rel, normalize(q), min(160.0 / max(q.y, 0.001), 1e9), at.xy); // nothing stands higher
      if (there.z > 0.0) {
        // Smeared upright by the waves too small to see.
        let o = min(sigma * 0.10, 0.018); var m = vec3f(0.0); for (var i = 0; i < 4; i++) { m += min(dryAt(there.xy + vec2f(0.0, (f32(i) - 1.5) * o)), vec3f(4.0)); }
        let much = lacks * there.z * (1.0 - 0.35 * ramp(0.05, 0.16, sigma)); image = mix(image, m * 0.25, much); hidden = max(hidden, much);
      }
    }
  }
  // Baltic water: olive near land, darker further out. Stones show through it for some metres from the shore.
  let deep = select(max(0.0, dist - hit), 60.0, sky); let light = skyAt(vec3f(0.0, 1.0, 0.0), 6.0) * 0.9 + shot.light * max(shot.sun.y, 0.0) * 0.30; var body = mix(vec3f(0.042, 0.046, 0.019), vec3f(0.022, 0.030, 0.021), ramp(3.0, 60.0, land.x)) * light;
  // The sun shines through the backs of crests.
  body += vec3f(0.018, 0.026, 0.009) * shot.light * clamp((level - LEVEL) * 5.0 + dot(s, shot.sun.xz) * 0.5, 0.0, 1.0) * 0.35 * ramp(0.0, 0.2, shot.sun.y);
  let down = sunk(rel, v, s, hit, deep, land.x, fine);
  // Wet stones are dark, a brown film grows on them, and a little of the murk lies in front of even the nearest. Light is dimmed on its way down and on its way back.
  let clear = exp(-(down.z + 1.2 * down.w) * vec3f(0.72, 0.56, 1.25)); var under = dryAt(down.xy); under = mix(vec3f(dot(under, vec3f(0.3, 0.5, 0.2))), under, 0.8) * mix(vec3f(0.66, 0.62, 0.53), vec3f(0.56, 0.53, 0.34), ramp(0.02, 0.35, down.w)); var seen = mix(body, under, clear * mix(1.0, 0.90, ramp(0.0, 0.25, down.w)));
  // The sun on all those slopes: each point shows the share of its small waves that are tilted just so.
  let facet = facets(p, time); let close = ramp(120.0, 4.0, hit); let much_ = blur * (1.0 + 0.8 * close) + 0.0030 + 0.012 * close * (1.0 - 0.55 * calm * lee * (1.0 - breath)); // close by every smallest ripple flashes by itself, and the path grows broad
  let glint = min(flash(normalize(shot.sun + v), v, s + facet * sqrt(much_ * 0.5 * TILTED), much_ * (1.0 - TILTED) + 0.0003, sigma), mix(6.0, 14.0, ramp(0.3, 4.0, shot.light.g)) * (1.0 + 4.0 * close)) * (1.0 - hidden);
  seen = mix(seen, image, saturate(f)) + shot.light * glint * 1.3 /* what the brightest flashes lose to the limit above */ * ramp(0.0, 0.05, shot.sun.y);
  // Lamps of boats draw long streaks on the water.
  for (var i = 0; i < min(i32(water.how.z), WAKES); i++) {
    let l = water.boatLamp[i]; if (l.r + l.g + l.b < 0.02) { continue; } let to = vec3f(water.boatAt[i].x, l.a, water.boatAt[i].y) - eye - rel; let d2 = dot(to, to); seen += l.rgb * min(4.0 / d2 * flash(normalize(to / sqrt(d2) + v), v, s + facet * sqrt(much_ * 0.5 * TILTED), much_ * (1.0 - TILTED) + 0.0012, sigma), 1.5);
  }
  // So do street lamps along the shore.
  for (var i = 0; i < min(i32(water.still.z), LAMPS); i++) {
    let l = water.lamps[i]; let to = l.xyz - eye - rel; let d2 = dot(to, to); seen += vec3f(1.0, 0.66, 0.36) * min(l.w / d2 * flash(normalize(to / sqrt(d2) + v), v, s + facet * sqrt(much_ * 0.5 * TILTED), much_ * (1.0 - TILTED) + 0.0012, sigma), 1.2) * (1.0 - hidden);
  }
  // Foam: wakes, a thin broken edge where water meets land, the fronts of waves running up, and here and there a crest that breaks where it is open and gusty.
  let upright = deep * -ray.y; let lace = speck(p * 0.33 + s * 0.3, 0.33).b * 0.55 + speck(p * 1.13 - time * 0.012, 1.13).b * 0.45; var foam = wake.z;
  if (!sky && land.x < 6.0 && hit < 500.0) {
    let bold = 0.35 + 0.65 * ramp(80.0, 2000.0, land.y);
    // Only where waves arrive, and only for as long as each lasts: a calm shore has none.
    let grain = speck(p * 2.7 + time * 0.02, 2.7).g; let web = lace * 0.7 + grain * 0.3; let some = ramp(0.44, 0.62, speck(p * 0.047 + time * 0.004, 0.047).r) * ramp(0.012, 0.05, run + 0.012); foam = max(foam, ramp(0.035, 0.004, upright) * ramp(0.50, 0.66, web + 0.08 * bold) * bold * some * 0.6);
    // The front of what runs up is a narrow line of bubbles; behind it the foam is torn into a net that thins out.
    let w = p + 0.35 * (speck(p * 0.21 + time * 0.006, 0.21).rg - 0.5); let n1 = abs(speck(w * 0.61, 0.61).r - 0.5); let n2 = abs(speck(w * 1.47 + 0.4, 1.47).g - 0.5); let far = saturate(hit * 0.012);
    let net = max(ramp(0.050 + 0.05 * far, 0.006, n1), 0.75 * ramp(0.045 + 0.05 * far, 0.004, n2)) * mix(1.0, 0.6, far); let piece = ramp(0.40, 0.58, speck(p * 0.085 - time * 0.005, 0.085).b);
    foam = max(foam, ramp(0.019, 0.005, upright + 0.010 * (grain - 0.5)) * ramp(0.0, 0.003, upright) * (0.35 + 0.65 * piece) * ramp(0.004, 0.030, run + 0.014) * 0.8 * bold);
    foam = max(foam, ramp(0.018, 0.070, run) * ramp(4.5, 0.8, land.x) * net * (0.25 + 0.75 * piece) * 0.55 * bold);
  }
  if (fine && tall > 0.35 && hit < 900.0) {
    let crest = (a.x + a2.x) * tall + b.x * mid; let q = vec2f(dot(p, wind) - time * 0.5, dot(p, across)); foam = max(foam, ramp(0.17, 0.27, crest + 0.10 * (gust - 0.6)) * ramp(0.55, 0.72, streaks(q, vec2f(0.031, 0.017)).g) * ramp(0.40, 0.62, lace) * ramp(0.35, 0.8, tall) * gust);
    // Old foam gathers in lines along the wind.
    foam = max(foam, 0.16 * ramp(0.62, 0.74, streaks(q, vec2f(0.0045, 0.075)).g) * ramp(0.50, 0.70, lace) * ramp(0.5, 1.0, tall) * ramp(300.0, 80.0, hit));
  }
  seen = mix(seen, light * 0.62, saturate(foam) * 0.85);
  return Wet(vec4f(mix(c, seen, ramp(0.0, 0.010, max(upright, deep * 0.12))), 0.0), 0.2 * len / hit);
}
