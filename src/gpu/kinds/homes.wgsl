// Homes as one sees them by day, from Medium up; WebGL and Low keep the plainer windows of facade.wgsl.
// Two or three bays of a storey are one flat with one taste: its curtains, blinds, plants. What differs from window to window comes from the window's own number `id`, as the lamps after dark do, so the same windows stay lit.
// All of it is made up from numbers. Nothing here knows who lives anywhere.

/** Where a look into a room ended (metres in the bay, and how deep), and which way that surface faces: 1 aside, 2 up or down, 3 back at the window, 0 a thing in the room. */
var<private> gHit: vec4f;

fn among(r: f32, a: vec3f, b: vec3f, c: vec3f, d: vec3f) -> vec3f { return select(select(select(d, c, r < 0.75), b, r < 0.5), a, r < 0.25); }
/** Cloth: mostly white, cream or linen, in every third home a colour. */
fn clothOf(who: f32, era: i32) -> vec3f {
  let pale = among(fract(who * 7.0), vec3f(0.72, 0.71, 0.68), vec3f(0.66, 0.60, 0.49), vec3f(0.55, 0.53, 0.50), vec3f(0.70, 0.69, 0.68));
  let warm = among(fract(who * 53.0), vec3f(0.46, 0.20, 0.11), vec3f(0.52, 0.36, 0.12), vec3f(0.42, 0.33, 0.24), vec3f(0.50, 0.30, 0.27));
  let cool = among(fract(who * 53.0), vec3f(0.28, 0.35, 0.26), vec3f(0.20, 0.28, 0.38), vec3f(0.30, 0.31, 0.32), vec3f(0.13, 0.135, 0.145));
  return select(pale, select(warm, cool, fract(who * 19.0) < select(0.35, 0.75, era == 3)), fract(who * 11.0) < 0.36);
}
/** Cloth in folds, which lie neither evenly nor quite upright. Folds thinner than a point are their own mean. */
fn folds(x: f32, y: f32, many: f32, seed: f32, clear_: f32) -> f32 { return 0.80 + 0.20 * clear_ * sin(x * many + 2.2 * sin(x * many * 0.23 + seed * 40.0) + 0.7 * sin(y * 1.3 + seed * 9.0)); }

/** What hangs, stands and lies behind a pane. `hung`: how much of it is close to the glass, where daylight is; `gap`: no glass here, the sash stands open. */
struct Home { inside: vec3f, hung: f32, gap: f32, sash: f32 }

