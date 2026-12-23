// The whole area. Click anywhere to ride from the nearest road.
import { useEffect, useRef } from 'react';
import type { Game } from '../game/Game';
import { MAP_SCALE } from '../game/mapImage';
import { marker } from './Hud';

const LABELS = new Set(['suburb', 'neighbourhood', 'quarter', 'island', 'islet', 'cape', 'bay', 'station', 'peak', 'locality', 'strait']);

export function MapScreen({ game, onPick }: { game: Game; onPick: (x: number, z: number) => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const half = game.data.world.half;
  useEffect(() => {
    const c = ref.current!, g = c.getContext('2d')!, k = c.width / (2 * half), s = game.snapshot();
    g.drawImage(game.map, 0, 0, c.width, c.height);
    g.font = '600 21px system-ui, sans-serif'; g.textAlign = 'center'; g.lineJoin = 'round';
    const placed: [number, number, number][] = [];
    for (const p of game.data.world.places.filter((q) => LABELS.has(q.k))) {
      const x = (p.x + half) * k, y = (p.z + half) * k, w = g.measureText(p.n).width / 2 + 6;
      if (x - w < 0 || x + w > c.width || placed.some(([u, v, r]) => Math.abs(u - x) < w + r && Math.abs(v - y) < 24)) continue;
      placed.push([x, y, w]);
      g.strokeStyle = 'rgba(14,17,22,.8)'; g.lineWidth = 5; g.strokeText(p.n, x, y);
      g.fillStyle = '#fff'; g.fillText(p.n, x, y);
    }
    marker(g, (s.x + half) * k, (s.z + half) * k, Math.PI - s.heading, 20);
  }, [game, half]);
  return (
    <>
      <p className="dim">Click anywhere to ride from the nearest road.</p>
      <canvas
        ref={ref} className="big-map" width={(2 * half) / MAP_SCALE} height={(2 * half) / MAP_SCALE} aria-label="Map of Lauttasaari"
        onClick={(e) => {
          const b = e.currentTarget.getBoundingClientRect();
          onPick(((e.clientX - b.left) / b.width) * 2 * half - half, ((e.clientY - b.top) / b.height) * 2 * half - half);
        }}
      />
    </>
  );
}
