// One declaration for all who read looks, `LOOK` numbers long (adapter.ts): lists of corners were once garbage because one of two had grown.
/** A mesh: what its material says, and where its things and its shape lie. */
struct Look {
  colour: vec4f, first: u32, per: u32, flags: u32, bones: u32, cut: f32, head: u32, clusters: u32, count: u32,
  layer: u32, marks: u32, kind: u32, e: u32, // `layer` and `flags` of the row in src/draw/kinds.ts, and the place of the kind in KINDS there
  ball: vec4f, matter: vec4f, // roughness, metal, coat, roughness of the coat
  glow: vec4f, // a: nap of cloth
  own: array<vec4f, 4>, // the row's `own`, and what of `live` goes there (`LIVE` in adapter.ts)
  lists: u32, was: u32, wasBones: u32, paper: u32, // where a corner has the lists of its kind (`mine` in lib/kind.wgsl); `first` and `bones` of the picture before, the same for what stands still; rows of more numbers
}
