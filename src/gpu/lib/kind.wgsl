// What every kind has around it: the corners come from the heap, each family finds its place, and what `surface()` of the kind answers is kept for the light pass, or, for glass, lit at once.
// A kind includes this, declares its own pictures in group 2, and writes `fn surface(p: Point) -> Surface`. See docs/webgpu.md, "How to add a part".
@group(0) @binding(0) var<uniform> frame: Frame;
@group(0) @binding(1) var smooth_: sampler; // wraps round, blends between points and sizes
@group(0) @binding(2) var places: texture_2d<f32>;
@group(1) @binding(0) var<storage, read> things: array<Thing>;
@group(1) @binding(1) var<storage, read> looks: array<Look>;
@group(1) @binding(2) var<storage, read> clusters: array<vec4u>;
@group(1) @binding(3) var<storage, read> visible: array<vec2u>;
@group(3) @binding(0) var<uniform> own: vec4u; // where the list of this draw begins
#include "lib/world.wgsl"
#include "lib/heap.wgsl"
#include "lib/twigs.wgsl"
#include "lib/surface.wgsl"
#include "lib/dots.wgsl"
#include "lib/light.wgsl"
#unless moved "lib/unmoved.wgsl"
#unless holes "lib/unholed.wgsl"
#unless laid "lib/unlaid.wgsl"
#unless shaped "lib/unshaped.wgsl"

/** Corners come by number from lists written by passes/lists.wgsl, instead of a cluster an instance. */
override LISTS = false;

/** A corner as it was packed; `more` is where what only its family has begins, `a` where the corner does. */
struct Corner { a: u32, some: bool, plain: bool, look: u32, i: u32, at: vec3f, normal: vec3f, colour: vec3f, uv: vec2f, more: u32, wall: vec4f, own: vec4f }

fn corner(v: u32, k: u32) -> Corner {
  var o: Corner; var e: vec2u; if (LISTS) { e = visible[v >> 8u]; } else { e = visible[own.x + k]; } if (e.x == 0xffffffffu) { return o; }
  o.look = e.x & 0xffffu; o.i = e.y; let c = clusterAt(looks[o.look].head + (e.x >> 16u)); var n = v & 255u; if (!LISTS) { if (v >= c.many * 3u) { return o; } n = cornerOf(c, v); }
  let a = c.corners + n * c.stride; let p = word(a); let q = word(a + 1u); let r = word(a + 2u); o.some = true; o.a = a;
  o.at = c.start + vec3f(f32(p & 0xffffu), f32(p >> 16u), f32(q & 0xffffu)) * c.step; o.normal = unfold(unpack4x8snorm(q >> 16u).xy); let k4 = unpack4x8unorm(r); o.colour = k4.rgb * k4.rgb; o.plain = k4.a > 0.5; o.more = a + 3u;
  if ((c.has & 3u) != 0u) { let t = word(a + 3u); if ((c.has & 2u) != 0u) { o.uv = unpack2x16float(t); } else { o.uv = unpack2x16unorm(t); } o.more++; }
  if ((c.has & 4u) != 0u) { let s = word(o.more + 4u); o.wall = vec4f(number(o.more), number(o.more + 1u), number(o.more + 2u), number(o.more + 3u)); o.own = vec4f(f32(s & 0xffffu), f32(s >> 16u), number(o.more + 5u), 0.0); o.more += 6u; }
  if ((c.has & 8u) != 0u) { let s = unpack4x8unorm(word(o.more)); o.wall = vec4f(s.xyz, 0.0); o.own = vec4f(round(s.w * 255.0), 0.0, 0.0, 0.0); o.more++; }
  if ((c.has & 16u) != 0u) { let s = word(o.more); o.wall = vec4f(f32(s & 0xffffu) / 65535.0, number(o.more + 1u), number(o.more + 2u), 1.0); o.own.x = f32(s >> 16u); o.more += 3u; } // wood: share of the way round, metres along, radius; which bark, + 8 on a trunk, + 16 for a leaf
  if ((c.has & 32u) != 0u) { o.wall = vec4f(unpack2x16float(word(o.more)), 0.0, 0.0); o.more++; } // how far beside its stem
  if ((c.has & 64u) != 0u) { o.normal = unfold(unpack2x16snorm(word(o.more))); o.more++; }
  return o;
}
/** Where the j-th list of its kind (`READS` in adapter.ts, those of `MINE` in cluster.ts) begins for a corner; 0 if it has none. */
fn listOf(c: Corner, j: u32) -> u32 { let o = (looks[c.look].lists >> (6u * j)) & 63u; return select(c.a + o, 0u, o == 63u); }
/** The k-th number of that list, and for lists of halves the first four. */
fn mine(c: Corner, j: u32, k: u32) -> f32 { let a = listOf(c, j); if (a == 0u) { return 0.0; } return number(a + k); }
fn mineHalf(c: Corner, j: u32) -> vec4f { let a = listOf(c, j); if (a == 0u) { return vec4f(0.0); } return vec4f(unpack2x16float(word(a)), unpack2x16float(word(a + 1u))); }
/** The j-th row of numbers of the piece (`PIECES` in adapter.ts), now or in the picture before. */
fn piece(c: Corner, j: u32, was: bool) -> vec4f { let l = c.look; return row(select(looks[l].bones, looks[l].wasBones, was) + c.i * 4u + j); }
fn number(a: u32) -> f32 { return bitcast<f32>(word(a)); }

