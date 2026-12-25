// The whole area, with the sights, each named when pointed at. Click anywhere to ride from the nearest road; drag to move, scroll to zoom.
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Game } from '../game/Game';
import { MAP_SCALE } from '../game/mapImage';
import { foundSights, marker } from './Hud';

const LABELS = new Set(['suburb', 'neighbourhood', 'quarter', 'island', 'islet', 'cape', 'bay', 'station', 'peak', 'locality', 'strait']);
const SEA = '#4d7ea3', EDGE = 160; // metres over which the end of the map fades into open sea

export function MapScreen({ game, onPick, onSight }: { game: Game; onPick: (x: number, z: number) => void; onSight: (id: string) => void }) {
  const { name, map: first, sights } = game.area, ref = useRef<HTMLCanvasElement>(null), view = useRef({ x: first.x, z: first.z, k: 0 }), drag = useRef({ on: false, far: 0 });
  const pointed = useRef<string | null>(null); // the sight under the pointer, or chosen in the list
  const [seen] = useState(() => new Set(foundSights()));
  const half = game.data.world.half;

  const draw = useCallback(() => {
    const c = ref.current; if (!c) return;
    const w = c.clientWidth, h = c.clientHeight, dpr = window.devicePixelRatio || 1, v = view.current, g = c.getContext('2d')!;
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
    const least = Math.min(w, h) / (2 * half); v.k = Math.max(least, Math.min(4, v.k || Math.max(least, Math.min(w, h) / first.across)));
    for (const [a, n] of [['x', w], ['z', h]] as const) { const room = Math.max(0, half - n / 2 / v.k); v[a] = Math.max(-room, Math.min(room, v[a])); }
    const at = (x: number, z: number): [number, number] => [(x - v.x) * v.k + w / 2, (z - v.z) * v.k + h / 2], [x0, y0] = at(-half, -half);
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.fillStyle = SEA; g.fillRect(0, 0, w, h); g.imageSmoothingEnabled = v.k * MAP_SCALE < 3; g.drawImage(game.map, x0, y0, 2 * half * v.k, 2 * half * v.k);
    const size = 2 * half * v.k, rim = EDGE * v.k;
    for (const [ax, ay, bx, by] of [[0, 0, 1, 0], [1, 0, 0, 0], [0, 0, 0, 1], [0, 1, 0, 0]]) {
      const x = x0 + ax * size, y = y0 + ay * size, dx = bx - ax, dy = by - ay, fade = g.createLinearGradient(x, y, x + dx * rim, y + dy * rim); fade.addColorStop(0, SEA); fade.addColorStop(1, `${SEA}00`); g.fillStyle = fade;
      g.fillRect(dx < 0 ? x - rim : x0, dy < 0 ? y - rim : y0, dx ? rim : size, dy ? rim : size);
    }
    g.textAlign = 'center'; g.lineJoin = 'round';
    const placed: [number, number, number, number][] = [];
    // The first of the places offered for it that is free; `sure` takes the first one whatever is there. Names stay whole at the edges.
    const label = (text: string, x: number, y: number, font: string, colour: string, dot = false, sure = false) => {
      g.font = font; const r = g.measureText(text).width / 2 + 5, b = 9; if (x < 0 || y < 0 || x > w || y > h) return;
      for (const [px, py] of dot ? [[x, y - 18], [x, y + 18], [x + r + 7, y], [x - r - 7, y]] : [[x, y]]) {
        const a = Math.max(r, Math.min(w - r, px)), d = Math.max(b + 2, Math.min(h - b - 2, py)); if (!sure && placed.some(([e, f, p, q]) => Math.abs(e - a) < p + r && Math.abs(f - d) < q + b)) continue;
        placed.push([a, d, r, b]); if (sure) { g.fillStyle = 'rgba(10,19,34,.92)'; g.beginPath(); g.roundRect(a - r - 3, d - b - 2, 2 * r + 6, 2 * b + 4, 4); g.fill(); }
        g.strokeStyle = 'rgba(14,17,22,.85)'; g.lineWidth = 3.5; g.strokeText(text, a, d + 4); g.fillStyle = colour; g.fillText(text, a, d + 4); return;
      }
    };
    const s = game.snapshot(), [mx, my] = at(s.x, s.z); placed.push([mx, my, 14, 14]);
    for (const q of sights) { const [x, y] = at(q.x, q.z); placed.push([x, y, 7, 7]); }
    for (const q of sights) { const [x, y] = at(q.x, q.z); label(q.name, x, y, '600 12.5px system-ui, sans-serif', '#ffe2a3', true); }
    for (const p of game.data.world.places) if (LABELS.has(p.k) && !sights.some((q) => q.name === p.n)) label(p.n, ...at(p.x, p.z), '600 13px system-ui, sans-serif', '#fff');
    if (v.k > 0.55) { const done = new Set<string>(); for (const e of game.data.world.edges) if (e.n && !done.has(e.n) && e.p.length > 1) { const [x, z] = e.p[Math.floor(e.p.length / 2)], [a, b] = at(x, z); if (a > 0 && b > 0 && a < w && b < h) { done.add(e.n); label(e.n, a, b, '500 12px system-ui, sans-serif', '#dbe4ec'); } } }
    for (const q of sights) { const [x, y] = at(q.x, q.z); g.beginPath(); g.arc(x, y, 5.5, 0, 7); g.fillStyle = seen.has(q.id) ? '#3fae6a' : '#f0b429'; g.strokeStyle = '#12161c'; g.lineWidth = 2; g.fill(); g.stroke(); }
    marker(g, mx, my, Math.PI - s.heading, 12);
    const q = sights.find((o) => o.id === pointed.current); if (q) { const [x, y] = at(q.x, q.z); g.beginPath(); g.arc(x, y, 8, 0, 7); g.fillStyle = seen.has(q.id) ? '#3fae6a' : '#f0b429'; g.strokeStyle = '#fff'; g.lineWidth = 2.5; g.fill(); g.stroke(); label(q.name, x, y < 40 ? y + 6 : y - 6, '600 14px system-ui, sans-serif', '#fff', true, true); }
  }, [game, half, seen, sights, first]);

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
      </div>
    </div>
  );
}
