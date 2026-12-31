/** Metres by which something moves a corner (wind, waves) at a time, given the way from the eye to it. A kind may have its own; the shadow pass and the frame before ask for it as well. */
fn moved(_c: Corner, _t: Thing, _way: vec3f, _time: f32) -> vec3f { return vec3f(0.0); }
