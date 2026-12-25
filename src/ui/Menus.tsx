// Full-screen menus over the 3D scene.
import { useEffect, useRef, type ReactNode } from 'react';
import { useBike } from '../bike/BikeContext';
import type { Game, Snapshot } from '../game/Game';
import { JERSEYS, type Settings } from '../game/settings';
import { AREAS, startIn } from '../areas';
import { BikeCheck } from './BikeCheck';
import { clock } from './Hud';
import { useMenuNav } from './useMenuNav';
import { Wordmark } from './Wordmark';

export function Panel({ title, wide, full, onBack, children }: { title: string; wide?: boolean; full?: boolean; onBack: () => void; children: ReactNode }) {
  const nav = useMenuNav(onBack);
  return (
    <div className="overlay" ref={nav}>
      <section className={full ? 'panel full' : wide ? 'panel wide' : 'panel'} aria-label={title}>
        <header><h2>{title}</h2><button className="quiet" data-first onClick={onBack}>Back</button></header>
        {children}
      </section>
    </div>
  );
}

function BikeStatus() {
  const { trainer, controllers } = useBike();
  const c = controllers.find((q) => q.status === 'connected');
  return (
    <p className="dim">
      {trainer.status === 'connected' ? `${trainer.name} connected` : 'No trainer connected: ride with the keyboard'}
      {c ? ` · ${c.name}${c.battery != null ? ` ${c.battery}%` : ''}` : ''}
    </p>
  );
}

const MODES = [
  ['free', 'Free ride', 'Steer anywhere: streets, paths, parks and shores.'],
  ['road', 'Follow roads', 'The bike keeps to the road. You choose the turns.'],
] as const;
const TIMES: [Settings['daylight'], string][] = [['morning', 'Dawn'], ['day', 'Day'], ['evening', 'Sunset'], ['night', 'Night'], ['cycle', 'Day to night']];

type Sub = 'settings' | 'bike' | 'controls' | 'map';

/** `last` is the screen just come back from, whose button is chosen again. */
export function MainMenu({ game, last, settings: s, update, onRide, onOpen }: { game: Game; last: string | null; settings: Settings; update: (p: Partial<Settings>) => void; onRide: (start: string) => void; onOpen: (s: Sub) => void }) {
  const nav = useMenuNav(), here = game.area, chosen = startIn(here, s.start), mode = MODES.find(([id]) => id === s.mode)!, wait = useRef(0);
  // The view follows the place that is pointed at, once the pointer rests on it.
  useEffect(() => { game.preview(chosen.id); }, [game, chosen.id]);
  useEffect(() => () => clearTimeout(wait.current), []);
  const point = (id: string) => { clearTimeout(wait.current); wait.current = window.setTimeout(() => update({ start: id }), 220); };
  return (
    <div className="menu" ref={nav}>
      <div className="menu-top">
        <Wordmark />
        <nav className="menu-list" aria-label="Main menu">
          <button className="play" data-first={last ? undefined : true} onClick={() => onRide(chosen.id)}>Ride<small>from {chosen.name}</small></button>
          <button data-first={last === 'map' || undefined} onClick={() => onOpen('map')}>Map and sights</button>
          <button data-first={last === 'bike' || undefined} onClick={() => onOpen('bike')}>Bike</button>
          <button data-first={last === 'settings' || undefined} onClick={() => onOpen('settings')}>Settings</button>
          <button data-first={last === 'controls' || undefined} onClick={() => onOpen('controls')}>Controls</button>
        </nav>
        <BikeStatus />
      </div>
      <div className="menu-foot">
        <div className="menu-choices">
          <div className="pick" role="group" aria-label="How to ride">
            {MODES.map(([id, name]) => <button key={id} aria-pressed={id === s.mode} onClick={() => update({ mode: id })}>{name}</button>)}
            <p>{mode[2]}</p>
          </div>
          <div className="pick" role="group" aria-label="Time of day">
            {TIMES.map(([id, name]) => <button key={id} aria-pressed={id === s.daylight} onClick={() => update({ daylight: id })}>{name}</button>)}
          </div>
        </div>
        {/* A start in another area cannot be shown before its map is loaded: choosing it does that and rides from there. */}
        {AREAS.map((a) => (
          <div key={a.id} role="group" aria-label={`Start from ${a.name}`} onMouseLeave={() => clearTimeout(wait.current)}>
            <h2 className="area">{a.name}</h2>
            <div className="places">
              {a.starts.map((q) => <button key={q.id} aria-current={q.id === chosen.id} onMouseEnter={() => (a === here ? point(q.id) : clearTimeout(wait.current))} onFocus={() => (a === here ? point(q.id) : clearTimeout(wait.current))} onClick={() => onRide(q.id)}><strong>{q.name}</strong><small>{q.about}</small></button>)}
            </div>
          </div>
        ))}
        <p className="credit">
          Map data: City of Helsinki, HSY and Luke (CC BY 4.0) and © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap contributors</a> (ODbL)
        </p>
      </div>
    </div>
  );
}

