// Places all over the world from which its two renderers are compared (tools/sweep.mjs): every sight and start, and for each kind of place a few, found in the world itself and as far apart as it allows.
import { DRAFT } from '../src/world/crossings';
import type { Building } from '../src/world/data';
import { SIGHTS, STARTS } from '../src/areas';
import type { Facts } from '../src/world/facts';
import { bytesOf, FolderBlocks } from './folder';

type P2 = readonly [number, number];
/** Eye and what it looks at as [x, z, metres above the ground], as in tools/look.mjs; angle of view; is it on the rough sheet? */
export interface View { id: string; kind: string; eye: [number, number, number]; look: [number, number, number]; fov: number; rough: boolean }
/** Something of a kind: where, how high the eye looks at it, from how far, and from where if that is known. */
interface Thing { x: number; z: number; up?: number; near?: number; far?: number; from?: P2; eye?: number }

const spread = <T extends { x: number; z: number }>(all: readonly T[], n: number): T[] => {
  // The first is that in the middle of the list, each next one the furthest from all taken: the same every time.
  if (all.length <= n) return [...all]; const out = [all[all.length >> 1]], d = all.map((q) => Math.hypot(q.x - out[0].x, q.z - out[0].z));
  while (out.length < n) { let k = 0; for (let i = 1; i < all.length; i++) if (d[i] > d[k]) k = i; if (d[k] < 5) break; out.push(all[k]); all.forEach((q, i) => { d[i] = Math.min(d[i], Math.hypot(q.x - all[k].x, q.z - all[k].z)); }); } return out;
};
const middle = (p: readonly (readonly number[])[]) => ({ x: p.reduce((s, q) => s + q[0], 0) / p.length, z: p.reduce((s, q) => s + q[1], 0) / p.length });
const length = (p: readonly (readonly number[])[]) => p.slice(1).reduce((s, q, i) => s + Math.hypot(q[0] - p[i][0], q[1] - p[i][1]), 0);
/** How far a line turns in all, in one sense, and its place halfway. */
const winds = (p: readonly (readonly number[])[]) => { let a = 0; for (let i = 2; i < p.length; i++) { const u = Math.atan2(p[i - 1][1] - p[i - 2][1], p[i - 1][0] - p[i - 2][0]), v = Math.atan2(p[i][1] - p[i - 1][1], p[i][0] - p[i - 1][0]); a += Math.atan2(Math.sin(v - u), Math.cos(v - u)); } return Math.abs(a); };

