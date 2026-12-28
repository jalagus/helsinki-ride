// Where the roads of a map run over a seam into another area, found from the map as the game does.
import { type AreaId } from '../src/world/crossings';
import type { World } from '../src/world/data';
import { crossed, leadsTo } from '../src/world/plane';

export interface WayOut { to: AreaId; name: string; at: [number, number]; out: [number, number]; k: string }
/** One for each place: ways side by side count once, the widest of them. */
export function waysOut(id: AreaId, world: Pick<World, 'edges'>): WayOut[] {
  const all: (WayOut & { w: number })[] = [];
  for (const e of world.edges) for (let i = 1; i < e.p.length; i++) {
    const [ax, az] = e.p[i - 1], [bx, bz] = e.p[i], l = Math.hypot(bx - ax, bz - az), n = Math.ceil(l / 0.5) || 1; let was = crossed(id, ax, az);
    for (let k = 1; k <= n; k++) { const at: [number, number] = [ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n], now = crossed(id, ...at), s = now ? 1 : -1; if (!was !== !now) { const to = (now ?? was)!; all.push({ to, name: leadsTo(id, to), at, out: [((bx - ax) / l) * s, ((bz - az) / l) * s], k: e.k, w: e.w }); } was = now; }
  }
  const out: WayOut[] = []; for (const q of all.sort((a, b) => b.w - a.w)) if (!out.some((o) => o.to === q.to && Math.hypot(o.at[0] - q.at[0], o.at[1] - q.at[1]) < 30)) out.push(q);
  return out;
}
