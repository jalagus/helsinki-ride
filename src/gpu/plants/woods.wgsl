// What all shaders of trees share. `Woods` is written by plants/woods.ts.
/** `room`: leaves nearer to the eye than this dissolve; `steps`: looks into the depth of a pictured crown towards the sun; `deep` and `fine` as in `Ground`. */
struct Woods { room: f32, steps: f32, deep: f32, fine: f32 }
/** A broad crown takes the sky from its own trunk, the more the nearer to the leaves. */
fn under(kind: i32, up: f32) -> f32 { return select(mix(0.80, 0.30, rise(0.02, 0.30, up)), 1.0, kind < 3 || up > 8.0); }
/** What a corner of a tree is made of: `BARK` in src/world/treeModels.ts, + 8 on a trunk, + 16 for a leaf (`pack` in cluster.ts). */
struct Wood { kind: i32, trunk: bool, soft: bool }
const LEAFLET = 16.0;
fn woodOf(code: f32) -> Wood { let c = u32(code + 0.5); return Wood(i32(c & 7u), (c & 8u) != 0u, (c & 16u) != 0u); }
/** Wind: how far a corner of a tree is from where it stands when all is calm. Leaves (`soft`) tremble besides, but not in the shade they cast. Numbers as in `nearMaterials`. */
fn swayed(t: Thing, way: vec3f, time: f32, soft: f32) -> vec3f {
  // The place within the model, as WebGL has it: how high, and where in the crown.
  let at = origin(t); let q = way + (frame.eye - at); let a = vec3f(t.x.x, t.y.x, t.z.x); let b = vec3f(t.x.y, t.y.y, t.z.y); let c = vec3f(t.x.z, t.y.z, t.z.z); let p = vec3f(dot(q, a) / dot(a, a), dot(q, b) / dot(b, b), dot(q, c) / dot(c, c));
  let ph = at.x * 0.13 + at.z * 0.17; let gust = 0.6 + 0.4 * sin(time * 0.35 + ph * 0.4); let bend = vec2f(sin(time * 1.1 + ph), cos(time * 0.9 + ph)) * 0.006 * gust * p.y * p.y; var by = vec3f(bend.x, 0.0, bend.y);
  if (!SHADE) { by += vec3f(sin(time * 2.9 + p.y * 40.0 + ph), sin(time * 3.7 + p.x * 50.0 + ph), cos(time * 3.1 + p.z * 45.0)) * soft * gust * 0.022 / length(b); } return turnedBy(t, by);
}
