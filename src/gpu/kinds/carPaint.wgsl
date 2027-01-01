// Metal of cars under clear varnish, with the gaps between panels, hollows behind the handles and dust from the road: a port of `paintMaterial` in src/world/cars.ts. Change both together.
// `layer`: the first of four pictures of the lines of this kind of car (side, front, back, top). `own`: middles of the handles (4), axles and height of the wheels (3).
#include "lib/kind.wgsl"
#include "lib/glsl.wgsl"
@group(2) @binding(0) var lines: texture_2d_array<f32>;
/** `more`: the place on the car, and 1 where nothing is drawn on; `own.x`: whose turn takes a direction on the car into the world. */
fn laid(c: Corner, _t: Thing, q: Point) -> Point { var p = q; p.more = vec4f(c.at, mine(c, 0u, 0u)); let l = c.look; p.own.x = f32(looks[l].first + c.i / looks[l].per); return p; }
fn nearLine(uv: vec2f, view: f32, layer: u32) -> f32 { let edge = 0.5 / vec2f(textureDimensions(lines)); let q = abs(textureSampleLevel(lines, smooth_, clamp(uv, edge, 1.0 - edge), layer + u32(view), 0.0) - 0.5) * 0.080; return min(min(q.x, q.y), min(q.z, q.w)); }
fn speck(q: vec3f) -> f32 { var p = fract(q * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
fn soft(q: vec3f) -> f32 { let i = floor(q); var f = fract(q); f = f * f * (3.0 - 2.0 * f); let o = vec2f(0.0, 1.0);
  return mix(mix(mix(speck(i), speck(i + o.yxx), f.x), mix(speck(i + o.xyx), speck(i + o.yyx), f.x), f.y), mix(mix(speck(i + o.xxy), speck(i + o.yxy), f.x), mix(speck(i + o.xyy), speck(i + o.yyy), f.x), f.y), f.z); }
/** What WebGL leaves out: how long ago this car was washed, 0 to 1, by its colour and number. */
fn washed(t: Thing) -> f32 { return fract(sin(dot(t.tint.rgb, vec3f(91.7, 47.3, 23.9)) + 1.7) * 437.5); }
fn surface(p: Point) -> Surface {
  var s = plainSurface(p); let l = looks[p.look]; let t = things[u32(p.own.x + 0.5)]; let at = p.more.xyz; let wide = length(fwidth(at)); let far = length(p.way); let px = max(wide * 0.6, 1e-5);
  // The turn of the car alone: cars are not stretched.
  let bx = vec3f(t.x.x, t.y.x, t.z.x); let by = vec3f(t.x.y, t.y.y, t.z.y); let bz = vec3f(t.x.z, t.y.z, t.z.z); let out_ = vec3f(dot(bx, turnedAway), dot(by, turnedAway), dot(bz, turnedAway)); let a = abs(out_);
  var view = 0.0; var uv = vec2f(at.z / 5.20 + 0.5, at.y / 2.10); var ux = vec3f(0.0, 0.0, 1.0); var uy = vec3f(0.0, 1.0, 0.0); var step_ = vec2f(1.0 / 5.20, 1.0 / 2.10); var gap = 0.0; var tilt = vec3f(0.0);
  if (a.y > max(a.x, a.z) && at.y > 0.7) { view = 3.0; uv = vec2f(at.z / 5.20 + 0.5, abs(at.x) / 1.10); uy = vec3f(sign(at.x), 0.0, 0.0); step_ = vec2f(1.0 / 5.20, 1.0 / 1.10); }
  else if (a.z > a.x * 1.1) { view = select(2.0, 1.0, out_.z > 0.0); uv = vec2f(abs(at.x) / 1.10, at.y / 2.10); ux = vec3f(sign(at.x), 0.0, 0.0); step_ = vec2f(1.0 / 1.10, 1.0 / 2.10); }
  if (p.more.w < 0.5 && far < 70.0) {
    let d = nearLine(uv, view, l.layer); // half a gap is 2 mm wide, its rounded edges 4 mm
    gap = rise(0.0022 + px, max(0.0022 - px, 0.0), d) * min(1.0, 0.0048 / px);
    if (d < 0.012 && px < 0.006) { let e = 0.0025; let g = vec2f(nearLine(uv + vec2f(e * step_.x, 0.0), view, l.layer) - d, nearLine(uv + vec2f(0.0, e * step_.y), view, l.layer) - d) / e; tilt = -(ux * g.x + uy * g.y) * 0.75 * rise(0.0075, 0.0025, d) * rise(0.006, 0.002, px); }
    if (view < 0.5) { for (var i = 0; i < 2; i++) { let q = (at.zy - select(l.own[0].zw, l.own[0].xy, i == 0)) / vec2f(0.074, 0.034); let r = dot(q, q); if (r < 1.0) { tilt += vec3f(0.0, q.y * 0.95, q.x * 0.45) * (1.0 - r) * 1.9; s.colour *= 1.0 - 0.35 * (1.0 - r); } } }
  }
  s.colour *= 1.0 - 0.97 * gap; let axles = l.own[1]; let r = min(9.0, min(length(vec2f(at.z - axles.x + 0.12, at.y - axles.z)), length(vec2f(at.z - axles.y + 0.12, at.y - axles.z))));
  let patchy = 0.7 + 0.3 * sin(at.z * 5.1 + sin(at.y * 9.0) * 1.3) * sin(at.y * 13.0 + at.z * 2.3); let dust = clamp((0.50 * rise(0.58, 0.20, at.y) + 0.28 * rise(axles.z + 0.24, axles.z + 0.02, r)) * patchy, 0.0, 0.6) * step(p.more.w, 0.5);
  s.colour = mix(s.colour, vec3f(0.105, 0.097, 0.086), dust * 0.42);
  // The road on it: a soft film that grows denser towards the sill and behind the wheels, where drops have dried. Most cars are nearly clean, a few have not been washed for weeks.
  let old = mix(0.14, 1.0, smoothstep(0.55, 0.95, washed(t))); let cloudy = 0.75 + 0.5 * soft(at * vec3f(2.3, 2.9, 2.3)); let low_ = rise(0.80, 0.24, at.y); let back_ = vec2f(axles.x, axles.y) - 0.28 - at.z; let fan = max(rise(0.60, 0.0, back_.x) * step(-0.06, back_.x), rise(0.55, 0.0, back_.y) * step(-0.06, back_.y)) * rise(0.74, 0.28, at.y) * step(a.y, 0.8);
  let tail = rise(-0.2, -0.8, out_.z) * rise(1.10, 0.40, at.y); let drops = rise(0.66, 0.80, soft(at * 58.0)) * rise(0.006, 0.002, wide) * fan; let film = saturate((0.34 * low_ * low_ + 0.30 * fan + 0.26 * tail + 0.07 * rise(0.75, 0.97, out_.y)) * cloudy + 0.35 * drops) * old; s.colour = mix(s.colour, vec3f(0.245, 0.228, 0.200), film * 0.70);
  let high = max(p.colour.r, max(p.colour.g, p.colour.b)); let low = min(p.colour.r, min(p.colour.g, p.colour.b)); let flat_ = max(smoothstep(0.55, 0.65, low), smoothstep(0.75, 0.88, (high - low) / (high + 1e-4)));
  s.rough = mix(s.rough, 0.85, max(max(dust, gap), film)); s.metal *= (1.0 - flat_) * (1.0 - dust) * (1.0 - gap) * (1.0 - film); s.coat *= (1.0 - gap) * (1.0 - 0.8 * max(dust, film)); s.coatRough += 0.10 * film;
  s.normal = normalize(p.normal + bx * tilt.x + by * tilt.y + bz * tilt.z);
  // Pressed sheet is never quite true: what it mirrors swims a little, and close by the lacquer has the skin of an orange.
  let wave = vec3f(soft(at * vec3f(6.0, 9.0, 6.0) + 3.0), soft(at * vec3f(6.0, 9.0, 6.0) + 31.0), soft(at * vec3f(6.0, 9.0, 6.0) + 57.0)) - 0.5; let peel = (vec3f(soft(at * 190.0), soft(at * 190.0 + 9.0), soft(at * 190.0 + 23.0)) - 0.5) * rise(0.0040, 0.0012, wide); s.normal = normalize(s.normal + (bx * wave.x + by * wave.y + bz * wave.z) * 0.030 + peel * 0.045);
  let fine = (1.0 - smoothstep(0.0006, 0.0022, wide)) * (1.0 - flat_);
  if (fine > 0.0) { let cell = floor(at * 900.0); let f = (vec3f(speck(cell), speck(cell + 7.0), speck(cell + 13.0)) - 0.5) * 0.30 * fine; s.normal = normalize(s.normal + f); } return s;
}