export function places(folder: string): View[] {
  const b = new FolderBlocks(folder), t = b.ground, { head } = b, facts = JSON.parse(Buffer.from(bytesOf(`${folder}/facts.json.gz`)).toString()) as Facts, out: View[] = [], ids = new Set<string>();
  const cut = ([a, c]: P2, [d, e]: P2, [f, g]: readonly number[], [h, i]: readonly number[]) => { const s = (x: number, z: number, x1: number, z1: number, x2: number, z2: number) => (x1 - x) * (z2 - z) - (z1 - z) * (x2 - x); return s(a, c, d, e, f, g) > 0 !== s(a, c, d, e, h, i) > 0 && s(f, g, h, i, a, c) > 0 !== s(f, g, h, i, d, e) > 0; };
  const inside = (p: readonly (readonly number[])[], x: number, z: number) => { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if (p[i][1] > z !== p[j][1] > z && x < ((p[j][0] - p[i][0]) * (z - p[i][1])) / (p[j][1] - p[i][1]) + p[i][0]) c = !c; return c; };
  /** Houses and trunks near a place, in the world's metres. */
  const round = (x: number, z: number, r: number) => {
    const houses: P2[][] = [], trunks: P2[] = [], seen = new Set<string>();
    for (let u = x - r - 100; u <= x + r + 100; u += 100) for (let v = z - r - 100; v <= z + r + 100; v += 100) { const p = b.placeOf(u, v); if (!p) continue; const k = `${p.sheet.head.area}${p.key}`; if (seen.has(k)) continue; seen.add(k); const { things } = b.data(p), [ox, oz] = p.sheet.head.at;
      for (const h of things.buildings ?? []) if (!h.lo) houses.push(h.p.map(([c, d]) => [c + ox, d + oz] as const)); for (const q of things.trees ?? []) if (Math.abs(q[0] + ox - x) < r + 9 && Math.abs(q[1] + oz - z) < r + 9) trunks.push([q[0] + ox, q[1] + oz]); } return { houses, trunks };
  };
  /** Is the way from the eye to a thing free of houses, and no trunk right before the eye? The last metres belong to the thing. */
  const free = (near: ReturnType<typeof round>, e: P2, x: number, z: number, own: number) => {
    const d = Math.hypot(x - e[0], z - e[1]), k = Math.max(0, d - own) / (d || 1), to: P2 = [e[0] + (x - e[0]) * k, e[1] + (z - e[1]) * k];
    if (near.trunks.some(([a, c]) => { const s = Math.max(0, Math.min(1, ((a - e[0]) * (to[0] - e[0]) + (c - e[1]) * (to[1] - e[1])) / (d * d * k * k || 1))); return Math.hypot(e[0] + (to[0] - e[0]) * s - a, e[1] + (to[1] - e[1]) * s - c) < (s * d < 6 ? 2 : 0.6); })) return false;
    return !near.houses.some((h) => inside(h, ...e) || h.some((q, i) => cut(e, to, q, h[(i + 1) % h.length])));
  };
  const put = (id: string, kind: string, eye: View['eye'], look: View['look'], fov = 60) => { let name = id.toLowerCase().replace(/[^a-z0-9]+/g, '-'); for (let i = 2; ids.has(name); i++) name = `${name.replace(/-x\d+$/, '')}-x${i}`; ids.add(name); const r = (v: number) => Math.round(v * 100) / 100; out.push({ id: name, kind, eye: eye.map(r) as View['eye'], look: look.map(r) as View['look'], fov, rough: b.rough(eye[0], eye[1]) }); };
  /** The best place on a way from which the thing is seen, else one beside the ways. */
  const see = (id: string, kind: string, { x, z, up = 2, near = 10, far = 22, from, eye = 1.7 }: Thing) => {
    const about = round(x, z, far), good = (e: P2) => { const s = b.sheetAt(...e); return !!s && t.ground(...e) > 0.2 && free(about, e, x, z, 2 + near / 3); }, want = (near + far) / 2; let best: P2 | null = from ?? null, cost = Infinity;
    if (!from) {
      const spots: [P2, number][] = []; for (const e of b.waysIn(x - far, z - far, x + far, z + far)) for (let i = 1; i < e.p.length; i++) { const [p, q] = [e.p[i - 1], e.p[i]], l = Math.hypot(q[0] - p[0], q[1] - p[1]); for (let s = 0; s <= l; s += 3) spots.push([[p[0] + ((q[0] - p[0]) * s) / (l || 1), p[1] + ((q[1] - p[1]) * s) / (l || 1)], 0]); }
      for (let a = 0; a < 12; a++) spots.push([[x + Math.cos(a * 0.5236) * want, z + Math.sin(a * 0.5236) * want], 30]);
      for (const [e, more] of spots) { const d = Math.hypot(e[0] - x, e[1] - z); if (d < near || d > far) continue; const c = Math.abs(d - want) + more; if (c < cost && good(e)) { cost = c; best = e; } }
    }
    if (best) put(id, kind, [best[0], best[1], eye], [x, z, up]); return !!best;
  };
  /** `n` of a kind, as far apart as they come; of what nobody can see from anywhere the next is taken. */
  const some = (kind: string, all: readonly Thing[], n: number) => { let got = 0; for (const q of spread(all, n * 2)) { if (got >= n) break; if (see(`${kind} ${got + 1}`, kind, q)) got++; } if (got < Math.min(n, all.length)) console.log(`${kind}: ${got} of ${n}, from ${all.length}`); };

  // What the finished sheets hold, in the world's metres.
  const all: Record<string, Thing[]> = {}, add = (k: string, q: Thing) => (all[k] ??= []).push(q); const houses: (Building & { x: number; z: number; at: P2 })[] = [];
  for (const p of b.all()) {
    if (p.sheet.head.area === DRAFT) continue; const { things: g } = b.data(p), [ox, oz] = p.sheet.head.at, at = (q: readonly number[]) => [q[0] + ox, q[1] + oz] as const, mid = (l: readonly (readonly number[])[]) => middle(l.map(at));
    for (const h of g.buildings ?? []) if (!h.lo) { const m = mid(h.p); houses.push({ ...h, ...m, at: [ox, oz] }); if (/metro/i.test(h.n ?? '')) add('metro', { ...m, up: 4, near: 14, far: 45 }); }
    for (const q of g.lights ?? []) add('lights', { x: q.x + ox, z: q.z + oz, up: 2.5, near: 14, far: 26 }); for (const q of g.piers ?? []) if (length(q) > 60) add('pier', { ...mid(q), up: 1, near: 15, far: 60 });
    for (const q of g.steps ?? []) if (length(q.p) > 5) add('steps', { ...mid(q.p), up: 1, near: 7, far: 14 }); for (const q of g.roofs ?? []) add('canopy', { ...mid(q.p), up: 2.5, near: 9, far: 20 }); for (const q of g.racks ?? []) if (q.n > 8) add('racks', { x: q.x + ox, z: q.z + oz, up: 0.8, near: 6, far: 13 });
    for (const q of g.venues ?? []) add('venue', { x: q[0] + ox, z: q[1] + oz, up: 2, near: 6, far: 12 }); for (const q of g.shelters ?? []) add('shelter', { x: q[0] + ox, z: q[1] + oz, up: 1.6, near: 6, far: 13 }); for (const q of g.stacks ?? []) add('chimney', { x: q[0] + ox, z: q[1] + oz, up: q[3] * 0.6, near: 45, far: 110 });
    for (const q of g.stones ?? []) if (q[2] > 1.3) add('boulders', { x: q[0] + ox, z: q[1] + oz, up: 0.8, near: 6, far: 14 }); for (const q of g.rubble ?? []) add('rubble', { ...mid(q), up: 1, near: 10, far: 30 }); for (const q of g.stony ?? []) if (q.length > 12) add('stony shore', { ...mid(q), up: 0, near: 8, far: 22 });
    for (const q of g.barriers ?? []) if (length(q.p) > 12) add(`${q.k} ${q.m ?? ''}`.trim(), { ...mid([q.p[q.p.length >> 1], q.p[(q.p.length >> 1) - 1]]), up: 0.8, near: 6, far: 13 }); for (const q of g.signs ?? []) add('sign', { x: q.x + ox, z: q.z + oz, up: 2.4, near: 5, far: 11 });
    for (const q of (g.cars ?? []).filter((_, i) => i % 7 === 0)) add('parked cars', { x: q[0] + ox, z: q[1] + oz, up: 0.7, near: 6, far: 13 }); for (const q of g.hung ?? []) add('lamp on wires', { x: q.x + ox, z: q.z + oz, up: 6, near: 10, far: 22 });
    // Woods by their kind of tree, where many stand together; rock where the survey is rough and nothing grows.
    const trees = g.trees ?? [], by: Record<string, number> = {}; for (const q of trees) by[q[2]] = (by[q[2]] ?? 0) + 1; for (const [k, n] of Object.entries(by)) if (n > trees.length * 0.45 && n > 60) { const own = trees.filter((q) => q[2] === k), q = own[own.length >> 1]; add(`wood of ${k}`, { x: q[0] + ox, z: q[1] + oz, up: 4, near: 10, far: 24 }); }
  }
  for (const s of head.sheets) {
    const at = (q: readonly number[]) => [q[0] + s.at[0], q[1] + s.at[1]] as const, mine = (x: number, z: number) => b.sheetAt(x, z)?.head.area === s.area, rough = s.area === DRAFT;
    if (!rough) {
      for (const y of s.yards ?? []) { const [x, z] = at([y.x, y.z]); if (mine(x, z)) add(`yard ${y.k}`, { x, z, up: 0.8, near: y.w / 2 + 3, far: y.l / 2 + 22 }); }
      for (const y of s.turf ?? []) add('turf', { ...middle(y.map(at)), up: 0, near: 20, far: 75 }); for (const f of s.floors ?? []) add('terrace', { ...middle(f.o.map(at)), up: 1, near: 8, far: 45 }); for (const f of s.platforms ?? []) { const [x, z] = at([f.x, f.z]); add('tram platform', { x, z, up: 1.5, near: 10, far: 28 }); }
      for (const f of s.stairs ?? []) add('flight', { ...middle([at(f.a), at(f.b)]), up: 1, near: 7, far: 18 }); if (s.brook?.length) for (const k of [0.3, 0.7]) { const [x, z] = at(s.brook[Math.floor(s.brook.length * k)]); add('brook', { x, z, up: 0, near: 5, far: 16 }); }
      for (const u of s.under ?? []) { const [[x, z, y], [x2, z2, y2]] = [[...at(u.a), u.a[2]], [...at(u.b), u.b[2]]] as [number, number, number][], l = Math.hypot(x2 - x, z2 - z) || 1, e: P2 = [x - ((x2 - x) / l) * 9, z - ((z2 - z) / l) * 9], n = out.length;
        put(`underpass before ${n}`, 'underpass', [...e, 1.7], [x, z, y + 1.4 - t.ground(x, z)]); const i: P2 = [x + (x2 - x) * 0.3, z + (z2 - z) * 0.3]; put(`underpass within ${n}`, 'underpass', [...i, y + (y2 - y) * 0.3 + 1.6 - t.ground(...i)], [x2, z2, y2 + 1.3 - t.ground(x2, z2)]); }
      for (const r of s.rails ?? []) for (const [m, n] of r.s) { let l = 0; for (let i = 1; i < r.p.length; i++) { const d = Math.hypot(r.p[i][0] - r.p[i - 1][0], r.p[i][1] - r.p[i - 1][1]); if (l + d >= m) { const [x, z] = at(r.p[i]); add('tram stop', { x, z, up: 1.6, near: 9, far: 24 }); break; } l += d; } void n; }
    }
    for (const q of s.ponds ?? []) if (q.k !== 'stream') { const o = q.o.map(at), m = middle(o), wide = Math.max(...o.map(([x, z]) => Math.hypot(x - m.x, z - m.z))); if (wide > 6 && mine(m.x, m.z)) add(`${rough ? 'rough ' : ''}${q.k}`, { ...m, up: 0, near: Math.min(60, wide * 0.8), far: wide + 30 }); if (!rough && 'w' in q && q.w) add('pond reeds', { ...m, up: 0.5, near: wide * 0.5, far: wide + 25 }); }
    for (const q of s.bridges) { const l = length(q.p); if (l < 14) continue; const k = q.p.length >> 1, m = at(q.p[k]), up = q.p[k][2] - t.ground(...m); if (!mine(...m)) continue; const name = `${rough ? 'rough ' : ''}${winds(q.p) > (rough ? 3.8 : 3.05) ? 'spiral' : 'bridge'}`; add(name, { x: m[0], z: m[1], up, near: Math.min(18, l * 0.5 + 6), far: Math.min(110, l * 0.6 + 30) });
      if (!rough && l > 40) { const p = at(q.p[Math.max(1, Math.floor(q.p.length * 0.3))]), o = at(q.p[Math.floor(q.p.length * 0.7)]), i = Math.max(1, Math.floor(q.p.length * 0.3)), j = Math.floor(q.p.length * 0.7); if (j > i) add('on a bridge', { x: o[0], z: o[1], up: q.p[j][2] + 1 - t.ground(...o), from: p, eye: q.p[i][2] + 1.7 - t.ground(...p) }); } }
  }
  const at = (h: { x: number; z: number }, more: Partial<Thing>): Thing => ({ x: h.x, z: h.z, ...more }), wide = (h: Building) => { const m = middle(h.p); return Math.max(...h.p.map(([x, z]) => Math.hypot(x - m.x, z - m.z))); };
  for (const h of houses) { const w = wide(h); if (h.u === 'house' && h.h < 9) add('villa', at(h, { up: 3, near: w + 5, far: w + 16 })); if (h.u === 'home' && h.f >= 5 && w > 25) { add('slab', at(h, { up: h.h * 0.6, near: w + 4, far: w + 30 })); } if (h.u === 'work' && h.f >= 4 && h.y >= 1985) add('office', at(h, { up: h.h * 0.4, near: w + 4, far: w + 26 })); if (h.u === 'home' && h.y < 1945 && h.f >= 3) add('old house', at(h, { up: h.h * 0.6, near: w + 3, far: w + 22 })); }

  // Every start and every sight. What a sight is best seen from has been worked out for the map.
  for (const s of STARTS) put(`start ${s.id}`, 'start', [s.x, s.z, 1.7], [s.x + Math.sin((s.heading * Math.PI) / 180) * 30, s.z - Math.cos((s.heading * Math.PI) / 180) * 30, 2.5]);
  for (const s of SIGHTS) { const v = facts.views[s.id]; if (v) { const d = Math.hypot(s.x - v[0], s.z - v[1]); put(`sight ${s.id}`, 'sight', [v[0], v[1], 1.7], d > 3 ? [s.x, s.z, 3] : [v[0] + Math.sin(v[2]) * 20, v[1] + Math.cos(v[2]) * 20, 3]); } else see(`sight ${s.id}`, 'sight', { x: s.x, z: s.z, up: 3, near: 8, far: Math.max(25, s.near) }); }
  const MANY: Record<string, number> = { bridge: 6, 'on a bridge': 4, spiral: 2, 'tram stop': 4, 'tram platform': 3, metro: 5, lights: 6, pier: 5, pond: 6, pool: 2, brook: 2, 'pond reeds': 2, villa: 7, slab: 5, office: 7, 'old house': 4, terrace: 5, venue: 6, turf: 3, chimney: 2, 'parked cars': 4, canopy: 4, racks: 3, steps: 4, flight: 3, sign: 3, 'lamp on wires': 2, shelter: 3, boulders: 4, rubble: 2, 'stony shore': 4, 'rough bridge': 4, 'rough pond': 3 };
  for (const [k, l] of Object.entries(all).sort(([p], [q]) => (p < q ? -1 : 1))) some(k, l, MANY[k] ?? (k.startsWith('yard') ? 3 : 2));
  // Close up: walls looked up at from their foot, and the ground of each kind of way before one's feet.
  const wall = (k: string, l: typeof houses) => { let n = 0; for (const h of spread(l, 12)) { if (n >= 4) break; let i = 0; h.p.forEach((q, j) => { const r = h.p[(j + 1) % h.p.length], s = h.p[i], o = h.p[(i + 1) % h.p.length]; if (Math.hypot(r[0] - q[0], r[1] - q[1]) > Math.hypot(o[0] - s[0], o[1] - s[1])) i = j; });
    const [p, q] = [h.p[i], h.p[(i + 1) % h.p.length]], l2 = Math.hypot(q[0] - p[0], q[1] - p[1]), m: P2 = [(p[0] + q[0]) / 2 + h.at[0], (p[1] + q[1]) / 2 + h.at[1]]; for (const s of [1, -1]) { const e: P2 = [m[0] + ((q[1] - p[1]) / l2) * s * 7, m[1] - ((q[0] - p[0]) / l2) * s * 7]; if (t.ground(...e) > 0.3 && free(round(...e, 12), e, ...m, 1)) { put(`wall ${k} ${++n}`, 'wall', [...e, 1.6], [...m, Math.min(h.h * 0.8, 9)], 65); break; } } } };
  wall('home', houses.filter((h) => h.u === 'home' && h.f >= 3)); wall('work', houses.filter((h) => h.u === 'work' && h.f >= 3)); wall('villa', houses.filter((h) => h.u === 'house'));
  const ways: Record<string, Thing[]> = {}; for (const e of head.edges) { const i = e.p.length >> 1, [p, q] = [e.p[i - 1], e.p[i]], l = Math.hypot(q[0] - p[0], q[1] - p[1]); if (l > 6 && e.d === undefined && !e.t) (ways[`${b.rough(...p) ? 'rough ' : ''}${e.k}`] ??= []).push({ x: p[0] + (q[0] - p[0]) / l * 3, z: p[1] + ((q[1] - p[1]) / l) * 3, from: p, up: 0, eye: 1.6 }); }
  for (const [k, l] of Object.entries(ways)) for (const [i, q] of spread(l, k.startsWith('rough') ? 1 : 2).entries()) put(`ground ${k} ${i + 1}`, 'ground', [...q.from!, 1.6], [q.x, q.z, 0], 65);

  // Where the rough sheet begins, along ways that lead from one to the other.
  const seams: Thing[] = []; for (const e of head.edges) for (let i = 1; i < e.p.length; i++) { const [p, q] = [e.p[i - 1], e.p[i]]; if (Math.abs(p[0]) + Math.abs(p[1]) > 14000 || b.rough(...p) === b.rough(...q)) continue; const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, s = b.rough(...p) ? -1 : 1; seams.push({ x: p[0], z: p[1], from: [p[0] - ((q[0] - p[0]) / l) * s * 25, p[1] - ((q[1] - p[1]) / l) * s * 25], up: 1.5 }); }
  some('seam', seams, 8);
  // The far shore over open water, from where the sea begins.
  const shore: Thing[] = head.shore.flatMap((l) => l.filter((_, i) => i % 40 === 0).map(([x, z]) => ({ x, z }))).filter((q) => !b.rough(q.x, q.z) && b.sheetAt(q.x, q.z)); let n = 0;
  for (const q of spread(shore, 24)) { if (n >= 7) break; const about = round(q.x, q.z, 30); let best: number | null = null; for (let a = 0; a < 16 && best === null; a++) { const [c, s] = [Math.cos(a * 0.3927), Math.sin(a * 0.3927)]; if ([40, 120, 250, 400].every((d) => { const p = b.sheetAt(q.x + c * d, q.z + s * d); return !p || t.ground(q.x + c * d, q.z + s * d) < -0.2; }) && t.ground(q.x - c * 8, q.z - s * 8) > 0.3 && free(about, [q.x - c * 8, q.z - s * 8], q.x + c * 20, q.z + s * 20, 1)) best = a; }
    if (best !== null) { const [c, s] = [Math.cos(best * 0.3927), Math.sin(best * 0.3927)]; put(`far shore ${++n}`, 'far shore', [q.x - c * 8, q.z - s * 8, 1.7], [q.x + c * 300, q.z + s * 300, 3]); } }
  // The rough sheet in ten districts: from a street and from the air. The finished ones from the air as well.
  const towns = head.places.filter((q) => q.k === 'suburb' && b.rough(q.x, q.z)), first = towns.filter((q) => /^(espoon keskus|matinkylä|kivenlahti|kauklahti)$/i.test(q.n));
  for (const q of [...first, ...spread(towns.filter((p) => !first.includes(p)), 10 - first.length)]) { see(`rough ${q.n}`, 'rough town', { x: q.x, z: q.z, up: 3, near: 5, far: 60 }); put(`rough ${q.n} from the air`, 'air', [q.x - 60, q.z - 60, 60], [q.x + 40, q.z + 40, 0]); }
  for (const s of STARTS.filter((_, i) => i % 3 === 0)) for (const h of [60, 400]) put(`air ${h} ${s.id}`, 'air', [s.x, s.z, h], [s.x + h * 0.9, s.z - h * 0.9, 0], 60);
  // In the order in which they lie, up one strip of 600 m and down the next: what stands between two neighbours is there already. The finished sheets come first.
  const strip = (v: View) => Math.floor(v.eye[0] / 600); return out.sort((p, q) => Number(p.rough) - Number(q.rough) || strip(p) - strip(q) || (strip(p) % 2 ? -1 : 1) * (p.eye[1] - q.eye[1]));
}