/** `g`: the place on the pane, `vent`: from where to where its narrow sash goes, equal if it has none. */
fn home(g: vec2f, d: vec3f, mid: vec2f, h: vec2f, bay: f32, cell: vec2f, house: f32, id: f32, era: i32, vent: vec2f, door: bool, fw: f32, room_: vec3f) -> Home {
  let many = select(3.0, 2.0, era == 0); let who = rnd(vec2f(floor((cell.x + floor(many * rnd(vec2f(house, 2.0)))) / many), cell.y) + house + 5.7);
  let a = g.x - (mid.x - h.x); let b = mid.x + h.x - g.x; let top = mid.y + h.y - g.y; let foot = g.y - (mid.y - h.y); let clear_ = 1.0 - rise(0.016, 0.045, fw); let cloth = clothOf(who, era); var o: Home; o.inside = room_;
  // From across the street a house is a pattern of light, middle and dark panes, flat by flat: blinds let down and dense nets as light as the wall, cloth drawn halfway, and rooms one looks into. About a third each, as in photos of such houses; now and then a window goes its own way.
  let own_ = fract(id * 149.0) < 0.28; let tone = select(fract(who * 131.0), fract(id * 157.0), own_); let light = tone < 0.35; let middle = !light && tone < 0.68; let how_ = fract(who * 29.0 + tone * 7.0); let worn = 0.86 + 0.14 * fract(who * 263.0);
  // Nets, mostly in older homes; the room is a shadow behind them.
  let nets = select(0.0, select(0.55, 0.92, light), (light && how_ < select(0.50, 0.25, era == 3)) || (middle && how_ < select(0.45, 0.20, era == 3))); let low_ = select(1.0, rise(0.0, 0.01 + fw, top - h.y * 0.9), middle && fract(who * 311.0) < 0.35); // some cover the lower half only
  let net = nets * low_; o.inside = mix(o.inside, vec3f(0.70, 0.695, 0.67) * worn * folds(g.x, g.y, 84.0, id, clear_), net); o.hung = net;
  // Curtains beside the window, each drawn as far as it happens to be; some hang on one side only, some are closed.
  let hangs = f32(fract(who * 17.0) < 0.74 && !(light && how_ >= 0.5)); let one = fract(id * 23.0); let much = select(select(0.16, 0.80, middle), 0.34, light); let wide = h.x * (vec2f(0.14) + much * vec2f(fract(id * 31.0), fract(id * 47.0))) * vec2f(step(0.14, one), step(one, 0.86));
  let sway = 1.0 + 0.10 * sin(g.y * 2.1 + id * 30.0) + 0.16 * rise(0.0, 1.6, top); let side = hangs * max(rise(0.006 + fw, 0.0, a - wide.x * sway), rise(0.006 + fw, 0.0, b - wide.y * sway));
  let striped = step(0.80, fract(who * 97.0)) * clear_; let weave = mix(cloth, cloth * 0.55 + 0.05, striped * step(0.5, fract(min(a, b) * 9.0 + 0.1 * sin(g.x * 50.0))));
  o.inside = mix(o.inside, weave * folds(g.x, g.y, 52.0, id, clear_), side); o.hung = max(o.hung, side);
  // A short one along the top, as in kitchens.
  let short_ = step(fract(who * 37.0 + cell.x * 0.31), select(0.24, 0.05, era == 3)) * f32(!door && !light) * rise(0.006 + fw, 0.0, top - 0.24 - 0.025 * sin(g.x * 15.0 + id * 20.0)); o.inside = mix(o.inside, weave * 0.95 * folds(g.x, 0.0, 46.0, id + 0.3, clear_), short_); o.hung = max(o.hung, short_);
  // Blinds between the panes: all the way down in light flats, somewhere in middle ones, a narrow pack at the top in some dark ones.
  let slats = f32((light && how_ >= select(0.50, 0.25, era == 3) && how_ < 0.88) || (middle && how_ >= 0.60) || (!light && !middle && how_ < 0.30)); let left_ = fract(id * 57.0); let down = select(select(0.09, 2.0 * h.y * (0.25 + 0.6 * left_), middle), 2.0 * h.y * select(1.0, 0.80 + 0.2 * left_, left_ < 0.3), light);
  let shut = select(0.55, 0.98, light || fract(id * 71.0) < 0.4); let line = mix(0.90, 0.80 + 0.20 * rise(0.1, 0.5, fract(g.y * 29.0)), clear_); let metal = select(vec3f(0.74, 0.735, 0.72), among(fract(who * 71.0), vec3f(0.52, 0.52, 0.50), vec3f(0.60, 0.52, 0.38), vec3f(0.34, 0.07, 0.045), vec3f(0.24, 0.15, 0.09)), fract(who * 61.0) < 0.17) * worn;
  let blind = slats * rise(0.004 + fw, 0.0, top - down) * max(shut, rise(0.12, 0.08, top)); o.inside = mix(o.inside, metal * line, blind); o.hung = max(o.hung, blind);
  // A roller blind: plain cloth with a bar below.
  let roll = f32(light && how_ >= 0.88); let to = 2.0 * h.y * (0.55 + 0.45 * left_); let sheet_ = roll * rise(0.004 + fw, 0.0, top - to); o.inside = mix(o.inside, mix(cloth, vec3f(0.70), 0.4) * (1.0 - 0.35 * rise(to - 0.03, to - 0.02, top)), sheet_); o.hung = max(o.hung, sheet_);
  // On the sill: plants of those who like plants, and what else stands about.
  if (!door && foot < 0.62) {
    let green = fract(who * 59.0);
    for (var i = 0; i < 4; i++) {
      let k = fract(id * (37.0 + 9.0 * f32(i)) + 0.17 * f32(i)); if (fract(k * 91.0) > 0.87 && fract(k * 23.0) > 0.3) { continue; } if (k > 0.20 + 0.62 * green * green) { continue; }
      let sort = fract(k * 91.0); let s = 0.75 + 0.6 * fract(k * 37.0); let t = (g - vec2f(mid.x + h.x * ((f32(i) + 0.3 + 0.4 * fract(k * 53.0)) * 0.5 - 1.0) * 0.92, mid.y - h.y + 0.05)) / s; if (abs(t.x) > 0.26 || t.y > 0.62) { continue; }
      let pot = step(abs(t.x), 0.052 + 0.18 * t.y) * step(0.0, t.y) * step(t.y, 0.11); let ragged = fleck(t * 1.9 + k * 7.0, px * 1.9, py * 1.9).g + 0.6 * fleck(t * 5.3 + k * 3.0, px * 5.3, py * 5.3).b - 0.8; var leaf = 0.0; var tone = mix(vec3f(0.030, 0.062, 0.022), vec3f(0.11, 0.16, 0.055), saturate(0.45 + ragged * 2.2)) * mix(vec3f(1.0), vec3f(1.25, 1.0, 0.85), fract(k * 17.0));
      if (sort < 0.38) { leaf = step(length((t - vec2f(0.0, 0.21)) * vec2f(1.0, 0.9)) - 0.115 + 0.20 * ragged, 0.0); if (fract(k * 29.0) < 0.35) { tone = mix(tone, among(fract(k * 71.0), vec3f(0.60, 0.09, 0.11), vec3f(0.62, 0.30, 0.42), vec3f(0.66, 0.64, 0.60), vec3f(0.42, 0.20, 0.50)), step(0.12, ragged) * step(0.17, t.y)); } } // a bush, now and then in flower
      else if (sort < 0.60) { let bend = t.x - sign(t.x) * 0.6 * t.y * t.y * (0.3 + abs(t.x) * 3.0); leaf = step(abs(fract(bend * 21.0) - 0.5) + t.y * 0.62, 0.40) * step(abs(bend), 0.085) * step(0.09, t.y); } // blades
      else if (sort < 0.74) { let stem = abs(t.x - 0.03 * sin(t.y * 9.0 + k * 20.0)); leaf = max(step(stem, 0.008) * step(t.y, 0.40), step(length((t - vec2f(0.02, 0.42)) * vec2f(0.9, 1.1)) - 0.12 + 0.24 * ragged, 0.0)); } // a small tree
      else if (sort < 0.87) { tone = among(fract(k * 71.0), vec3f(0.60, 0.58, 0.54), vec3f(0.12, 0.22, 0.30), vec3f(0.36, 0.10, 0.07), vec3f(0.20, 0.24, 0.20)); leaf = step(abs(t.x), 0.035 + 0.045 * sin(clamp(t.y * 14.0, 0.0, 3.1))) * step(0.0, t.y) * step(t.y, 0.26); } // a vase
      else { tone = vec3f(0.70, 0.64, 0.52); leaf = max(step(abs(t.x), 0.13 - 0.35 * (t.y - 0.22)) * step(0.22, t.y) * step(t.y, 0.39), step(abs(t.x), 0.012) * step(0.0, t.y) * step(t.y, 0.22)); } // a lamp with a shade
      let potted = pot * step(sort, 0.74); o.inside = mix(mix(o.inside, tone, leaf), among(fract(k * 83.0), vec3f(0.38, 0.17, 0.09), vec3f(0.62, 0.61, 0.58), vec3f(0.09, 0.09, 0.10), vec3f(0.22, 0.30, 0.34)), potted); o.hung = max(o.hung, max(leaf, potted));
    }
  }
  // One sash in nine stands ajar: turned into the room about its outer edge, with the open gap beside it.
  if (vent.y > vent.x && g.x > vent.x && g.x < vent.y && fract(id * 101.0) < 0.11) {
    o.gap = 1.0; let turn = 0.16 + 0.75 * fract(id * 211.0); let si = sin(turn); let co = cos(turn); let run = d.z * co - d.x * si; let t = (g.x - vent.x) * si / max(run, 1e-3); let s = d.z * t / si; let y = g.y + d.y * t; let w = vent.y - vent.x;
    if (run > 0.0 && s < w) { let rim = min(min(s, w - s), min(y - (mid.y - h.y), mid.y + h.y - y)) - 0.02; o.sash = rise(0.055 + fw, 0.055, rim); o.inside = mix(o.inside, vec3f(0.62, 0.68, 0.75), 0.24); o.hung = max(o.hung, 0.35); } else { o.inside *= 0.8; }
  }
  return o;
}