export function PauseMenu({ game, last, onResume, onOpen, onEnd }: { game: Game; last: string | null; onResume: () => void; onOpen: (s: Sub) => void; onEnd: () => void }) {
  const nav = useMenuNav(onResume);
  return (
    <div className="menu paused" ref={nav}>
      <div className="menu-top">
        <h2>Paused</h2>
        <nav className="menu-list" aria-label="Paused">
          <button className="play" data-first={last ? undefined : true} onClick={onResume}>Resume</button>
          <button data-first={last === 'map' || undefined} onClick={() => onOpen('map')}>Map and sights</button>
          <button onClick={() => { game.toRoad(); onResume(); }}>Back to the nearest road</button>
          <button data-first={last === 'bike' || undefined} onClick={() => onOpen('bike')}>Bike</button>
          <button data-first={last === 'settings' || undefined} onClick={() => onOpen('settings')}>Settings</button>
          <button data-first={last === 'controls' || undefined} onClick={() => onOpen('controls')}>Controls</button>
          <button onClick={onEnd}>End ride</button>
        </nav>
      </div>
    </div>
  );
}

export function Summary({ ride, onAgain, onMenu }: { ride: Snapshot; onAgain: () => void; onMenu: () => void }) {
  const nav = useMenuNav(onMenu);
  const h = ride.seconds / 3600;
  const rows: [string, string][] = [
    ['Distance', `${(ride.distance / 1000).toFixed(2)} km`], ['Moving time', clock(ride.seconds)],
    ['Average speed', `${h ? (ride.distance / 1000 / h).toFixed(1) : '0.0'} km/h`], ['Average power', `${ride.seconds ? Math.round(ride.joules / ride.seconds) : 0} W`],
    ['Climbed', `${Math.round(ride.climb)} m`], ['Work', `${Math.round(ride.joules / 1000)} kJ`],
  ];
  return (
    <div className="overlay" ref={nav}>
      <section className="panel narrow" aria-label="Ride summary">
        <h2>Ride summary</h2>
        <dl>{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
        <div className="row"><button data-first onClick={onAgain}>Keep riding</button><button className="quiet" onClick={onMenu}>Main menu</button></div>
      </section>
    </div>
  );
}

function Choice<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <fieldset>
      <legend>{label}</legend>
      <div className="choice">{options.map(([v, text]) => <button key={v} className={v === value ? '' : 'quiet'} aria-pressed={v === value} onClick={() => onChange(v)}>{text}</button>)}</div>
    </fieldset>
  );
}

