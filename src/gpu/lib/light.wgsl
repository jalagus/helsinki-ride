// The light on a surface: the one place for it, for the light pass and for glass. Three's formulas (lights_physical_pars_fragment), so that both renderers agree. Needs `frame`, lib/surface.wgsl and lib/dots.wgsl.
#include "lib/lights.wgsl"
const PER_PI = 0.31830988618;
#include "lib/people.wgsl"
/** Sun on leaves: they are thin, and what shines through one side adds to what the other gives back. `DIM` is lost per metre of crown. As in src/world/plants.ts. */
const SUNLIT = vec3f(2.08, 1.92, 1.66); const DIM = vec3f(0.62, 0.46, 1.25);
/** Metres that `coat` = 1 stands for on a tree's picture. */
const FAR_STEP = 16.0; /** How much sun the bark of a pictured tree takes: what its relief leaves of it close by. */ const WOOD_FAR = 0.90;

fn schlick(f0: vec3f, f90: f32, vh: f32) -> vec3f { let f = exp2((-5.55473 * vh - 6.98316) * vh); return f0 * (1.0 - f) + f90 * f; }
fn mirrorOf(l: vec3f, v: vec3f, n: vec3f, f0: vec3f, f90: f32, rough: f32) -> vec3f {
  let a = max(rough, 0.045) * max(rough, 0.045); let a2 = a * a; let h = normalize(l + v); let nl = saturate(dot(n, l)); let nv = saturate(dot(n, v)); let nh = saturate(dot(n, h));
  let seen = 0.5 / max(nl * sqrt(a2 + (1.0 - a2) * nv * nv) + nv * sqrt(a2 + (1.0 - a2) * nl * nl), 1e-6); let q = nh * nh * (a2 - 1.0) + 1.0; return schlick(f0, f90, saturate(dot(v, h))) * (seen * PER_PI * a2 / (q * q));
}
fn glossAt(rough: f32, nv: f32) -> vec2f { return textureSampleLevel(glossTable, skyBy, vec2f(clamp(rough, 0.03125, 0.96875), clamp(nv, 0.03125, 0.96875)), 0.0).rg; }
/** Light that is thrown to and fro between the small faces of a rough surface: once, and more often. */
struct Thrown { once: vec3f, more: vec3f }
fn thrownBy(g: vec2f, f0: vec3f, f90: f32) -> Thrown { let once = f0 * g.x + f90 * g.y; let lost = 1.0 - g.x - g.y; let mean = f0 + (1.0 - f0) * 0.047619; return Thrown(once, once * mean / (1.0 - lost * mean) * lost); }
fn napSky(nv: f32, r: f32) -> f32 { let i = 1.0 / (r + 0.1); return saturate(exp((-1.9362 + 1.0678 * r + 0.4573 * r * r - 0.8469 * i) * nv - 0.6014 + 0.5538 * r - 0.4670 * r * r - 0.1255 * i)); }

/** How a nap gives back light from one side. */
fn napLit(tint: vec3f, rough: f32, n: vec3f, v: vec3f, l: vec3f) -> vec3f {
  let h = saturate(dot(n, normalize(l + v))); let i = 1.0 / max(rough * rough, 1e-4); let nl = saturate(dot(n, l)); let nv = saturate(dot(n, v)); return tint * ((2.0 + i) * pow(max(1.0 - h * h, 0.0078125), i * 0.5) * 0.5 * PER_PI) * saturate(1.0 / (4.0 * (nl + nv - nl * nv) + 1e-4));
}

