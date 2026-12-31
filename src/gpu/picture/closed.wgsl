/** Shade the sky's part of the light by how open the place is, and the sun's part by what is close by; then add what is thrown back from things near by. `share`: how much of the light is not the sun's; `open` and `thrown` from hollow.wgsl and bounce.wgsl. */
fn closed(lit: vec3f, share: f32, open: vec4f, thrown: vec3f) -> vec3f {
  let ao = open.r; let bright = saturate(dot(lit, vec3f(0.3, 0.5, 0.2)) * 0.8); let sunlit = max(1.0 - share, bright * 0.55); let tint = saturate(lit / (max(lit.r, max(lit.g, lit.b)) + 0.01)); let shade = mix(vec3f(pow(ao, 1.25)), vec3f(1.0), 0.20 * tint * (1.0 - ao));
  return lit * (1.0 - sunlit) * shade + lit * sunlit * mix(mix(1.0, ao, 0.22), 1.0, bright * 0.5) * (1.0 - (1.0 - open.a) * (1.0 - share) / max(sunlit, 1e-4)) + thrown * tint * mix(0.40, 0.16, bright);
}
