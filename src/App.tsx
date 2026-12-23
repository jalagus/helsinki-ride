// Loads the map, then switches between the menus and the ride.
import { useCallback, useEffect, useRef, useState } from 'react';
import { useBike } from './bike/BikeContext';
import type { PadButton } from './ble/zwiftController';
import { Game, type Snapshot } from './game/Game';
import type { Settings } from './game/settings';
import { Hud } from './ui/Hud';
import { MapScreen } from './ui/MapScreen';
import { BikeScreen, ControlsScreen, MainMenu, Panel, PauseMenu, SettingsScreen, Summary } from './ui/Menus';
import { loadMap } from './world/data';

type Screen = 'main' | 'ride' | 'pause' | 'settings' | 'bike' | 'controls' | 'map' | 'summary';

export function App({ settings, update }: { settings: Settings; update: (p: Partial<Settings>) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [game, setGame] = useState<Game | null>(null);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [screen, setScreen] = useState<Screen>('main');
  const [parent, setParent] = useState<'main' | 'pause'>('main');
  const [ended, setEnded] = useState<Snapshot | null>(null);
  const bike = useBike();
  const first = useRef(settings);

  useEffect(() => {
    let live = true, made: Game | null = null;
    loadMap((p) => { if (live) setProgress(p); }).then(async (data) => {
      // Let the full bar show before building the scene keeps the page busy for a moment.
      await new Promise((r) => setTimeout(r, 30));
      if (!live || !canvas.current) return;
      made = new Game(canvas.current, data, first.current);
      setGame(made);
      if (import.meta.env.DEV) Object.assign(window, { game: made }); // for poking at from the console
    }).catch((e) => { console.error(e); if (live) setError(e instanceof Error ? e.message : String(e)); });
    return () => { live = false; made?.dispose(); };
  }, []);

  useEffect(() => { game?.apply(settings); }, [game, settings]);
  useEffect(() => { game?.setMode(screen === 'ride' ? 'ride' : screen === 'main' || (parent === 'main' && screen !== 'pause' && screen !== 'summary') ? 'menu' : 'paused'); }, [game, screen, parent]);

  // The game reads the bike through this link, without waiting for renders.
  const status = useRef(bike.trainer.status);
  useEffect(() => { status.current = bike.trainer.status; }, [bike.trainer.status]);
  const { liveRef, setGrade, onPad } = bike;
  useEffect(() => {
    if (!game) return;
    game.setLink({ connected: () => status.current === 'connected', power: () => liveRef.current.powerW, cadence: () => liveRef.current.cadenceRpm, setGrade });
  }, [game, liveRef, setGrade]);

  const open = useCallback((from: 'main' | 'pause', s: Screen) => { setParent(from); setScreen(s); }, []);
  const back = useCallback(() => setScreen(parent), [parent]);
  const resume = useCallback(() => setScreen('ride'), []);

  // Controls while riding.
  const steering = settings.steering;
  useEffect(() => {
    if (!game || screen !== 'ride') return;
    const k = game.keys;
    const actions = {
      pause: () => { setParent('pause'); setScreen('pause'); },
      map: () => { setParent('pause'); setScreen('map'); },
      camera: () => update({ camera: game.nextCamera() }),
      steering: () => update({ steering: steering === 'road' ? 'free' : 'road' }),
      turnBack: () => game.turnBack(),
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
        case 'KeyF': if (down && !repeat) actions.steering(); break;
        case 'KeyX': if (down && !repeat) actions.turnBack(); break;
        case 'KeyM': if (down && !repeat) actions.map(); break;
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
      else if (b === 'y') actions.steering();
      else if (b === 'z' || b === 'up') actions.camera();
    });
    window.addEventListener('keydown', onKey); window.addEventListener('keyup', onKey);
    window.addEventListener('blur', release); document.addEventListener('visibilitychange', hidden);
    return () => {
      release(); pad();
      window.removeEventListener('keydown', onKey); window.removeEventListener('keyup', onKey);
      window.removeEventListener('blur', release); document.removeEventListener('visibilitychange', hidden);
    };
  }, [game, screen, onPad, update, steering]);

  return (
    <>
      <canvas ref={canvas} className="scene" />
      {!game && (
        <div className="overlay loading">
          <h1>Helsinki Ride</h1>
          {error
            ? <><p role="alert">Could not start: {error}</p><button onClick={() => location.reload()}>Try again</button></>
            : <><progress value={progress} aria-label="Loading" /><p className="dim">{progress < 1 ? 'Loading Lauttasaari' : 'Building the island'}</p></>}
        </div>
      )}
      {game && screen === 'main' && <MainMenu onRide={(id) => { game.start(id); setScreen('ride'); }} onOpen={(s) => open('main', s)} />}
      {game && screen === 'ride' && <Hud game={game} />}
      {game && screen === 'pause' && (
        <PauseMenu game={game} onResume={resume} onOpen={(s) => open('pause', s)} onEnd={() => { setEnded(game.snapshot()); setScreen('summary'); }} />
      )}
      {game && screen === 'summary' && ended && <Summary ride={ended} onAgain={resume} onMenu={() => { setParent('main'); setScreen('main'); }} />}
      {game && screen === 'map' && <Panel title="Map" wide onBack={back}><MapScreen game={game} onPick={(x, z) => { game.moveTo(x, z); resume(); }} /></Panel>}
      {screen === 'settings' && <SettingsScreen settings={settings} update={update} onBack={back} />}
      {screen === 'bike' && <BikeScreen onBack={back} />}
      {screen === 'controls' && <ControlsScreen onBack={back} />}
    </>
  );
}
