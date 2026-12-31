// The block of cells before the camera that holds the air: as `CELLS` in src/world/air.ts, but a real volume instead of tiles.
const SIDE = vec3f(160.0, 90.0, 64.0);
/** Metres of depth it reaches, and how much closer together the cells lie near the eye. */
const REACH = 340.0; const BEND = 2.2;
fn depthOf(k: f32) -> f32 { return REACH * pow(max(k, 0.0) / SIDE.z, BEND); }
fn cellOf(z: f32) -> f32 { return SIDE.z * pow(saturate(z / REACH), 1.0 / BEND); }
