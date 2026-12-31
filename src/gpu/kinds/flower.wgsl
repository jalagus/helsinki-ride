// Garden flowers and climbers, as `Garden` in src/world/flowers.ts. Change both together.
#include "lib/kind.wgsl"
/** What hangs down swings the other way. */
fn moved(c: Corner, t: Thing, _way: vec3f, time: f32) -> vec3f {
  let at = origin(t); let ph = at.x * 0.9 + at.z * 1.3; let by = (vec2f(sin(time * 1.3 + ph), cos(time * 1.1 + ph)) * 0.030 + vec2f(sin(time * 3.1 + ph * 2.0), cos(time * 2.7 + ph)) * 0.008) * c.at.y * abs(c.at.y); return turnedBy(t, vec3f(by.x, 0.0, by.y));
}
fn surface(p: Point) -> Surface { var s = plainSurface(p); s.model = BLOOM; s.thin = 0.7; return s; }