fn thingOf(c: Corner) -> Thing { let l = c.look; return things[looks[l].first + c.i / looks[l].per]; }
/** The way from the eye: the place is taken off first, so that nothing shivers far from the middle of the world. */
fn placed(t: Thing, p: vec3f) -> vec3f { return turnedBy(t, p) + (origin(t) - frame.eye); }
fn turned(t: Thing, n: vec3f) -> vec3f {
  let a = vec3f(t.x.x, t.y.x, t.z.x); let b = vec3f(t.x.y, t.y.y, t.z.y); let c = vec3f(t.x.z, t.y.z, t.z.z);
  // Of length 1 at every corner, as in WebGL: else the corners of a stretched thing would not weigh alike across its faces.
  let o = a * (n.x / max(dot(a, a), 1e-12)) + b * (n.y / max(dot(b, b), 1e-12)) + c * (n.z / max(dot(c, c), 1e-12)); return o / max(length(o), 1e-12);
}
fn painted(c: Corner, t: Thing) -> vec3f { let f = looks[c.look].flags; var k = looks[c.look].colour.rgb; if ((f & PAINTED) != 0u) { k *= c.colour; } if ((f & TINTED) != 0u && !c.plain) { k *= t.tint.rgb; } return k; }

/** `still`: from the eye to where the corner is; `stood`: from the eye of the picture before to where it was; both without wind. */
fn point(c: Corner, t: Thing, still: vec3f, stood: vec3f, normal: vec3f, colour: vec3f) -> Point {
  let way = still + moved(c, t, still, frame.time); var was = stood; if (!SHADE) { was += moved(c, t, still, frame.time - frame.dt); }
  return laid(c, t, Point(frame.view * vec4f(way, 1.0), way, normal, colour, c.uv, c.wall, c.own, way + frame.eye, was, 1.0, c.look));
}
const NOWHERE = Point(vec4f(0.0, 0.0, 0.0, 1.0), vec3f(0.0), vec3f(0.0, 1.0, 0.0), vec3f(0.0), vec2f(0.0), vec4f(0.0), vec4f(0.0), vec3f(0.0), vec3f(0.0), 0.0, 0u);

