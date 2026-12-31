// The whole world, with the sights, each named when pointed at. Click anywhere to ride from the nearest road; drag to move, scroll to zoom. Keys and the Ride's pad move it too, and ride from its middle.
// From afar it is one coarse picture with the main roads drawn over it; closer up the fine squares in view are fetched, and closest of all streets and houses are lines.
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Game } from '../game/Game';
import { useBike } from '../bike/BikeContext';
import { drawMap, HOUSE as ROOF, mapImage, SEA } from '../game/mapImage';
import type { Edge } from '../world/data';
import { nearWays, squareOf } from '../world/nearWays';
import { fetchTile, HOUSE, placeAt, type Sketch, TILE, tilesRound } from '../world/sketch';
import { SURFACE_COLOURS } from '../world/surfaces';
import { foundSights, marker } from './Hud';
import { CreditLine } from './Menus';

const LABELS = new Set(['town', 'suburb', 'village', 'neighbourhood', 'quarter', 'island', 'islet', 'cape', 'bay', 'station', 'peak', 'locality', 'strait']);
/** Named before the others. */
const LARGE = new Set(['town', 'suburb', 'village', 'island']);
const ROOM = 250, ACROSS = 3400, SHARP = 0.55, FINE = 0.15, CLOSEST = 4, KEPT = 150; // metres that may be seen beyond the world, those shown at first, and screen points per metre from which streets and houses are drawn as lines; from which the fine squares are wanted, the most, and how many of those are kept
const PAN = 620, ZOOM = 2.4, EASE = 9; // screen points a second and times larger a second while a key is held, and how quickly that sets in and dies away
/** From afar only these are drawn, as lines of even width: the first are wider. */
const MAIN = [['motorway', 'trunk', 'primary', 'secondary'], ['tertiary']];
const mains = new WeakMap<readonly unknown[], Path2D[]>();
function mainRoads(edges: readonly Edge[], drives: readonly Edge[]): Path2D[] {
  let l = mains.get(edges); if (!l) mains.set(edges, (l = MAIN.map((kinds) => { const p = new Path2D(); for (const e of [...edges, ...drives]) if (kinds.includes(e.k)) e.p.forEach(([x, z], i) => { if (i) p.lineTo(x, z); else p.moveTo(x, z); }); return p; }))); return l;
}

