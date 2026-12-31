// Traffic lights: whatever is bright of colour shines (src/world/signals.ts). `own.x`: how much.
#include "lib/kind.wgsl"
fn surface(p: Point) -> Surface { var s = plainSurface(p); s.glow += p.colour * looks[p.look].own[0].x * smoothstep(0.2, 0.5, max(p.colour.r, p.colour.g)); return s; }
