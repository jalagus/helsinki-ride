// Bars and wires that may be thinner than a point of the picture, as `thinMeshes` in src/world/thin.ts. For kinds with veils: declare `const THIN_LIST`, the place of aThin among the kind's lists, and end `laid()` with `thinned()`.
/** As long as a bar is wider than a point it is drawn like everything else. Further off its veil is, one point wide and as transparent as it is too wide. Keeps the share that is covered in `uv.y`. */
fn thinned(c: Corner, t: Thing, q: Point) -> Point {
  var p = q; p.uv.y = 1.0; if (SHADE) { return p; } let out = mineHalf(c, THIN_LIST).xyz; let wide = 1.4 * length(out); let need = 2.0 * length(frame.up) * frame.size.w * dot(p.way, frame.ahead); if (wide <= 0.0 || need <= wide) { return p; }
  p.uv.y = wide / need; if (THIN) { p.way += turnedBy(t, out * (need / wide - 1.0)); p.at = frame.view * vec4f(p.way, 1.0); } return p;
}
/** The share of a point that is covered. From 0.999 on the thing itself is drawn, below it the veil. */
fn coverOf(p: Point) -> f32 { return p.uv.y; }
