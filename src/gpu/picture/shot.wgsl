// What the passes of the picture know of the frame (`Shots` in shot.ts), and how they look into its depth. Rows count from the top. Needs `var<uniform> shot: Shot;`.
#include "sky/common.wgsl"
struct Shot {
  eye: vec3f, time: f32,
  across: vec4f, up: vec4f, ahead: vec4f, // as far as the edge of the picture to the right and up, and one metre ahead; without the shake of the frame. In w of the first two how far that is
  sun: vec3f, exposure: f32, light: vec3f, haze: f32, // `light`: colour of the sun or the moon times its power
  size: vec4f, out: vec4f, // points of the world as it is drawn and of the screen, and 1 over them
  shake: vec2f, frame: f32, cut: f32, // in points to the right and down; frames so far, 0 to 63; 1: nothing of the frame before can be used
  focus: f32, blur: f32, dark: f32, mist: f32,
  bank: f32, share: f32, direct: f32, spare: f32, // how far the meter moves; how much sun there is for small shadows
}
/** Metres ahead of the eye; far beyond everything where nothing stands. */
fn metres(d: f32) -> f32 { return 0.2 / max(d, 1e-6); }
/** Beyond this there is only sky. */
const NOTHING = 100000.0;
/** From the eye through a place in the picture, one metre ahead. */
fn rayTo(uv: vec2f) -> vec3f { return shot.ahead.xyz + shot.across.xyz * (uv.x * 2.0 - 1.0) + shot.up.xyz * (1.0 - uv.y * 2.0); }
