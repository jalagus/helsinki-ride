// The other way to draw what was chosen: write out the corners of every triangle, so that the card works out each corner of a cluster once. See "Clusters" in docs/webgpu.md for which is quicker.
struct Slot { corners: u32, count: u32, a: u32, b: u32, base: u32, fix: u32, room: u32, d: u32, indices: atomic<u32>, once: u32, start: u32, e: u32, f: u32, g: u32, h: u32, i: u32 }
#include "lib/look.wgsl"
@group(0) @binding(0) var<uniform> own: vec4u;
@group(0) @binding(1) var<storage, read> looks: array<Look>;
@group(1) @binding(0) var<storage, read_write> slots: array<Slot>;
@group(1) @binding(1) var<storage, read_write> out: array<u32>;
@group(1) @binding(2) var<storage, read> clusters: array<vec4u>;
@group(1) @binding(3) var<storage, read> visible: array<vec2u>;
#include "lib/heap.wgsl"
// No list grows past its part: no more clusters than `Slot.room`, none with more corners than its class has.
@compute @workgroup_size(64) fn write(@builtin(global_invocation_id) g: vec3u) {
  let s = own.y; if (g.x >= min(slots[s].count, slots[s].room)) { return; } let entry = slots[s].base + g.x; let e = visible[entry]; let c = clusterAt(looks[e.x & 0xffffu].head + (e.x >> 16u));
  let n = min(c.many * 3u, slots[s].corners); let at = slots[s].start + atomicAdd(&slots[s].indices, n); for (var k = 0u; k < min(n, 384u); k++) { out[at + k] = (entry << 8u) | cornerOf(c, k); }
}
