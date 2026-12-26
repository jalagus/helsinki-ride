// The bike as a game input device: finds and connects the trainer and the
// Zwift controllers, keeps them connected, and exposes speed, power, cadence,
// the virtual gear, the road gradient and every controller button.
//
// The game only needs: `useBike().live` (speed), `setGrade()` (make the hills
// felt in the legs) and `onPad()` (buttons). Everything else is plumbing.
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import {
  ControllerConnection, TrainerConnection, bluetoothSupported, pickDevice,
  type DeviceRole, type TrainerMode,
} from '../ble/connections';
import type { BikeData } from '../ble/ftms';
import { NoAnswerError } from '../ble/gatt';
import { explainBluetooth, type Lost } from './problems';
import type { PadButton, ShiftButton } from '../ble/zwiftController';
import { ZWIFT_CRR, ZWIFT_CWA } from '../ble/zwiftTrainer';
import {
  DEFAULT_GEAR, DEFAULT_RIDER, GEAR_RATIOS, RatioEstimator, clampGear, measuredRatio, simParams,
  speedFromCadence, targetPower, type RiderParams,
} from '../sim/physics';

export const GRADE_MIN = -10;
export const GRADE_MAX = 20;

type LinkStatus = 'disconnected' | 'connecting' | 'connected';
/** A device to keep connected, and how that is going. Removing it and adding it again makes a new one. */
interface Known {
  id: string; device: BluetoothDevice; role: DeviceRole; name: string;
  conn?: TrainerConnection | ControllerConnection;
  /** An attempt is under way; the next one waits on `timer` as number `tries` since the link dropped. */
  busy: boolean; timer?: ReturnType<typeof setTimeout>; tries: number;
  lost?: Lost;
  /** Left without an answer once already, and tried again for that. */
  mute: boolean;
}

export interface Live {
  /** Road speed in m/s, with the virtual gear applied. Drive the game from this. */
  speedMs: number;
  cadenceRpm: number;
  powerW: number;
}

export interface Bike {
  live: Live;
  /** Latest values without waiting for a render: read this from a game loop. */
  liveRef: RefObject<Live>;
  gear: number;
  gradePct: number;
  /** Road gradient in percent; the trainer changes resistance to match. */
  setGrade: (pct: number) => void;
  /** Subscribe to controller buttons. Returns an unsubscribe function. */
  onPad: (fn: (button: PadButton, down: boolean) => void) => () => void;
  /** `lost`: it was connected and dropped off. `problem`: why it could not be connected, in plain words. */
  trainer: { id?: string; name?: string; status: LinkStatus; mode?: TrainerMode; lost?: Lost; problem?: string };
  controllers: { id: string; name: string; status: LinkStatus; battery?: number; lost?: Lost; problem?: string }[];
  /** Why the browser's list of devices could not be opened. */
  problem: { role: DeviceRole; text: string } | null;
  /** False when this browser or page address cannot use Bluetooth. */
  supported: boolean;
  /** Open the browser's device chooser, then connect. Call from a click. */
  add: (role: DeviceRole) => void;
  /** Try a dropped device again without the chooser. */
  reconnect: (id: string) => void;
  /** Disconnect and stop reconnecting. */
  remove: (id: string) => void;
  log: string[];
}

const Ctx = createContext<Bike | null>(null);
export const useBike = () => {
  const v = useContext(Ctx);
  if (!v) throw new Error('useBike outside BikeProvider');
  return v;
};

const STALE_MS = 3000;
const RECONNECT_ATTEMPTS = 5;

