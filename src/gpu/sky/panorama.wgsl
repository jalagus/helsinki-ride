// The sky as a painting all round: light scattered in the air plus ray-marched clouds. Line by line after PANORAMA in src/world/sky.ts; change both while WebGL lives.
#include "sky/common.wgsl"
struct Paint { sun: vec3f, cover: f32, drift: vec2f, ice: f32, gain: f32, night: f32, first: f32 } // `first`: column where this strip begins
@group(0) @binding(0) var<uniform> paint: Paint;
@group(0) @binding(1) var billows: texture_3d<f32>;
@group(0) @binding(2) var round_: sampler; // repeats every way
@group(0) @binding(3) var picture: texture_storage_2d<rgba16float, write>;
fn puffs(p: vec3f) -> vec4f { return textureSampleLevel(billows, round_, p, 0.0); }

const RE = 6360.0; const RA = 6420.0;
const BR = vec3f(5.8e-3, 13.5e-3, 33.1e-3); const BO = vec3f(0.65e-3, 1.88e-3, 0.085e-3); const BM = 3.2e-3;
fn hash(q: vec3f) -> f32 { var p = fract(q * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
fn noise(p: vec3f) -> f32 {
  let i = floor(p); var f = fract(p); f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(mix(mix(hash(i), hash(i + vec3f(1.0, 0.0, 0.0)), f.x), mix(hash(i + vec3f(0.0, 1.0, 0.0)), hash(i + vec3f(1.0, 1.0, 0.0)), f.x), f.y),
             mix(mix(hash(i + vec3f(0.0, 0.0, 1.0)), hash(i + vec3f(1.0, 0.0, 1.0)), f.x), mix(hash(i + vec3f(0.0, 1.0, 1.0)), hash(i + vec3f(1.0, 1.0, 1.0)), f.x), f.y), f.z);
}
fn fbm(q: vec3f, n: i32) -> f32 { var p = q; var s = 0.0; var a = 0.5; for (var i = 0; i < min(n, 8); i++) { s += a * noise(p); p = p.yzx * 2.03 + 7.1; a *= 0.5; } return s; }
fn sphere(o: vec3f, d: vec3f, r: f32) -> vec2f { let b = dot(o, d); let c = dot(o, o) - r * r; let h = b * b - c; if (h < 0.0) { return vec2f(-1.0); } let s = sqrt(h); return vec2f(-b - s, -b + s); }

fn thickness(h: f32) -> vec3f { return vec3f(exp(-h / 8.0), exp(-h / 1.2), max(0.0, 1.0 - abs(h - 25.0) / 15.0)); }
fn opticalDepth(p: vec3f, d: vec3f) -> vec3f {
  let dt = sphere(p, d, RA).y / 8.0; var s = vec3f(0.0);
  for (var i = 0; i < 8; i++) { s += thickness(max(length(p + d * (f32(i) + 0.5) * dt) - RE, 0.0)) * dt; }
  return s;
}
fn through(od: vec3f) -> vec3f { return exp(-(BR * od.x + BM * 1.1 * od.y + BO * od.z)); }

fn air(o: vec3f, d: vec3f) -> vec3f {
  let t = sphere(o, d, RA).y; var sum = vec3f(0.0); var od = vec3f(0.0);
  let mu = dot(d, paint.sun); let pr = 0.0597 * (1.0 + mu * mu); let g = 0.78; let pm = 0.1194 * (1.0 - g * g) * (1.0 + mu * mu) / ((2.0 + g * g) * pow(1.0 + g * g - 2.0 * g * mu, 1.5));
  var last = 0.0;
  for (var i = 0; i < 28; i++) {
    let x = (f32(i) + 1.0) / 28.0; let next = t * x * x; let dt = next - last; let p = o + d * (last + dt * 0.5); last = next;
    let dens = thickness(max(length(p) - RE, 0.0)) * dt; let a = through(od + dens * 0.5); let sun = through(opticalDepth(p, paint.sun));
    sum += a * (sun * (BR * pr * dens.x + BM * pm * dens.y)
      // Light scattered more than once, roughly even in all directions.
      + (BR * dens.x + BM * dens.y) * 0.022 * (0.35 + 0.65 * sun) * ramp(-0.1, 0.3, paint.sun.y + 0.1));
    od += dens;
  }
  return sum * 17.0;
}

const LOW = 1.1; const HIGH = 3.0; const THICK = 42.0; // km, km, and how much light a km of the densest cloud takes away
fn remap(v: f32, a: f32, b: f32) -> f32 { return saturate((v - a) / (b - a)); }
/** The heap a place belongs to: how far inside it is, above 0 within. About as steep everywhere as a distance in km, so that the march can take long steps outside. */
fn heap(p: vec3f, gap: f32) -> f32 {
  let h = p.y - LOW; let q = p.xz + paint.drift + vec2f(0.35, 0.2) * h;
  // Weather some twenty km across, and in it columns of rising air a km or two wide.
  let wide = puffs(vec3f(q / 31.0, 0.31)).r; let cells = puffs(vec3f(q / 14.5 + 0.4, 0.77)).g;
  let much = remap(cells * 0.62 + wide * 0.62, 1.02 - 0.70 * paint.cover - gap, 1.42 - 0.70 * paint.cover - gap);
  // Air rises to one level before it turns to cloud, so the undersides are flat; above, the heap narrows like a dome, high where the column is strong.
  let tall = 0.10 + 1.15 * much; let dome = h / tall;
  return min(much * 1.22 - 0.17 - 0.34 * dome * dome * dome, (h - 0.05 * wide) * 2.4);
}
/** How thick the cloud is, 0 to 1, and how far inside it the place is. Lumps on lumps: each size is rounded outwards, as a cauliflower is. */
fn cloud(p: vec3f, base: f32, fine: i32) -> vec2f {
  if (base < -0.34) { return vec2f(0.0, base + 0.30); }
  let h = p.y - LOW; let q = p + vec3f(paint.drift.x, 0.0, paint.drift.y);
  let n = puffs(q / 4.1 + 0.13); var f = base + (n.g - 0.60) * 0.62 + (n.b - 0.58) * 0.22;
  if (fine > 0) { let d = puffs(q / 1.13 + 0.3); f += (d.g - 0.58) * 0.17 + (d.b - 0.58) * 0.07; if (fine > 1) { f += (d.a - 0.58) * 0.05 + (puffs(q / 0.31).g - 0.58) * 0.028; } }
  // Firm at the top, where it still grows, and frayed where it thins out below.
  let firm = mix(0.16, 0.05, saturate(h * 2.2)); return vec2f(ramp(0.0, firm, f) * ramp(0.0, 0.09, h) * (0.45 + 0.55 * saturate(h * 1.6)), f);
}
fn hg(mu: f32, g: f32) -> f32 { return 0.0796 * (1.0 - g * g) / pow(1.0 + g * g - 2.0 * g * mu, 1.5); }

@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let spot = vec2f(f32(id.x) + paint.first, f32(id.y)) + 0.5; let size = vec2f(textureDimensions(picture)); if (spot.x > size.x) { return; } let uv = spot / size;
  let a = (uv.x - 0.5) * 6.2831853; let y = uv.y * uv.y; let q = sqrt(max(0.0, 1.0 - y * y));
  let d = vec3f(cos(a) * q, y, sin(a) * q); let o = vec3f(0.0, RE + 0.02, 0.0);
  var sky = air(o, normalize(d + vec3f(0.0, 0.004, 0.0)));
  let sunHere = through(opticalDepth(o + vec3f(0.0, 2.0, 0.0), paint.sun)) * 17.0;
  let over = air(o, vec3f(0.0, 1.0, 0.0));
  let mu = dot(d, paint.sun); let faced = max(mu, 0.0); var cover = 0.0;
  // High, thin ice cloud: fibres drawn out by the wind, bent and tangled, in patches with clear sky between.
  if (d.y > 0.01) {
    let t = 8.5 / (d.y + 0.035); let p = d.xz * t + paint.drift * 1.7;
    let bend = vec2f(fbm(vec3f(p * 0.040, 4.0), 4), fbm(vec3f(p * 0.040, 9.0), 4)) - 0.47; let along = vec2f(0.864, 0.503); let beside = vec2f(-along.y, along.x);
    let u = dot(p, along) + bend.y * 6.0; let v = dot(p, beside) + bend.x * 13.0 + 0.8 * fbm(vec3f(p * 0.23, 3.0), 3);
    let patches = ramp(0.52 - 0.20 * paint.ice, 0.80 - 0.14 * paint.ice, fbm(vec3f(p * 0.052 + bend * 1.2, 2.0), 6));
    // Long locks, then threads within them, each combed the same way but fraying apart.
    let veil = fbm(vec3f(u * 0.10, v * 0.30, 1.0), 6); let locks = fbm(vec3f(u * 0.17, v * 1.1, 6.0), 6); let threads = fbm(vec3f(u * 0.55 + locks, v * 5.5, 8.0), 5);
    var ice = patches * (0.22 * veil + 1.25 * remap(veil * 0.42 + locks * 0.42 + threads * 0.24, 0.44, 0.86)) * ramp(0.02, 0.2, d.y) * (0.26 + 0.44 * paint.ice);
    // (57 was looked for: no bank near the sun at the hours in the menu, some in view at noon.) Here and there the fibres gather into a white body, curdled inside and torn along its edges, and between such banks the sky is empty.
    let bank = ramp(0.47, 0.60, fbm(vec3f(p * 0.036 + bend * 0.8, 57.0), 5) + 0.03 * paint.ice) * (1.0 - 0.8 * ramp(0.980, 0.997, mu)); let side = dot(p, beside) + bend.x * 4.5 + 0.9 * fbm(vec3f(p * 0.31, 27.0), 4);
    let shred = fbm(vec3f((dot(p, along) + bend.y * 3.0) * 0.30, side * 1.1, 23.0), 6); let curd = puffs(vec3f((p + bend * 3.0) / 7.5, 0.15)); let curl = puffs(vec3f((p + bend * 3.0) / 2.1, 0.52));
    ice = ice * mix(0.45, 1.0, bank) + (0.38 + 0.30 * paint.ice) * ramp(0.05, 0.30, d.y) * bank * remap(shred * 0.95 + (curd.b - 0.5) * 0.55 + (curl.b - 0.5) * 0.28 + 0.22 * bank, 0.50, 0.98);
    // Rows of small puffs at a middle height, mostly in the morning and the evening.
    let t2 = 4.6 / (d.y + 0.02); let m = d.xz * t2 + paint.drift * 1.3; var field = ramp(0.50, 0.68, fbm(vec3f(m * 0.085, 12.0), 4)) * ramp(0.45, 0.9, paint.ice) * ramp(0.05, 0.22, d.y);
    // They come in shoals with open sky between, here fine as ripples, there broad as floes, and torn at their edges.
    field *= ramp(0.40, 0.56, fbm(vec3f(m * 0.031, 21.0), 4));
    if (field > 0.0) {
      let k = puffs(vec3f((m + bend * 2.0) / 4.4, 0.6)); let l = puffs(vec3f(m / 1.3, 0.2)); let broad = ramp(0.38, 0.60, fbm(vec3f(m * 0.055, 31.0), 3)); let torn = (fbm(vec3f(m * 2.1 + bend * 3.0, 5.0), 4) - 0.47) * 0.34; let k2 = puffs(vec3f((m + bend * 2.6) / 10.5, 0.35));
      ice = max(ice, mix(0.40, 0.70, broad) * field * ramp(0.52, 0.88, mix(k.b * 0.75 + l.g * 0.28, k2.b * 0.62 + k.g * 0.28 + l.g * 0.13, broad) + 0.10 * field + torn));
    }
    ice = clamp(ice, 0.0, 0.8);
    sky = mix(sky, sunHere * (0.030 + 0.030 * faced * faced + (0.14 * pow(faced, 12.0) + 0.20 * pow(faced, 70.0)) * (1.35 - ice)) + over * 0.85, ice); // the thinner it is, the more of the sun comes through
  }
  // Heaps of cloud.
  if (d.y > 0.012) {
    let t0 = sphere(o, d, RE + LOW).y; let t1 = min(sphere(o, d, RE + HIGH).y, t0 + 16.0); var clear = 1.0; var deep = 0.0;
    // The sun and the moon shine on the ground here, so nothing thick hangs in front of them.
    let gap = -0.42 * ramp(0.955, 0.998, mu) - 0.10 * ramp(0.75, 0.97, mu); let jitter = hash(vec3f(spot, 1.0)); let least = 0.010 + t0 * 0.0016;
    var t = t0 + least * jitter; var light = vec3f(0.0); let sunC = sunHere * 1.12;
    // Light goes on and on inside a cloud: each round is weaker, less aimed and less held back than the one before.
    let aim = vec4f(mix(hg(mu, 0.80), hg(mu, -0.20), 0.45), mix(hg(mu, 0.5), hg(mu, -0.1), 0.5), hg(mu, 0.2), 0.0796);
    for (var i = 0; i < 520 && clear > 0.012 && t < t1; i++) {
      let w = o + d * t; let p = vec3f(w.x, length(w) - RE, w.z); let base = heap(p, gap);
      if (base < -0.34) { t += max(least, min((-0.30 - base) * 0.45, 0.07 + t * 0.004)); continue; }
      let here = cloud(p, base, 2); let c = here.x; if (c <= 0.0) { t += max(least, -here.y * 0.30); continue; }
      var shade = 0.0; var s = 0.022; var at = 0.0;
      for (var k = 0; k < 7; k++) { let r = p + paint.sun * (at + s * (0.32 + 0.36 * jitter)); shade += cloud(r, heap(r, gap), select(0, 1, k < 2)).x * s; at += s; s *= 1.75; }
      shade *= THICK; let h = saturate((p.y - LOW) / 1.1);
      let lit = dot(aim * vec4f(1.0, 0.62, 0.42, 0.30), exp(-shade * vec4f(1.0, 0.36, 0.12, 0.035)));
      // What the sky and the ground send in: a lot at the top, little under a heavy base.
      let s0 = sunC * lit * (1.0 - 0.45 * exp(-c * 6.0) * ramp(0.9, -0.3, mu)) + over * mix(0.46, 1.25, h) + sunHere * 0.0085 * max(paint.sun.y, 0.0) * (1.0 - 0.6 * h);
      let tr = exp(-c * THICK * least); light += clear * s0 * (1.0 - tr); deep += clear * (1.0 - tr) * t; clear *= tr; t += least;
    }
    // Distant clouds dissolve into the haze.
    if (clear < 0.02) { light /= 1.0 - clear; deep /= 1.0 - clear; clear = 0.0; } var way = t0; if (clear < 1.0) { way = deep / (1.0 - clear); } let far = 1.0 - exp(-pow(way / 34.0, 1.4));
    sky = mix(light + sky * clear, sky, far);
    cover = (1.0 - clear) * (1.0 - far);
  }
  // Between a yellow and a blue sky the mean is green: hold it back, or it leads in the band above a low sun.
  sky.g = mix(sky.g, min(sky.g, 0.500 * (sky.r + sky.b)), 0.8 * (1.0 - cover));
  // At night the air still glows a little, and the city lights the clouds from below.
  // Light that has bounced about high up, long after the sun has left the ground: the blue hour.
  sky += vec3f(0.050, 0.098, 0.165) * (0.35 + 0.65 * sqrt(d.y)) * (1.0 - 0.6 * cover) * ramp(0.16, -0.03, paint.sun.y) * ramp(-0.17, -0.01, paint.sun.y);
  let glow = mix(vec3f(0.0070, 0.0082, 0.0125), vec3f(0.0014, 0.0030, 0.0080), pow(d.y, 0.45));
  sky = max(sky, vec3f(0.0)) * paint.gain + paint.night * mix(glow, vec3f(0.0042, 0.0046, 0.0062), cover);
  textureStore(picture, vec2u(spot), vec4f(sky, 1.0 - cover));
}
