// What the page writes about the picture and the things in it: `write()` in index.ts, `place()` and `row()` in adapter.ts.
struct Frame {
  view: mat4x4f, // from metres round the eye to the picture
  eye: vec3f, time: f32,
  sun: vec3f, exposure: f32,
  light: vec3f, haze: f32,
  sky: vec3f, dark: f32,
  low: vec3f, swap: f32,
  close: f32, half0: f32, half1: f32, count: f32, // of frames so far, for noise that changes
  across: vec3f, shades: f32, // the way the eye looks, to the right and up, for the sky behind all; how far off a tree's model gives its shade, further its picture
  up: vec3f, blended: f32, ahead: vec3f, mist: f32,
  sides: array<vec4f, 4>, // the four sides of what is in view, looking inwards; w: how far within them the eye is
  before: mat4x4f, // `view` of the frame before, without its shake
  step: vec3f, dt: f32, // how far the eye has come since; seconds
  size: vec4f, // of the picture as it is drawn, in points, and 1 over that
  shake: vec2f, cut: f32, lamps: f32, // the shift of this frame in -1 to 1; 1 if nothing of the frame before can be used; street lamps, 0 to 1
  seat: vec3f, level: f32, gaze: vec3f, bank: f32, // bank of fog, per metre; for the view from below the water (mirror.ts): from the eye the shadows are laid round to this one, below which height nothing is drawn, and where the former looks
  melts: vec4f, // x: at which share of its distance a tree begins to melt into its picture (lean.ts); y: 1 where homes show curtains and blinds by day (kinds/homes.wgsl), 0 on Low; the rest is free
}
/** A ring of the sun's shadow is drawn: `view` and `sides` of its `Frame` are the ring's, all else the picture's. */
override SHADE = false;
/** The view from below the water is drawn. */
override MIRROR = false;
/** Things thinner than a point are laid over the picture: `Go.thin`. */
override THIN = false;
struct Thing { x: vec4f, y: vec4f, z: vec4f, tint: vec4f }
#include "lib/look.wgsl"
const MAPPED = 1u; const CUT = 2u; const PAINTED = 4u; const TINTED = 8u; const LEAFY = 16u; const FINE = 32u; const COARSE = 64u; const ROUGH = 128u; const ONE = 256u; const LAND = 512u; const ALWAYS = 1024u; const LOOSE = 2048u; const FRONTS = 4096u;
const STILL = 0u; const SKIN = 1u; const TWIG = 2u; const PICTURE = 3u;
fn familyOf(l: Look) -> u32 { return l.flags >> 16u; }

fn origin(t: Thing) -> vec3f { return vec3f(t.x.w, t.y.w, t.z.w); }
fn turnedBy(t: Thing, p: vec3f) -> vec3f { return vec3f(dot(t.x.xyz, p), dot(t.y.xyz, p), dot(t.z.xyz, p)); }
fn sizeOf(t: Thing) -> f32 { let a = vec3f(t.x.x, t.y.x, t.z.x); let b = vec3f(t.x.y, t.y.y, t.z.y); let c = vec3f(t.x.z, t.y.z, t.z.z); return sqrt(max(dot(a, a), max(dot(b, b), dot(c, c)))); }

// Each plant changes at its own distance, so a whole row never switches at once.
fn ownWay(at: vec3f) -> f32 { return 0.85 + 0.3 * fract(at.x * 7.31 + at.z * 3.17); }
fn asPicture(at: vec3f) -> f32 { let s = frame.swap * ownWay(at); return smoothstep(s * frame.melts.x, s * 1.04, distance(at.xz, frame.eye.xz)); }
/** Share of a tree's shade that its model gives. */
fn asShade(at: vec3f) -> f32 { let s = frame.shades * ownWay(at); return smoothstep(s, s * 0.82, distance(at.xz, frame.eye.xz)); }
fn asFine(at: vec3f) -> f32 { let s = frame.close * ownWay(at) + 0.001; return 1.0 - smoothstep(s * 0.5, s, distance(at.xz, frame.eye.xz)); }
/** From the eye to a point of the picture (in points from the top left) at a depth. */
fn wayTo(at: vec2f, depth: f32) -> vec3f { let q = (at * frame.size.zw * 2.0 - 1.0) * vec2f(1.0, -1.0) - frame.shake; return (frame.ahead + frame.across * q.x + frame.up * q.y) * (0.2 / depth); }
