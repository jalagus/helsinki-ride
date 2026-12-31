// What the whole sky, with the lit ground below, gives to a surface. Needs sky/lookup.wgsl with its bindings and
//   var skyShine: texture_cube<f32>;  bound to `shine` of sky/sky.ts.
// The same numbers as Three's light from an environment (envmap_physical_pars_fragment), so that both renderers agree.
const SHINE_LAST = 5.0;
/** Light on a dull surface that faces `n`: multiply its colour by it, with no division by pi. */
fn skyLight(n: vec3f) -> vec3f { return textureSampleLevel(skyShine, skyBy, n, SHINE_LAST).rgb * heaven.ambient; }
/** What a surface of this roughness mirrors: `to` the eye, `n` the surface. To be multiplied by the share it throws back. */
fn skyGloss(to: vec3f, n: vec3f, rough: f32) -> vec3f {
  let r4 = rough * rough * rough * rough; let r = normalize(mix(reflect(-to, n), n, r4)); return textureSampleLevel(skyShine, skyBy, r, SHINE_LAST * rough * (2.0 - rough)).rgb * heaven.ambient;
}
