// Which clusters a view sees. First thing by thing, 64 to a chunk; what a thing has to draw goes straight into the list of its slot, or, if it is much, in pieces of 64 to a second pass.
#include "lib/world.wgsl"
#include "lib/twigs.wgsl"
struct Chunk { look: u32, first: u32, many: u32, slot: u32 }
/** A draw: the first four numbers are its arguments. `base` is where its list of visible clusters begins; `fix`: every cluster has a place of its own there, so that the order never changes (for glass); `room`: how many there may be, whatever the numbers of the shapes say. */
struct Slot { corners: u32, count: atomic<u32>, a: u32, b: u32, base: u32, fix: u32, room: u32, d: u32, indices: atomic<u32>, once: u32, start: u32, e: u32, f: u32, g: u32, h: u32, i: u32 }
@group(0) @binding(0) var<uniform> frame: Frame;
@group(0) @binding(2) var places: texture_2d<f32>;
@group(1) @binding(0) var<storage, read> things: array<Thing>;
@group(1) @binding(1) var<storage, read> looks: array<Look>;
@group(1) @binding(2) var<storage, read> clusters: array<vec4u>;
@group(1) @binding(3) var<storage, read> chunks: array<Chunk>;
@group(1) @binding(4) var<storage, read_write> pieces: array<vec4u>;
@group(1) @binding(5) var<storage, read_write> visible: array<vec2u>;
@group(1) @binding(6) var<storage, read_write> slots: array<Slot>;
@group(1) @binding(7) var<storage, read_write> crew: array<atomic<u32>, 4>;

const NONE = 0xffffffffu;
/** What is moved by a shader (leaves in the wind, boats, doors) stays within this many metres of its ball. */
const SLACK = 0.4;
fn seen(way: vec3f, r: f32) -> bool { for (var k = 0; k < 4; k++) { if (dot(frame.sides[k].xyz, way) + frame.sides[k].w < -r) { return false; } } return true; }
fn ballSeen(t: Thing, ball: vec4f) -> bool { return seen(turnedBy(t, ball.xyz) + (origin(t) - frame.eye), ball.w * sizeOf(t) + SLACK); }

fn thingSeen(l: Look, t: Thing) -> bool {
  let at = origin(t); let family = familyOf(l);
  if (SHADE && (family == TWIG || (l.flags & FINE) != 0u || (family == PICTURE && asShade(at) >= 1.0) || ((l.flags & COARSE) != 0u && asShade(at) <= 0.0))) { return false; }
  if (family == TWIG) { return asFine(at) > 0.0; }
  if (family == PICTURE) { if (!SHADE && asPicture(at) <= 0.0) { return false; } return ballSeen(t, vec4f(0.0, l.ball.y, 0.0, l.ball.w + length(l.ball.xz))); }
  if ((l.flags & FINE) != 0u && asFine(at) <= 0.0) { return false; }
  if (!SHADE && (l.flags & COARSE) != 0u && max(asPicture(at), asFine(at)) >= 1.0) { return false; }
  return (l.flags & ALWAYS) != 0u || family == SKIN || ballSeen(t, l.ball);
}
fn clusterSeen(l: Look, t: Thing, c: u32, i: u32) -> bool {
  let family = familyOf(l); if ((l.flags & ALWAYS) != 0u || family == SKIN || family == PICTURE) { return true; }
  let ball = bitcast<vec4f>(clusters[(l.head + c) * 3u + 1u]); if (family != TWIG) { return ballSeen(t, ball); } if (l.own[0].y < 0.5) { return true; }
  // A twig reaches about as far from its foot as its shape does from zero.
  let foot = textureLoad(places, twigCell(twigRow(i, l.own[0].xy)), 0); return seen(turnedBy(t, foot.xyz) + (origin(t) - frame.eye), (length(ball.xyz) + ball.w) * foot.w * sizeOf(t) + SLACK);
}
fn put(look: u32, l: Look, slot: u32, c: u32, i: u32, ok: bool) {
  if (slots[slot].fix != 0u) { let n = i * l.clusters + c; if (n < slots[slot].room) { visible[slots[slot].base + n] = select(vec2u(NONE), vec2u(look | (c << 16u), i), ok); } return; }
  if (!ok) { return; } let s = slot + min(clusters[(l.head + c) * 3u + 2u].w, 3u); let n = atomicAdd(&slots[s].count, 1u);
  if (n < slots[s].room) { visible[slots[s].base + n] = vec2u(look | (c << 16u), i); } else { atomicSub(&slots[s].count, 1u); }
}
fn workOf(l: Look, t: u32) -> u32 { return min(l.per, l.count - t * l.per) * l.clusters; }

@compute @workgroup_size(64) fn things_(@builtin(workgroup_id) w: vec3u, @builtin(local_invocation_index) n: u32) {
  let c = chunks[w.x]; if (n >= c.many) { return; } let l = looks[c.look]; let k = c.first + n; let t = things[l.first + k]; let fix = slots[c.slot].fix != 0u;
  if (!fix && !thingSeen(l, t)) { return; } let work = workOf(l, k);
  if (work <= 4u) { for (var j = 0u; j < min(work, 4u); j++) { let i = k * l.per + j / l.clusters; put(c.look, l, c.slot, j % l.clusters, i, (!fix || thingSeen(l, t)) && clusterSeen(l, t, j % l.clusters, i)); } return; }
  for (var p = 0u; p < min((work + 63u) / 64u, 65535u); p++) { let at = atomicAdd(&crew[0], 1u); if (at < arrayLength(&pieces)) { pieces[at] = vec4u(c.look, k, p, c.slot); } else { atomicSub(&crew[0], 1u); } }
}
@compute @workgroup_size(64) fn pieces_(@builtin(workgroup_id) w: vec3u, @builtin(local_invocation_index) n: u32) {
  let p = pieces[w.x]; let l = looks[p.x]; let j = p.z * 64u + n; if (j >= workOf(l, p.y)) { return; }
  let t = things[l.first + p.y]; let c = j % l.clusters; let i = p.y * l.per + j / l.clusters; put(p.x, l, p.w, c, i, clusterSeen(l, t, c, i));
}
