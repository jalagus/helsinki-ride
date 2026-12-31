/** Glass: lit here, for the light pass knows only what lies in front. Water lights itself (water/pond.wgsl). */
@fragment fn clear_(p: Point, @builtin(front_facing) f: bool) -> @location(0) vec4f { front = f; let s = done(p); return vec4f(lit(s, p.way, p.at.xy).rgb, s.alpha); }
