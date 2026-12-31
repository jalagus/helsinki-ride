// The three squares of waves, drawn anew for every frame from trains that all run at their true speed (src/world/waves.ts), and their smaller copies.
// r: height; g, b: slopes east and south; a: mean square of the slopes, which goes on counting in the copies where single waves are lost.
const TRAINS = 26u;
struct Trains { all: array<vec4f, 78>, sides: vec4f } // whole waves across the square, east and south; height, phase
@group(0) @binding(0) var<uniform> trains: Trains;
@group(0) @binding(1) var out: texture_storage_2d_array<rgba16float, write>;
@compute @workgroup_size(8, 8) fn draw(@builtin(global_invocation_id) g: vec3u) {
  let uv = (vec2f(g.xy) + 0.5) / vec2f(textureDimensions(out)); var h = 0.0; var s = vec2f(0.0);
  for (var i = 0u; i < TRAINS; i++) {
    // Crests are sharper than troughs.
    let t = trains.all[g.z * TRAINS + i]; let a = 6.2831853 * dot(t.xy, uv) + t.w; let c = cos(a); let n = sin(a);
    h += t.z * (c + 0.2 * (2.0 * c * c - 1.0)); s -= t.z * t.xy * (n + 0.8 * n * c);
  }
  s *= 6.2831853 / trains.sides[g.z]; textureStore(out, g.xy, g.z, vec4f(h, s, dot(s, s)));
}

@group(0) @binding(0) var larger: texture_2d_array<f32>;
/** A copy half as large: the mean of four points each. Where a side is odd its last points count twice. */
@compute @workgroup_size(8, 8) fn halve(@builtin(global_invocation_id) g: vec3u) {
  if (any(g.xy >= textureDimensions(out))) { return; } let last = textureDimensions(larger) - 1u; let p = g.xy * 2u; let q = min(p + 1u, last);
  textureStore(out, g.xy, g.z, 0.25 * (textureLoad(larger, p, g.z, 0) + textureLoad(larger, vec2u(q.x, p.y), g.z, 0) + textureLoad(larger, vec2u(p.x, q.y), g.z, 0) + textureLoad(larger, q, g.z, 0)));
}
