// Starts the world, then switches between the menus and the ride.
import { useCallback, useEffect, useRef, useState } from 'react';
import { useBike } from './bike/BikeContext';
import type { PadButton } from './ble/zwiftController';
import { startBy } from './areas';
import { lose, wrong } from './draw/which';
import { Again, type Files, Game, type Left, type Snapshot } from './game/Game';
import type { Settings } from './game/settings';
import { Hud } from './ui/Hud';
import { MapScreen } from './ui/MapScreen';
import { BikeScreen, ControlsScreen, CreditsScreen, MainMenu, Panel, PauseMenu, SettingsScreen, Summary } from './ui/Menus';
import { explain, isDownload, Loading } from './ui/Loading';
import { reportNow, Reports, type Said } from './ui/Reports';
import { loadFacts } from './world/facts';
import { loadSketch, loadTile, tilesRound } from './world/sketch';
import { loadWorld } from './world/worldFiles';

/** What belongs to all of the world. The blocks come later, one by one. */
const CLOSE = 1300; // metres round a start within which the first picture has it all
const loadFiles = async ({ x, z }: { x: number; z: number }): Promise<Files> => {
  const around = loadSketch().then(async (s) => { await Promise.all(tilesRound(s, x, z, CLOSE).map(({ i, j }) => loadTile(s, i, j).catch(() => {}))); return s; });
  const facts = loadWorld().then(async (head) => ({ head, facts: await loadFacts(head.stamp) })), [w, sketch] = await Promise.all([facts, around]); return { ...w, sketch };
};
/** Milliseconds within which a second loss of the graphics card means that trying again does not help. */
const SOON = 120_000;
/** After two losses Chrome gives a page no graphics at all, neither new nor old, not even when it loads itself again, until two minutes have passed since the first of them (`kBlockedDomainExpirationPeriod` in Chromium). So the game waits and asks now and then, milliseconds apart, for so long at most; the ride and the trainer stay. */
const ASK = 5000, PATIENCE = 240_000;
/** Said while the game starts again after a loss, and while it has to wait for that. */
const ANEW = 'The picture broke off. Starting it again', OLDER = 'The picture broke off again. The game goes on with simpler graphics', RESTS = 'The graphics card gave up twice. The game goes on by itself in about two minutes';
const given = () => !!document.createElement('canvas').getContext('webgl2');
/** When waiting has not helped. Only the browser's own button may lift the ban at once, so no button of ours stands beside this. */
const BREAKS = { text: 'The picture keeps breaking off. Close other games, films and tabs, then load the page again with the reload button of the browser.', stuck: true };
type Screen = 'main' | 'ride' | 'pause' | 'settings' | 'bike' | 'controls' | 'map' | 'credits' | 'summary' | 'reports';

