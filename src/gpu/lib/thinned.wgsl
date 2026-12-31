/** Wires and bars too thin for a point, laid over the picture when haze is in it already, so it takes its share from them here: `widened` and `HIDDEN` in src/world/thin.ts. For kinds with `thin` in kinds/table.ts; bars bring how much they cover in `uv.y` (lib/thin.wgsl), woven wire in its own alpha. */
@fragment fn thin_(p: Point, @builtin(front_facing) f: bool) -> @location(0) vec4f {
  front = f; let s = done(p); var a = s.alpha; let deep = dot(p.way, frame.ahead); let c = lit(s, p.way, p.at.xy).rgb;
  if ((looks[p.look].marks & 8u) != 0u) { if (!f || p.uv.y >= 0.999) { discard; } a *= p.uv.y; } // FLAG veil of props and rails; both sides would count each bar twice
  let bank = frame.bank * deep; return vec4f(c, a * exp(-pow(frame.haze * deep, 1.15) - frame.mist * 0.003 * deep - min(bank * bank, 60.0)));
}
/** How far off such a bar is, for the blending of frames, which finds each point's past by its distance (`Lean.bars`). What covers little of its point leaves that to what lies behind. */
@fragment fn mark_(p: Point) -> @location(0) vec4f { let s = done(p); let veil = (looks[p.look].marks & 8u) != 0u; if (select(s.alpha, p.uv.y, veil) < 0.25 || (veil && p.uv.y >= 0.999)) { discard; } return vec4f(0.0, 0.0, 0.0, length(p.way)); }
