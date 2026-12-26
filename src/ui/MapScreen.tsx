// The whole area, with the sights, each named when pointed at. Click anywhere to ride from the nearest road; drag to move, scroll to zoom.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Game } from '../game/Game';
import { MAP_SCALE } from '../game/mapImage';
import { rimOf, within } from './edges';
import { foundSights, marker } from './Hud';
import { CreditLine } from './Menus';

const LABELS = new Set(['suburb', 'neighbourhood', 'quarter', 'island', 'islet', 'cape', 'bay', 'station', 'peak', 'locality', 'strait']);
const SEA = '#4d7ea3', EDGE = 160, SHY = 70; // metres over which the end of the map fades into open sea, and how far from it a name must be to stand on something

export function MapScreen({ game, onPick, onSight }: { game: Game; onPick: (x: number, z: number) => void; onSight: (id: string) => void }) {
  const { name, map: first, sights } = game.area, ref = useRef<HTMLCanvasElement>(null), view = useRef({ x: first.x, z: first.z, k: 0 }), drag = useRef({ on: false, far: 0 });
  const pointed = useRef<string | null>(null); // the sight under the pointer, or chosen in the list
  const [seen] = useState(() => new Set(foundSights()));
  const half = game.data.world.half, rim = useMemo(() => rimOf(game.data.world), [game]);

  const draw = useCallback(() => {
    const c = ref.current; if (!c) return;
    const w = c.clientWidth, h = c.clientHeight, dpr = window.devicePixelRatio || 1, v = view.current, g = c.getContext('2d')!;
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
    const least = Math.min(w, h) / (2 * half); v.k = Math.max(least, Math.min(4, v.k || Math.max(least, Math.min(w, h) / first.across)));
    for (const [a, n] of [['x', w], ['z', h]] as const) { const room = Math.max(0, half - n / 2 / v.k); v[a] = Math.max(-room, Math.min(room, v[a])); }
    const at = (x: number, z: number): [number, number] => [(x - v.x) * v.k + w / 2, (z - v.z) * v.k + h / 2], [x0, y0] = at(-half, -half);
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.fillStyle = SEA; g.fillRect(0, 0, w, h); g.imageSmoothingEnabled = v.k * MAP_SCALE < 3; g.drawImage(game.map, x0, y0, 2 * half * v.k, 2 * half * v.k);
    // From each line where the map ends, some way in; and all sea from there out.
    const size = 2 * half * v.k, [l, t] = at(rim.x0, rim.z0), [e, b] = at(rim.x1, rim.z1), deep = EDGE * v.k;
    for (const [x, y, dx, dy] of [[l, y0, 1, 0], [e, y0, -1, 0], [x0, t, 0, 1], [x0, b, 0, -1]]) {
      const fade = g.createLinearGradient(x, y, x + dx * deep, y + dy * deep); fade.addColorStop(0, SEA); fade.addColorStop(1, `${SEA}00`); g.fillStyle = fade;
      if (dx > 0) g.fillRect(x0, y0, x + deep - x0, size); else if (dx < 0) g.fillRect(x - deep, y0, x0 + size - x + deep, size); else if (dy > 0) g.fillRect(x0, y0, size, y + deep - y0); else g.fillRect(x0, y - deep, size, y0 + size - y + deep);
    }
    const big = Math.max(1, Math.min(1.4, h / 850)), px = (weight: number, n: number) => `${weight} ${(n * big).toFixed(1)}px system-ui, sans-serif`; g.textAlign = 'center'; g.lineJoin = 'round';
    const placed: [number, number, number, number][] = [];
    // The first of the places offered for it that is free; `sure` takes the first one whatever is there. Names stay whole at the edges.
    const label = (text: string, x: number, y: number, font: string, colour: string, dot = false, sure = false, onLand = false) => {
      g.font = font; const r = g.measureText(text).width / 2 + 5, b = 9 * big; if (x < 0 || y < 0 || x > w || y > h) return;
      // A name near the end of the map moves inwards a little, or it would hang over the sea drawn there; if a little does not do, it is left out.
      if (onLand) { const to = Math.max(l + SHY * v.k + r, Math.min(e - SHY * v.k - r, x)); if (Math.abs(to - x) > 34) return; x = to; }
      for (const [px, py] of dot ? [[x, y - 9 - b], [x, y + 9 + b], [x + r + 7, y], [x - r - 7, y]] : [[x, y]]) {
        const a = Math.max(r, Math.min(w - r, px)), d = Math.max(b + 2, Math.min(h - b - 2, py)); if (!sure && placed.some(([e, f, p, q]) => Math.abs(e - a) < p + r && Math.abs(f - d) < q + b)) continue;
        placed.push([a, d, r, b]); if (sure) { g.fillStyle = 'rgba(10,19,34,.92)'; g.beginPath(); g.roundRect(a - r - 3, d - b - 2, 2 * r + 6, 2 * b + 4, 4); g.fill(); }
        g.strokeStyle = 'rgba(14,17,22,.85)'; g.lineWidth = 3.5; g.strokeText(text, a, d + 4); g.fillStyle = colour; g.fillText(text, a, d + 4); return;
      }
    };
    const s = game.snapshot(), [mx, my] = at(s.x, s.z); placed.push([mx, my, 14, 14]);
    for (const q of sights) { const [x, y] = at(q.x, q.z); placed.push([x, y, 7, 7]); }
    for (const q of sights) { const [x, y] = at(q.x, q.z); label(q.name, x, y, px(600, 12.5), '#ffe2a3', true); }
    for (const p of game.data.world.places) if (LABELS.has(p.k) && within(rim, p.x, p.z, SHY) && !sights.some((q) => q.name === p.n)) label(p.n, ...at(p.x, p.z), px(600, 13), '#fff', false, false, true);
    if (v.k > 0.55) { const done = new Set<string>(); for (const e of game.data.world.edges) if (e.n && !done.has(e.n) && e.p.length > 1) { const [x, z] = e.p[Math.floor(e.p.length / 2)], [a, b] = at(x, z); if (within(rim, x, z, SHY) && a > 0 && b > 0 && a < w && b < h) { done.add(e.n); label(e.n, a, b, px(500, 12), '#dbe4ec', false, false, true); } } }
    for (const q of sights) { const [x, y] = at(q.x, q.z); g.beginPath(); g.arc(x, y, 5.5, 0, 7); g.fillStyle = seen.has(q.id) ? '#3fae6a' : '#f0b429'; g.strokeStyle = '#12161c'; g.lineWidth = 2; g.fill(); g.stroke(); }
    marker(g, mx, my, Math.PI - s.heading, 12);
    const q = sights.find((o) => o.id === pointed.current); if (q) { const [x, y] = at(q.x, q.z); g.beginPath(); g.arc(x, y, 8, 0, 7); g.fillStyle = seen.has(q.id) ? '#3fae6a' : '#f0b429'; g.strokeStyle = '#fff'; g.lineWidth = 2.5; g.fill(); g.stroke(); label(q.name, x, y < 40 ? y + 6 : y - 6, px(600, 14), '#fff', true, true); }
  }, [game, half, rim, seen, sights, first]);

  useEffect(() => {
    const c = ref.current!, watch = new ResizeObserver(draw); watch.observe(c); draw();
    // React listens to the wheel passively, which cannot stop the page from scrolling.
    const zoom = (e: WheelEvent) => {
      e.preventDefault(); const b = c.getBoundingClientRect(), v = view.current, u = (e.clientX - b.left - b.width / 2) / v.k, w = (e.clientY - b.top - b.height / 2) / v.k, k = v.k * Math.exp(-e.deltaY * 0.0022), to = Math.max(Math.min(b.width, b.height) / (2 * half), Math.min(4, k));
      v.x += u * (1 - v.k / to); v.z += w * (1 - v.k / to); v.k = to; draw();
    };
    c.addEventListener('wheel', zoom, { passive: false }); return () => { watch.disconnect(); c.removeEventListener('wheel', zoom); };
  }, [draw, half]);

  const point = (id: string | null) => { if (id !== pointed.current) { pointed.current = id; draw(); } };
  const sightAt = (e: { clientX: number; clientY: number; currentTarget: HTMLCanvasElement }) => {
    const b = e.currentTarget.getBoundingClientRect(), v = view.current, x = (e.clientX - b.left - b.width / 2) / v.k + v.x, z = (e.clientY - b.top - b.height / 2) / v.k + v.z, far = (q: { x: number; z: number }) => Math.hypot(q.x - x, q.z - z) * v.k;
    const [s] = sights.filter((q) => far(q) < 11).sort((p, q) => far(p) - far(q)); return { x, z, sight: s?.id ?? null };
  };

  return (
    <div className="map-view">
      <canvas
        ref={ref} className="big-map" aria-label={`Map of ${name}`}
        onPointerDown={(e) => { drag.current = { on: true, far: 0 }; e.currentTarget.setPointerCapture(e.pointerId); }}
        onPointerMove={(e) => { const d = drag.current; if (!d.on) { const { sight } = sightAt(e); e.currentTarget.style.cursor = sight ? 'pointer' : ''; point(sight); return; } d.far += Math.abs(e.movementX) + Math.abs(e.movementY); if (d.far > 4) { view.current.x -= e.movementX / view.current.k; view.current.z -= e.movementY / view.current.k; draw(); } }}
        onPointerUp={(e) => {
          const d = drag.current; d.on = false; if (d.far > 4) return;
          const { x, z, sight } = sightAt(e); if (sight) onSight(sight); else onPick(x, z);
        }}
        onPointerLeave={() => point(null)}
      />
      <div className="sights">
        <p className="dim">{sights.length ? 'Click the map or choose a sight to ride there.' : 'Click the map to ride there.'} Drag to move, scroll to zoom.{sights.some((s) => seen.has(s.id)) && <> <span className="key"><i />Seen</span></>}</p>
        {sights.map((s) => <button key={s.id} className={seen.has(s.id) ? 'quiet seen' : 'quiet'} onMouseEnter={() => point(s.id)} onMouseLeave={() => point(null)} onFocus={() => point(s.id)} onBlur={() => point(null)} onClick={() => onSight(s.id)}>{s.name}</button>)}
        <CreditLine />
      </div>
    </div>
  );
}
