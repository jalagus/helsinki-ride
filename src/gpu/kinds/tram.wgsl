// Trams: hull, doors, windows with what is behind them, and near by the real inside: a port of `tramMaterial` in src/world/trams.ts. Change both together.
// Lists of a corner: sort of part (0 hull, 1 gaps, 2 what is on the roof, 3 bogies, 4 rubber, 5 screens, 6 and more the inside); doors: on which side, and which way they slide. The row of a piece, flat in `own`: a number, 1 for the part that leads, how far the doors are open, how much one looks inside.
#include "lib/kind.wgsl"
#include "lib/glsl.wgsl"
#include "lib/grain.wgsl"
const END = 1u; const PANE = 2u; const LOW = vec3f(0.0030, 0.1470, 0.0595); const BAND = vec3f(0.8148, 0.6939, 0.2747);
/** Half as long as an end and a middle are. */
const HALF_END = 4.95; const HALF_MID = 3.60;
var<private> tramGlow: f32; var<private> tramRough: f32; var<private> tramMetal: f32; var<private> tramCoat: f32; var<private> tramGlass: f32; var<private> tramPane: f32; var<private> tramGone: f32;

fn shaped(c: Corner, _t: Thing, was: bool) -> Corner {
  let part = mine(c, 0u, 0u); let door = vec2f(mine(c, 1u, 0u), mine(c, 1u, 1u)); let how = piece(c, 0u, was); let side = select(-1.0, 1.0 - 2.0 * how.y, (looks[c.look].marks & END) != 0u); var o = c;
  if (part > 3.5 && (how.w <= 0.0 || door.x * side < -0.5)) { o.at = vec3f(0.0, 1.0, 0.0); } else if (abs(door.y) > 0.5) { o.at.x += door.x * 0.075 * smoothstep(0.0, 0.18, how.z); o.at.z += door.y * 0.63 * smoothstep(0.10, 1.0, how.z); } return o;
}
fn laid(c: Corner, _t: Thing, q: Point) -> Point { var p = q; p.more = vec4f(c.at, mine(c, 0u, 0u)); p.uv = vec2f(c.normal.z, 0.0); p.own = piece(c, 0u, false); return p; }

