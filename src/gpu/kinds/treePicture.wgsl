// A tree far off: one of eight pictures of it (paint/trees.wgsl), which know their colours, which way their leaves face, and how deep the crown is. As `farMaterials` in src/world/plants.ts. Change both together.
#include "lib/kind.wgsl"
#include "lib/glsl.wgsl"
#include "plants/woods.wgsl"
@group(2) @binding(0) var<uniform> how: Woods;
@group(2) @binding(1) var trees: texture_2d_array<f32>; // square roots of colours; alpha 1 where something is
@group(2) @binding(2) var facings: texture_2d_array<f32>; // across, up, the nearest leaf, the farthest

/** `FRAME`, `DEEP` and `CELL` in src/world/plants.ts: width of a picture in tree heights, depth before and behind the trunk, points across. */
const FRAME = 1.12; const DEEP = 0.6; const CELL = 448.0; /** As in plants.ts. */ const BELOW = 0.30;
/** Which models are spruces, painted needle by needle (`VARIANTS` in src/world/treeModels.ts). */ const SPRUCE = vec2i(5, 7);
/** Where on its layer a place on a view lies. The other half of the way round are the same four, mirrored. */
fn spot(p: vec2f, view: f32) -> vec2f { return vec2f(select(p.x, 1.0 - p.x, view > VIEWS - 0.5), (view % VIEWS + p.y) / VIEWS); }

/** Its shade: the picture as it is, of the nearer side. */
fn holes(p: Point) -> f32 { return textureSample(trees, smooth_, spot(p.uv, select(p.own.x, p.own.y, p.own.z > 0.5)), i32(p.own.w + 0.5)).a; }

fn surface(p: Point) -> Surface {
  var s = plainSurface(p); let model = i32(p.own.w + 0.5); let large = p.more.zw; let view = select(p.own.x, p.own.y, drift(p.at.xy + 23.0) < p.own.z); let at = spot(p.uv, view); let back = view > VIEWS - 0.5;
  let px = dpdx(p.uv) * vec2f(0.57, 0.57 / VIEWS); let py = dpdy(p.uv) * vec2f(0.57, 0.57 / VIEWS); let t = textureSampleGrad(trees, smooth_, at, model, px, py); let raw = textureSampleGrad(facings, smooth_, at, model, px, py);
  // In the smaller copies leaves are mixed with the empty ground between them, dark and facing nowhere: as far as those are read it is taken out again by how much is covered. Not all of it, for at its finest that dark stands for the depth of the crown, and `EVEN` is fitted to it.
  let raw_points = fwidth(p.uv.y) * CELL; let points = max(raw_points, 1.0); let small = saturate(log2(points * 0.57)); let needles = model >= SPRUCE.x && model <= SPRUCE.y; let finest = rise(1.3, 0.6, raw_points); let filled = pow(max(t.a, 0.15), -select(small, 1.0, needles)); let nd = saturate((raw - 0.5) * filled + 0.5);
  let alpha = t.a * (1.0 + 0.22 * max(0.0, log2(points) - 0.8)); let edge = saturate((alpha - select(0.4, mix(0.18, 0.28, how.deep), needles)) / max(fwidth(alpha), 1e-4) + 0.5);
  // The fringe of a spruce is finer than a point of its picture: cut at one value it closes into round clumps, so there what is covered counts as it is; enlarged, on Medium and Low, that alone would blur it. Where nothing blends the frames it has to be cut.
  if (mix(edge, min(1.0, alpha * 1.25), select(0.0, 1.0 - 0.65 * finest, needles && frame.blended > 0.5)) <= drift(p.at.xy)) { discard; }
  // On Medium and Low (fewer `steps`) a spruce takes over from few large cards, which are darker than the whole crown.
  // Light sent on from leaf to leaf grows greener. Wood has neither that nor the colour a tree's leaves have of their own.
  let c = min(t.rgb * t.rgb * pow(filled, select(1.2, 2.0, needles)), vec3f(1.0));
  // It was painted from straight ahead. Whoever stands close by looks up into the crown and sees the shaded undersides of its branches, which are not on it.
  let under = 1.0 - BELOW * rise(0.10, 0.36, p.way.y / length(p.way)); let leafy = rise(1.0, 1.25, c.g / max(c.r, 1e-3)); s.colour = c * mix(vec3f(1.0), s.colour * select(vec3f(0.94, 1.04, 0.66), vec3f(0.92, 1.02, 0.79) * select(1.0, 0.85, how.steps < 5.0), needles) * under, leafy); s.alpha = 1.0; s.thin = leafy; s.model = FARLEAF;
  var nl = vec3f(nd.xy * 2.0 - 1.0, 0.0); nl.z = sqrt(max(0.0, 1.0 - dot(nl.xy, nl.xy))); if (back) { nl.x = -nl.x; } let side = p.normal; let toward = cross(side, vec3f(0.0, 1.0, 0.0)); s.normal = normalize(side * nl.x + vec3f(0.0, nl.y, 0.0) + toward * nl.z);
  // The picture knows how deep the crown is at every point, before and behind: from the leaf one sees the light is followed towards the sun, and the metres of leaves it has crossed are added up.
  let way = vec3f(dot(frame.sun, side), frame.sun.y, dot(frame.sun, toward)) / large.xyx; let here = vec3f(p.uv, (nd.b * 2.0 - 1.0) * DEEP); let turn = drift(p.at.xy + 61.0); var last = 0.0; var crossed = 0.0;
  // How far behind the leaves around it this one lies: there the sky does not reach.
  let sunk = max(0.0, textureSampleGrad(facings, smooth_, at, model, vec2f(0.10, 0.0), vec2f(0.0, 0.10 / VIEWS)).b - nd.b) * 2.0 * DEEP * large.x;
  for (var k = 0.0; k < min(how.steps, 8.0); k += 1.0) {
    let far = 7.0 * pow((k + turn) / how.steps, 1.6); let q = here + way * far * vec3f(1.0 / FRAME, 1.0 / FRAME, 1.0); if (q.x < 0.01 || q.x > 0.99 || q.y > 0.99) { break; }
    let d = (textureSampleGrad(facings, smooth_, spot(q.xy, view), model, px * 2.0, py * 2.0).ba * 2.0 - 1.0) * DEEP; let within = saturate(vec2f(d.x - q.z, q.z - d.y) * large.x / 0.35); crossed += within.x * within.y * step(0.02, d.x - d.y) * (far - last); last = far;
  }
  // Rougher where the leaves of the picture turn within a point: `done` sees only the flat card.
  let bent = max(abs(dpdx(s.normal)), abs(dpdy(s.normal))); s.rough = min(s.rough + max(bent.x, max(bent.y, bent.z)), 1.0);
  s.shade = exp(-0.5 * crossed);
  // Leaves close by lie in each other's small shadows, and so do those of the picture. On Low there are none, neither here nor there, and near crowns are judged by 0.70 (`LOW_SKY` in leaf.wgsl).
  s.open = mix(0.70, 1.0, how.deep) * exp(-0.75 * sunk);
  // The picture that casts the shadow faces the sun and cuts through this one: half the crown would lie in its own shade, with a straight edge down the middle. So shade is asked for just before that picture, further up the same ray.
  let level = max(length(frame.sun.xz), 0.2); s.coat = saturate(max(0.0, 0.6 - dot(side.xz * p.more.x, frame.sun.xz) / level) / level / FAR_STEP); return s;
}