@vertex fn still(@builtin(vertex_index) v: u32, @builtin(instance_index) k: u32) -> Point {
  let c = corner(v, k); if (!c.some) { return NOWHERE; } let flags = looks[c.look].flags; let t = thingOf(c); let s = shaped(c, t, false); let now = placed(t, s.at); var stood = now + frame.step;
  if (goes(c.look)) { let u = thingWas(c); stood = placed(u, shaped(c, u, true).at) + frame.step; } var p = point(c, t, now, stood, turned(t, s.normal), painted(c, t));
  if ((flags & ONE) != 0u) { p.place = origin(t); }
  if ((flags & (FINE | COARSE)) != 0u) { let at = origin(t); let fine = asFine(at); if ((flags & FINE) != 0u) { p.share = fine; } else if (SHADE) { p.share = asShade(at); } else { p.share = max(asPicture(at), fine); } }
  return p;
}
@vertex fn skin(@builtin(vertex_index) v: u32, @builtin(instance_index) k: u32) -> Point {
  let c = corner(v, k); if (!c.some) { return NOWHERE; } let t = thingOf(c); let b = bentBy(c, looks[c.look].bones); let now = placed(t, b.at); var stood = now + frame.step;
  if (goes(c.look)) { stood = placed(thingWas(c), bentBy(c, looks[c.look].wasBones).at) + frame.step; } return point(c, t, now, stood, turned(t, b.normal), painted(c, t));
}
fn row(i: u32) -> vec4f { switch (i & 3u) { case 0u: { return things[i >> 2u].x; } case 1u: { return things[i >> 2u].y; } case 2u: { return things[i >> 2u].z; } default: { return things[i >> 2u].tint; } } }
/** Has its thing moved since the picture before, or its bones, or its pieces? */
fn goes(l: u32) -> bool { return !SHADE && (looks[l].was != looks[l].first || looks[l].wasBones != looks[l].bones); }
fn thingWas(c: Corner) -> Thing { let l = c.look; return things[looks[l].was + c.i / looks[l].per]; }
struct Bent { at: vec3f, normal: vec3f }
/** By up to four bones, whose rows begin at `from`: three a bone, counted in rows; four rows to a thing. */
fn bentBy(c: Corner, head: u32) -> Bent {
  let joints = word(c.more); let weights = unpack4x8unorm(word(c.more + 1u)); var o = Bent(vec3f(0.0), vec3f(0.0)); let p = vec4f(c.at, 1.0); let q = vec4f(c.normal, 0.0);
  for (var j = 0u; j < 4u; j++) { if (weights[j] > 0.0) { let b = head + ((joints >> (8u * j)) & 255u) * 3u; let x = row(b); let y = row(b + 1u); let z = row(b + 2u); o.at += vec3f(dot(x, p), dot(y, p), dot(z, p)) * weights[j]; o.normal += vec3f(dot(x, q), dot(y, q), dot(z, q)) * weights[j]; } } return o;
}
/** One twig many times over: its places come from the table, and each tree's own numbers hold for all of them. */
@vertex fn twig(@builtin(vertex_index) v: u32, @builtin(instance_index) k: u32) -> Point {
  let c = corner(v, k); if (!c.some) { return NOWHERE; } let t = thingOf(c); let at = origin(t); let fine = asFine(at); let foot_ = vec4f(number(c.more), number(c.more + 1u), number(c.more + 2u), number(c.more + 3u));
  let cell = twigCell(twigRow(c.i, vec2f(number(c.more + 4u), number(c.more + 5u))));
  let foot = textureLoad(places, cell, 0); let t1 = textureLoad(places, cell + vec2u(1u, 0u), 0); let t2 = textureLoad(places, cell + vec2u(2u, 0u), 0); let t3 = textureLoad(places, cell + vec2u(3u, 0u), 0);
  let ty = t1.xyz; let tz = t2.xyz; let tx = cross(ty, tz); let outer = vec3f(t1.w, t2.w, t3.w);
  let gone = smoothstep(frame.close * frame.half0, frame.close * frame.half1, distance(at.xz, frame.eye.xz)); let shape = foot_.xyz + (c.at - foot_.xyz) * mix(1.0, foot_.w, gone);
  var face = tx * c.normal.x + ty * c.normal.y + tz * c.normal.z; if (dot(face, outer) < 0.0) { face = -face; }
  var tint = t3.rgb; if (c.plain) { tint = vec3f(1.0); }
  var p = point(c, t, placed(t, foot.xyz + (tx * shape.x + ty * shape.y + tz * shape.z) * foot.w), placed(t, foot.xyz + (tx * shape.x + ty * shape.y + tz * shape.z) * foot.w) + frame.step, turned(t, normalize(outer * 0.45 + face * 0.85)), painted(c, t) * tint); p.share = fine; return p;
}
const VIEWS = 4.0;
/** A tree far off: a picture that turns to the viewer, taken from the side it is seen from. */
@vertex fn picture(@builtin(vertex_index) v: u32, @builtin(instance_index) k: u32) -> Point {
  let c = corner(v, k); if (!c.some) { return NOWHERE; } let t = thingOf(c); let at = origin(t); var share = asPicture(at); var look = vec3f(frame.eye.x - at.x, 0.0, frame.eye.z - at.z); if (SHADE) { share = 1.0 - asShade(at); look = vec3f(frame.sun.x, 0.0, frame.sun.z); }
  let toward = normalize(look + vec3f(0.0, 0.0, 1e-4)); let side = vec3f(toward.z, 0.0, -toward.x);
  let a = vec3f(t.x.x, t.y.x, t.z.x); let up = vec3f(t.x.y, t.y.y, t.z.y); let b = vec3f(t.x.z, t.y.z, t.z.z);
  let turn = atan2(dot(toward, normalize(a)), dot(toward, normalize(b))) * (VIEWS / 3.14159265) + VIEWS * 2.0;
  let now = side * c.at.x * length(a) + vec3f(0.0, c.at.y * length(up), 0.0) + (at - frame.eye); var p = point(c, t, now, now + frame.step, side, t.tint.rgb); p.share = share; p.more = vec4f(c.at.x * length(a), c.at.y * length(up), length(a), length(up)); // from the trunk's foot along `side` and up; how broad and high the tree is
  p.own = vec4f(floor(turn) % (VIEWS * 2.0), (floor(turn) + 1.0) % (VIEWS * 2.0), smoothstep(0.38, 0.62, fract(turn)), t.tint.w); return p;
}

