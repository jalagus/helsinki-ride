// Full-screen menus over the 3D scene.
import type { ReactNode } from 'react';
import { useBike } from '../bike/BikeContext';
import type { Game, Snapshot } from '../game/Game';
import { JERSEYS, type Settings } from '../game/settings';
import { STARTS } from '../game/starts';
import { BikeCheck } from './BikeCheck';
import { clock } from './Hud';
import { useMenuNav } from './useMenuNav';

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

export function MainMenu({ onRide, onOpen }: { onRide: (start: string) => void; onOpen: (s: 'settings' | 'bike' | 'controls' | 'map') => void }) {
  const nav = useMenuNav();
  return (
    <div className="overlay left" ref={nav}>
      <section className="title">
        <h1><img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" /> Helsinki Ride</h1>
        <p>Lauttasaari</p>
        <h2 className="label">Start from</h2>
        <div className="starts">
          {STARTS.map((s, i) => <button key={s.id} className={i ? 'quiet' : ''} {...(i ? {} : { 'data-first': true })} onClick={() => onRide(s.id)}>{s.name}</button>)}
        </div>
        <button className="quiet" onClick={() => onOpen('map')}>Map and sights</button>
        <div className="row">
          <button className="quiet" onClick={() => onOpen('bike')}>Bike</button>
          <button className="quiet" onClick={() => onOpen('settings')}>Settings</button>
          <button className="quiet" onClick={() => onOpen('controls')}>Controls</button>
        </div>
        <BikeStatus />
      </section>
      <p className="credit">
        Map data: City of Helsinki (CC BY 4.0) and © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap contributors</a> (ODbL)
      </p>
    </div>
  );
}

export function PauseMenu({ game, onResume, onOpen, onEnd }: { game: Game; onResume: () => void; onOpen: (s: 'settings' | 'bike' | 'controls' | 'map') => void; onEnd: () => void }) {
  const nav = useMenuNav(onResume);
  return (
    <div className="overlay" ref={nav}>
      <section className="panel narrow" aria-label="Paused">
        <h2>Paused</h2>
        <div className="stack">
          <button data-first onClick={onResume}>Resume</button>
          <button className="quiet" onClick={() => onOpen('map')}>Map</button>
          <button className="quiet" onClick={() => { game.toRoad(); onResume(); }}>Back to the nearest road</button>
          <button className="quiet" onClick={() => onOpen('bike')}>Bike</button>
          <button className="quiet" onClick={() => onOpen('settings')}>Settings</button>
          <button className="quiet" onClick={() => onOpen('controls')}>Controls</button>
          <button className="quiet" onClick={onEnd}>End ride</button>
        </div>
      </section>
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
      <Choice label="Steering" value={s.steering} onChange={(steering) => update({ steering })} options={[['road', 'Follow roads'], ['free', 'Free']]} />
      <Choice label="Camera" value={s.camera} onChange={(camera) => update({ camera })} options={[['behind', 'Behind'], ['far', 'Far'], ['saddle', 'Saddle'], ['side', 'Side']]} />
      <Choice label="Time of day" value={s.daylight} onChange={(daylight) => update({ daylight })} options={[['cycle', 'Day and night'], ['morning', 'Morning'], ['day', 'Day'], ['evening', 'Evening'], ['night', 'Night']]} />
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
  ['Pedal', 'W or ↑', 'Pedal'], ['Sprint', 'Shift', 'Pedal harder'], ['Keep pedalling', 'Q', ''], ['Brake', 'S or ↓', 'Down'],
  ['Turn or steer', 'A D or ← →', 'Left, Right'], ['Turn back', 'X', 'B'], ['Follow roads or steer freely', 'F', 'Y'], ['Change camera', 'C', 'Up or Z'],
  ['Get off and on the bike', 'E', 'Power-up button'], ['On foot: walk', 'W A S D', 'Up, Down'], ['On foot: look around', 'Mouse or arrows', 'Left, Right, Y, B'], ['On foot: run', 'Shift', ''],
  ['Map', 'M', ''], ['Pause', 'Esc', 'A'], ['Change gear', '', 'Shift levers'],
];
export function ControlsScreen({ onBack }: { onBack: () => void }) {
  return (
    <Panel title="Controls" onBack={onBack}>
      <p>By default you follow the road. Press left or right to take the next turn that way; press the other way to cancel.</p>
      <table>
        <thead><tr><th>Action</th><th>Keyboard</th><th>Trainer and Zwift Ride</th></tr></thead>
        <tbody>{CONTROLS.map(([a, k, r]) => <tr key={a}><td>{a}</td><td>{k}</td><td>{r}</td></tr>)}</tbody>
      </table>
    </Panel>
  );
}

export function BikeScreen({ onBack }: { onBack: () => void }) {
  return <Panel title="Bike" wide onBack={onBack}><BikeCheck /></Panel>;
}
