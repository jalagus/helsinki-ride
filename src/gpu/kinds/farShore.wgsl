// Land beyond the edge of the world, seen from far and from right beside it: a port of `land` in src/world/farShore.ts. Change both together.
// Lists of a corner: how much of the ground there lies among houses; what the world's own ground beside it is (1 green, -1 paved, 0 not beside it).
#include "lib/kind.wgsl"
#include "lib/glsl.wgsl"
@group(2) @binding(0) var noise: texture_2d<f32>;
fn laid(c: Corner, _t: Thing, q: Point) -> Point { var p = q; p.more = vec4f(c.at, c.normal.y); p.uv = vec2f(mineHalf(c, 0u).x, mineHalf(c, 1u).x); return p; }
fn noiseAt(q: vec2f) -> vec4f { return textureSample(noise, smooth_, q); }
fn surface(p: Point) -> Surface {
  var s = plainSurface(p); let vAt = p.more.xyz; let up = p.more.w; let vYard = p.uv.x; let vKin = p.uv.y; let away = length(p.way); var base = s.colour;
  let wide = noiseAt(vAt.xz * 0.0031); let mid = noiseAt(vAt.xz * 0.017); let fine = noiseAt(vAt.xz * 0.09 + vAt.y * 0.05);
  // From the edge of the world one stands right beside this ground: there it has grain, and grass frays into the paving.
  let near = rise(90.0, 15.0, away); let close = noiseAt(vAt.xz * 0.61 + vAt.y * 0.7); let blade = noiseAt(vAt.xz * 3.7 + vAt.y * 3.1);
  // Tufts, worn spots and gravel a few steps across: what one still sees when the blades run together.
  let mild = rise(260.0, 60.0, away); let tuft = noiseAt(vAt.xz * 0.23 + 0.11 + vAt.y * 0.3);
  // Among houses paving and lawns take turns; nobody paves a hillside.
  var lawn = max(rise(0.985, 0.965, up), rise(0.42, 0.52, noiseAt(vAt.xz * 0.0063 + 0.37).g + 0.10 * (mid.b - 0.5) + mild * 0.22 * (tuft.g - 0.5) + near * (0.16 * (close.g - 0.5) + 0.12 * (blade.r - 0.5))));
  // Grass and paving of the world itself carry on across its edge and give out raggedly, so that no straight line shows where it ends.
  lawn = mix(lawn, step(0.0, vKin), rise(0.30, 0.55, abs(vKin) + 0.7 * (mid.g - 0.5) + 0.5 * (close.r - 0.5) + 0.3 * (blade.b - 0.5)));
  var turf = mix(vec3f(0.092, 0.140, 0.034), vec3f(0.150, 0.150, 0.050), near * rise(0.40, 0.65, close.r * 0.6 + mid.g * 0.4));
  turf = mix(turf, mix(vec3f(0.165, 0.180, 0.048), vec3f(0.235, 0.205, 0.068), rise(0.35, 0.65, mid.r * 0.6 + close.g * 0.4)), rise(0.0, 0.8, vKin));
  base = mix(base, turf, max(vYard, rise(0.2, 0.7, vKin)) * lawn);
  base *= 0.62 + 0.42 * mid.r + 0.34 * fine.g;
  // Bare rock by the water, dark where it is wet, with reeds and grass coming down to it here and there.
  var rock = rise(2.6, 1.0, vAt.y + 2.4 * (wide.r - 0.5) + 2.0 * (mid.g - 0.5));
  let stone = mix(vec3f(0.20, 0.17, 0.145), vec3f(0.34, 0.30, 0.265), fine.r) * (0.70 + 0.55 * mid.b); let reeds = mix(vec3f(0.21, 0.20, 0.085), vec3f(0.13, 0.155, 0.055), mid.r);
  // Not where people have laid out yards and streets, unless the water is right there.
  rock *= 1.0 - max(vYard, rise(0.1, 0.6, abs(vKin))) * rise(0.5, 1.0, vAt.y);
  base = mix(base, mix(stone, reeds, rise(0.50, 0.58, wide.g)), rock);
  base *= 1.0 + mild * ((tuft.r - 0.5) * 0.55 + (tuft.b - 0.5) * 0.35) + near * ((close.b - 0.5) * 0.5 + (blade.g - 0.5) * 0.7);
  base *= mix(0.42, 1.0, rise(0.10, 0.42, vAt.y + 0.2 * (fine.b - 0.5)));
  s.colour = base; return s;
}
