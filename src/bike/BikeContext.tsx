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
import type { PadButton, ShiftButton } from '../ble/zwiftController';
import { ZWIFT_CRR, ZWIFT_CWA } from '../ble/zwiftTrainer';
import {
  DEFAULT_GEAR, DEFAULT_RIDER, GEAR_RATIOS, RatioEstimator, clampGear, measuredRatio, simParams,
  speedFromCadence, targetPower, type RiderParams,
} from '../sim/physics';

export const GRADE_MIN = -10;
export const GRADE_MAX = 20;

type LinkStatus = 'disconnected' | 'connecting' | 'connected';
interface Known { device: BluetoothDevice; role: DeviceRole; name: string }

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
  trainer: { id?: string; name?: string; status: LinkStatus; mode?: TrainerMode };
  controllers: { id: string; name: string; status: LinkStatus; battery?: number }[];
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
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function BikeProvider({ children, rider = DEFAULT_RIDER }: { children: ReactNode; rider?: RiderParams }) {
  const [live, setLive] = useState<Live>({ speedMs: 0, cadenceRpm: 0, powerW: 0 });
  const liveRef = useRef(live);
  const [gear, setGear] = useState(DEFAULT_GEAR);
  const [gradePct, setGradePct] = useState(0);
  const [trainer, setTrainer] = useState<Bike['trainer']>({ status: 'disconnected' });
  const [controllers, setControllers] = useState<Bike['controllers']>([]);
  const [log, setLog] = useState<string[]>([]);

  /** Devices to keep connected. They last until the page is reloaded. */
  const known = useRef(new Map<string, Known>());
  const busy = useRef(new Set<string>());
  const trainerRef = useRef<TrainerConnection | null>(null);
  const controllerRefs = useRef(new Map<string, ControllerConnection>());
  const raw = useRef({ cadence: 0, power: 0, speedKmh: 0, virtualKmh: 0, virtualAt: 0, at: 0 });
  const ratio = useRef(new RatioEstimator());
  const gearRef = useRef(gear);
  const gradeRef = useRef(0);
  const riderRef = useRef(rider);
  const lastSim = useRef({ key: '', at: 0 });
  const lastErg = useRef({ watts: -1, at: 0 });
  const padListeners = useRef(new Set<(b: PadButton, down: boolean) => void>());
  const connectRef = useRef<(id: string, attempt?: number) => void>(() => {});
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
      const key = `${p.gradePct.toFixed(2)}|${p.crr.toFixed(4)}|${p.cwKgM.toFixed(2)}`;
      if (key === lastSim.current.key || (!force && now - lastSim.current.at < 1000)) return;
      lastSim.current = { key, at: now };
      t.setSimulation(p.gradePct, p.crr, p.cwKgM);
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

  /** Connect a known device, and come back by itself if the link drops. */
  const connect = useCallback(async (id: string, attempt = 0) => {
    if (attempt > 0) await sleep(Math.min(15000, 1500 * attempt));
    const k = known.current.get(id);
    if (!k || busy.current.has(id)) return;
    if (k.role === 'trainer' ? trainerRef.current?.connected : controllerRefs.current.get(id)?.connected) return;
    busy.current.add(id);

    // A drop while still connecting is handled by the catch below.
    let up = false;
    const dropped = () => {
      if (!up) return;
      if (k.role === 'trainer') {
        trainerRef.current = null;
        setTrainer((t) => ({ ...t, status: 'disconnected' }));
      } else {
        controllerRefs.current.delete(id);
        patchController(id, { status: 'disconnected' });
      }
      addLog(`${k.name} disconnected`);
      connectRef.current(id, 1);
    };

    let conn: TrainerConnection | ControllerConnection | undefined;
    try {
      if (k.role === 'trainer') {
        setTrainer({ id, name: k.name, status: 'connecting' });
        const t = new TrainerConnection(onBikeData, dropped, addLog);
        conn = t;
        await t.connect(k.device);
        if (!t.connected) throw new Error('link lost');
        if (known.current.get(id) !== k) { t.disconnect(); return; } // removed meanwhile
        trainerRef.current = t;
        setTrainer({ id, name: k.name, status: 'connected', mode: t.mode });
        lastSim.current = { key: '', at: 0 };
        pushControl(true);
      } else {
        patchController(id, { status: 'connecting' });
        const c = new ControllerConnection(shift, dropped, addLog, (battery) => patchController(id, { battery }));
        conn = c;
        c.onPad = (b, down) => padListeners.current.forEach((fn) => fn(b, down));
        await c.connect(k.device);
        if (!c.connected) throw new Error('link lost');
        if (known.current.get(id) !== k) { c.disconnect(); return; }
        controllerRefs.current.set(id, c);
        patchController(id, { status: 'connected' });
      }
      up = true;
    } catch (e) {
      conn?.disconnect();
      if (known.current.get(id) !== k) return;
      addLog(`${k.name}: connect failed: ${e instanceof Error ? e.message : e}`);
      if (k.role === 'trainer') setTrainer((t) => ({ ...t, status: 'disconnected' }));
      else patchController(id, { status: 'disconnected' });
      if (attempt > 0 && attempt < RECONNECT_ATTEMPTS) connectRef.current(id, attempt + 1);
    } finally {
      busy.current.delete(id);
    }
  }, [addLog, onBikeData, patchController, pushControl, shift]);
  useEffect(() => { connectRef.current = connect; }, [connect]);

  const remove = useCallback((id: string) => {
    const k = known.current.get(id);
    known.current.delete(id);
    if (k?.role === 'trainer') {
      trainerRef.current?.disconnect();
      trainerRef.current = null;
      setTrainer({ status: 'disconnected' });
    } else {
      controllerRefs.current.get(id)?.disconnect();
      controllerRefs.current.delete(id);
      setControllers((l) => l.filter((c) => c.id !== id));
    }
  }, []);

  const add = useCallback(async (role: DeviceRole) => {
    try {
      const device = await pickDevice(role);
      if (!device) return;
      const { id } = device;
      const name = device.name || (role === 'trainer' ? 'Trainer' : 'Zwift controller');
      if (!known.current.has(id)) {
        if (role === 'trainer') {
          for (const [other, k] of known.current) if (k.role === 'trainer') remove(other);
        } else {
          setControllers((l) => [...l, { id, name, status: 'disconnected' }]);
        }
        known.current.set(id, { device, role, name });
      }
      connectRef.current(id);
    } catch (e) {
      addLog(`Could not open the device list: ${e instanceof Error ? e.message : e}`);
    }
  }, [addLog, remove]);

  const reconnect = useCallback((id: string) => { connectRef.current(id); }, []);

  const onPad = useCallback((fn: (b: PadButton, down: boolean) => void) => {
    padListeners.current.add(fn);
    return () => { padListeners.current.delete(fn); };
  }, []);

  return (
    <Ctx.Provider value={{
      live, liveRef, gear, gradePct, setGrade, onPad, trainer, controllers,
      supported: bluetoothSupported(), add, reconnect, remove, log,
    }}>
      {children}
    </Ctx.Provider>
  );
}
