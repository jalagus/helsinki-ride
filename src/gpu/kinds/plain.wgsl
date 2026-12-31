// Whatever has no shader of its own yet: the colour and numbers of its material, its picture, and the ground in one colour a class. The example for all other kinds.
#include "lib/kind.wgsl"
@group(2) @binding(0) var map: texture_2d<f32>;
@group(2) @binding(1) var gone: texture_2d<f32>; // how far each square of the rough world has gone where real blocks stand

const ITSELF = 0u; const FACADE = 2u; // their places in KINDS
const LIGHT = 1u; const NIGHT = 2u; const FILM = 4u; // `FLAG.plain`

const PI = 3.14159265;
/** What a thin film shows of one overtone, as light: Belcour and Barla, as in Three's iridescence_fragment. */
fn overtone(path: f32, shift: vec3f) -> vec3f {
  let phase = 2.0 * PI * path * 1e-9; let wide = vec3f(4.3278e9, 9.3046e9, 6.6121e9);
  var c = vec3f(5.4856e-13, 4.4201e-13, 5.2481e-13) * sqrt(2.0 * PI * wide) * cos(vec3f(1.6810e6, 1.7953e6, 2.2084e6) * phase + shift) * exp(-phase * phase * wide);
  c.x += 9.7470e-14 * sqrt(2.0 * PI * 4.5282e9) * cos(2.2399e6 * phase + shift.x) * exp(-4.5282e9 * phase * phase); c /= 1.0685e-7;
  return mat3x3f(vec3f(3.2404542, -0.9692660, 0.0556434), vec3f(-1.5371385, 1.8760108, -0.2040259), vec3f(-0.4985314, 0.0415560, 1.0572252)) * c;
}
/** What a surface that mirrors `base` straight on mirrors straight on with a film on it, seen at `nv`: `bends` is how much the film breaks light, `thick` is in nanometres. */
fn filmed(base: vec3f, bends: f32, thick: f32, nv: f32) -> vec3f {
  let inside = sqrt(1.0 - (1.0 - nv * nv) / (bends * bends)); let r0 = pow((bends - 1.0) / (bends + 1.0), 2.0); let first = r0 + (1.0 - r0) * pow(1.0 - nv, 5.0); let into = 1.0 - first;
  let root = sqrt(clamp(base, vec3f(0.0), vec3f(0.9999))); let under = (1.0 + root) / (1.0 - root); let r1 = pow((under - bends) / (under + bends), vec3f(2.0)); let second = r1 + (1.0 - r1) * pow(1.0 - inside, 5.0);
  let shift = PI + select(vec3f(0.0), vec3f(PI), under < vec3f(bends)); let path = 2.0 * bends * thick * inside; let both = clamp(first * second, vec3f(1e-5), vec3f(0.9999)); let back = into * into * second / (1.0 - both);
  var all = first + back; var c = back - into; for (var m = 1.0; m < 2.5; m += 1.0) { c *= sqrt(both); all += c * 2.0 * overtone(m * path, m * shift); }
  let x5 = min(pow(1.0 - nv, 5.0), 0.9999); return clamp((max(all, vec3f(0.0)) - x5) / (1.0 - x5), vec3f(0.0), vec3f(1.0));
}

fn surface(p: Point) -> Surface {
  var s = plainSurface(p); let l = looks[p.look]; let grid = l.own[0]; let box = l.own[1];
  if (l.kind == FACADE) { s.glow = vec3f(0.0); } // there it says how many windows are lit
  if (l.kind == ITSELF) {
    if ((l.marks & NIGHT) != 0u) { s.glow += grid.rgb * frame.lamps; }
    if ((l.marks & FILM) != 0u) { let nv = saturate(abs(dot(s.normal, normalize(p.way)))); s.colour = mix(filmed(vec3f(0.04), grid.y, grid.z, nv), filmed(s.colour, grid.y, grid.z, nv), s.metal); s.metal = 1.0; }
    if ((l.marks & LIGHT) != 0u) { s.glow = s.colour; s.colour = vec3f(0.0); s.model = UNLIT; } // as light, for a colour is kept only up to 1
  }
  // Pictures are read first, always: a card works out their sizes from neighbouring points, and those must all come here.
  var uv = p.uv; if ((l.flags & LAND) != 0u) { uv = (p.place.xz - box.xy) / box.zw; }
  let t = textureSample(map, smooth_, uv); let fine = log2(max(fwidth(uv.y) * f32(textureDimensions(map).y), 1.0));
  if ((l.flags & ROUGH) != 0u) { let q = (p.place.xz - grid.xy) / grid.zw; if (all(q >= vec2f(0.0)) && all(q < vec2f(1.0))) { let g = textureLoad(gone, vec2u(q * vec2f(textureDimensions(gone))), 0).r; if (g > 0.0 && g > dots(p.at.xy) * 0.996) { discard; } } }
  if ((l.flags & MAPPED) != 0u) { s.colour *= t.rgb; s.alpha *= t.a; if ((l.flags & LEAFY) != 0u) { s.alpha *= 1.0 + 0.2 * max(0.0, fine - 0.8); } }
  return s;
}
