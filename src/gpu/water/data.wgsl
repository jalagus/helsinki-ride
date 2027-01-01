// What all water is told for a picture: `send` in water.ts writes it.
const WAKES = 10; const FOWLS = 14; const LAMPS = 24;
/** The view below the surface shows this much more than the picture to every side: ripples show what lies a little beside it. */
const WIDER = 1.16;
struct Water {
  shore: vec4f, // middle of the map of the shore and half its width, metres; how calm the evening is
  how: vec4f, // 1: fine waves, reflections; how many boats and birds
  still: vec4f, // the level of the water whose mirror image was drawn; how much of that counts (0 none); how many street lamps
  boatAt: array<vec4f, 10>, boatIs: array<vec4f, 10>, boatLamp: array<vec4f, 10>, boatMore: array<vec4f, 10>, // place, direction; speed, half length, half width, bend of the path; colour and height of its lamp; lean of the path
  fowl: array<vec4f, 14>, fowlIs: array<vec4f, 14>, // place, velocity; size, how much it splashes
  lamps: array<vec4f, 24>, // street lamps by the water: place, power
}