/** A balcony behind its glass front: back wall with the door to the flat, floor, and what stands there. `s` is the number of the balcony: `belongings` in src/world/buildings.ts puts its chairs, bicycle and plants by the same rule, for whoever looks over the edge. */
fn lounge(p: vec2f, d: vec3f, long: f32, s: f32, far_: f32, high: f32) -> vec3f {
  let deep = 1.5; let inv = 1.0 / (abs(d) + 1e-4); let tx = select(p.x, long - p.x, d.x > 0.0) * inv.x; let ty = select(max(p.y, 0.0), max(2.58 - p.y, 0.0), d.y > 0.0) * inv.y; let tz = deep * inv.z; let t = min(tx, min(ty, tz)); let hit = vec3f(p, 0.0) + d * t;
  var c = vec3f(0.44, 0.43, 0.41); if (t == ty) { c = select(mix(vec3f(0.30, 0.29, 0.27), vec3f(0.30, 0.20, 0.12), step(0.5, fract(s * 41.0))), vec3f(0.50, 0.49, 0.47), d.y > 0.0); } else if (t == tz) { let w = abs(hit.x - long * 0.5) - 0.38 * long; c = select(c, vec3f(0.055, 0.06, 0.07), w < 0.0 && hit.y < 2.2 && hit.y > 0.08); }
  c *= 0.55 + 0.45 * rise(deep, 0.2, hit.z);
  let m = select(1.0, -1.0, fract(s * 31.7) < 0.5); let dark = among(fract(s * 67.0), vec3f(0.07, 0.07, 0.075), vec3f(0.26, 0.15, 0.08), vec3f(0.60, 0.59, 0.56), vec3f(0.12, 0.19, 0.16)); var some = 0.0; var tone = vec3f(0.0);
  let much = select(select(1.9, 1.0, fract(s * 91.3) < 0.66), 0.0, fract(s * 91.3) < 0.38); let sits = fract(s * 7.3) < 0.55 * much; let rides = !sits && fract(s * 13.7) < 0.36 * much;
  if (rides && 1.2 * inv.z < t) { // at the back, along the wall
    let q = p + d.xy * 1.2 * inv.z - vec2f(long * 0.5, 0.34); let x = q.x * m; let wheel = min(abs(length(vec2f(x + 0.52, q.y)) - 0.32), abs(length(vec2f(x - 0.52, q.y)) - 0.32)); let bar = min(min(abs(q.y - 0.42 - 0.05 * x) + step(0.34, abs(x)), abs(x + 0.20 - 0.3 * (0.2 - q.y)) + step(0.35, abs(q.y - 0.15))), abs(q.y - 0.2 - 0.9 * (x - 0.14)) + step(0.22, abs(q.y - 0.18)));
    some = step(min(wheel, bar), 0.022); tone = select(among(fract(s * 73.0), vec3f(0.40, 0.06, 0.05), vec3f(0.08, 0.18, 0.32), vec3f(0.06), vec3f(0.50, 0.50, 0.48)), vec3f(0.035), wheel < 0.022);
  }
  if (sits && 0.75 * inv.z < t) { // in the middle
    let q = p + d.xy * 0.75 * inv.z; let x = (q.x / long - 0.5) * m * long; let chair = vec2f(min(abs(x + 0.28 * long), abs(x - 0.24 * long)), q.y); let table = vec2f(abs(x + 0.02 * long), q.y);
    let seat = f32((abs(chair.y - 0.44) < 0.03 && chair.x < 0.23) || (chair.y < 0.86 && chair.x < 0.23 && chair.x > 0.20) || (chair.y > 0.52 && chair.y < 0.86 && chair.x < 0.20)); let board = f32((abs(table.y - 0.68) < 0.018 && table.x < 0.28) || (table.x < 0.02 && table.y < 0.68)); some = max(seat, board); tone = dark * select(1.0, 0.8, board > 0.5);
  }
  if (fract(s * 23.1) < 0.45 * much && 0.3 * inv.z < t) { // pots along the front
    let q = p + d.xy * 0.3 * inv.z; let k = floor(q.x / 0.42); let r = rnd(vec2f(k, s * 91.0)); let x = (fract(q.x / 0.42) - 0.5) * 0.42; if (r < 0.6) { let rag = fleck(q * 1.7 + r, px * 1.7, py * 1.7).g - 0.5; let tall = 0.30 + 0.5 * r; if (q.y < 0.24 && abs(x) < 0.11) { some = 1.0; tone = among(fract(r * 17.0), vec3f(0.36, 0.16, 0.09), vec3f(0.55), vec3f(0.08), vec3f(0.30)); } else if (length(vec2f(x, (q.y - 0.24 - tall * 0.45) * 0.55)) < 0.15 + 0.35 * rag) { some = 1.0; tone = mix(vec3f(0.04, 0.075, 0.025), vec3f(0.13, 0.17, 0.06), saturate(0.5 + 3.0 * rag)); } }
  }
  c = mix(c, tone, some * (1.0 - 0.5 * far_));
  // Blinds or cloth inside the upper panes of some, let down by day against the sun.
  if (high > 0.5) { let r = fract(s * 83.0); let to = 0.25 + 1.3 * fract(s * 47.0); if (r < 0.34 && p.y > 2.58 - to) { c = mix(c, vec3f(0.72, 0.715, 0.70) * mix(0.92, 0.84 + 0.16 * rise(0.1, 0.5, fract(p.y * 24.0)), 1.0 - far_) * 1.5, step(fract(p.x / long + fract(s * 29.0)), 0.45 + 0.9 * fract(s * 59.0))); } }
  return c;
}

