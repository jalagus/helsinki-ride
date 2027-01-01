// A blade of grass, or a leaf of clover, herb or bilberry, as plants/grow.wgsl leaves it for plants/grass.wgsl: 48 bytes.
struct Blade {
  root: u32, // x and z in 1/256 m from 128 m before the whole metre the eye is in
  y: f32, // the ground there
  tall: f32, begins: f32, // how high it is, and how far up its stem it begins
  slim: u32, // how far it leans over (share of its length) and half its width: half floats
  look: u32, // 8 bits each: which way it faces, a number of its own, how steeply a leaf rises (of 1.5), and what it is (below)
  leaf: u32, // half the length of a broad leaf or 0, and how light it is; half floats
  over: u32, // pushed over by an edge or by feet
  tint: u32, head: u32, // square roots, 10 bits each; top bits of `head`: how much of one it has
  wind: u32, before: u32, // now, and a frame ago; half floats
}
const STALK = 1u; const BLOOMS = 2u; const REED = 4u; const FERN = 8u; const SPIKE = 16u; const NARROW = 32u; const LIMP = 64u; const UMBEL = 128u; // a stem that gives way to the wind as its flower does
fn stored(c: vec3f) -> u32 { let q = vec3u(sqrt(saturate(c)) * 1023.0 + 0.5); return q.x | (q.y << 10u) | (q.z << 20u); }
fn shown(w: u32) -> vec3f { let c = vec3f(f32(w & 1023u), f32((w >> 10u) & 1023u), f32((w >> 20u) & 1023u)) / 1023.0; return c * c; }
/** A ring of blades: metres between plants, where it begins and ends, and the spacing of the nearest ring; plants a side, blades to a plant, where in the list its blades go and how many may, and by which of the two draws. */
struct Ring { step: f32, begins: f32, ends: f32, first: f32, side: u32, blades: u32, start: u32, most: u32, list: u32 }
