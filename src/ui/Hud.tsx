// What is on screen while riding: numbers, street, turn sign and a small map.
import { useEffect, useRef, useState } from 'react';
import { useBike } from '../bike/BikeContext';
import type { Game, Snapshot } from '../game/Game';
import { MAP_SCALE } from '../game/mapImage';
import type { Offer } from '../game/roads';

export const clock = (s: number) => {
  const t = Math.floor(s), h = Math.floor(t / 3600), m = Math.floor(t / 60) % 60, p = (v: number) => String(v).padStart(2, '0');
  return h ? `${h}:${p(m)}:${p(t % 60)}` : `${m}:${p(t % 60)}`;
};

export function Hud({ game }: { game: Game }) {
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
  const real = bike.trainer.status === 'connected';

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

      {s.walking ? null : s.turn ? (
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
        <div className="street">{s.street ?? (s.walking ? 'On foot' : s.follow ? 'Unnamed path' : 'Free riding')} <span className="clock">{s.hour}</span></div>
      </div>

      {s.walking && (
        <p className="hint">{s.speedKmh < 0.5 && <><kbd>W</kbd> <kbd>A</kbd> <kbd>S</kbd> <kbd>D</kbd> walk · mouse or arrows look · <kbd>Shift</kbd> run · </>}<kbd>E</kbd> {s.bike.near ? 'get on the bike' : 'bring the bike here'}</p>
      )}
      {!s.walking && !real && s.speedKmh < 0.5 && s.powerW < 5 && (
        <p className="hint"><kbd>W</kbd> pedal · <kbd>A</kbd> <kbd>D</kbd> {s.follow ? 'choose the next turn' : 'steer'} · <kbd>Q</kbd> keep pedalling · <kbd>E</kbd> get off · <kbd>Esc</kbd> menu</p>
      )}
    </div>
  );
}

const ARROW = { left: '←', right: '→' };
const SHOWN = 100; // metres before a turn that its sign appears

function TurnOffer({ side, offer }: { side: 'left' | 'right'; offer: Offer | null }) {
  if (!offer || offer.distance > SHOWN) return null;
  return (
    <div className={`offer ${side}`}>
      <span className="turn-arrow">{ARROW[side]}</span>
      <span><strong>{offer.to}</strong>{offer.towards && <small>{offer.towards}</small>}<small>{Math.max(5, Math.round(offer.distance / 5) * 5)} m</small></span>
    </div>
  );
}

function Cell({ value, unit, big }: { value: string; unit: string; big?: boolean }) {
  return <div className={big ? 'cell big' : 'cell'}><strong>{value}</strong><span>{unit}</span></div>;
}

/** Map turned so that the way ahead is up. */
function drawMini(c: HTMLCanvasElement, game: Game, s: Snapshot) {
  const g = c.getContext('2d')!, n = c.width, zoom = 1.25 * MAP_SCALE; // canvas pixels per map pixel
  const half = game.data.world.half;
  g.save();
  g.fillStyle = '#4d7ea3';
  g.fillRect(0, 0, n, n);
  g.translate(n / 2, n * 0.62);
  g.rotate(s.heading - Math.PI);
  g.scale(zoom, zoom);
  g.translate(-(s.x + half) / MAP_SCALE, -(s.z + half) / MAP_SCALE);
  g.drawImage(game.map, 0, 0);
  if (s.walking) {
    // The parked bike.
    g.beginPath(); g.arc((s.bike.x + half) / MAP_SCALE, (s.bike.z + half) / MAP_SCALE, 9 / zoom, 0, 7);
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
