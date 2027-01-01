// Cloth as it is worn: folds where a body bends or hangs, seams, and the dark in the hollows. Only the renderer of our own has it: WebGL keeps `crease` of src/game/head.ts alone.
// The sculpted folds do not show by themselves: most light on a person comes from the whole sky, which a fold hardly turns away from. What shows one is the sky its hollow does not see, so every fold here says how deep it lies (`hollow`).
// Needs kinds/body.wgsl for `n3`.

/** `h`: metres above the cloth. `hollow`: 0 on a ridge to 1 down in a fold. */
struct Worn { h: f32, hollow: f32 }
fn folded(a: Worn, b: Worn) -> Worn { return Worn(a.h + b.h, 1.0 - (1.0 - a.hollow) * (1.0 - b.hollow)); }

/** Pleats side by side, for a skirt: `uv` in metres on cloth laid flat, `way` the direction they run in, `wide` from one to the next, `deep` both in metres. Each begins and ends by itself, and they lean against each other. Folds along the contours of a noise, tried first, curl into rings and look like marble. */
fn pleats(uv: vec2f, way: vec2f, wide: f32, deep: f32, seed: f32, much: f32) -> Worn {
  if (much <= 0.01) { return Worn(0.0, 0.0); }
  let d = normalize(way); let along = dot(uv, d); let across = (dot(uv, vec2f(-d.y, d.x)) + (n3(vec3f(uv * 0.42 / wide, seed)) - 0.5) * wide * 1.9) / wide + seed * 0.37; let k = floor(across); let f = across - k;
  let own_ = rise(0.34, 0.72, n3(vec3f(along / (wide * 3.4) + k * 5.3, k * 1.7 + 0.5, seed + 4.0))) * much; let skew = pow(f, 0.72); let v = 1.0 - abs(2.0 * skew - 1.0); let dip = v * v * (3.0 - 2.0 * v);
  return Worn((0.35 * sin(6.2831853 * f + 2.4) * dip - dip) * deep * own_, rise(0.45, 1.0, v) * own_);
}
fn bell(d: f32, wide: f32) -> f32 { return exp(-d * d / (wide * wide)); }

/** A row of stitches beside a seam, `d` metres from it, the thread crossing at `along`. */
fn stitched(d: f32, along: f32, px: f32) -> f32 { return rise(0.0011 + px, 0.0004, abs(d)) * mix(0.5, step(0.35, fract(along * 330.0)), rise(0.0016, 0.0006, px)) * rise(0.004, 0.0015, px); }
/** A seam: a groove `d` metres away that gathers the cloth beside it a little. */
fn seam(d: f32, px: f32) -> Worn { let g = rise(0.0030 + px, 0.0006, abs(d)) * min(1.0, 0.0030 / max(px, 1e-5)); return Worn(-0.0011 * g, 0.55 * g); }

/** One fold, from where the cloth is held or pinched, `a`, to where it runs out, `b`, both in metres on the cloth laid flat: sharp at its origin, broader and shallower on the way, bent sideways by `bow`. Each fold of a garment is laid by hand where it has a cause; folds spread by rule over the whole cloth looked like worms. */
fn tuck(p: vec2f, a: vec2f, b: vec2f, bow: f32, wide: f32, deep: f32) -> Worn {
  let way = b - a; let long = length(way); let u = way / long; let t = dot(p - a, u) / long; if (t < -0.15 || t > 1.05) { return Worn(0.0, 0.0); }
  let s = saturate(t); let w = wide * (0.55 + 0.95 * s); let c = (dot(p - a, vec2f(-u.y, u.x)) - bow * 4.0 * s * (1.0 - s)) / w; if (abs(c) > 3.6) { return Worn(0.0, 0.0); }
  let held = rise(-0.15, 0.14, t) * rise(1.05, 0.35, t); let x = select(c * 1.35, c * 0.75, c > 0.0); let dip = exp(-x * x); return Worn((0.50 * exp(-(c - 1.9) * (c - 1.9)) - dip) * deep * held, dip * held * 0.9);
}
/** A little chance for each fold of each person: no two lie alike. */
fn lot(seed: f32, k: f32) -> f32 { return fract(sin(seed * 12.9898 + k * 78.233) * 43758.5453); }
fn astray(seed: f32, k: f32) -> vec2f { return (vec2f(lot(seed, k), lot(seed, k + 31.0)) - 0.5) * 0.034; }

/** How far round a limb or the trunk, metres, from its front or back: the two sides mirror each other at the side seam. */
fn round_(x: f32, z: f32, r: f32) -> f32 { return atan2(x, abs(z) + 0.012) * r; }

