// What is seen while the world is built. Everything that moves here is opacity or scale, which the browser keeps going while the page is busy.
import { useEffect, useRef, useState } from 'react';
import type { Step } from '../game/Game';
import { type Area } from '../areas';
import type { World } from '../world/data';
import { LAYERS, paint, type Layer } from './islandArt';
import { Wordmark } from './Wordmark';

export type Stage = 'fetch' | Step;
const ORDER: Stage[] = ['fetch', 'land', 'sky', 'streets', 'houses', 'trees', 'ground', 'bike', 'people', 'light', 'look', 'ready'];
/** The stage from which each layer of the picture shows. */
const FROM: Record<Layer, Stage> = { land: 'fetch', streets: 'sky', houses: 'houses', trees: 'trees', lights: 'bike' };
const count = (n?: number) => (n ? ` ${n.toLocaleString('en')} ` : ' ');
const TEXT: Record<Stage, (w: World | null) => string> = {
  fetch: () => 'Fetching the map', land: () => 'Shaping rock and shore', sky: () => 'Painting the morning sky', streets: (w) => `Laying${count(w?.edges.length)}streets and paths`,
  houses: (w) => `Raising${count(w?.buildings.length)}buildings`, trees: (w) => `Planting${count(w?.trees.length)}trees and bushes`, ground: () => 'Paving the ground', bike: () => 'Checking tyre pressure',
  people: () => 'Waking the neighbourhood', light: (w) => `Lighting${count(w?.lamps.length)}street lamps`, look: () => 'Opening the view', ready: () => 'Ready',
};

const DOWNLOAD = /fetch|network|could not load/i;
/** Could the same download work a moment later? Then nothing else has to be started again. */
export const isDownload = (e: unknown) => { const text = e instanceof Error ? e.message : String(e); return !/webgl/i.test(text) && DOWNLOAD.test(text); };
/** What went wrong, for someone who only wants to ride. */
export function explain(e: unknown): string {
  const text = e instanceof Error ? e.message : String(e);
  if (/webgl/i.test(text)) return 'This browser cannot draw the game. Use Chrome or Edge, with graphics acceleration turned on in its settings.';
  if (DOWNLOAD.test(text)) return 'The map could not be downloaded. Check the connection.';
  return `Something went wrong: ${text}`;
}

/** `area` is the one being loaded. Without it, as when the page itself broke, there is nothing to tell about. */
export function Loading({ area, world, stage, done, error, leaving, onRetry }: { area?: Area; world: World | null; stage: Stage; done: number; error: string | null; leaving: boolean; /** Without it the page is loaded again. */ onRetry?: () => void }) {
  const canvases = useRef<Partial<Record<Layer, HTMLCanvasElement | null>>>({}), [drawn, setDrawn] = useState(0);
  const [first] = useState(() => Math.floor(Math.random() * 97)), [n, next] = useState(0), sights = area?.sights ?? [], sight = sights.length ? sights[(first + n * (sights.length % 7 ? 7 : 1)) % sights.length] : null;
  useEffect(() => { const id = setInterval(() => next((v) => v + 1), 6000); return () => clearInterval(id); }, []);

  // One layer at a time, so that the page can breathe in between.
  useEffect(() => {
    if (!world || drawn >= LAYERS.length) return;
    const id = setTimeout(() => {
      const c = canvases.current[LAYERS[drawn]]; if (c) { const k = Math.min(window.devicePixelRatio || 1, 2); c.width = c.clientWidth * k; c.height = c.clientHeight * k; paint(LAYERS[drawn], c, world); }
      setDrawn(drawn + 1);
    }, 0);
    return () => clearTimeout(id);
  }, [world, drawn]);

  const at = ORDER.indexOf(stage);
  return (
    <div className={leaving ? 'loading leaving' : 'loading'}>
      <div className="island" aria-hidden>
        {(['land', 'streets', 'houses', 'trees', 'lights'] as Layer[]).map((l) => (
          <canvas key={l} ref={(e) => { canvases.current[l] = e; }} className={`layer ${l}${LAYERS.indexOf(l) < drawn && at >= ORDER.indexOf(FROM[l]) ? ' on' : ''}`} />
        ))}
      </div>
      <div className="loading-shade" />
      <Wordmark />
      {error ? (
        <div className="loading-foot"><p role="alert">{error}</p><button autoFocus onClick={onRetry ?? (() => location.reload())}>Try again</button></div>
      ) : (
        <div className="loading-foot">
          {sight ? <p className="fact" key={n}><strong>{sight.name}</strong>{sight.fact}</p> : area && <p className="fact"><strong>{area.name}</strong></p>}
          <p className="stage"><span role="status">{TEXT[stage](world)}</span><output>{Math.round(done * 100)}%</output></p>
          <div className="bar" role="progressbar" aria-label="Loading" aria-valuenow={Math.round(done * 100)}><i style={{ transform: `scaleX(${done})` }} /></div>
        </div>
      )}
    </div>
  );
}
