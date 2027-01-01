// Half size. Red: how open each point is to the sky. Blue: metres, for the blur. Alpha: sun reaching past small things nearby. After OCCLUSION and BLUR in src/world/post.ts.
#include "lib/whole.wgsl"
@group(0) @binding(0) var<uniform> shot: Shot;
@group(0) @binding(1) var depth: texture_depth_2d;
#include "picture/near.wgsl"
@fragment fn main(@builtin(position) at: vec4f) -> @location(0) vec4f {
  let spot = placeOf(at); let here = snap(spot / ceil(shot.size.xy * 0.5)); let z = depthAt(here); var open = 1.0; var sunny = 1.0; let turn = ign(spot, shot.frame); let jitter = ign(spot + 17.3, shot.frame);
  if (z < 420.0) {
    var p = viewAt(here, z); let e = edgesAt(here, z, p); let n = normalize(cross(e.x, e.y)); let v = normalize(-p); p += n * z * 0.0015;
    // A wider search further away, where small creases are below a point anyway.
    let radius = 1.1 + z * 0.035; var vis = 0.0; let span = min(radius / (z * tans() * 2.0), vec2f(0.16));
    for (var s = 0; s < 3; s++) {
      // `h` begins where the surface itself ends the view: side 0 looks against `w`, a right angle before the normal (`nn`), side 1 along it, a right angle after. The other way round level ground shades itself (`hollow.test.ts`). The same in src/world/post.ts.
      let a = (f32(s) + turn) * 1.0471976; let w = vec2f(cos(a), sin(a)); let dir = vec3f(w, 0.0); let ortho = dir - dot(dir, v) * v; let axis = normalize(cross(dir, v)); let pn = n - axis * dot(n, axis);
      let pl = max(length(pn), 1e-4); let nn = sign(dot(ortho, pn)) * acos(clamp(dot(pn, v) / pl, 0.0, 1.0)); var h = vec2f(cos(nn - 1.5708), cos(nn + 1.5708));
      for (var k = 0; k < 5; k++) {
        var q = (f32(k) + jitter) / 5.0; q = q * q + 0.012;
        for (var side = 0; side < 2; side++) {
          let uv = snap(here + select(1.0, -1.0, side == 0) * w * span * q); let o = viewAt(uv, depthAt(uv)) - p; let len = length(o);
          // The first limit moves as the search goes on, as in WebGL.
          // Only what rises above the surface's own plane hides sky: the reads are snapped to whole points and fall a little beside `w`, so that level ground far off would hide itself.
          let c = mix(dot(o / len, v), h[side], smoothstep(radius * 0.5, radius * 1.3, len)); if (dot(o, n) > 0.0) { h[side] = max(h[side], c); }
        }
      }
      let h0 = nn + max(-acos(clamp(h.x, -1.0, 1.0)) - nn, -1.5708); let h1 = nn + min(acos(clamp(h.y, -1.0, 1.0)) - nn, 1.5708);
      vis += pl * 0.25 * ((-cos(2.0 * h0 - nn) + cos(nn) + 2.0 * h0 * sin(nn)) + (-cos(2.0 * h1 - nn) + cos(nn) + 2.0 * h1 * sin(nn)));
    }
    // Walk a short way towards the sun: thin things such as spokes and railings are lost in the shadow maps.
    if (z < 60.0 && shot.direct > 0.0) {
      let sun = vec3f(dot(shot.sun, shot.across.xyz) / shot.across.w, dot(shot.sun, shot.up.xyz) / shot.up.w, -dot(shot.sun, shot.ahead.xyz));
      let reach = 0.22 + z * 0.022; let grade = max(abs(e.x.z), abs(e.y.z)) * 1.5; let least = z * 0.0012 + grade; let thick = 0.05 + z * 0.012 + grade;
      for (var i = 0; i < 14; i++) {
        let q = p + n * z * 0.0012 + sun * reach * (f32(i) + jitter) / 14.0; let uv = q.xy / (tans() * -q.z) * 0.5 + 0.5; if (any(uv < vec2f(0.0)) || any(uv > vec2f(1.0))) { break; }
        let gap = -q.z - depthAt(uv); if (gap > least && gap < thick) { sunny = smoothstep(0.75, 1.0, f32(i) / 14.0); break; }
      }
      sunny = mix(1.0, sunny, shot.direct * ramp(60.0, 35.0, z));
    }
    open = mix(clamp(vis / 3.0, 0.0, 1.0), 1.0, smoothstep(260.0, 420.0, z));
  }
  return vec4f(open, 0.0, min(z, 60000.0), sunny);
}

@group(0) @binding(0) var image: texture_2d<f32>;
@group(0) @binding(1) var by: sampler;
/** Which way to blur: 0 along the rows, 1 across them. */
override DOWN = 0;
@fragment fn blur(@builtin(position) at: vec4f) -> @location(0) vec4f {
  let p = 1.0 / vec2f(textureDimensions(image)); let uv = at.xy * p; let along = select(vec2f(p.x, 0.0), vec2f(0.0, p.y), DOWN == 1); let m = textureSampleLevel(image, by, uv, 0.0); var sum = m.ra; var w = 1.0;
  for (var i = -3; i <= 3; i++) { if (i == 0) { continue; } let s = textureSampleLevel(image, by, uv + along * f32(i), 0.0); let e = exp(-f32(i * i) * 0.14) * exp(-abs(s.b - m.b) / (0.02 * m.b + 0.03) * 1.2); sum += s.ra * e; w += e; }
  return vec4f(sum.x / w, 0.0, m.b, sum.y / w);
}