/** What the material itself says: a kind starts from this and changes what it paints. */
fn plainSurface(p: Point) -> Surface {
  let l = looks[p.look]; return Surface(p.colour, l.colour.a, p.normal, l.matter.x, l.matter.y, l.matter.z, l.matter.w, l.glow.a, 1.0, 1.0, l.glow.rgb, select(PLAIN, LEAF, (l.flags & LEAFY) != 0u));
}
/** Is the front of the face seen, by the order of its corners? And the direction as it came, not turned to the viewer. */
var<private> front = true; var<private> turnedAway: vec3f;
fn done(q: Point) -> Surface {
  var p = q; turnedAway = normalize(q.normal); let flags = looks[p.look].flags; let even = normalize(q.normal); let bent = max(abs(dpdx(even)), abs(dpdy(even))); let blunt = max(bent.x, max(bent.y, bent.z)); p.normal = even; if ((flags & LEAFY) == 0u && familyOf(looks[p.look]) != PICTURE && !(front && (flags & FRONTS) != 0u) && dot(p.normal, p.way) > 0.0) { p.normal = -p.normal; } // round things of few faces keep theirs at the rim
  var s = surface(p); if ((flags & CUT) != 0u && s.alpha < looks[p.look].cut) { discard; }
  // Where a surface bends within a point of the picture it mirrors less sharply.
  s.rough = min(max(s.rough, 0.045) + blunt, 1.0); if (s.model != HAIR && s.model != GLAZED) { s.coatRough = min(max(s.coatRough, 0.045) + blunt, 1.0); } // hair and glass keep something else there
  // One model gives way to another by dots: each point shows one of the two.
  if (familyOf(looks[p.look]) == PICTURE || (flags & (FINE | COARSE)) != 0u) { if (((flags & COARSE) == 0u) == (drift(p.at.yx + 47.0) >= p.share)) { discard; } } return s;
}
@fragment fn matter(p: Point, @builtin(front_facing) f: bool) -> Kept {
  front = f; let s = done(p); if (MIRROR && p.way.y + frame.eye.y < frame.level) { discard; } let was = frame.before * vec4f(p.before, 1.0); let still = frame.before * vec4f(p.way + frame.step, 1.0); return keep(s, p.look, still.xy / max(still.w, 1e-3) - was.xy / max(was.w, 1e-3));
}
#unless clear_ "lib/cleared.wgsl"
#unless thin_ "lib/thinned.wgsl"
/** The shade of what has holes. Nought is a hole even where the material is not cut out: the rough world still stands where blocks have taken its place. These dots stay where they are: the blur of the shadow evens them out. */
@fragment fn shade(p: Point) {
  let l = looks[p.look]; let a = holes(p); if (a < select(0.004, l.cut, (l.flags & CUT) != 0u)) { discard; } let dot_ = dots(floor(p.at.xy));
  if (familyOf(l) == PICTURE) { if (dot_ < 1.0 - p.share) { discard; } } else if ((l.flags & COARSE) != 0u && dot_ >= p.share) { discard; }
}
