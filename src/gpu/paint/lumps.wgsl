// Relief between the size of a stone and the size of a road: dents and worn patches, cracks, clods, split rock.
// Height in metres, and how hollow each point is, 0 to 1; slope.wgsl works out the slopes.
#include "lib/pattern.wgsl"
#include "lib/painting.wgsl"
#include "lib/whole.wgsl"

fn lump(uv: vec2f) -> vec2f { var h = 0.0; var low = 0.0;
  if (own.layer == 0) {
    // Rolled asphalt: slightly wavy, with coarser places where the binder has gone, and shallow dents.
    let bare = rise(0.50, 0.68, fbm(uv, 6.0, 3.0)); let k = cells(uv, vec2f(170.0), 5.0, 1.0); let dent = cells(uv, vec2f(9.0), 8.0, 1.0);
    h = (fbm(uv, 5.0, 1.0) - 0.5) * 0.035 + (fbm(uv, 26.0, 2.0) - 0.5) * 0.013 + (vn(uv, vec2f(110.0), 4.0) - 0.5) * 0.0030;
    let stones = rise(0.0, 0.35, k.y) * k.z; h += bare * (stones * 0.008 - 0.007); low = bare * (1.0 - stones) * 0.75;
    let hole = rise(0.34, 0.12, dent.x + 0.25 * (fbm(uv, 40.0, 6.0) - 0.5)) * step(0.80, dent.z); h -= hole * 0.016; low = max(low, hole * 0.55);
  } else if (own.layer == 1) {
    // Cracks: long ones that wander, and nets of small ones where the ground has given way.
    let w = uv + 0.035 * vec2f(fbm(uv, 7.0, 1.0), fbm(uv, 7.0, 9.0)) + 0.006 * vec2f(fbm(uv, 60.0, 4.0), fbm(uv, 60.0, 7.0));
    let a = cells(w, vec2f(3.0), 2.0, 1.0); let b = cells(w, vec2f(38.0), 5.0, 1.0);
    let some = rise(0.52, 0.62, vn(uv, vec2f(5.0), 6.0)); let net = rise(0.66, 0.76, fbm(uv, 4.0, 12.0));
    low = max(rise(0.0042, 0.0008, a.y) * some, 0.7 * rise(0.034, 0.006, b.y) * net); h = -0.007 * low - 0.008 * net + 0.002 * net * b.z;
  } else if (own.layer == 2) {
    // Trodden earth: clods, hollows and stones.
    let k = cells(uv + 0.02 * fbm(uv, 12.0, 3.0), vec2f(26.0), 5.0, 1.0); let stones = rise(0.05, 0.42, k.y) * step(0.80, k.z);
    h = (fbm(uv, 9.0, 1.0) - 0.5) * 0.15 + (fbm(uv, 44.0, 2.0) - 0.5) * 0.040 + stones * 0.030; low = rise(0.50, 0.30, fbm(uv, 9.0, 1.0)) * 0.7;
  } else {
    // Split and weathered rock: tilted faces, steps between them, and pits.
    let w = uv + 0.09 * vec2f(fbm(uv, 5.0, 1.0), fbm(uv, 5.0, 9.0)) + 0.010 * vec2f(fbm(uv, 40.0, 2.0), fbm(uv, 40.0, 5.0)); let a = cells(w, vec2f(4.0, 7.0), 2.0, 1.0); let b = cells(w, vec2f(23.0, 31.0), 6.0, 1.0);
    let joint = rise(0.012, 0.0, a.y) * rise(0.60, 0.72, vn(uv, vec2f(7.0), 21.0)); let rough = fbm(uv, 12.0, 3.0); let ridge = 1.0 - abs(2.0 * fbm(w, 8.0, 14.0) - 1.0);
    h = 0.055 * a.z * rise(0.0, 0.30, a.y) + 0.016 * b.z * rise(0.0, 0.4, b.y) + (rough - 0.5) * 0.24 + 0.09 * ridge + (fbm(uv, 48.0, 5.0) - 0.5) * 0.060 - 0.03 * joint;
    low = max(0.8 * joint, 0.6 * rise(0.46, 0.30, rough));
  }
  return vec2f(h, min(low, 1.0));
}
@fragment fn fs(@builtin(position) at: vec4f) -> @location(0) vec4f { return vec4f(lump(at.xy / own.size), 0.0, 1.0); }
