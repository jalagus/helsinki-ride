// The dark where something stands on the ground (src/world/contact.ts), and ruts in mud (src/world/north/lot.ts). Laid over the lit picture, a little nearer than what lies beneath. Change both together.
// Lists of a corner: `aEdge`, how far the edge of what stands there lies from the middle, across and along; `aRut`, metres across and along the rut and how plain it is. `own` of contact: how dark, and how soft.
#include "lib/kind.wgsl"
#include "lib/glsl.wgsl"
#include "lib/grain.wgsl"
const RUTS = 1u;
fn laid(c: Corner, _t: Thing, q: Point) -> Point {
  var p = q; if (looks[c.look].layer == RUTS) { p.more = vec4f(mine(c, 1u, 0u), mine(c, 1u, 1u), mine(c, 1u, 2u), 0.0); p.uv = c.at.xz; } else { p.more = vec4f(mine(c, 0u, 0u), mine(c, 0u, 1u), 0.0, 0.0); } return p;
}
/** Two lips pressed up beside the wheel and the print of its cleats, broken where the ground is hard. */
fn surface(p: Point) -> Surface {
  var s = plainSurface(p); let rut = p.more.xyz; let lot = p.uv; let px = fwidth(rut.y); let u = rut.x + 0.05 * (cloud(vec3f(lot * 1.7, 4.0)) - 0.5); let across = abs(u); let hard = cloud(vec3f(lot * 0.45, 2.0)); let crumb = cloud(vec3f(lot * 24.0, 1.0));
  let bed = rise(0.24, 0.17, across); let lip = smoothstep(0.16, 0.23, across) * rise(0.34, 0.25, across); let cleat = mix(smoothstep(0.35, 0.6, abs(fract((rut.y + across * 0.7) / 0.27) - 0.5) * 2.0), 0.55, smoothstep(0.06, 0.2, px));
  s.colour = mix(s.colour * (0.75 + 0.5 * cleat), vec3f(0.36, 0.33, 0.28), lip) * (0.75 + 0.5 * crumb); s.alpha = rut.z * max(bed * (0.34 + 0.36 * cleat), lip * 0.55) * smoothstep(0.30, 0.55, hard) * (0.7 + 0.5 * crumb); if (looks[p.look].layer == RUTS && s.alpha < 0.01) { discard; } return s;
}
@fragment fn clear_(p: Point, @builtin(front_facing) f: bool) -> @location(0) vec4f {
  front = f; let l = looks[p.look]; let s = done(p); if (l.layer == RUTS) { return vec4f(lit(s, p.way, p.at.xy).rgb, min(s.alpha, 1.0)); }
  let soft = l.own[0].y; let q = abs(p.uv) - p.more.xy + soft * 0.7; let d = length(max(q, vec2f(0.0))) + min(max(q.x, q.y), 0.0); let k = 1.0 - smoothstep(-0.3 * soft, 1.7 * soft, d); return vec4f(0.0, 0.0, 0.0, l.own[0].x * k * k);
}
