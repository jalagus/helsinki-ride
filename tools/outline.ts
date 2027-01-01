// Simpler outlines of houses for the rough world (sketch.ts).
type P2 = [number, number];

/** Leave out corners that lie within `off` metres of the stretch without them. Of the stretch, not of the line it lies on, or a wing that reaches beyond its end along that line would be cut off. */
export function plain(p: readonly P2[], off: number): P2[] {
  if (p.length < 3) return [...p]; const [ax, az] = p[0], [bx, bz] = p[p.length - 1], l = Math.hypot(bx - ax, bz - az); let far = 0, at = 0;
  for (let i = 1; i < p.length - 1; i++) { const t = l < 0.01 ? 0 : Math.min(1, Math.max(0, ((p[i][0] - ax) * (bx - ax) + (p[i][1] - az) * (bz - az)) / l / l)), d = Math.hypot(p[i][0] - ax - (bx - ax) * t, p[i][1] - az - (bz - az) * t); if (d > far) { far = d; at = i; } }
  return far <= off ? [p[0], p[p.length - 1]] : [...plain(p.slice(0, at + 1), off).slice(0, -1), ...plain(p.slice(at), off)];
}
export const ring = (p: readonly P2[], off: number): P2[] => { const [a, b] = [p[0], p[Math.floor(p.length / 2)]], k = p.indexOf(b); const q = [...plain(p.slice(0, k + 1), off).slice(0, -1), ...plain([...p.slice(k), a], off).slice(0, -1)]; return q.length < 3 ? [...p] : q; };
