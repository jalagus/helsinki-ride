// For passes at half size that look round each point in the depth of the picture. As in src/world/post.ts, `uv` counts from the foot here and y points up, so that directions on the picture are those of the view; only what reads a picture turns it over. Needs `shot` and `depth`.
#include "picture/shot.wgsl"
fn tans() -> vec2f { return vec2f(shot.across.w, shot.up.w); }
/** The place of a point of the half-size picture. */
fn placeOf(at: vec4f) -> vec2f { let half = ceil(shot.size.xy * 0.5); return vec2f(at.x, half.y - at.y); }
/** The nearest point's own centre: at half size every read would otherwise fall between two rows. */
fn snap(uv: vec2f) -> vec2f { return (floor(uv * shot.size.xy - 0.01) + 0.5) * shot.size.zw; }
fn spotOf(uv: vec2f) -> vec2i { return vec2i(clamp(vec2f(uv.x, 1.0 - uv.y) * shot.size.xy, vec2f(0.0), shot.size.xy - 1.0)); }
fn depthAt(uv: vec2f) -> f32 { return metres(textureLoad(depth, spotOf(uv), 0)); }
fn viewAt(uv: vec2f, z: f32) -> vec3f { return vec3f((uv * 2.0 - 1.0) * tans() * z, -z); }
/** The two edges of the surface at a point, each taken on the side where it goes on. */
struct Edges { x: vec3f, y: vec3f }
fn edgesAt(here: vec2f, z: f32, p: vec3f) -> Edges {
  let dx = vec2f(shot.size.z, 0.0); let dy = vec2f(0.0, shot.size.w); let l = depthAt(here - dx); let r = depthAt(here + dx); let b = depthAt(here - dy); let t = depthAt(here + dy); var e: Edges;
  if (abs(l - z) < abs(r - z)) { e.x = p - viewAt(here - dx, l); } else { e.x = viewAt(here + dx, r) - p; } if (abs(b - z) < abs(t - z)) { e.y = p - viewAt(here - dy, b); } else { e.y = viewAt(here + dy, t) - p; } return e;
}