/** Small things on the wall of a house with flats, and what years have left beside them: grilles that let air in, soot, damp at the foot. `q` in the bay, `mid` and `h` the window. Brings what the wall gets darker back in the mean, for the houses of the rough world are fitted to it. */
fn wallOf(c0: vec3f, p: vec2f, q: vec2f, cell: vec2f, size: vec2f, mid: vec2f, h: vec2f, house: f32, seed: f32, era: i32, tex: i32, hung: bool, fw: f32) -> vec3f {
  let brick = tex == 1 || tex == 9; let wood = tex == 3; var c = c0 * select(select(1.01, 1.004, brick || wood), 1.03, tex == 2); let free_ = size.x * 0.5 - h.x; let col = rnd(vec2f(cell.x, house + 9.0)); let wx = vec2f(px.x, py.x); let wd = vec2f(px.y, py.y);
  if (!hung && free_ > 0.36 && col < 0.62 && !wood) {
    let at = q - vec2f(mid.x + h.x + min(0.34, free_ * 0.62), size.y - select(0.42, 0.52, era == 0)); var plate = 0.0; var hole = 0.0; var tone = vec3f(0.50, 0.50, 0.48);
    if (era == 3) { let r = length(at); plate = rise(0.078 + fw, 0.078, r); hole = 0.7 * plate * rise(0.008, 0.002, abs(r - 0.052)) ; } else { let s = select(vec2f(0.105, 0.050), vec2f(0.085, 0.085), era == 0); plate = rect(at, vec2f(0.0), s); hole = rect(at, vec2f(0.0), s - 0.014) * rise(0.55, 0.40, fract(at.y / 0.020)) ; tone = select(tone, c0 * 0.82, era == 0 || fract(seed * 29.0) < 0.5); hole = mix(0.45 * rect(at, vec2f(0.0), s - 0.014), hole, saturate(1.0 - fw * 45.0)); }
    c *= 1.0 - 0.34 * select(1.0, 0.45, era == 3) * drips(p.x * 0.9, -at.y + 0.02, seed + cell.y * 0.31, 0.9, wx * 0.9, wd) * rise(0.13, 0.05, abs(at.x)); c *= 1.0 - 0.16 * exp(-dot(at, at) * 42.0); c = mix(c, tone, plate); c = mix(c, vec3f(0.045), hole * 0.85);
  }
  if (tex == 2) {
    // Rain that has soaked the joint between two storeys runs out of it, grey from the dust of the street.
    let down = size.y - q.y; c *= 1.0 - 0.20 * drips(p.x * 0.7, down, seed + cell.y * 0.17, 0.75, wx * 0.7, wd) * (0.35 + 0.65 * rnd(cell + 4.0));
    let f = min(min(q.x, size.x - q.x), min(q.y, size.y - q.y)); c = mix(c, c0 * 1.75, rise(0.016 + fw, 0.010, f) * step(0.72, rnd(vec2f(cell.x, house + 3.0))) * saturate(1.0 - fw * 5.0)); // sealed anew, and not yet grey
  }
  // Below the ends of each sill the wall is darkest.
  let below = mid.y - h.y - 0.05 - q.y; let beside = abs(abs(q.x - mid.x) - h.x - 0.03); if (!hung && below > 0.0) { c *= 1.0 - select(0.34, 0.18, era == 3) * exp(-beside / 0.06) * select(1.0, 0.6, brick || wood) * rise(1.1, 0.0, below) * (0.35 + 0.65 * fract(house * 0.31 + cell.x * 0.37 + cell.y * 0.71)); }
  // Damp climbs from the foot, higher here and lower there, with a pale line of salt where it ends.
  let n = fleck(vec2f(p.x * 0.045, seed), vec2f(px.x * 0.045, 0.0), vec2f(py.x * 0.045, 0.0)).r + 0.5 * (fleck(p * 0.19, px * 0.19, py * 0.19).g - 0.5) + 0.12 * (fleck(p * 1.3, px * 1.3, py * 1.3).b - 0.5); let edge = 0.10 + 1.5 * (n - 0.42) - p.y;
  c *= 1.0 - select(select(0.17, 0.12, tex == 2), 0.08, era == 3) * rise(-0.35, 0.45, edge) * select(1.0, 0.5, brick || wood); c *= 1.0 + 0.05 * rise(0.16, 0.0, abs(edge + 0.16)) * rise(0.7, 0.2, p.y);
  return c;
}
