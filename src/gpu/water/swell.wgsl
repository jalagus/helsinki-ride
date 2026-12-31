// How high the long waves stand, by metres to land and metres of open water upwind. The same stands in src/world/waves.ts for whatever floats and for WebGL (__tests__/swell.test.ts compares all three).
#include "sky/common.wgsl"
fn swell(land: f32, open: f32) -> f32 { return ramp(1.0, 40.0, land) * (0.10 + 0.90 * ramp(150.0, 4500.0, open)); }
