/** An even pattern of dots, 0 to 1. */
/** The same, but another one in every frame, for what the blending of frames evens out. Where frames are not blended that would flicker: there one half is the border. */
fn drift(g: vec2f) -> f32 { if (frame.blended < 0.5) { return 0.5; } return dots(g + 5.588238 * (frame.count % 61.0)); }
fn dots(g: vec2f) -> f32 { return fract(52.9829189 * fract(dot(g, vec2f(0.06711056, 0.00583715)))); }
