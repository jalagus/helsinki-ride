// The noise most made things are aged with: `NOISE_GLSL` in src/world/propKit.ts. `grit` gives each cell its own number, `cloud` blends them.
fn grit(p0: vec3f) -> f32 { var p = p0; p = fract(p * vec3f(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
fn cloud(p: vec3f) -> f32 { let i = floor(p); var f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(grit(i), grit(i + vec3f(1.0, 0.0, 0.0)), f.x), mix(grit(i + vec3f(0.0, 1.0, 0.0)), grit(i + vec3f(1.0, 1.0, 0.0)), f.x), f.y), mix(mix(grit(i + vec3f(0.0, 0.0, 1.0)), grit(i + vec3f(1.0, 0.0, 1.0)), f.x), mix(grit(i + vec3f(0.0, 1.0, 1.0)), grit(i + vec3f(1.0, 1.0, 1.0)), f.x), f.y), f.z); }
