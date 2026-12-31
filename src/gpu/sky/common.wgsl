// Small things that GLSL has and WGSL has not, or has otherwise.
/** As `smoothstep` in GLSL, also where it falls instead of rising: WGSL does not promise that for its own. */
fn ramp(a: f32, b: f32, x: f32) -> f32 { let t = saturate((x - a) / (b - a)); return t * t * (3.0 - 2.0 * t); }
/** Remainder that stays above zero, as `mod` in GLSL; `%` keeps the sign. */
fn wrapped(p: vec3f, n: f32) -> vec3f { return p - n * floor(p / n); }
fn luma(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }
/** An even pattern of dots that moves on with `k`, 0 to 1. */
fn ign(p: vec2f, k: f32) -> f32 { return fract(52.9829189 * fract(dot(p + 5.588238 * k, vec2f(0.06711056, 0.00583715)))); }
