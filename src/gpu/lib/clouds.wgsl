// The shade of clouds on the ground, as CLOUD_SHADE in src/world/sunShadow.ts: whole blocks at a time.
fn cloudHash(q: vec2f) -> f32 { var p = fract(q * vec2f(0.1031, 0.1030) + 0.37); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x * 7.0); }
fn cloudNoise(p: vec2f) -> f32 { let i = floor(p); var f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(cloudHash(i), cloudHash(i + vec2f(1.0, 0.0)), f.x), mix(cloudHash(i + vec2f(0.0, 1.0)), cloudHash(i + 1.0), f.x), f.y); }
fn cloudShade(place: vec2f) -> f32 { let p = place + 210.0; let n = 0.62 * cloudNoise(p / 310.0) + 0.26 * cloudNoise(p / 120.0 + 7.3) + 0.12 * cloudNoise(p / 48.0 + 3.1); return 1.0 - 0.80 * smoothstep(0.55, 0.68, n); }