export function MapScreen({ game, onPick, onSight }: { game: Game; onPick: (x: number, z: number) => void; onSight: (id: string) => void }) {
  const [me] = useState(() => game.snapshot()), ref = useRef<HTMLCanvasElement>(null), view = useRef({ x: me.x, z: me.z, k: 0 }), drag = useRef({ on: false, far: 0 });
  const pointed = useRef<string | null>(null); // the sight under the pointer, or chosen in the list
  const [seen] = useState(() => new Set(foundSights()));
  const { sketch: s, world, sights } = game, { onPad } = useBike();
  const tiles = useRef(new Map<number, Sketch | null>()), redraw = useRef(() => {}), aim = useRef(false); // fine squares, null for those on their way; `aim` marks the middle, once keys have moved the map
  const leastOf = useCallback((w: number, h: number) => Math.min(w / (s.wide + 2 * ROOM), h / (s.high + 2 * ROOM)), [s]);

  const draw = useCallback(() => {
    const c = ref.current; if (!c) return;
    const w = c.clientWidth, h = c.clientHeight, dpr = window.devicePixelRatio || 1, v = view.current, g = c.getContext('2d')!;
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
    const least = leastOf(w, h); v.k = Math.max(least, Math.min(CLOSEST, v.k || Math.min(w, h) / ACROSS));
    for (const [a, n, mid, half] of [['x', w, s.x + s.wide / 2, s.wide / 2 + ROOM], ['z', h, s.z + s.high / 2, s.high / 2 + ROOM]] as const) { const room = Math.max(0, half - n / 2 / v.k); v[a] = Math.max(mid - room, Math.min(mid + room, v[a])); }
    const at = (x: number, z: number): [number, number] => [(x - v.x) * v.k + w / 2, (z - v.z) * v.k + h / 2];
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.fillStyle = SEA; g.fillRect(0, 0, w, h);
    g.save(); g.translate(w / 2, h / 2); g.scale(v.k, v.k); g.translate(-v.x, -v.z); const across = Math.hypot(w, h) / 2 / v.k, half = { x: w / 2 / v.k, z: h / 2 / v.k }, fine: Sketch[] = [];
    if (v.k > FINE) for (const { i, j } of tilesRound(s, v.x, v.z, across)) {
      if ((i + 1) * TILE < v.x - half.x || i * TILE > v.x + half.x || (j + 1) * TILE < v.z - half.z || j * TILE > v.z + half.z) continue; const k = squareOf(i, j), t = tiles.current.get(k);
      if (t) { tiles.current.delete(k); tiles.current.set(k, t); fine.push(t); } else if (t === undefined) { tiles.current.set(k, null); fetchTile(s, i, j).then((q) => { tiles.current.set(k, q); redraw.current(); }, () => { tiles.current.delete(k); }); }
    }
    for (const [k, t] of tiles.current) { if (tiles.current.size <= KEPT) break; if (t && !fine.includes(t)) tiles.current.delete(k); }
    drawMap(g, mapImage(s), fine);
    if (v.k <= SHARP) { g.lineCap = g.lineJoin = 'round'; g.strokeStyle = SURFACE_COLOURS[1]; mainRoads(world.edges, world.drives ?? []).forEach((p, i) => { g.lineWidth = Math.max(9 - 3 * i, (1.7 - 0.8 * i) / v.k); g.stroke(p); }); }
    // From close by the picture is too coarse: streets and houses once more, sharply.
    if (v.k > SHARP) {
      const x0 = v.x - w / 2 / v.k, x1 = v.x + w / 2 / v.k, z0 = v.z - h / 2 / v.k, z1 = v.z + h / 2 / v.k, seen = ([x, z]: readonly number[]) => x > x0 - 40 && x < x1 + 40 && z > z0 - 40 && z < z1 + 40; g.lineCap = g.lineJoin = 'round'; g.fillStyle = ROOF; g.beginPath();
      for (const t of fine) for (let k = 0; k < t.houses.length; k += HOUSE) { const from = t.houses[k + 4], n = t.houses[k + 5], p = (i: number) => placeAt(t, t.corners[2 * (from + i)], t.corners[2 * (from + i) + 1]); if (!seen(p(0))) continue; for (let i = 0; i < n; i++) if (i) g.lineTo(...p(i)); else g.moveTo(...p(i)); g.closePath(); }
      g.fill();
      const here = nearWays(world.edges).in(x0, z0, x1, z1).map((e) => world.edges[e]); for (const path of [true, false]) for (const e of here) { if ((e.k === 'path' || e.k === 'footway' || e.k === 'track') !== path || e.t || !e.p.some(seen)) continue; g.strokeStyle = path ? '#c9c2b2' : SURFACE_COLOURS[1]; g.lineWidth = Math.max(e.w, 1.2 / v.k); g.beginPath(); e.p.forEach(([x, z]) => g.lineTo(x, z)); g.stroke(); }
    }
    g.restore();
    const big = Math.max(1, Math.min(1.4, h / 850)), px = (weight: number, n: number) => `${weight} ${(n * big).toFixed(1)}px system-ui, sans-serif`; g.textAlign = 'center'; g.lineJoin = 'round';
    const placed: [number, number, number, number][] = [];
    // The first of the places offered for it that is free; `sure` takes the first one whatever is there. Names stay whole at the edges.
    const label = (text: string, x: number, y: number, font: string, colour: string, dot = false, sure = false) => {
      g.font = font; const r = g.measureText(text).width / 2 + 5, b = 9 * big; if (x < 0 || y < 0 || x > w || y > h) return;
      for (const [px, py] of dot ? [[x, y - 9 - b], [x, y + 9 + b], [x + r + 7, y], [x - r - 7, y]] : [[x, y]]) {
        const a = Math.max(r, Math.min(w - r, px)), d = Math.max(b + 2, Math.min(h - b - 2, py)); if (!sure && placed.some(([e, f, p, q]) => Math.abs(e - a) < p + r && Math.abs(f - d) < q + b)) continue;
        placed.push([a, d, r, b]); if (sure) { g.fillStyle = 'rgba(10,19,34,.92)'; g.beginPath(); g.roundRect(a - r - 3, d - b - 2, 2 * r + 6, 2 * b + 4, 4); g.fill(); }
        g.strokeStyle = 'rgba(14,17,22,.85)'; g.lineWidth = 3.5; g.strokeText(text, a, d + 4); g.fillStyle = colour; g.fillText(text, a, d + 4); return;
      }
    };
    const me = game.snapshot(), [mx, my] = at(me.x, me.z); placed.push([mx, my, 14, 14]);
    for (const q of sights) { const [x, y] = at(q.x, q.z); placed.push([x, y, 7, 7]); }
    // From afar the names of places count for more than those of sights, and the larger places first.
    const name = () => { for (const q of sights) { const [x, y] = at(q.x, q.z); label(q.name, x, y, px(600, 12.5), '#ffe2a3', true); } }; if (v.k > FINE) name();
    for (const large of [true, false]) for (const p of world.places) if (LABELS.has(p.k) && LARGE.has(p.k) === large && !sights.some((q) => q.name === p.n)) label(p.n, ...at(p.x, p.z), px(600, 13), '#fff');
    if (v.k <= FINE) name();
    if (v.k > SHARP) { const done = new Set<string>(); for (const i of nearWays(world.edges).in(v.x - w / 2 / v.k, v.z - h / 2 / v.k, v.x + w / 2 / v.k, v.z + h / 2 / v.k)) { const e = world.edges[i]; if (e.n && !done.has(e.n) && e.p.length > 1) { const [x, z] = e.p[Math.floor(e.p.length / 2)], [a, b] = at(x, z); if (a > 0 && b > 0 && a < w && b < h) { done.add(e.n); label(e.n, a, b, px(500, 12), '#dbe4ec'); } } } }
    for (const q of sights) { const [x, y] = at(q.x, q.z); g.beginPath(); g.arc(x, y, 5.5, 0, 7); g.fillStyle = seen.has(q.id) ? '#3fae6a' : '#f0b429'; g.strokeStyle = '#12161c'; g.lineWidth = 2; g.fill(); g.stroke(); }
    marker(g, mx, my, Math.PI - me.heading, 12);
    const q = sights.find((o) => o.id === pointed.current); if (q) { const [x, y] = at(q.x, q.z); g.beginPath(); g.arc(x, y, 8, 0, 7); g.fillStyle = seen.has(q.id) ? '#3fae6a' : '#f0b429'; g.strokeStyle = '#fff'; g.lineWidth = 2.5; g.fill(); g.stroke(); label(q.name, x, y < 40 ? y + 6 : y - 6, px(600, 14), '#fff', true, true); }
    if (aim.current) for (const [c, wide] of [['#12161c', 5], ['#fff', 2]] as const) { g.strokeStyle = c; g.lineWidth = wide; g.beginPath(); g.arc(w / 2, h / 2, 9, 0, 7); g.moveTo(w / 2, h / 2); g.arc(w / 2, h / 2, 0.5, 0, 7); g.stroke(); }
  }, [game, s, world, leastOf, seen, sights]);

  useEffect(() => {
    redraw.current = draw; const c = ref.current!, watch = new ResizeObserver(draw); watch.observe(c); draw();
    // React listens to the wheel passively, which cannot stop the page from scrolling.
    const zoom = (e: WheelEvent) => {
      e.preventDefault(); const b = c.getBoundingClientRect(), v = view.current, u = (e.clientX - b.left - b.width / 2) / v.k, w = (e.clientY - b.top - b.height / 2) / v.k, k = v.k * Math.exp(-e.deltaY * 0.0022), to = Math.max(leastOf(b.width, b.height), Math.min(CLOSEST, k));
      v.x += u * (1 - v.k / to); v.z += w * (1 - v.k / to); v.k = to; draw();
    };
    c.addEventListener('wheel', zoom, { passive: false }); return () => { watch.disconnect(); c.removeEventListener('wheel', zoom); };
  }, [draw, leastOf]);

  // Held keys and buttons move the map evenly, and it comes to rest softly.
  const held = useRef(new Set<string>()), pick = useRef(onPick); useEffect(() => { pick.current = onPick; }, [onPick]);
  useEffect(() => {
    const c = ref.current!, down = held.current, now = { x: 0, z: 0, k: 0 }, on = (...l: string[]) => (l.some((k) => down.has(k)) ? 1 : 0); let frame = 0, last = 0;
    const go = (t: number) => {
      const dt = Math.min(0.05, (t - last) / 1000), v = view.current, f = 1 - Math.exp(-dt * EASE); last = t;
      const want = { x: on('ArrowRight', 'KeyD', 'right') - on('ArrowLeft', 'KeyA', 'left'), z: on('ArrowDown', 'KeyS', 'down') - on('ArrowUp', 'KeyW', 'up'), k: on('+', 'powerUpR') - on('-', 'powerUpL') };
      for (const a of ['x', 'z', 'k'] as const) { now[a] += (want[a] - now[a]) * f; if (!want[a] && Math.abs(now[a]) < 0.01) now[a] = 0; }
      v.x += (now.x * PAN * dt) / v.k; v.z += (now.z * PAN * dt) / v.k; v.k *= ZOOM ** (now.k * dt); draw(); frame = now.x || now.z || now.k || down.size ? requestAnimationFrame(go) : 0;
    };
    const press = (k: string, yes: boolean) => { if (yes) down.add(k); else down.delete(k); if (yes && !frame) { aim.current = true; last = performance.now(); frame = requestAnimationFrame(go); } };
    const ride = () => { if (aim.current) pick.current(view.current.x, view.current.z); };
    const key = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return; const yes = e.type === 'keydown', chosen = document.activeElement === c, k = e.key === '+' || e.key === '=' ? '+' : e.key === '-' || e.key === '_' ? '-' : e.code;
      if (k === '+' || k === '-' || /^Key[WASD]$/.test(k) || (/^Arrow/.test(k) && (chosen || !yes))) { press(k, yes); if (yes) e.preventDefault(); } else if (k === 'Enter' && chosen && yes && !e.repeat) { e.preventDefault(); ride(); }
    };
    const off = onPad((b, yes) => {
      if (!yes) { press(b, false); return; } if (b === 'powerUpL' || b === 'powerUpR') { press(b, true); return; } if (document.activeElement !== c) return;
      if (b === 'up' || b === 'down' || b === 'left' || b === 'right') press(b, true); else if (b === 'a') ride(); else if (b === 'y') c.parentElement?.querySelector<HTMLElement>('.sights button')?.focus();
    });
    const rest = () => down.clear(); window.addEventListener('keydown', key); window.addEventListener('keyup', key); window.addEventListener('blur', rest);
    return () => { cancelAnimationFrame(frame); down.clear(); off(); window.removeEventListener('keydown', key); window.removeEventListener('keyup', key); window.removeEventListener('blur', rest); };
  }, [draw, onPad]);

  const point = (id: string | null) => { if (id !== pointed.current) { pointed.current = id; draw(); } };
  const sightAt = (e: { clientX: number; clientY: number; currentTarget: HTMLCanvasElement }) => {
    const b = e.currentTarget.getBoundingClientRect(), v = view.current, x = (e.clientX - b.left - b.width / 2) / v.k + v.x, z = (e.clientY - b.top - b.height / 2) / v.k + v.z, far = (q: { x: number; z: number }) => Math.hypot(q.x - x, q.z - z) * v.k;
    const [s] = sights.filter((q) => far(q) < 11).sort((p, q) => far(p) - far(q)); return { x, z, sight: s?.id ?? null };
  };

  return (
    <div className="map-view">
      <canvas
        ref={ref} className="big-map" aria-label="Map" tabIndex={0} data-steered data-first
        onPointerDown={(e) => { drag.current = { on: true, far: 0 }; e.currentTarget.setPointerCapture(e.pointerId); }}
        onPointerMove={(e) => { const d = drag.current; if (!d.on) { const { sight } = sightAt(e); e.currentTarget.style.cursor = sight ? 'pointer' : ''; point(sight); return; } d.far += Math.abs(e.movementX) + Math.abs(e.movementY); if (d.far > 4) { view.current.x -= e.movementX / view.current.k; view.current.z -= e.movementY / view.current.k; draw(); } }}
        onPointerUp={(e) => {
          const d = drag.current; d.on = false; if (d.far > 4) return;
          const { x, z, sight } = sightAt(e); if (sight) onSight(sight); else onPick(x, z);
        }}
        onPointerLeave={() => point(null)}
      />
      <div className="sights">
        <p className="dim">{sights.length ? 'Click the map or choose a sight to ride there.' : 'Click the map to ride there.'} Drag to move, scroll to zoom, or use the arrow keys, + and −, and Enter to ride from the middle.{sights.some((s) => seen.has(s.id)) && <> <span className="key"><i />Seen</span></>}</p>
        {sights.map((s) => <button key={s.id} className={seen.has(s.id) ? 'quiet seen' : 'quiet'} onMouseEnter={() => point(s.id)} onMouseLeave={() => point(null)} onFocus={() => point(s.id)} onBlur={() => point(null)} onClick={() => onSight(s.id)}>{s.name}</button>)}
        <CreditLine />
      </div>
    </div>
  );
}
