// What WGSL lacks or takes more strictly than GLSL, from which most shaders were brought over.
/** What is left of `x` after whole `n`s, never below 0 (`%` goes below). Whole numbers come out whole on every card. */
fn wrap1(x: f32, n: f32) -> f32 { return x - n * floor(x / n); }
fn wrap2(x: vec2f, n: vec2f) -> vec2f { return x - n * floor(x / n); }
fn wrap3(x: vec3f, n: vec3f) -> vec3f { return x - n * floor(x / n); }
/** `smoothstep` that may also fall, from 1 at `b` to 0 at `a`: WGSL's own promises nothing then. */
fn rise(a: f32, b: f32, x: f32) -> f32 { let t = saturate((x - a) / (b - a)); return t * t * (3.0 - 2.0 * t); }
fn rise2(a: vec2f, b: vec2f, x: vec2f) -> vec2f { let t = saturate((x - a) / (b - a)); return t * t * (3.0 - 2.0 * t); }
fn rise3(a: vec3f, b: vec3f, x: vec3f) -> vec3f { let t = saturate((x - a) / (b - a)); return t * t * (3.0 - 2.0 * t); }
