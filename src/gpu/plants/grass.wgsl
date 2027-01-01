// Draws the blades that plants/grow.wgsl found, as the second half of the shader in src/world/grass.ts. Change both together.
#include "lib/world.wgsl"
#include "lib/surface.wgsl"
#include "lib/glsl.wgsl"
#include "plants/blade.wgsl"
@group(0) @binding(0) var<uniform> frame: Frame;
@group(1) @binding(0) var<uniform> ring: Ring;
@group(1) @binding(1) var<storage, read> blades: array<Blade>;
/** To which side, and how far up. At the viewer's feet a blade has two more corners, so that broad leaves are round there. */
const CORNERS = array<vec2f, 12>(vec2f(-1.0, 0.0), vec2f(1.0, 0.0), vec2f(-0.92, 0.26), vec2f(0.92, 0.26), vec2f(-0.70, 0.62), vec2f(0.70, 0.62), vec2f(0.0, 1.0), vec2f(-1.0, 0.0), vec2f(1.0, 0.0), vec2f(-0.75, 0.5), vec2f(0.75, 0.5), vec2f(0.0, 1.0));

struct Tip {
  @builtin(position) at: vec4f, @location(0) way: vec3f, @location(1) before: vec3f, @location(2) normal: vec3f, @location(3) @interpolate(flat) tint: vec3f, @location(4) @interpolate(flat) head: vec4f,
  @location(5) on: vec4f, // how light, across a blade, and across and along a leaf
  @location(6) @interpolate(flat) leafy: f32,
}

fn oval(y: f32) -> f32 { return select(select(select(0.80, 0.72, y < 0.55), 0.66, y < 0.4), 0.12, y < 0.1); }
fn bent(b: Blade, p: vec2f, wind: vec2f) -> vec3f {
  let what = b.look >> 24u; let slim = unpack2x16float(b.slim); let turn = (f32(b.look & 255u) + 0.5) / 256.0 * 6.2832; let r0 = f32((b.look >> 8u) & 255u) / 255.0; let leaf = unpack2x16float(b.leaf).x; let y = p.y; let face = vec2f(cos(turn), sin(turn)); let along = vec2f(-face.y, face.x); let over = unpack2x16float(b.over);
  if (leaf > 0.0) {
    // Oval, on a stem too thin to see. Broad leaves droop at the tip.
    let rises = f32((b.look >> 16u) & 255u) / 170.0; let fern = (what & FERN) != 0u; let side = p.x * oval(y) * leaf * select(1.0, 0.42, (what & (FERN | NARROW)) != 0u); let k = leaf * 2.0 * (y - select(0.0, 0.3, (what & BLOOMS) != 0u)); let push = (wind * 0.5 + over * 0.7) * b.tall;
    return vec3f(along.x * k + face.x * side + push.x, b.tall + rises * k + 0.25 * (r0 - 0.5) * side - select(0.45, 1.25, fern) * leaf * y * y, along.y * k + face.y * side + push.y);
  }
  // A head on a stalk is a loose spindle; a blade keeps its width far up and ends in a point.
  var wide = p.x * slim.y; if ((what & STALK) != 0u) { wide *= select(select(0.55, 0.0, y > 0.9), select(4.2, 6.5, (what & SPIKE) != 0u), y > 0.55 && y < 0.9); }
  var bend = (along * slim.x + wind * select(select(1.0, 0.35, (what & (REED | SPIKE)) != 0u), 0.5, (what & LIMP) != 0u)) * b.tall * y * y + over * b.tall * y * (0.35 + 0.65 * y); if (b.begins > 0.0) { bend += wind * 0.35 * b.begins; }
  return vec3f(face.x * wide + bend.x, b.begins + b.tall * (0.95 * y - 0.38 * min(slim.x, 1.0) * y * y * y) - 0.005, face.y * wide + bend.y);
}

