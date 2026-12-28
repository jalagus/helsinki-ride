// Loads the map, then switches between the menus and the ride.
import { useCallback, useEffect, useRef, useState } from 'react';
import { useBike } from './bike/BikeContext';
import type { PadButton } from './ble/zwiftController';
import { areaBy, AREAS } from './areas';
import { type Carry, Game, type Snapshot } from './game/Game';
import type { Settings } from './game/settings';
import { Hud } from './ui/Hud';
import { MapScreen } from './ui/MapScreen';
import { BikeScreen, ControlsScreen, CreditsScreen, MainMenu, Panel, PauseMenu, SettingsScreen, Summary } from './ui/Menus';
import { explain, isDownload, Loading, type Stage } from './ui/Loading';
import { reportNow, Reports, type Said } from './ui/Reports';
import { type AreaId, carried } from './world/crossings';
import { loadMap, type World } from './world/data';

const FETCH = 0.2; // share of the loading bar for the download
/** What to do once an area is loaded: ride from a start, or go on with a ride from the other side of a bridge. Without either there is the menu. */
type Then = { start: string; hour: number } | { carry: Carry };
type Screen = 'main' | 'ride' | 'pause' | 'settings' | 'bike' | 'controls' | 'map' | 'credits' | 'summary' | 'reports';

