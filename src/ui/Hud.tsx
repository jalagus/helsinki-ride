// What is on screen while riding: numbers, street, turn sign and a small map.
import { useEffect, useRef, useState } from 'react';
import { useBike } from '../bike/BikeContext';
import { lostText } from '../bike/problems';
import type { Game, Snapshot } from '../game/Game';
import { drawMap, mapImage, SEA } from '../game/mapImage';
import type { Offer } from '../game/roads';
import type { Sight } from '../areas';
import type { Said } from './Reports';
import type { Edge } from '../world/data';
import { nearWays } from '../world/nearWays';

/** Is someone here on a street or path of the map? For those without a name. */
export const onWay = (edges: Pick<Edge, 'p' | 'w'>[], x: number, z: number) => edges.some(({ p, w }) => p.some(([bx, bz], i) => {
  if (!i) return false;
  const [ax, az] = p[i - 1], dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(ax + dx * t - x, az + dz * t - z) < w / 2 + 1;
}));

export const clock = (s: number) => {
  const t = Math.floor(s), h = Math.floor(t / 3600), m = Math.floor(t / 60) % 60, p = (v: number) => String(v).padStart(2, '0');
  return h ? `${h}:${p(m)}:${p(t % 60)}` : `${m}:${p(t % 60)}`;
};

const waysAt = (edges: Edge[], x: number, z: number) => nearWays(edges).in(x, z, x, z).map((e) => edges[e]);

/** `said`: how reporting a spot went. */
export function Hud({ game, said }: { game: Game; said: (Said & { n: number }) | null }) {
  const [s, set] = useState<Snapshot>(() => game.snapshot());
  const bike = useBike();
  const mini = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const id = setInterval(() => {
      const n = game.snapshot();
      set(n);
      if (mini.current) drawMini(mini.current, game, n);
    }, 100);
    return () => clearInterval(id);
  }, [game]);
  const real = bike.trainer.status === 'connected', lost = lostText(bike.trainer, bike.controllers);
  const cx = Math.round(s.x / 3), cz = Math.round(s.z / 3), bare = !s.street && !s.walking && !s.follow;
  const path = bare && onWay(waysAt(game.world.edges, cx * 3, cz * 3), cx * 3, cz * 3);

  return (
    <div className="hud">
      {!s.walking && <div className="hud-top">
        <Cell value={s.speedKmh.toFixed(1)} unit="km/h" big />
        <Cell value={String(Math.round(s.powerW))} unit="W" />
        <Cell value={String(Math.round(s.cadence))} unit="rpm" />
        {real && <Cell value={String(bike.gear + 1)} unit="gear" />}
        <Cell value={`${s.grade < -0.05 ? '−' : ''}${Math.abs(s.grade).toFixed(1)}`} unit="%" />
        <Cell value={(s.distance / 1000).toFixed(2)} unit="km" />
        <Cell value={clock(s.seconds)} unit="time" />
      </div>}

      {s.walking || s.arriving ? null : s.turn ? (
        <div className="turn" role="status">
          <span className="turn-arrow">{ARROW[s.turn]}</span>
          <span>{s.turnTo && <strong>{s.turnTo.to}</strong>}
            {s.turnTo?.towards && <small>{s.turnTo.towards}</small>}
            <small>{s.turnIn == null ? `Next ${s.turn} turn` : s.turnIn < 5 ? `Turning ${s.turn}` : `Turning ${s.turn} in ${Math.round(s.turnIn / 5) * 5} m`}</small></span>
        </div>
      ) : (
        <div className="offers">
          <TurnOffer side="left" offer={s.left} />
          <TurnOffer side="right" offer={s.right} />
        </div>
      )}

      <div className="hud-map">
        <canvas ref={mini} width={400} height={400} aria-label="Map around you" />
        <div className="street">{s.street ?? (s.walking ? 'On foot' : s.follow || path ? 'Unnamed path' : 'Off the road')} <span className="clock">{s.hour}</span></div>
      </div>

      {s.stuck && <p className="lost" role="status">The map is slow to download. Check the connection.</p>}
      {lost && !s.stuck && <p className="lost" role="status">{lost}</p>}
      {said && <p className="said" key={said.n} role="status">{said.text}{said.ok && <> · <kbd>N</kbd> add a note</>}</p>}
      <SightCard sight={s.sight} all={game.sights} />
      {/* It says so once, not again after every jump. */}
      {!s.walking && <p className={s.arriving ? 'mode off' : 'mode'} key={String(s.follow)} role="status">{s.follow ? 'Following roads' : 'Free ride'}</p>}

      {s.walking && (
        <p className="hint">{s.speedKmh < 0.5 && <><kbd>W</kbd> <kbd>A</kbd> <kbd>S</kbd> <kbd>D</kbd> walk · mouse or arrows look · <kbd>Shift</kbd> run · </>}{s.dark && <><kbd>L</kbd> lamp · </>}<kbd>E</kbd> {s.bike.near ? 'get on the bike' : 'bring the bike here'}</p>
      )}
      {!s.walking && !s.arriving && !real && s.speedKmh < 0.5 && s.powerW < 5 && (
        <p className="hint"><kbd>W</kbd> pedal · <kbd>A</kbd> <kbd>D</kbd> {s.follow ? 'choose the next turn' : 'steer'} · <kbd>Q</kbd> keep pedalling · {s.dark && <><kbd>L</kbd> lamp · </>}<kbd>E</kbd> get off · <kbd>Esc</kbd> menu</p>
      )}
    </div>
  );
}