@vertex fn blade(@builtin(vertex_index) v: u32, @builtin(instance_index) i: u32) -> Tip {
  let b = blades[ring.start + i]; let p = CORNERS[v]; let root = vec2f(f32(b.root & 0xffffu), f32(b.root >> 16u)) / 256.0 - 128.0 - fract(frame.eye.xz); let foot = vec3f(root.x, b.y - frame.eye.y, root.y); let leaf = unpack2x16float(b.leaf); let what = b.look >> 24u;
  var o: Tip; o.way = foot + bent(b, p, unpack2x16float(b.wind)); o.before = foot + bent(b, p, unpack2x16float(b.before)) + frame.step; o.at = frame.view * vec4f(o.way, 1.0); o.normal = vec3f(0.0, 1.0, 0.0); o.tint = shown(b.tint); o.head = vec4f(shown(b.head), f32(b.head >> 30u) / 3.0);
  o.on = vec4f(p.y, p.x, 0.0, 0.0); o.leafy = 0.0;
  if (leaf.x > 0.0) {
    // Each leaf catches the light its own way.
    let turn = (f32(b.look & 255u) + 0.5) / 256.0 * 6.2832; let r0 = f32((b.look >> 8u) & 255u) / 255.0; let rises = f32((b.look >> 16u) & 255u) / 170.0; var n = normalize(cross(vec3f(-sin(turn), rises - 0.9 * p.y, cos(turn)), vec3f(cos(turn), 0.25 * (r0 - 0.5), sin(turn)))); if (n.y < 0.0) { n = -n; }
    o.normal = mix(vec3f(0.0, 1.0, 0.0), n, 0.55); o.on = vec4f(leaf.y, 0.0, p.x * oval(p.y), p.y); o.leafy = select(select(select(1.0, 2.0, (what & FERN) != 0u), 0.0, (what & BLOOMS) != 0u), 3.0, (what & UMBEL) != 0u);
  } else if ((what & SPIKE) != 0u) { o.leafy = -1.0; } return o;
}

@fragment fn matter(p: Tip) -> Kept {
  let up = p.on.x; let wx = max(fwidth(p.on.y), 0.001); let wa = max(fwidth(p.on.z), 0.001); let a = abs(p.on.z); let v = (p.on.w - 0.55 * a) * 7.0; let wv = fwidth(v);
  // A frond is cut to the rib into leaflets that point forwards; where they are finer than a point it is whole.
  let q = (p.on.w + 0.35 * a) * 15.0; let wq = fwidth(q); if (p.leafy > 1.5 && p.leafy < 2.5 && abs(fract(q) - 0.5) > 0.36 && a > 0.05 && wq < 0.5) { discard; }
  // A head of cow parsley is many small ones, each of many small flowers; willowherb has its flowers singly round the stem, buds above them.
  let u = vec2f(p.on.z, p.on.w - 0.5) * vec2f(4.0, 4.6); let wu = max(fwidth(u.x), fwidth(u.y)); let o = floor(u); let to = u - o - 0.5 - 0.22 * (sin(o.yx * 2.4 + o) ); let s_ = up * 26.0 + select(0.0, 0.5, p.on.y > 0.0); let ws = fwidth(s_);
  if (p.leafy > 2.5 && wu < 0.9 && length(to) > 0.34 + 0.10 * sin(atan2(to.y, to.x) * 5.0)) { discard; }
  if (p.leafy < -0.5 && up > 0.55 && ws < 0.6 && abs(p.on.y) > 0.22 && abs(fract(s_) - 0.5) > 0.27) { discard; }
  var c = mix(p.tint * mix(0.34, 1.25, up), p.head.rgb, p.head.a * rise(0.66, 0.86, up));
  // A blade is folded along its rib: the rib pale, one half turned to the light.
  if (p.leafy < 0.5) { c *= 1.0 + rise(1.1, 0.25, wx) * (0.26 * rise(0.16 + 0.5 * wx, 0.04, abs(p.on.y)) + 0.13 * clamp(p.on.y / max(wx, 0.10), -1.0, 1.0)); }
  // On a leaf a pale rib, veins running forwards from it, and one half turned a little more to the light; all gone where they are finer than a point.
  else { c *= 1.0 + rise(0.30, 0.06, wa) * (0.34 * rise(0.07 + wa, 0.02, a) + 0.11 * select(-1.0, 1.0, p.on.z > 0.0) * rise(0.0, 0.06 + wa, a) - 0.20 * rise(0.34, 0.5, abs(fract(v) - 0.5)) * rise(0.45, 0.12, wv) * rise(0.02, 0.10, a)); }
  // Blades all stand as level ground does to the light, or they would glitter.
  let s = Surface(c, 1.0, normalize(p.normal), 0.7, 0.0, 0.0, 0.0, 0.15 + 0.85 * up, 1.0, 1.0, vec3f(0.0), GRASS); let was = frame.before * vec4f(p.before, 1.0); let still = frame.before * vec4f(p.way + frame.step, 1.0);
  return keep(s, 0xffffu, still.xy / max(still.w, 1e-3) - was.xy / max(was.w, 1e-3));
}
