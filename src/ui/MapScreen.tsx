// The whole area, with the sights. Click anywhere to ride from the nearest road; drag to move, scroll to zoom.
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Game } from '../game/Game';
import { MAP_SCALE } from '../game/mapImage';
import { SIGHTS } from '../game/sights';
import { foundSights, marker } from './Hud';

const LABELS = new Set(['suburb', 'neighbourhood', 'quarter', 'island', 'islet', 'cape', 'bay', 'station', 'peak', 'locality', 'strait']);
const ISLAND = { x: 30, z: -60, across: 2900 }; // metres, what is shown first

export function MapScreen({ game, onPick, onSight }: { game: Game; onPick: (x: number, z: number) => void; onSight: (id: string) => void }) {
  const ref = useRef<HTMLCanvasElement>(null), view = useRef({ x: ISLAND.x, z: ISLAND.z, k: 0 }), drag = useRef({ on: false, far: 0 });
  const [seen] = useState(() => new Set(foundSights()));
  const half = game.data.world.half;

  const draw = useCallback(() => {
    const c = ref.current; if (!c) return;
    const w = c.clientWidth, h = c.clientHeight, dpr = window.devicePixelRatio || 1, v = view.current, g = c.getContext('2d')!;
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
    const least = Math.max(w, h) / (2 * half); v.k = Math.max(least, Math.min(4, v.k || Math.max(least, Math.min(w, h) / ISLAND.across)));
    for (const [a, n] of [['x', w], ['z', h]] as const) { const room = half - n / 2 / v.k; v[a] = Math.max(-room, Math.min(room, v[a])); }
    const at = (x: number, z: number): [number, number] => [(x - v.x) * v.k + w / 2, (z - v.z) * v.k + h / 2], [x0, y0] = at(-half, -half);
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.imageSmoothingEnabled = v.k * MAP_SCALE < 3; g.drawImage(game.map, x0, y0, 2 * half * v.k, 2 * half * v.k);
    g.textAlign = 'center'; g.lineJoin = 'round';
    const placed: [number, number, number, number][] = [];
    const label = (text: string, x: number, y: number, font: string, colour: string) => {
      g.font = font; const r = g.measureText(text).width / 2 + 5, b = 9;
      if (x < -40 || y < -10 || x > w + 40 || y > h + 10 || placed.some(([a, d, e, f]) => Math.abs(a - x) < r + e && Math.abs(d - y) < b + f)) return;
      placed.push([x, y, r, b]); g.strokeStyle = 'rgba(14,17,22,.85)'; g.lineWidth = 3.5; g.strokeText(text, x, y + 4); g.fillStyle = colour; g.fillText(text, x, y + 4);
    };
    const s = game.snapshot(), [mx, my] = at(s.x, s.z); placed.push([mx, my, 14, 14]);
    for (const q of SIGHTS) { const [x, y] = at(q.x, q.z); placed.push([x, y, 7, 7]); }
    for (const q of SIGHTS) { const [x, y] = at(q.x, q.z); label(q.name, x, y - 18, '600 12.5px system-ui, sans-serif', '#ffe2a3'); }
    for (const p of game.data.world.places) if (LABELS.has(p.k)) label(p.n, ...at(p.x, p.z), '600 13px system-ui, sans-serif', '#fff');
    if (v.k > 0.55) { const done = new Set<string>(); for (const e of game.data.world.edges) if (e.n && !done.has(e.n) && e.p.length > 1) { const [x, z] = e.p[Math.floor(e.p.length / 2)], [a, b] = at(x, z); if (a > 0 && b > 0 && a < w && b < h) { done.add(e.n); label(e.n, a, b, '500 12px system-ui, sans-serif', '#dbe4ec'); } } }
    for (const q of SIGHTS) { const [x, y] = at(q.x, q.z); g.beginPath(); g.arc(x, y, 5.5, 0, 7); g.fillStyle = seen.has(q.id) ? '#3fae6a' : '#f0b429'; g.strokeStyle = '#12161c'; g.lineWidth = 2; g.fill(); g.stroke(); }
    marker(g, mx, my, Math.PI - s.heading, 12);
  }, [game, half, seen]);

  useEffect(() => {
    const c = ref.current!, watch = new ResizeObserver(draw); watch.observe(c); draw();
    // React listens to the wheel passively, which cannot stop the page from scrolling.
    const zoom = (e: WheelEvent) => {
      e.preventDefault(); const b = c.getBoundingClientRect(), v = view.current, u = (e.clientX - b.left - b.width / 2) / v.k, w = (e.clientY - b.top - b.height / 2) / v.k, k = v.k * Math.exp(-e.deltaY * 0.0022), to = Math.max(Math.max(b.width, b.height) / (2 * half), Math.min(4, k));
      v.x += u * (1 - v.k / to); v.z += w * (1 - v.k / to); v.k = to; draw();
    };
    c.addEventListener('wheel', zoom, { passive: false }); return () => { watch.disconnect(); c.removeEventListener('wheel', zoom); };
  }, [draw, half]);

  return (
    <div className="map-view">
      <canvas
        ref={ref} className="big-map" aria-label="Map of Lauttasaari"
        onPointerDown={(e) => { drag.current = { on: true, far: 0 }; e.currentTarget.setPointerCapture(e.pointerId); }}
        onPointerMove={(e) => { const d = drag.current; if (!d.on) return; d.far += Math.abs(e.movementX) + Math.abs(e.movementY); if (d.far > 4) { view.current.x -= e.movementX / view.current.k; view.current.z -= e.movementY / view.current.k; draw(); } }}
        onPointerUp={(e) => {
          const d = drag.current; d.on = false; if (d.far > 4) return;
          const b = e.currentTarget.getBoundingClientRect(), v = view.current, x = (e.clientX - b.left - b.width / 2) / v.k + v.x, z = (e.clientY - b.top - b.height / 2) / v.k + v.z, s = SIGHTS.find((q) => Math.hypot(q.x - x, q.z - z) * v.k < 9);
          if (s) onSight(s.id); else onPick(x, z);
        }}
      />
      <div className="sights">
        <p className="dim">Click the map or choose a sight to ride there. Drag to move, scroll to zoom.</p>
        {SIGHTS.map((s) => <button key={s.id} className={seen.has(s.id) ? 'quiet seen' : 'quiet'} onClick={() => onSight(s.id)}>{s.name}</button>)}
      </div>
    </div>
  );
}