export function SettingsScreen({ settings: s, update, onBack }: { settings: Settings; update: (p: Partial<Settings>) => void; onBack: () => void }) {
  return (
    <Panel title="Settings" wide onBack={onBack}>
      <div className="two">
      <Choice label="How to ride" value={s.mode} onChange={(mode) => update({ mode })} options={[['free', 'Free ride'], ['road', 'Follow roads']]} />
      <Choice label="Camera" value={s.camera} onChange={(camera) => update({ camera })} options={[['behind', 'Behind'], ['far', 'Far'], ['saddle', 'Saddle'], ['side', 'Side']]} />
      <Choice label="Time of day" value={s.daylight} onChange={(daylight) => update({ daylight })} options={[['cycle', 'Day to night'], ['morning', 'Dawn'], ['day', 'Day'], ['evening', 'Sunset'], ['night', 'Night']]} />
      <Choice label="Graphics" value={s.quality} onChange={(quality) => update({ quality })} options={[['low', 'Low'], ['medium', 'Medium'], ['high', 'High'], ['ultra', 'Ultra']]} />
      <Choice label="Traffic, people and birds" value={s.life ? 'on' : 'off'} onChange={(v) => update({ life: v === 'on' })} options={[['on', 'On'], ['off', 'Off']]} />
      <label className="slider">Sound <output>{s.sound ? `${Math.round(s.sound * 100)}%` : 'Off'}</output>
        <input type="range" min={0} max={100} step={5} value={Math.round(s.sound * 100)} onChange={(e) => update({ sound: Number(e.target.value) / 100 })} />
      </label>
      <fieldset>
        <legend>Jersey</legend>
        <div className="choice">{JERSEYS.map((c, i) => <button key={c} className="swatch" style={{ background: c }} aria-label={`Jersey colour ${i + 1}`} aria-pressed={c === s.jersey} onClick={() => update({ jersey: c })} />)}</div>
      </fieldset>
      <label className="slider">Rider weight <output>{s.riderKg} kg</output>
        <input type="range" min={40} max={130} value={s.riderKg} onChange={(e) => update({ riderKg: Number(e.target.value) })} />
      </label>
      <label className="slider">Hill feel on the trainer <output>{Math.round(s.gradeFeel * 100)}%</output>
        <input type="range" min={0} max={100} step={10} value={Math.round(s.gradeFeel * 100)} onChange={(e) => update({ gradeFeel: Number(e.target.value) / 100 })} />
      </label>
      </div>
    </Panel>
  );
}

const CONTROLS: [string, string, string][] = [
  ['Pedal', 'W or ↑', 'Pedal'], ['Sprint', 'Shift', 'Pedal harder'], ['Keep pedalling', 'Q', ''], ['Brake, or back up from a standstill', 'S or ↓', 'Down'],
  ['Turn or steer', 'A D or ← →', 'Left, Right'], ['Turn back', 'X', 'B'], ['Free ride or follow roads', 'F', 'Y'], ['Back to the nearest road', 'R', ''], ['Change camera', 'C', 'Up'], ['Helmet lamp on or off', 'L', 'Z'], ['Look around', 'Drag with the mouse', ''],
  ['Get off and on the bike', 'E', 'Power-up button'], ['On foot: walk', 'W A S D', 'Up, Down'], ['On foot: look around', 'Mouse or arrows', 'Left, Right, Y, B'], ['On foot: run', 'Shift', ''],
  ['Map', 'M', ''], ['Pause', 'Esc', 'A'], ['Change gear', '', 'Shift levers'],
];
export function ControlsScreen({ onBack }: { onBack: () => void }) {
  return (
    <Panel title="Controls" wide onBack={onBack}>
      <p>In a free ride you steer yourself and can leave the road. When following roads, left or right takes the next turn that way, and the other one cancels it.</p>
      <table className="keys">
        <thead><tr><th>Action</th><th>Keyboard</th><th>Trainer and Zwift Ride</th></tr></thead>
        <tbody>{CONTROLS.map(([a, k, r]) => <tr key={a}><td>{a}</td><td>{k}</td><td>{r}</td></tr>)}</tbody>
      </table>
    </Panel>
  );
}

export function BikeScreen({ onBack }: { onBack: () => void }) {
  return <Panel title="Bike" wide onBack={onBack}><BikeCheck /></Panel>;
}