fn line_(px: f32, d: f32, w: f32) -> f32 { return 1.0 - smoothstep(w - px, w + px, abs(d)); }
fn within_(px: f32, v: f32, a: f32, b: f32) -> f32 { return smoothstep(a - px, a + px, v) * (1.0 - smoothstep(b - px, b + px, v)); }
fn tramLook(p: vec3f, nz: f32, how: vec4f, part: i32, px: f32, isEnd: bool, night: f32) -> vec3f {
  tramGlow = 0.0; tramRough = 0.4; tramMetal = 0.0; tramCoat = 1.0; tramGlass = 0.0; tramPane = 0.0; tramGone = 0.0;
  if (part == 1) { tramRough = 0.85; tramCoat = 0.0; return vec3f(0.018); }
  if (part == 2) { tramRough = 0.6; tramCoat = 0.0; return vec3f(0.42, 0.43, 0.42) * (0.75 + 0.3 * cloud(p * 1.7)); }
  if (part == 3) { tramRough = 0.45; tramMetal = 0.8; tramCoat = 0.0; return vec3f(0.12, 0.115, 0.11); }
  if (part == 4) { tramRough = 0.5; tramCoat = 0.0; return vec3f(0.022); }
  if (part == 5) { tramRough = 0.06; tramCoat = 0.0; tramGlass = 1.0; tramPane = 1.0; return vec3f(0.01); }
  // Inside. Less of the sky comes in than the light of the street would have it, most of it by the windows.
  if (part > 5) {
    tramCoat = 0.0; tramRough = select(0.75, 0.3, part == 9); var day = 0.34 + 0.22 * rise(0.5, 1.1, abs(p.x));
    if (isEnd && p.z > 2.75) { day *= 1.15; } // the cab lies open to its great window
    let c = select(select(select(select(select(vec3f(0.03), vec3f(0.75), part == 10), vec3f(0.62, 0.42, 0.045), part == 9), mix(vec3f(0.020, 0.085, 0.066), vec3f(0.055, 0.15, 0.11), step(0.5, fract(p.y * 9.0 + 0.5 * step(0.5, fract(p.x * 9.0))))), part == 8), vec3f(0.50, 0.50, 0.47), part == 7), vec3f(0.085, 0.09, 0.095) * (0.8 + 0.4 * grit(floor(p * 90.0))), part == 6);
    tramGlow = select(0.0, 0.35 + 2.4 * night, part == 10); tramGone = select(night * (0.34 + 0.16 * rise(0.4, 2.0, p.y)), 0.0, part == 10); return c * day;
  }
  let len = select(7.20, 9.90, isEnd); let nose = select(0.0, rise(len * 0.5 - 1.75, len * 0.5 - 1.55, p.z), isEnd); let nose_ = select(0.0, rise(0.55, 0.75, nz), isEnd);
  let y = p.y; let grime = cloud(p * vec3f(1.6, 0.9, 1.6)) * rise(1.2, 0.2, y);
  var c = mix(BAND, LOW, rise(px, -px, y - 1.02));
  c = mix(c, vec3f(0.50, 0.51, 0.50), rise(-px, px, y - 3.12)); // the roof
  // Windows run on as one dark band; doors are glass from floor to top.
  let side = 1.0 - nose_; let band = within_(px, y, 1.14, 2.62) * side * rise(-len * 0.5 + 0.12, -len * 0.5 + 0.16, p.z);
  let at = select(select(select(p.z - (-2.60), p.z - (1.90), abs(p.z - (1.90)) < abs(p.z - (-2.60))), p.z - (0.05), !isEnd), 1e3, p.x * (select(-1.0, 0.5 - how.y, isEnd)) < 0.0);
  let door = within_(px, at, -0.66, 0.66) * within_(px, y, 0.36, 2.62) * side; let wide = abs(at) - 0.62 * how.z; let frame = door * max(max(line_(px, select(wide, at, how.z < 0.02), 0.028), line_(px, abs(at) - 0.63, 0.035)), max(line_(px, y - 0.42, 0.06), line_(px, y - 2.58, 0.05)));
  let post = band * (1.0 - door) * line_(px, fract((p.z + 0.35) / 1.55) * 1.55 - 0.775, 0.04);
  let corner = select(0.0, within_(px, nz, 0.46, 0.74) * within_(px, y, 1.12, 2.62), isEnd); let screen = nose_ * within_(px, y, 1.12, 2.60); let sign_ = nose_ * within_(px, y, 2.62, 2.92) * within_(px, abs(p.x), -1.0, 0.78);
  let glass = max(max(band * (1.0 - post), door * (1.0 - frame)), screen) * (1.0 - corner);
  // What can be seen inside: seats and a lit ceiling, shifted with the way one looks through the pane.
  var inside = vec3f(0.020, 0.024, 0.026); let row = (p.z + len * 0.5 - 0.62) / 0.86; let one = fract(row + 0.5) - 0.5; let who = grit(vec3f(floor(row + 0.5) * 7.0, select(23.0, 11.0, p.x > 0.0), how.x * 100.0));
  let seat = (1.0 - step(0.24, abs(one + 0.27) + 0.17)) * rise(1.50, 1.44, y) * (1.0 - door); let head = select(0.0, (1.0 - door) * max(1.0 - rise(0.9, 1.1, length(vec2f(one * 0.86 + 0.07, y - 1.63) / vec2f(0.095, 0.125))), (1.0 - rise(0.15, 0.17, abs(one * 0.86 + 0.09))) * rise(1.52, 1.46, y)), who < 0.45); let lit = rise(2.2, 2.55, y);
  inside += seat * vec3f(0.012, 0.030, 0.026); inside = mix(inside, vec3f(0.05, 0.04, 0.035) * (0.3 + who * 2.0), head); c = mix(c, vec3f(0.03), max(max(max(band, door), screen), corner)); c = mix(c, inside, glass); c = mix(c, vec3f(0.012), sign_);
  tramGlow = glass * night * (0.10 + 0.42 * lit + 0.10 * rise(1.3, 2.4, y) - 0.07 * seat) * (1.0 - 0.75 * head) * (0.75 + 0.5 * cloud(vec3f(p.z * 1.3 + how.x * 9.0, y * 1.1, 2.0))) * (select(1.0, 0.12, screen > 0.5));
  // One pane, not a pane under varnish: mirrored twice, light from the street washed the dark windows out.
  tramRough = mix(0.34, 0.06, max(glass, sign_)); tramPane = glass; tramGone = door; tramGlass = max(glass, sign_); tramCoat = 1.0 - tramGlass; c *= 1.0 - 0.35 * grime * (1.0 - glass);
  // What WebGL leaves out: seals round the panes, a gutter, and the dust of the ballast, which climbs the skirt and runs down it, and dulls the roof.
  let solid = 1.0 - glass; let seal = side * solid * max(line_(px, y - 1.125, 0.016), line_(px, y - 2.635, 0.016)) * rise(-len * 0.5 + 0.10, -len * 0.5 + 0.14, p.z); c = mix(c, vec3f(0.016), max(seal, 0.55 * solid * line_(px, y - 3.085, 0.008)));
  let run = cloud(vec3f(p.x * 9.0, y * 0.7, p.z * 9.0)); let fleck = cloud(p * 7.0) * 0.6 + cloud(p * 31.0) * 0.4; let dust = solid * saturate((0.62 * rise(0.95, 0.25, y) + 0.16 * rise(0.45, 0.75, run) * rise(1.2, 0.9, y) + 0.10 * rise(0.5, 0.8, run) * rise(2.6, 2.9, y)) * (0.35 + 1.1 * fleck) + 0.34 * rise(3.10, 3.25, y) * (0.3 + fleck));
  c = mix(c, vec3f(0.120, 0.104, 0.083), dust * 0.62); tramRough = mix(tramRough, 0.8, dust); tramCoat *= 1.0 - 0.75 * dust; c *= 1.0 - 0.45 * solid * rise(0.43, 0.39, y);
  // Lamps low at the corners of the nose: a dark glass with two lights in it and a bright line above them.
  let in_ = vec2f(abs(p.x) - 0.58, y - 0.80); let case_ = nose_ * rise(0.012 + px, 0.012 - px, length(max(abs(in_) - vec2f(0.20, 0.075), vec2f(0.0)))); let eye_ = min(length(in_ - vec2f(-0.085, -0.012)), length(in_ - vec2f(0.075, -0.012)));
  c = mix(c, vec3f(0.012, 0.013, 0.014), case_); c = mix(c, vec3f(0.30, 0.31, 0.32) * (0.35 + 0.65 * abs(sin(eye_ * 260.0))), case_ * rise(0.055 + px, 0.055 - px, eye_)); c = mix(c, vec3f(0.55), case_ * rise(0.022 + px, 0.022 - px, eye_)); tramRough = mix(tramRough, 0.08, case_);
  let lamp = case_ * max(rise(0.030 + px, 0.030 - px, eye_) * night, within_(px, in_.y, 0.050, 0.064) * within_(px, abs(p.x), 0.41, 0.76)); c = mix(c, vec3f(0.75), lamp); tramGlow = mix(tramGlow, 1.6 + 5.0 * night, lamp * step(0.5, how.y));
  if (lamp * step(how.y, 0.5) > 0.5) { c = vec3f(0.35, 0.01, 0.01); tramGlow = 0.8 + night; }
  // Panels, and the edge of the skirt.
  c *= 1.0 - 0.5 * (1.0 - glass) * max(line_(px, y - 1.02, 0.006), line_(px, fract(p.z / 1.55 + 0.1) * 1.55 - 0.775, 0.004) * step(y, 1.0) * side);
  return c * mix(1.0, 0.9, nose * 0.3);
}