const ARROW = { left: '←', right: '→' };
const SHOWN = 80; // metres before a turn that its sign appears

function TurnOffer({ side, offer }: { side: 'left' | 'right'; offer: Offer | null }) {
  // Nameless dead ends are not worth a sign, though a rider can still turn into them.
  if (!offer || offer.distance > SHOWN || offer.to.endsWith(', dead end')) return null;
  return (
    <div className={`offer ${side}`}>
      <span className="turn-arrow">{ARROW[side]}</span>
      <span><strong>{offer.to}</strong>{offer.towards && <small>{offer.towards}</small>}<small>{Math.max(5, Math.round(offer.distance / 5) * 5)} m</small></span>
    </div>
  );
}

const FOUND = 'sights.v1', SHOW_MS = 11_000;
export const foundSights = (): string[] => { try { const found: unknown = JSON.parse(localStorage.getItem(FOUND) ?? '[]'); return Array.isArray(found) ? found.filter((q) => typeof q === 'string') : []; } catch { return []; } };

/** What is here, for a while after arriving. */
function SightCard({ sight, all }: { sight: Sight | null; all: Sight[] }) {
  const [shown, show] = useState<{ sight: Sight; count: number } | null>(null), id = sight?.id;
  useEffect(() => {
    if (!id) return;
    const found = new Set([...foundSights(), id]);
    try { localStorage.setItem(FOUND, JSON.stringify([...found])); } catch { /* private mode */ }
    const on = setTimeout(() => show({ sight: all.find((q) => q.id === id)!, count: all.filter((q) => found.has(q.id)).length }), 0), off = setTimeout(() => show(null), SHOW_MS);
    return () => { clearTimeout(on); clearTimeout(off); show(null); };
  }, [id, all]);
  if (!shown) return null;
  return <div className="sight" role="status" key={shown.sight.id}><strong>{shown.sight.name}</strong><p>{shown.sight.fact}</p><small>{shown.count} of {all.length} sights seen</small></div>;
}

function Cell({ value, unit, big }: { value: string; unit: string; big?: boolean }) {
  return <div className={big ? 'cell big' : 'cell'}><strong>{value}</strong><span>{unit}</span></div>;
}

const AROUND = 260; // metres that the small map shows at most
/** Map turned so that the way ahead is up. */
function drawMini(c: HTMLCanvasElement, game: Game, s: Snapshot) {
  const g = c.getContext('2d')!, n = c.width, zoom = 1.25; // canvas pixels per metre
  g.save();
  g.fillStyle = SEA;
  g.fillRect(0, 0, n, n);
  g.translate(n / 2, n * 0.62);
  g.rotate(s.heading - Math.PI);
  g.scale(zoom, zoom);
  g.translate(-s.x, -s.z);
  drawMap(g, mapImage(game.sketch), [...game.sketch.near.values()].filter((t) => s.x > t.x - AROUND && s.z > t.z - AROUND && s.x < t.x + t.wide + AROUND && s.z < t.z + t.high + AROUND));
  if (s.walking) {
    // The parked bike.
    g.beginPath(); g.arc(s.bike.x, s.bike.z, 9 / zoom, 0, 7);
    g.fillStyle = '#1f6feb'; g.strokeStyle = '#fff'; g.lineWidth = 3 / zoom; g.fill(); g.stroke();
  }
  g.restore();
  marker(g, n / 2, n * 0.62, 0, 15);
}

export function marker(g: CanvasRenderingContext2D, x: number, y: number, turn: number, r: number) {
  g.save();
  g.translate(x, y); g.rotate(turn);
  g.beginPath(); g.moveTo(0, -r); g.lineTo(r * 0.72, r * 0.8); g.lineTo(0, r * 0.4); g.lineTo(-r * 0.72, r * 0.8); g.closePath();
  g.fillStyle = '#fff'; g.strokeStyle = '#12161c'; g.lineWidth = r * 0.22; g.lineJoin = 'round';
  g.stroke(); g.fill();
  g.restore();
}