/** Folds of what hangs on the trunk, standing. They run from the armpits, hang from the shoulder blades and gather at the waist; between them the cloth is smooth. `pit`: how far out and how high the shoulder is; `loose`: how deep; `heavy`: 0 for thin cloth to 1 for a thick coat, which has few folds, all broad. */
fn trunkFolds(q: vec3f, pit: vec2f, loose: f32, heavy: f32, seed0: f32) -> Worn {
  let behind = q.z < 0.0; let seed = seed0 + select(0.0, 3.0, behind) + select(0.0, 7.0, q.x < 0.0); let p = vec2f(round_(abs(q.x), q.z, 0.165), pit.y - q.y); let arm = vec2f(0.215, 0.125); let w = mix(0.0085, 0.0170, heavy); let d = 0.0052 * loose * mix(1.0, 1.35, heavy);
  var f = tuck(p, arm, select(vec2f(0.105, 0.215), vec2f(0.085, 0.235), behind) + astray(seed, 1.0), 0.010, w, d);
  f = folded(f, tuck(p, arm + vec2f(0.006, 0.040), vec2f(0.125, 0.330) + astray(seed, 2.0), 0.014, w * 1.5, d * 0.85));
  // At the waist the cloth is too long for the body: it sinks and folds in from the sides.
  f = folded(f, tuck(p, vec2f(0.235, 0.395), vec2f(0.075, 0.440) + astray(seed, 3.0), -0.012, w * 1.3, d * 0.95 * mix(0.55, 1.0, lot(seed, 4.0))));
  if (behind) { let k = mix(0.15, 0.55, lot(seed, 9.0)); let b = tuck(p, vec2f(0.084 + 0.02 * lot(seed, 10.0), 0.150), vec2f(0.050, mix(0.37, 0.50, lot(seed, 15.0))) + astray(seed, 5.0), 0.010, w * 1.35, d); f = folded(f, Worn(b.h * k, b.hollow * k)); } // from the shoulder blade
  if (heavy < 0.5) {
    f = folded(f, tuck(p, vec2f(0.230, 0.455), vec2f(0.105, 0.475) + astray(seed, 6.0), 0.006, w * 0.9, d * 0.75 * lot(seed, 7.0)));
    if (!behind) { f = folded(f, tuck(p, vec2f(0.150, 0.030), vec2f(0.085, 0.130) + astray(seed, 8.0), -0.006, w * 1.1, d * 0.45)); } // from the point of the shoulder
  } return f;
}
/** Of a sleeve, `down` metres from the shoulder: one from the armpit, two or three in the crook of the elbow, a small one above the cuff. `mid`: where the middle of the arm is. */
fn sleeveFolds(q: vec3f, mid: f32, down: f32, loose: f32, heavy: f32, seed0: f32) -> Worn {
  let seed = seed0 + select(0.0, 7.0, q.x < 0.0); let crook = q.z > -0.02; let p = vec2f(round_(abs(q.x) - mid, q.z + 0.02, 0.05), down); let w = mix(0.0070, 0.0125, heavy); let d = 0.0046 * loose;
  var f = tuck(p, vec2f(-0.072, 0.060), vec2f(0.030, 0.130) + astray(seed, 11.0) * 0.6, 0.006, w * 1.3, d * 0.8);
  if (crook) { f = folded(f, tuck(p, vec2f(-0.070, 0.262), vec2f(0.055, 0.286) + astray(seed, 12.0) * 0.5, 0.006, w, d)); f = folded(f, tuck(p, vec2f(0.070, 0.322), vec2f(-0.045, 0.300) + astray(seed, 13.0) * 0.5, 0.005, w * 1.2, d * 0.8)); }
  return folded(f, tuck(p, vec2f(0.070, 0.455), vec2f(-0.050, 0.475) + astray(seed, 14.0) * 0.4, -0.004, w * 1.1, d * 0.7));
}
/** Of trousers: drawn from the crotch over the thigh, under the seat, in the hollow of the knee, and where they rest on the shoe. The thigh itself stays smooth. */
fn legFolds(q: vec3f, loose: f32, seed0: f32) -> Worn {
  let behind = q.z < 0.0; let seed = seed0 + select(0.0, 3.0, behind) + select(0.0, 7.0, q.x < 0.0); let X = abs(q.x); let p = vec2f(round_(X - 0.098, q.z, 0.075), q.y); let h = vec2f(X, q.y); let w = 0.0085; let d = 0.0046 * loose; var f = Worn(0.0, 0.0);
  if (q.y > 0.68) {
    if (behind) { f = tuck(h, vec2f(0.022, 0.815), vec2f(0.135, 0.838) + astray(seed, 21.0) * 0.6, -0.008, w * 1.5, d); }
    else { f = tuck(h, vec2f(0.020, 0.850), vec2f(0.125, 0.905) + astray(seed, 22.0) * 0.6, 0.006, w, d); f = folded(f, tuck(h, vec2f(0.022, 0.835), vec2f(0.140, 0.845) + astray(seed, 23.0) * 0.6, 0.010, w * 1.3, d * 0.8)); }
    return f;
  }
  if (q.y > 0.40) { let k = select(0.45, 1.0, behind); f = tuck(p, vec2f(-0.110, 0.552), vec2f(0.050, 0.530) + astray(seed, 24.0) * 0.5, 0.008, w, d * k); return folded(f, tuck(p, vec2f(0.112, 0.500), vec2f(-0.040, 0.518) + astray(seed, 25.0) * 0.5, 0.008, w * 1.3, d * k * 0.9)); }
  f = tuck(p, vec2f(-0.105, 0.150), vec2f(0.070, 0.128) + astray(seed, 26.0) * 0.5, 0.008, w * 1.1, d); f = folded(f, tuck(p, vec2f(0.110, 0.108), vec2f(-0.060, 0.088) + astray(seed, 27.0) * 0.4, 0.007, w * 1.3, d * 1.1));
  return folded(f, tuck(p, vec2f(-0.100, 0.222), vec2f(0.030, 0.196) + astray(seed, 28.0) * 0.5, 0.006, w, d * 0.5));
}
/** What the folds leave of the sky and of the sun, and the cloth a little darker in them, for light that is thrown about inside takes its colour. */
fn worn(q: Surface, w: Worn) -> Surface { var s = q; let d = saturate(w.hollow); s.open *= 1.0 - 0.42 * d; s.shade *= 1.0 - 0.25 * d; s.colour *= mix(vec3f(1.0), 0.72 + 0.28 * s.colour, d * 0.35); return s; }
