// How much of the sky a place sees, and the light that what stands around throws back: read by the light pass and glass, and by whoever works them out. As `PARS` in src/world/skyView.ts. maps/open.ts and maps/flow.ts make what is read here.
struct Open { mid: vec2f, half: f32, on: f32, at: vec2f, flow: f32, gain: f32, ground: vec3f } // middle and half width of the square that is known; middle of the block of thrown light, whether there is one, and its strength; what the sky's own light takes the ground to send up (not `heaven.below`, which is what one sees there)
/** Points across the block of thrown light, metres between points, and heights above the ground, as FLOW, STEP and LEVELS in skyView.ts. */
const FLOW = 128.0; const GRID = 4.0;
fn stepOf(h: f32, a: f32, b: f32) -> f32 { return saturate((h - a) / (b - a)); }
/** Which of the heights, 0 to 5. */
fn levelOf(h: f32) -> f32 { return stepOf(h, 0.6, 4.0) + stepOf(h, 4.0, 9.0) + stepOf(h, 9.0, 16.0) + stepOf(h, 16.0, 26.0) + stepOf(h, 26.0, 45.0); }
/** Light held as its mean from all round and, times its direction, which way it comes from, by colour. */
struct Flow { mean: vec3f, r: vec3f, g: vec3f, b: vec3f, real: f32 }
/** Red, green and blue lie above each other in one block of six levels each: the pictures a pass may read are few. */
fn flowIn(block: texture_3d<f32>, by: sampler, uv: vec2f, level: f32) -> Flow {
  let z = clamp(level, 0.0, 5.0) + 0.5; let r = textureSampleLevel(block, by, vec3f(uv, z / 18.0), 0.0); let g = textureSampleLevel(block, by, vec3f(uv, (z + 6.0) / 18.0), 0.0); let b = textureSampleLevel(block, by, vec3f(uv, (z + 12.0) / 18.0), 0.0);
  return Flow(vec3f(r.x, g.x, b.x), r.yzw, g.yzw, b.yzw, 1.0);
}
fn along(f: Flow, d: vec3f) -> vec3f { return vec3f(dot(f.r, d), dot(f.g, d), dot(f.b, d)); }