export function App({ settings, update }: { settings: Settings; update: (p: Partial<Settings>) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  // The map that is loaded or on its way. Each load has a canvas and a game of its own.
  const [place, setPlace] = useState<{ n: number; area: AreaId; then?: Then }>(() => ({ n: 0, area: settings.area }));
  const [game, setGame] = useState<Game | null>(null);
  const [load, setLoad] = useState<{ stage: Stage; done: number }>({ stage: 'fetch', done: 0 }), [world, setWorld] = useState<World | null>(null), [covered, setCovered] = useState(true);
  const [error, setError] = useState<{ text: string; download?: boolean } | null>(null);
  const [shown, setShown] = useState<AreaId | null>(null); // the area whose starts the menu lists, if not the loaded one
  const [screen, setScreen] = useState<Screen>('main');
  const [parent, setParent] = useState<'main' | 'pause' | 'ride'>('main');
  const [ended, setEnded] = useState<Snapshot | null>(null);
  const [walking, setWalking] = useState(false);
  const [last, setLast] = useState<Screen | null>(null); // the screen opened from a menu, to come back to its button
  const at = error ? null : screen; // while there is an error to read, nothing beneath it is shown or takes keys
  const bike = useBike();
  const latest = useRef(settings);
  useEffect(() => { latest.current = settings; }, [settings]);
  const go = useCallback((area: AreaId, then?: Then) => { setError(null); setShown(null); setGame(null); setWorld(null); setCovered(true); setLoad({ stage: 'fetch', done: 0 }); setPlace((p) => ({ n: p.n + 1, area, then })); }, []);

  useEffect(() => {
    let live = true, made: Game | null = null; const { area, then } = place;
    loadMap(areaBy(area), (p) => { if (live) setLoad({ stage: 'fetch', done: p * FETCH }); }, (w) => { if (live) setWorld(w); }).then(async (data) => {
      if (!live || !canvas.current) return;
      made = await Game.create(canvas.current, data, { ...latest.current, ...(then && 'start' in then && { start: then.start }) }, (stage, done) => { if (live) setLoad({ stage, done: FETCH + done * (1 - FETCH) }); }, () => live);
      if (!made) return;
      if (then) {
        if ('carry' in then) { const c = then.carry, at = (x: number, z: number) => { const [u, v] = carried(c.from, c.to, x, z); return { x: u, z: v }; }; made.arrive({ ...c, ...at(c.x, c.z), bike: { ...c.bike, ...at(c.bike.x, c.bike.z) } }); setWalking(c.walking); }
        else { made.start(then.start); made.setHour(then.hour); setWalking(false); }
        made.wake(); setLast(null); setParent('pause'); setScreen(document.hidden ? 'pause' : 'ride');
      }
      update({ area }); made.onCross = (c) => go(c.to, { carry: c }); made.onArea = (id) => update({ area: id });
      setGame(made); made.onLost = () => { if (live) setError({ text: 'The graphics card stopped answering. Load the game again to go on.' }); };
      if (import.meta.env.DEV) Object.assign(window, { game: made }); // for poking at from the console
    }).catch((e) => { console.error(e); if (live) setError({ text: explain(e), download: isDownload(e) }); });
    return () => { live = false; made?.dispose(); };
  }, [place, go, update]);

  useEffect(() => { game?.apply(settings); }, [game, settings]);
  // The loading screen fades away over the first moments of the finished picture.
  useEffect(() => { if (!game) return; const id = setTimeout(() => setCovered(false), 1100); return () => clearTimeout(id); }, [game]);
  useEffect(() => { game?.setMode(at === 'ride' ? 'ride' : screen === 'main' || (parent === 'main' && screen !== 'pause' && screen !== 'summary') ? 'menu' : 'paused'); }, [game, at, screen, parent]);

  // Browsers let a page make sound only once someone has pressed something.
  useEffect(() => {
    const wake = () => game?.wake(), on = ['pointerdown', 'keydown'] as const;
    on.forEach((e) => window.addEventListener(e, wake)); return () => on.forEach((e) => window.removeEventListener(e, wake));
  }, [game]);

  // The game reads the bike through this link, without waiting for renders.
  const status = useRef(bike.trainer.status);
  useEffect(() => { status.current = bike.trainer.status; }, [bike.trainer.status]);
  const { liveRef, setGrade, onPad } = bike;
  useEffect(() => {
    if (!game) return;
    game.setLink({ connected: () => status.current === 'connected', power: () => liveRef.current.powerW, cadence: () => liveRef.current.cadenceRpm, setGrade });
  }, [game, liveRef, setGrade]);

  const open = useCallback((from: 'main' | 'pause', s: Screen) => { setParent(from); setLast(s); setScreen(s); }, []);
  const back = useCallback(() => setScreen(parent), [parent]);
  const resume = useCallback(() => { setLast(null); setScreen('ride'); }, []);

  // A spot that looks wrong: kept at once, while the ride goes on.
  const [said, setSaid] = useState<(Said & { n: number }) | null>(null), [fresh, setFresh] = useState(false), busy = useRef<Promise<void> | null>(null);
  const report = useCallback(() => {
    if (!game) return Promise.resolve();
    return (busy.current ??= reportNow(game).then((s) => { setSaid((was) => ({ n: (was?.n ?? 0) + 1, ...s })); setFresh(s.ok); }).finally(() => { busy.current = null; }));
  }, [game]);
  useEffect(() => { if (!said) return; const id = setTimeout(() => { setSaid(null); }, 6000); return () => clearTimeout(id); }, [said]);
  // One that is still being kept belongs on the list too.
  const reports = useCallback(() => void Promise.resolve(busy.current).then(() => { setParent('ride'); setScreen('reports'); }), []);

  // M closes the map it opened, and opens it from the pause menu.
  useEffect(() => {
    if (at !== 'map' && at !== 'pause') return;
    const key = (e: KeyboardEvent) => { if (e.code !== 'KeyM' || e.repeat || e.metaKey || e.ctrlKey || e.target instanceof HTMLInputElement) return; e.preventDefault(); if (at === 'map') back(); else open('pause', 'map'); };
    window.addEventListener('keydown', key); return () => window.removeEventListener('keydown', key);
  }, [at, back, open]);

  // Controls while riding.
  const mode = settings.mode;
  useEffect(() => {
    if (!game || at !== 'ride' || walking) return;
    const k = game.keys;
    const actions = {
      pause: () => { setParent('pause'); setScreen('pause'); },
      map: () => { setParent('ride'); setScreen('map'); },
      camera: () => update({ camera: game.nextCamera() }),
      mode: () => update({ mode: mode === 'road' ? 'free' : 'road' }),
      toRoad: () => game.toRoad(),
      turnBack: () => game.turnBack(),
      getOff: () => setWalking(game.hop()),
      lamp: () => game.toggleLamp(), report: () => void report(), reports,
    };
    const held = (code: string, down: boolean, repeat: boolean) => {
      switch (code) {
        case 'KeyW': case 'ArrowUp': k.pedal = down; break;
        case 'ShiftLeft': case 'ShiftRight': k.sprint = down; break;
        case 'KeyS': case 'ArrowDown': k.brake = down; if (down) k.cruise = false; break;
        case 'KeyA': case 'ArrowLeft': k.left = down; if (down && !repeat) game.steer('left'); break;
        case 'KeyD': case 'ArrowRight': k.right = down; if (down && !repeat) game.steer('right'); break;
        case 'KeyQ': if (down && !repeat) k.cruise = !k.cruise; break;
        case 'KeyC': if (down && !repeat) actions.camera(); break;
        case 'KeyF': if (down && !repeat) actions.mode(); break;
        case 'KeyR': if (down && !repeat) actions.toRoad(); break;
        case 'KeyX': if (down && !repeat) actions.turnBack(); break;
        case 'KeyE': if (down && !repeat) actions.getOff(); break;
        case 'KeyL': if (down && !repeat) actions.lamp(); break;
        case 'KeyM': if (down && !repeat) actions.map(); break;
        case 'KeyB': if (down && !repeat) actions.report(); break;
        case 'KeyN': if (down && !repeat) actions.reports(); break;
        case 'Escape': case 'KeyP': if (down && !repeat) actions.pause(); break;
        default: return false;
      }
      return true;
    };
    const onKey = (e: KeyboardEvent) => { if (!e.metaKey && !e.ctrlKey && held(e.code, e.type === 'keydown', e.repeat)) e.preventDefault(); };
    const release = () => { k.pedal = k.sprint = k.left = k.right = k.brake = false; };
    const hidden = () => { if (document.hidden) actions.pause(); };
    const pad = onPad((b: PadButton, down: boolean) => {
      if (b === 'left') { k.left = down; if (down) game.steer('left'); }
      else if (b === 'right') { k.right = down; if (down) game.steer('right'); }
      else if (b === 'down') k.brake = down;
      else if (!down) return;
      else if (b === 'a') actions.pause();
      else if (b === 'b') actions.turnBack();
      else if (b === 'y') actions.mode();
      else if (b === 'powerUpL' || b === 'powerUpR') actions.getOff();
      else if (b === 'z') actions.lamp();
      else if (b === 'up') actions.camera();
    });
    const look = (e: MouseEvent) => { if (e.buttons & 1 && e.target === canvas.current) game.peek(e.movementX * 0.004, e.movementY * 0.003); };
    window.addEventListener('mousemove', look);
    window.addEventListener('keydown', onKey); window.addEventListener('keyup', onKey);
    window.addEventListener('blur', release); document.addEventListener('visibilitychange', hidden);
    return () => {
      release(); pad(); window.removeEventListener('mousemove', look);
      window.removeEventListener('keydown', onKey); window.removeEventListener('keyup', onKey);
      window.removeEventListener('blur', release); document.removeEventListener('visibilitychange', hidden);
    };
  }, [game, at, onPad, update, mode, walking, report, reports]);

  // Controls on foot.
  useEffect(() => {
    const view = canvas.current;
    if (!game || !view || at !== 'ride' || !walking) return;
    const p = game.pace, down = new Set<string>();
    const pause = () => { setParent('pause'); setScreen('pause'); };
    const getOn = () => setWalking(game.hop());
    const on = (...codes: string[]) => (codes.some((c) => down.has(c)) ? 1 : 0);
    const set = () => {
      p.ahead = on('KeyW', 'pad-up') - on('KeyS', 'pad-down'); p.side = on('KeyD') - on('KeyA'); p.run = !!on('ShiftLeft', 'ShiftRight');
      p.turn = on('ArrowRight', 'pad-right') - on('ArrowLeft', 'pad-left'); p.tilt = on('ArrowUp', 'pad-y') - on('ArrowDown', 'pad-b');
    };
    const once: Record<string, () => void> = { KeyE: getOn, KeyL: () => game.toggleLamp(), KeyB: () => void report(), KeyN: reports, KeyM: () => { setParent('ride'); setScreen('map'); }, Escape: () => pause(), KeyP: () => pause() };
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey) return;
      if (e.type === 'keyup') { down.delete(e.code); set(); return; }
      if (once[e.code]) { if (!e.repeat) once[e.code](); } else if (/^(Key[WASD]|Arrow\w+|Shift\w+)$/.test(e.code)) { down.add(e.code); set(); } else return;
      e.preventDefault();
    };
    const pad = onPad((b: PadButton, pressed: boolean) => {
      if (['up', 'down', 'left', 'right', 'y', 'b'].includes(b)) { if (pressed) down.add(`pad-${b}`); else down.delete(`pad-${b}`); set(); }
      else if (!pressed) return;
      else if (b === 'a') pause();
      else if (b === 'z') game.toggleLamp();
      else if (b === 'powerUpL' || b === 'powerUpR') getOn();
    });
    // The mouse looks around freely once the browser hands it over; until then, by dragging.
    let held = false;
    const hold = () => { try { void Promise.resolve(view.requestPointerLock()).catch(() => {}); } catch { /* dragging still works */ } };
    const onLock = () => { if (document.pointerLockElement === view) held = true; else if (held) pause(); }; // Esc lets go of the mouse without a key press
    const onMove = (e: MouseEvent) => { if (document.pointerLockElement === view || (e.buttons & 1 && e.target === view)) game.walker.look(e.movementX * 0.0022, -e.movementY * 0.0022); };
    const release = () => { down.clear(); set(); };
    const hidden = () => { if (document.hidden) pause(); };
    hold();
    window.addEventListener('keydown', onKey); window.addEventListener('keyup', onKey); window.addEventListener('blur', release); window.addEventListener('mousemove', onMove);
    view.addEventListener('click', hold); document.addEventListener('pointerlockchange', onLock); document.addEventListener('visibilitychange', hidden);
    return () => {
      release(); pad();
      window.removeEventListener('keydown', onKey); window.removeEventListener('keyup', onKey); window.removeEventListener('blur', release); window.removeEventListener('mousemove', onMove);
      view.removeEventListener('click', hold); document.removeEventListener('pointerlockchange', onLock); document.removeEventListener('visibilitychange', hidden);
      if (document.pointerLockElement === view) document.exitPointerLock();
    };
  }, [game, at, onPad, walking, report, reports]);

  return (
    <>
      <canvas key={`scene ${place.n}`} ref={canvas} className="scene" />
      {(covered || !game || error) && <Loading key={`loading ${place.n}`} area={areaBy(place.area)} world={world} stage={load.stage} done={load.done} error={error?.text ?? null} leaving={!!game && !error} onRetry={error?.download ? () => go(place.area, place.then) : undefined} />}
      {game && at === 'main' && <MainMenu game={game} last={last} shown={shown ?? game.area.id} onShow={setShown} settings={settings} update={update} onRide={(id) => { update({ start: id }); const area = AREAS.find((a) => a.starts.some((q) => q.id === id))!; if (area !== game.area) { go(area.id, { start: id, hour: game.hour }); return; } game.start(id); setWalking(false); resume(); }} onOpen={(s) => open('main', s)} />}
      {game && at === 'ride' && <Hud game={game} said={said} />}
      {game && at === 'pause' && (
        <PauseMenu game={game} last={last} onResume={resume} onOpen={(s) => open('pause', s)} onReport={() => void report().then(() => open('pause', 'reports'))} onEnd={() => { setEnded(game.snapshot()); setScreen('summary'); }} />
      )}
      {game && at === 'summary' && ended && <Summary ride={ended} onAgain={resume} onMenu={() => { setLast(null); setWalking(false); setParent('main'); setScreen('main'); }} />}
      {game && at === 'map' && <Panel title={`Map of ${game.area.name}`} full onBack={back}><MapScreen game={game} onPick={(x, z) => { if (parent === 'main') { game.start(game.area.starts[0].id); setWalking(false); } game.moveTo(x, z); resume(); }} onSight={(id) => { game.visit(id); setWalking(false); resume(); }} /></Panel>}
      {at === 'settings' && <SettingsScreen settings={settings} update={update} onBack={back} />}
      {at === 'bike' && <BikeScreen onBack={back} />}
      {at === 'reports' && <Reports fresh={fresh} failed={said && !said.ok ? said.text : ''} onBack={() => { setFresh(false); back(); }} />}
      {at === 'credits' && <CreditsScreen onBack={back} />}
      {at === 'controls' && <ControlsScreen onBack={back} />}
    </>
  );
}