export function App({ settings, update }: { settings: Settings; update: (p: Partial<Settings>) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  // Each try has a canvas and a game of its own.
  const [round, setTry] = useState(0);
  const [game, setGame] = useState<Game | null>(null), [covered, setCovered] = useState(true);
  // A lost graphics card is tried again once without asking, in the same page: loading that again would cut off the trainer, which only a click can bring back.
  const lostAt = useRef(-Infinity), left = useRef<Left | null>(null), [note, setNote] = useState<string>(), resting = useRef<ReturnType<typeof setInterval>>(undefined);
  const [error, setError] = useState<{ text: string; download?: boolean; stuck?: boolean } | null>(null);
  const [screen, setScreen] = useState<Screen>('main');
  const [parent, setParent] = useState<'main' | 'pause' | 'ride'>('main');
  const [ended, setEnded] = useState<Snapshot | null>(null);
  const [walking, setWalking] = useState(false);
  const [last, setLast] = useState<Screen | null>(null); // the screen opened from a menu, to come back to its button
  const at = error ? null : screen; // while there is an error to read, nothing beneath it is shown or takes keys
  const bike = useBike();
  const latest = useRef(settings);
  useEffect(() => { latest.current = settings; }, [settings]);
  const again = useCallback((why?: string) => { clearInterval(resting.current); setNote(why); setError(null); setGame(null); setCovered(true); setTry((n) => n + 1); }, []);
  useEffect(() => () => clearInterval(resting.current), []);

  useEffect(() => {
    let live = true, made: Game | null = null;
    /** No graphics to be had for now. */
    const rest = () => {
      const from = performance.now(); setNote(RESTS); setGame(null); setCovered(true); clearInterval(resting.current);
      resting.current = setInterval(() => { if (given()) again(RESTS); else if (performance.now() - from > PATIENCE) { clearInterval(resting.current); setError(BREAKS); } }, ASK);
    };
    loadFiles(startBy(latest.current.start)).then(async (files) => {
      if (!live || !canvas.current) return;
      made = await Game.create(canvas.current, files, latest.current, () => live); if (!made) return;
      if (made.tries) update({ quality: made.tries }); made.onFit = (quality, fitted) => { if (live) update({ quality, fitted }); };
      if (left.current) { made.goOn(left.current); left.current = null; } const g = made;
      setGame(g); g.onLost = () => {
        if (!live) return; const now = performance.now(), soon = now - lostAt.current < SOON; lostAt.current = now;
        const twice = lose(), old = g.modern && twice; // from now on WebGL draws, which may well bear it
        if (g.mode !== 'menu' || g.owed) left.current = g.leave(); setWalking(false); if (soon && !old) rest(); else again(old ? OLDER : ANEW);
      };
      if (import.meta.env.DEV) Object.assign(window, { game: made }); // for poking at from the console
    }).catch((e) => { if (e instanceof Again) { if (live) again(); return; } console.error(e); if (live) { if (wrong.lost && /webgl/i.test(String(e))) { rest(); return; } setError({ text: explain(e), download: isDownload(e) }); } });
    // A tab that loads the page again keeps the old one's memory for a while: gigabytes, and the third or fourth time the browser ends it. So nothing is left to wait for. A page brought back from the browser's store starts afresh.
    const close = () => { live = false; made?.dispose(); made = null; if (import.meta.env.DEV) Object.assign(window, { game: undefined }); }, back = (e: PageTransitionEvent) => { if (e.persisted) location.reload(); };
    window.addEventListener('pagehide', close); window.addEventListener('pageshow', back);
    return () => { window.removeEventListener('pagehide', close); window.removeEventListener('pageshow', back); live = false; made?.dispose(); };
  }, [round, again, update]);

  useEffect(() => { game?.apply(settings); }, [game, settings]);
  // The loading screen fades away over the first moments of the finished picture.
  useEffect(() => { if (!game) return; const id = setTimeout(() => setCovered(false), 900); return () => clearTimeout(id); }, [game]);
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
      <canvas key={`scene ${round}`} ref={canvas} className="scene" />
      {(covered || !game || error) && <Loading key={`loading ${round}`} error={error?.text ?? null} stuck={error?.stuck} leaving={!!game && !error} note={note} onRetry={error?.download ? () => again() : undefined} />}
      {game && at === 'main' && <MainMenu game={game} last={last} settings={settings} update={update} onRide={(id) => { update({ start: id }); game.start(id); setWalking(false); resume(); }} onOpen={(s) => open('main', s)} />}
      {game && at === 'ride' && <Hud game={game} said={said} />}
      {game && at === 'pause' && (
        <PauseMenu game={game} last={last} onResume={resume} onOpen={(s) => open('pause', s)} onReport={() => void report().then(() => open('pause', 'reports'))} onEnd={() => { setEnded(game.snapshot()); setScreen('summary'); }} />
      )}
      {game && at === 'summary' && ended && <Summary ride={ended} onAgain={resume} onMenu={() => { setLast(null); setWalking(false); setParent('main'); setScreen('main'); }} />}
      {game && at === 'map' && <Panel title="Map" full first={false} onBack={back}><MapScreen game={game} onPick={(x, z) => { if (parent === 'main') { game.startAt(x, z); setWalking(false); } else game.moveTo(x, z); resume(); }} onSight={(id) => { game.visit(id); setWalking(false); resume(); }} /></Panel>}
      {at === 'settings' && <SettingsScreen settings={settings} update={update} onBack={back} />}
      {at === 'bike' && <BikeScreen onBack={back} />}
      {at === 'reports' && <Reports fresh={fresh} failed={said && !said.ok ? said.text : ''} onBack={() => { setFresh(false); back(); }} />}
      {at === 'credits' && <CreditsScreen onBack={back} />}
      {at === 'controls' && <ControlsScreen onBack={back} />}
    </>
  );
}