fn surface(p: Point) -> Surface {
  var s = plainSurface(p); let l = looks[p.look]; let isEnd = (l.marks & END) != 0u; let pane = (l.marks & PANE) != 0u; let night = l.own[0].x; let part = i32(p.more.w + 0.5); let at = p.more.xyz; let how = p.own; let px = length(fwidth(at)) + 1e-4;
  var c = tramLook(at, p.uv.x, how, part, px, isEnd, night); var warm = vec3f(0.0); let near = fract(52.9829189 * fract(dot(floor(p.at.xy), vec2f(0.06711056, 0.00583715)))) < how.w; if (part > 3 && !near) { discard; }
  if (pane) {
    // Only the glass. It mirrors more than other glass, a tenth, and nothing of its own.
    if (!front || (part == 0 && (!near || tramPane < 0.5 || tramGone > 0.5))) { discard; } s = glazed(s, vec3f(0.111)); s.colour = vec3f(0.0); s.metal = 1.0; s.rough = tramRough; if (isEnd && p.uv.x > 0.5) { s = glazed(s, vec3f(0.060)); s.rough = 0.21; } // the bent screen asks the sky alone: looked for in the picture, what it mirrors was drawn out into upright bands
     s.glow = vec3f(0.0); return s;
  }
  if (part == 0) {
    if (near && (tramPane > 0.5 || tramGone > 0.5 || (!isEnd && abs(at.z) > HALF_MID - 0.01) || (at.z < 0.01 - select(HALF_MID, HALF_END, isEnd) && abs(at.x) < 0.80 && at.y > 0.36 && at.y < 2.45))) { discard; }
    // The back of the hull is the wall inside.
    if (!front) { if (!near) { discard; } c = select(vec3f(0.27, 0.27, 0.25), vec3f(0.055), isEnd && at.z > 2.72); tramGlow = 0.0; tramRough = 0.7; tramCoat = 0.0; tramGlass = 0.0; warm = c * night * 0.9; }
  } else if (part > 5) { warm = c * tramGone * 1.5; }
  if (part == 0 && isEnd && p.uv.x > 0.5 && tramPane > 0.5) { tramRough = 0.21; }
  s.colour = c; s.rough = tramRough; s.metal = tramMetal; s.coat *= tramCoat; s.glow = warm * vec3f(1.0, 0.88, 0.70) + tramGlow * select(vec3f(1.0, 0.86, 0.64), vec3f(1.0, 0.03, 0.01), how.y < 0.5 && c.r > 0.3 && c.g < 0.05);
  // Seen aslant its panes mirror less than others do.
  // Painted sheet is never quite flat: what it mirrors swims.
  if (part == 0 && front && tramPane < 0.5) { let wave = vec3f(cloud(at * 2.1 + 3.0), cloud(at * 2.1 + 13.0), cloud(at * 2.1 + 29.0)) - 0.5; s.normal = normalize(s.normal + wave * 0.022); }
  let slant = pow(1.0 - abs(dot(p.normal, normalize(p.way))), 5.0); s.open = (0.04 + (0.96 - 0.55 * tramGlass) * slant) / (0.04 + 0.96 * slant); return s;
}
/** What a pane mirrors is added to what one sees through it; aslant and in full reflection it hides that. */
@fragment fn clear_(p: Point, @builtin(front_facing) f: bool) -> @location(0) vec4f {
  front = f; let s = done(p); var edge = 1.0 - abs(dot(s.normal, normalize(p.way))); edge *= edge; return vec4f(lit(s, p.way, p.at.xy).rgb, mix(0.5, 1.0, edge * edge * 0.8));
}
/** The panes as the nearest thing, for small shadows: the inside is lit by hand in `tramLook`, and they would darken it once more. */
@fragment fn top_(p: Point, @builtin(front_facing) f: bool) { front = f; _ = done(p); }
