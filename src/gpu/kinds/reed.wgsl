// Reeds that stand in the water, as `material` in src/world/reeds.ts. Change both together.
#include "lib/kind.wgsl"
/** Stems grow wider with distance, or they would flicker and vanish; and they sway, the tips most. */
fn moved(c: Corner, t: Thing, way: vec3f, time: f32) -> vec3f {
  let root = origin(t); let y = c.at.y; let side = turnedBy(t, vec3f(c.wall.x, 0.0, c.wall.y)) * (0.8 + 0.05 * distance(root.xz, frame.eye.xz));
  let wind = vec2f(sin(time * 1.3 + root.x * 0.35 + root.z * 0.2), cos(time * 1.1 + root.z * 0.3)) * 0.05 + vec2f(0.05, -0.02) * sin(time * 0.31 + root.x * 0.05); return side + vec3f(wind.x, 0.0, wind.y) * y * y * 2.0;
}
/** Lit as the bed as a whole, from above: single stems would glitter. */
fn surface(p: Point) -> Surface { var s = plainSurface(p); s.normal = vec3f(0.0, 1.0, 0.0); return s; }
