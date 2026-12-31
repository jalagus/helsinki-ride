diagnostic(off, derivative_uniformity); // the layer is the same for a whole mesh
// Woven and welded wire and nets on plain sheets, with metres along and up as uv: `woven` in src/world/thin.ts, and the nets in north/lot.ts and north/kentta.ts. It covers its share of each point at any distance.
#include "lib/kind.wgsl"
const WELDED = 0u; // LAYER.wire in src/draw/kinds.ts; the others are nets
fn surface(p: Point) -> Surface {
  var s = plainSurface(p); let l = looks[p.look]; let apart = l.own[0].xy; var thick = l.own[0].zw; let w = max(fwidth(p.uv), vec2f(1e-5)); var c: vec2f;
  if (l.layer == WELDED) {
    // Wires are round: seen along the fence they stand closer together, but are as thick as ever.
    thick.x /= max(0.15, abs(dot(p.normal, normalize(p.way)))); let d = apart * 0.5 - abs(fract(p.uv / apart) - 0.5) * apart; c = saturate((thick - d) / w + 0.5) * min(vec2f(1.0), 2.0 * thick / w); c = mix(c, 2.0 * thick / apart, smoothstep(vec2f(0.3), vec2f(0.8), w / apart));
  } else {
    // `thick` is a share of the mesh here.
    let px = w / apart; let d = 0.5 - abs(fract(p.uv / apart) - 0.5); c = mix(saturate((thick + px * 0.5 - d) / px), thick * 2.0, smoothstep(vec2f(0.35), vec2f(0.9), px));
  }
  s.alpha *= 1.0 - (1.0 - c.x) * (1.0 - c.y); return s;
}
