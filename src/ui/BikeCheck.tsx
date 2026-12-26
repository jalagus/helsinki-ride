// Bike screen: connect the trainer and controllers and check them. Shows the
// devices, live numbers, a gradient control (feel it in the legs) and every
// controller button as it is pressed (to confirm the button table on a device).
import { useEffect, useState } from 'react';
import { useBike } from '../bike/BikeContext';
import type { TrainerMode } from '../ble/connections';
import { RIDE_BUTTON_BITS, type PadButton } from '../ble/zwiftController';
import { GEAR_RATIOS } from '../sim/physics';

const ALL_BUTTONS = [...Object.keys(RIDE_BUTTON_BITS), 'paddleL', 'paddleR'] as PadButton[];
const NAMES: Partial<Record<PadButton, string>> = {
  left: 'Left', up: 'Up', right: 'Right', down: 'Down', shiftUpL: 'Shift up, left', shiftDownL: 'Shift down, left', shiftUpR: 'Shift up, right', shiftDownR: 'Shift down, right',
  powerUpL: 'Power-up, left', powerUpR: 'Power-up, right', onOffL: 'On/off, left', onOffR: 'On/off, right', paddleL: 'Paddle, left', paddleR: 'Paddle, right',
};

/** How the trainer is steered, best first (`TrainerMode`). */
const MODE: Record<TrainerMode, string> = { zwift: 'gears and hills in the trainer', ftms: 'gears and hills from the game', wahoo: 'resistance only', readonly: 'power only, no resistance' };

export function BikeCheck() {
  const bike = useBike();
  const { onPad } = bike;
  const [held, setHeld] = useState<PadButton[]>([]);
  const [seen, setSeen] = useState<PadButton[]>([]);
  useEffect(() => onPad((b, down) => {
    setHeld((h) => (down ? [...h.filter((x) => x !== b), b] : h.filter((x) => x !== b)));
    if (down) setSeen((s) => (s.includes(b) ? s : [...s, b]));
  }), [onPad]);

  return (
    <div className="bike-check">
      {!bike.supported && (
        <p className="notice">
          Bluetooth is not available here. Open this page in Chrome or Edge, at localhost or over HTTPS.
        </p>
      )}

      <section className="stats" aria-label="Live numbers">
        <Stat label="km/h" value={(bike.live.speedMs * 3.6).toFixed(1)} />
        <Stat label="W" value={String(Math.round(bike.live.powerW))} />
        <Stat label="rpm" value={String(Math.round(bike.live.cadenceRpm))} />
        <Stat label={`gear · ${GEAR_RATIOS[bike.gear].toFixed(2)}`} value={String(bike.gear + 1)} />
      </section>

      <h3>Devices</h3>
      <ul className="devices">
        {bike.trainer.id
          ? (
            <DeviceRow
              name={bike.trainer.name ?? 'Trainer'} status={bike.trainer.status} detail={bike.trainer.mode && MODE[bike.trainer.mode]} lost={bike.trainer.lost} problem={bike.trainer.problem}
              onReconnect={() => bike.reconnect(bike.trainer.id!)} onRemove={() => bike.remove(bike.trainer.id!)}
            />
          )
          : <li><button disabled={!bike.supported} onClick={() => bike.add('trainer')}>Connect trainer</button>{bike.problem?.role === 'trainer' && <span className="problem" role="alert">{bike.problem.text}</span>}</li>}
        {bike.controllers.map((c) => (
          <DeviceRow
            key={c.id} name={c.name} status={c.status} detail={c.battery != null ? `battery ${c.battery}%` : undefined} lost={c.lost} problem={c.problem}
            onReconnect={() => bike.reconnect(c.id)} onRemove={() => bike.remove(c.id)}
          />
        ))}
        {bike.controllers.length === 0 && (
          <li><button disabled={!bike.supported} onClick={() => bike.add('controller')}>Connect controllers</button>{bike.problem?.role === 'controller' && <span className="problem" role="alert">{bike.problem.text}</span>}</li>
        )}
      </ul>

      <details>
      <summary>Test the bike</summary>
      <h3>Gradient {bike.gradePct}%</h3>
      <div className="row">
        {[-5, -1, 1, 5].map((d) => (
          <button key={d} onClick={() => bike.setGrade(bike.gradePct + d)}>{d > 0 ? `+${d}` : d}</button>
        ))}
      </div>

      <h3>Buttons</h3>
      <p className="dim">A button lights up while you hold it and keeps an outline once it has worked.</p>
      <div className="pad">
        {ALL_BUTTONS.map((b) => (
          <span key={b} className={held.includes(b) ? 'held' : seen.includes(b) ? 'seen' : ''}>{NAMES[b] ?? b.toUpperCase()}</span>
        ))}
      </div>

      <h3>Log</h3>
      <ol className="log">
        {bike.log.slice(0, 30).map((l, i) => <li key={bike.log.length - i}>{l}</li>)}
      </ol>
      </details>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return <div className="stat"><strong>{value}</strong><span>{label}</span></div>;
}

function DeviceRow({ name, status, detail, lost, problem, onReconnect, onRemove }: {
  name: string; status: string; detail?: string; lost?: string; problem?: string; onReconnect: () => void; onRemove: () => void;
}) {
  return (
    <li>
      <span>{name} · {status === 'disconnected' ? (lost === 'retrying' ? 'lost, connecting again' : 'not connected') : status}{status === 'connected' && detail ? ` · ${detail}` : ''}{problem && status !== 'connected' && <span className="problem" role="alert">{problem}</span>}</span>
      {status === 'disconnected' && <button onClick={onReconnect}>Reconnect</button>}
      <button className="quiet" onClick={onRemove}>Remove</button>
    </li>
  );
}
