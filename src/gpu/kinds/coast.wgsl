// The strip of land along the sea, shared by the ground and what grows on it: where a lawn gives way to bare earth, stones and sedge, and how far up a shore the water has left its marks.
// Made up by rule from the distance to the shoreline, the height above the sea and how open the water is. WebGL has none of it: there the grass ends like a cut carpet.
const COAST = 68; const COAST_SIDE = 128;
/** Metres to the sea, up to 20, and from 0 to 1 how open to the waves it is there. */
struct Coast { off: f32, open: f32 }
fn coastAt(p: vec2f) -> Coast {
  // Beyond the map all low ground counts as shore: the height alone tells it there.
  let q = p - how.far; let r = max(abs(q.x), abs(q.y)); let k = mix(between(COAST, COAST_SIDE, vec2f(q.x, -q.y) / 640.0 + 0.5), vec4f(0.0, 0.4, 0.0, 0.0), rise(240.0, 315.0, r)); return Coast(k.r * 20.0, k.g);
}
/** What takes the place of grass along the water, `strip` of it in all: `sedge` in clumps, and how stony the earth between them is. */
struct Strand { strip: f32, sedge: f32, stones: f32 }
fn strandAt(p: vec2f, high: f32, coast: Coast, mid: vec4f, fine: vec4f) -> Strand {
  var o = Strand(0.0, 0.0, 0.0); if (coast.off > 4.0 || high > 1.9) { return o; }
  // Narrow here and broad there: waves and ice eat into a lawn in bays.
  let n = textureSampleLevel(noise, smooth_, p * 0.083 + 0.63, 0.0); let wide = (0.35 + 1.9 * rise(0.36, 0.66, 0.6 * n.g + 0.4 * mid.b)) * (0.75 + 0.6 * coast.open);
  o.strip = rise(wide, 0.45 * wide, coast.off + 0.75 * (fine.g - 0.5) + 0.35 * (fine.b - 0.5)) * rise(1.9, 1.0, high);
  o.sedge = rise(0.50, 0.58, 0.55 * n.b + 0.45 * mid.a) * (1.0 - 0.6 * coast.open); o.stones = rise(0.34, 0.60, 0.6 * n.r + 0.4 * mid.r + 0.25 * (coast.open - 0.4)); return o;
}