export function BikeProvider({ children, rider = DEFAULT_RIDER }: { children: ReactNode; rider?: RiderParams }) {
  const [live, setLive] = useState<Live>({ speedMs: 0, cadenceRpm: 0, powerW: 0 });
  const liveRef = useRef(live);
  const [gear, setGear] = useState(DEFAULT_GEAR);
  const [gradePct, setGradePct] = useState(0);
  const [trainer, setTrainer] = useState<Bike['trainer']>({ status: 'disconnected' });
  const [controllers, setControllers] = useState<Bike['controllers']>([]);
  const [problem, setProblem] = useState<Bike['problem']>(null);
  const [log, setLog] = useState<string[]>([]);

  /** Devices to keep connected. They last until the page is reloaded. */
  const known = useRef(new Map<string, Known>());
  /** The latest attempt for each device. The browser has one link to a device, so attempts never overlap. */
  const runs = useRef(new Map<string, Promise<void>>());
  const trainerRef = useRef<TrainerConnection | null>(null);
  const raw = useRef({ cadence: 0, power: 0, speedKmh: 0, virtualKmh: 0, virtualAt: 0, at: 0 });
  const ratio = useRef(new RatioEstimator());
  const gearRef = useRef(gear);
  const gradeRef = useRef(0);
  const riderRef = useRef(rider);
  const simAt = useRef(0);
  const lastErg = useRef({ watts: -1, at: 0 });
  const padListeners = useRef(new Set<(b: PadButton, down: boolean) => void>());
  const connectRef = useRef<(k: Known) => void>(() => {});
  useEffect(() => { riderRef.current = rider; }, [rider]);

  const addLog = useCallback((msg: string) => {
    console.log(`APP ${msg}`);
    setLog((l) => [`${new Date().toLocaleTimeString()}  ${msg}`, ...l].slice(0, 100));
  }, []);

  // Keep the screen on. The browser drops the lock when the tab is hidden, so take it again.
  useEffect(() => {
    let lock: WakeLockSentinel | undefined;
    let gone = false;
    const take = async () => {
      if (document.visibilityState !== 'visible' || !('wakeLock' in navigator)) return;
      try {
        const l = await navigator.wakeLock.request('screen');
        if (gone) l.release().catch(() => {});
        else lock = l;
      } catch { /* refused, e.g. on low battery */ }
    };
    take();
    document.addEventListener('visibilitychange', take);
    return () => {
      gone = true;
      document.removeEventListener('visibilitychange', take);
      lock?.release().catch(() => {});
    };
  }, []);

  // ---- resistance: tell the trainer the gear and the gradient ---------------
  const pushControl = useCallback((force = false) => {
    const t = trainerRef.current;
    if (!t) return;
    const r = riderRef.current;
    const g = gradeRef.current;
    const now = Date.now();
    if (t.mode === 'zwift') {
      // The trainer does virtual shifting itself. setZwiftState only sends what changed.
      t.setZwiftState(
        { gradePct: g * r.gradeFeel, cwa: ZWIFT_CWA, crr: ZWIFT_CRR },
        { gearRatio: GEAR_RATIOS[clampGear(gearRef.current)], bikeKg: r.bikeKg, riderKg: r.riderKg },
      );
    } else if (t.supportsSimulation) {
      const p = simParams(gearRef.current, g, ratio.current.value, r);
      if (!force && now - simAt.current < 1000) return;
      if (t.setSimulation(p.gradePct, p.crr, p.cwKgM)) simAt.current = now; // it only sends what changed
    } else {
      const cadence = now - raw.current.at > STALE_MS ? 0 : raw.current.cadence;
      const watts = Math.round(targetPower(cadence, gearRef.current, g, r));
      if (force || Math.abs(watts - lastErg.current.watts) >= 2 || now - lastErg.current.at > 5000) {
        lastErg.current = { watts, at: now };
        t.setTargetPower(watts);
      }
    }
  }, []);

  const setGrade = useCallback((pct: number) => {
    const g = Math.max(GRADE_MIN, Math.min(GRADE_MAX, pct));
    if (g === gradeRef.current) return;
    gradeRef.current = g;
    setGradePct(g);
    pushControl(true);
  }, [pushControl]);

  const shift = useCallback((b: ShiftButton) => {
    if (b !== 'shiftUp' && b !== 'shiftDown') return; // the arrow pad belongs to the game
    gearRef.current = clampGear(gearRef.current + (b === 'shiftUp' ? 1 : -1));
    setGear(gearRef.current);
    pushControl(true);
  }, [pushControl]);

  // ---- data in -------------------------------------------------------------
  const onBikeData = useCallback((d: BikeData) => {
    const r = raw.current;
    if (d.cadenceRpm != null) r.cadence = r.at ? r.cadence * 0.4 + d.cadenceRpm * 0.6 : d.cadenceRpm;
    if (d.powerW != null) r.power = d.powerW;
    if (d.speedKmh != null) {
      r.speedKmh = d.speedKmh;
      if (d.cadenceRpm != null) ratio.current.update(measuredRatio(d.speedKmh, d.cadenceRpm, riderRef.current));
    }
    if (d.virtualSpeedKmh != null) { r.virtualKmh = d.virtualSpeedKmh; r.virtualAt = Date.now(); }
    r.at = Date.now();
  }, []);

  useEffect(() => {
    const id = setInterval(() => {
      const now = Date.now();
      const r = raw.current;
      const fresh = now - r.at <= STALE_MS;
      const cadence = fresh ? r.cadence : 0;
      const speedMs = now - r.virtualAt <= STALE_MS
        ? r.virtualKmh / 3.6 // the trainer's own road speed (Zwift protocol)
        : fresh && r.speedKmh > 0
          ? (r.speedKmh / 3.6) * (GEAR_RATIOS[clampGear(gearRef.current)] / ratio.current.value)
          : speedFromCadence(cadence, gearRef.current, riderRef.current);
      const next = { speedMs, cadenceRpm: cadence, powerW: fresh ? r.power : 0 };
      liveRef.current = next;
      setLive(next);
      pushControl();
    }, 250);
    return () => clearInterval(id);
  }, [pushControl]);

  // ---- devices --------------------------------------------------------------
  const patchController = useCallback((id: string, p: Partial<Bike['controllers'][number]>) => {
    setControllers((l) => l.map((c) => (c.id === id ? { ...c, ...p } : c)));
  }, []);
  const patch = useCallback((k: Known, p: { status: LinkStatus; lost?: Lost; problem?: string; mode?: TrainerMode }) => {
    if (k.role === 'trainer') setTrainer((t) => (t.id === k.id ? { ...t, ...p } : t));
    else patchController(k.id, p);
  }, [patchController]);

  const later = useCallback((k: Known) => {
    k.tries++;
    k.timer = setTimeout(() => connectRef.current(k), 1500 * k.tries);
  }, []);

  const attempt = useCallback(async (k: Known) => {
    const wanted = () => known.current.get(k.id) === k; // not removed meanwhile
    if (!wanted()) return;
    let up = false; // a drop while still connecting is handled by the catch below
    const dropped = () => {
      if (!up) return;
      if (k.role === 'trainer') trainerRef.current = null;
      Object.assign(k, { conn: undefined, tries: 0, lost: 'retrying' });
      patch(k, { status: 'disconnected', lost: 'retrying' });
      addLog(`${k.name} disconnected`);
      later(k);
    };
    let conn: TrainerConnection | ControllerConnection;
    if (k.role === 'trainer') conn = new TrainerConnection(onBikeData, dropped, addLog);
    else {
      conn = new ControllerConnection(shift, dropped, addLog, (battery) => patchController(k.id, { battery }));
      conn.onPad = (b, down) => padListeners.current.forEach((fn) => fn(b, down));
    }
    k.conn = conn;
    try {
      await conn.connect(k.device);
      if (!conn.connected) throw new Error('link lost');
      up = true;
      Object.assign(k, { tries: 0, lost: undefined, mute: false });
      if (conn instanceof TrainerConnection) {
        trainerRef.current = conn;
        patch(k, { status: 'connected', lost: undefined, mode: conn.mode });
        pushControl(true);
      } else patch(k, { status: 'connected', lost: undefined });
    } catch (e) {
      conn.disconnect();
      if (!wanted()) return;
      k.conn = undefined;
      addLog(`${k.name}: connect failed: ${e instanceof Error ? e.message : e}`);
      if (k.lost === 'retrying' && k.tries < RECONNECT_ATTEMPTS) {
        patch(k, { status: 'disconnected' });
        later(k);
      } else if (!k.lost && !k.mute && e instanceof NoAnswerError) {
        k.mute = true; // a new link often helps, so try once more before troubling anyone
        later(k);
      } else {
        if (k.lost) k.lost = 'gone';
        patch(k, { status: 'disconnected', lost: k.lost, problem: explainBluetooth(e, k.role) });
      }
    }
  }, [addLog, later, onBikeData, patch, patchController, pushControl, shift]);

  /** Connect a known device, and come back by itself if the link drops. */
  const connect = useCallback((k: Known) => {
    clearTimeout(k.timer);
    if (k.busy || k.conn?.connected || known.current.get(k.id) !== k) return;
    k.busy = true;
    patch(k, { status: 'connecting', problem: undefined });
    // A device that was just removed may still be letting go of its last attempt.
    const before = runs.current.get(k.id);
    runs.current.set(k.id, (async () => {
      await before;
      try { await attempt(k); } finally { k.busy = false; }
    })());
  }, [attempt, patch]);
  useEffect(() => { connectRef.current = connect; }, [connect]);

  const remove = useCallback((id: string) => {
    const k = known.current.get(id);
    if (!k) return;
    known.current.delete(id);
    clearTimeout(k.timer);
    k.conn?.disconnect();
    if (k.role === 'trainer') {
      trainerRef.current = null;
      setTrainer({ status: 'disconnected' });
    } else setControllers((l) => l.filter((c) => c.id !== id));
  }, []);

  /** Now instead of at the next turn. The automatic tries go on after it, counted from the start. */
  const reconnect = useCallback((id: string) => {
    const k = known.current.get(id);
    if (!k) return;
    Object.assign(k, { tries: 0, mute: false });
    connectRef.current(k);
  }, []);

  const add = useCallback(async (role: DeviceRole) => {
    setProblem(null);
    try {
      const device = await pickDevice(role);
      if (!device) return;
      const { id } = device;
      const name = device.name || (role === 'trainer' ? 'Trainer' : 'Zwift controller');
      if (!known.current.has(id)) {
        if (role === 'trainer') {
          for (const [other, k] of known.current) if (k.role === 'trainer') remove(other);
          setTrainer({ id, name, status: 'connecting' });
        } else {
          setControllers((l) => [...l, { id, name, status: 'connecting' }]);
        }
        known.current.set(id, { id, device, role, name, busy: false, tries: 0, mute: false });
      }
      reconnect(id);
    } catch (e) {
      addLog(`Could not open the device list: ${e instanceof Error ? e.message : e}`);
      setProblem({ role, text: explainBluetooth(e, role) });
    }
  }, [addLog, reconnect, remove]);

  const onPad = useCallback((fn: (b: PadButton, down: boolean) => void) => {
    padListeners.current.add(fn);
    return () => { padListeners.current.delete(fn); };
  }, []);

  return (
    <Ctx.Provider value={{
      live, liveRef, gear, gradePct, setGrade, onPad, trainer, controllers, problem,
      supported: bluetoothSupported(), add, reconnect, remove, log,
    }}>
      {children}
    </Ctx.Provider>
  );
}
