// The shapes of the world as cluster.ts packs them. One heap is bound for a draw, and all it draws lies there.
@group(1) @binding(4) var<storage, read> heap: array<u32>;
fn word(a: u32) -> u32 { return heap[a]; }
struct Cluster { start: vec3f, step: f32, corners: u32, triangles: u32, many: u32, stride: u32, has: u32 }
fn clusterAt(k: u32) -> Cluster { let a = bitcast<vec4f>(clusters[k * 3u]); let b = clusters[k * 3u + 2u]; return Cluster(a.xyz, a.w, b.x, b.y, b.z & 255u, (b.z >> 8u) & 255u, b.z >> 16u); }
/** Which corner of its cluster the n-th corner of its triangles is. */
fn cornerOf(c: Cluster, n: u32) -> u32 { return (word(c.triangles + (n >> 2u)) >> (8u * (n & 3u))) & 255u; }