/** Linear light towards the eye; a: the share of it that is not the sun's or the moon's. `way`: from the eye to the point; `at`: where in the picture. */
fn lit(q: Surface, way: vec3f, at: vec2f) -> vec4f {
  let nap_ = napOf(q); let s = peeled(q); // skin, hair and cloth use some numbers in a way of their own: lib/people.wgsl
  if (s.model == UNLIT) { return vec4f(s.colour + s.glow, 1.0); } let v = -normalize(way); let n = s.normal; let l = frame.sun; let nl = saturate(dot(n, l)); let nv = saturate(dot(n, v));
  // What grows: how much it mirrors, how much sun it takes, and how much shines through it.
  let far = s.model == FARLEAF; let leaf = far || s.model == LEAF; let blade = s.model == GRASS; let bloom = s.model == BLOOM; let grown = leaf || blade || bloom; var plain = vec3f(0.04); var f90 = 1.0; var takes = vec3f(s.shade); var place = way; var crossed = 0.0; var through = 0.0;
  if (grown) { plain *= select(0.18, 0.35, bloom); f90 = select(select(mix(1.0, 0.30, s.thin), 0.18, blade), 1.0, bloom); through = s.thin; }
  if (s.model == LEAF) { takes = s.shade * mix(vec3f(1.0), SUNLIT, s.thin); through *= s.shade; }
  if (far) { f90 = 0.30; crossed = -2.0 * log(max(s.shade, 0.004)); takes = mix(vec3f(WOOD_FAR), 0.62 * SUNLIT, s.thin) * exp(-mix(0.7, 1.75, s.thin) * crossed); through = 0.7 * s.thin; place += l * s.coat * FAR_STEP; }
  let pane = s.model == GLAZED; let tint = select(s.colour, tintOf(q), pane); let f0 = mix(plain, tint, s.metal); let dull = s.colour * (1.0 - select(s.metal, 0.0, pane)); let g = glossAt(s.rough, nv); let coat = select(s.coat, 0.0, grown); let sun = frame.light * sunAt(place, n, at); let vh = saturate(dot(v, normalize(l + v)));
  let again = 1.0 + f0 * (1.0 / max(g.x + g.y, 1e-3) - 1.0); // a rough mirror throws some of it on to itself once more
  var flat_ = nl * sun * takes; var a = flat_ * mirrorOf(l, v, n, f0, f90, s.rough) * again;
  // Lamps and thrown light have no mirror image of their own, so metal takes them with its whole colour, or posts stand black under their own lamp.
  let whole = select(s.colour, dull, pane);
  // The soft light has to do without what the surface mirrors, and without what a nap takes.
  let once = thrownBy(g, plain, f90); let metal = thrownBy(g, tint, f90); let sheen = nap_.tint; let most = max(sheen.r, max(sheen.g, sheen.b)); let nap = napSky(nv, nap_.rough);
  let above = skyLight(n); var b = above * dull * (1.0 - once.once - once.more); var c = skyGloss(v, n, s.rough) * mix(once.once + once.more, metal.once + metal.more, s.metal);
  var coated = 1.0; var seen = vec3f(0.0); let p = way + frame.eye; let bore = boreAt(p, n);
  if (open.on > 0.0) {
    // `LIGHT` in src/world/skyView.ts. A little out from walls, whose own house would otherwise be in the way.
    let r = reflect(-v, n); let here = aroundAt(way + frame.eye + n * 2.6 * (1.0 - abs(n.y))); let sky = here.sky; let f = here.flow; var free = saturate((sky.x * 0.5 + dot(sky.yzw, n) + 0.04) / (0.5 + 0.5 * n.y + 0.04)); var mirror = saturate((sky.x * 0.5 + dot(sky.yzw, r) + 0.06) / (0.5 + 0.5 * max(r.y, 0.0) + 0.06));
    free = mix(free, sky.x, smoothstep(0.0, -0.8, n.y)); mirror *= mirror;
    // Among houses and trees a level look meets them, not the bright rim of the sky.
    mirror *= mix(smoothstep(-0.10, 0.50, r.y), 1.0, smoothstep(0.55, 0.92, sky.x));
    // Ceilings of porches and undersides of bridges get more than was worked out; further off than is worked out, a fixed guess.
    let thrown = lessGreen(f.mean + 2.0 * along(f, n)) * mix(1.0, 1.6, smoothstep(-0.5, -0.8, n.y)); let fresh = max(b - whole * open.ground * (0.5 - 0.5 * n.y), vec3f(0.0)) * free + whole * max(thrown, f.mean * 0.25);
    b = mix(b * (vec3f(0.235, 0.215, 0.185) + 0.79 * free), fresh, f.real); let hidden = mix(0.16, 0.0, f.real) + mix(0.84, 1.0, f.real) * mirror; coated = mix(0.10, 0.0, f.real) + mix(0.90, 1.0, f.real) * mirror;
    seen = lessGreen(max(f.mean + 3.0 * along(f, r), f.mean * 0.25)) * f.real * (1.0 - mirror); c = c * hidden + seen * (f0 * g.x + f90 * g.y);
  }
  b *= bore.sky; c *= bore.sky; var varnish = (skyGloss(v, n, s.coatRough) * coated + seen) * bore.sky;
  if (open.on > 0.0 && !grown && pastSeen()) {
    if (coat > 0.3 && s.coatRough < 0.25) { let m = mirrored(way + n * 0.06, reflect(-v, n), at); varnish = mix(varnish, m.rgb, m.a); }
    else if (coat <= 0.0 && s.rough < 0.2) { let m = mirrored(way + n * 0.06, reflect(-v, n), at); c = mix(c, m.rgb * (f0 * g.x + f90 * g.y), m.a); }
  }
  if (most > 0.0) {
    let left = 1.0 - most * max(nap, napSky(nl, nap_.rough)); a = a * left + flat_ * napLit(sheen, nap_.rough, n, v, l); flat_ *= left;
    b = b * (1.0 - most * nap) + above * sheen * nap * bore.sky; c *= 1.0 - most * nap;
  }
  a += flat_ * dull * PER_PI * (1.0 - schlick(plain, f90, vh));
  if (through > 0.0) {
    let away = saturate(-dot(n, l) * 0.8 + 0.25); let glow = pow(saturate(-dot(v, l)), 3.0); let green = s.colour * select(vec3f(1.15, 1.25, 0.45), vec3f(1.05, 1.0, 0.75), bloom) * PER_PI * through;
    // Inside a crown light comes from all sides, a little of it even on to the shaded side of leaves that look away.
    if (leaf) { a += frame.light * sunThrough(place, DIM, at) * exp(-DIM * crossed) * green * (0.10 + away * 0.46 + glow * 1.05); } else { a += sun * green * (away * 0.42 + glow * 0.75); }
  }
  if (q.model == SKINNED) { a += skinGlow(q, l, sun * s.shade); } if (q.model == HAIR) { a += hairShine(q, v, l, sun * s.shade); }
  // Lamps are not the sun's light, and small shadows do not dim them.
  let beam = helmet(way, n); let bl = saturate(dot(n, beam.l)) * beam.light; var lamp = whole * (streetAt(p, n) + bore.lamp) + bore.tube;
  if (max(bl.r, bl.b) > 0.0) { let vb = saturate(dot(v, normalize(beam.l + v))); lamp += bl * (dull * PER_PI * (1.0 - schlick(plain, f90, vb)) + mirrorOf(beam.l, v, n, f0, f90, s.rough) * again) * (1.0 - most * max(nap, napSky(saturate(dot(n, beam.l)), nap_.rough))); if (most > 0.0) { lamp += bl * napLit(sheen, nap_.rough, n, v, beam.l); } }
  // Headlamps light leaves and blades from any side. Their light has met the face already.
  let cars = headlamps(p, n, select(0.0, 1.0, grown)); if (max(cars.light.r, cars.red.r) > 0.0) { let vc = saturate(dot(v, normalize(cars.l + v))); lamp += cars.light * (dull * PER_PI * (1.0 - schlick(plain, f90, vc)) + select(mirrorOf(cars.l, v, n, f0, f90, s.rough) * again, vec3f(0.0), grown)) + whole * cars.red; }
  // Plates of signs throw light back so well that a lamp would burn them white after dark: `HELD` in src/world/signs.ts.
  if (s.model == PLATED) { let falls = dot(a + lamp, vec3f(1.0)) / max(dot(whole, vec3f(1.0)), 0.02); let held = mix(1.0, 1.0 / (1.0 + falls / 0.12), frame.lamps); a *= held; lamp *= held; }
  b = (b + c) * s.open + s.glow + lamp;
  if (coat > 0.0) { let e = glossAt(s.coatRough, nv); let keep = 1.0 - coat * schlick(vec3f(0.04), 1.0, nv); a = a * keep + coat * nl * sun * mirrorOf(l, v, n, vec3f(0.04), 1.0, s.coatRough); b = b * keep + coat * (varnish * (0.04 * e.x + e.y) + bl * mirrorOf(beam.l, v, n, vec3f(0.04), 1.0, s.coatRough)); }
  let all = a + b; return vec4f(all, dot(b, vec3f(1.0)) / max(dot(all, vec3f(1.0)), 1e-6));
}
