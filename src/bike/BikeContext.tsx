// The bike as a game input device: finds and connects the trainer and the
// Zwift controllers, keeps them connected, and exposes speed, power, cadence,
// the virtual gear, the road gradient and every controller button.
//
// The game only needs: `useBike().live` (speed), `setGrade()` (make the hills
// felt in the legs) and `onPad()` (buttons). Everything else is plumbing.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  ControllerConnection, TrainerConnection, ensureBlePermissions, startScan,
  type FoundDevice, type TrainerMode,
} from '../ble/connections';
import type { BikeData } from '../ble/ftms';
import type { PadButton, ShiftButton, ZwiftDeviceKind } from '../ble/zwiftController';
import { ZWIFT_CRR, ZWIFT_CWA } from '../ble/zwiftTrainer';
import {
  DEFAULT_GEAR, DEFAULT_RIDER, GEAR_RATIOS, RatioEstimator, clampGear, measuredRatio, simParams,
  speedFromCadence, targetPower, type RiderParams,
} from '../sim/physics';

export const GRADE_MIN = -10;
export const GRADE_MAX = 20;

type LinkStatus = 'disconnected' | 'connecting' | 'connected';
type Remembered = { id: string; name: string; kind?: ZwiftDeviceKind };
interface Saved { trainer?: Remembered; controllers: Remembered[] }

export interface Live {
  /** Road speed in m/s, with the virtual gear applied. Drive the game from this. */
  speedMs: number;
  cadenceRpm: number;
  powerW: number;
}

export interface Bike {
  live: Live;
  /** Latest values without waiting for a render: read this from a game loop. */
  liveRef: React.RefObject<Live>;
  gear: number;
  gradePct: number;
  /** Road gradient in percent; the trainer changes resistance to match. */
  setGrade: (pct: number) => void;
  /** Subscribe to controller buttons. Returns an unsubscribe function. */
  onPad: (fn: (button: PadButton, down: boolean) => void) => () => void;
  trainer: { name?: string; status: LinkStatus; mode?: TrainerMode };
  controllers: { id: string; name: string; status: LinkStatus; battery?: number }[];
  scanning: boolean;
  found: FoundDevice[];
  scan: () => void;
  connect: (d: FoundDevice) => void;
  forget: (id: string) => void;
  log: string[];
}

const Ctx = createContext<Bike | null>(null);
export const useBike = () => {
  const v = useContext(Ctx);
  if (!v) throw new Error('useBike outside BikeProvider');
  return v;
};

const KEY = 'bike.devices.v1';
const STALE_MS = 3000;
const SCAN_MS = 20000;
const RECONNECT_ATTEMPTS = 5;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function BikeProvider({ children, rider = DEFAULT_RIDER }: { children: React.ReactNode; rider?: RiderParams }) {
  const [live, setLive] = useState<Live>({ speedMs: 0, cadenceRpm: 0, powerW: 0 });
  const liveRef = useRef(live);
  const [gear, setGear] = useState(DEFAULT_GEAR);
  const [gradePct, setGradePct] = useState(0);
  const [trainer, setTrainer] = useState<Bike['trainer']>({ status: 'disconnected' });
  const [controllers, setControllers] = useState<Bike['controllers']>([]);
  const [scanning, setScanning] = useState(false);
  const [found, setFound] = useState<FoundDevice[]>([]);
  const [log, setLog] = useState<string[]>([]);

  const saved = useRef<Saved>({ controllers: [] });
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
  const stopScanRef = useRef<(() => void) | null>(null);
  const scanTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const connectRef = useRef<(d: FoundDevice, attempt?: number) => void>(() => {});
  useEffect(() => { riderRef.current = rider; }, [rider]);

  const addLog = useCallback((msg: string) => {
    console.log(`APP ${msg}`);
    setLog((l) => [`${new Date().toLocaleTimeString()}  ${msg}`, ...l].slice(0, 100));
  }, []);
  const save = (fn: (s: Saved) => Saved) => {
    saved.current = fn(saved.current);
    AsyncStorage.setItem(KEY, JSON.stringify(saved.current)).catch(() => {});
  };

  useEffect(() => {
    activateKeepAwakeAsync('bike').catch(() => {});
    return () => { deactivateKeepAwake('bike').catch(() => {}); };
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
  const stopScan = useCallback(() => {
    stopScanRef.current?.();
    stopScanRef.current = null;
    if (scanTimer.current) clearTimeout(scanTimer.current);
    scanTimer.current = null;
    setScanning(false);
  }, []);

  const wanted = (d: FoundDevice) =>
    d.role === 'trainer' ? saved.current.trainer?.id === d.id : saved.current.controllers.some((c) => c.id === d.id);

  /** Connect, remember, and come back by itself if the link drops. */
  const connect = useCallback(async (d: FoundDevice, attempt = 0) => {
    if (d.role === 'hr') return;
    const dropped = () => { addLog(`${d.name} disconnected`); connectRef.current(d, 1); };
    if (attempt > 0) {
      if (!wanted(d) || attempt > RECONNECT_ATTEMPTS) return;
      await sleep(Math.min(15000, 1500 * attempt));
      if (!wanted(d)) return;
    }
    try {
      if (d.role === 'trainer') {
        await trainerRef.current?.disconnect();
        setTrainer({ name: d.name, status: 'connecting' });
        const conn = new TrainerConnection(onBikeData, () => {
          trainerRef.current = null;
          setTrainer((t) => ({ ...t, status: 'disconnected' }));
          dropped();
        }, addLog);
        try {
          await conn.connect(d.id);
        } catch (e) { await conn.disconnect(); throw e; }
        trainerRef.current = conn;
        setTrainer({ name: d.name, status: 'connected', mode: conn.mode });
        save((s) => ({ ...s, trainer: { id: d.id, name: d.name } }));
        lastSim.current = { key: '', at: 0 };
        pushControl(true);
      } else {
        if (controllerRefs.current.has(d.id)) return;
        const patch = (p: Partial<Bike['controllers'][number]>) =>
          setControllers((l) => l.map((c) => (c.id === d.id ? { ...c, ...p } : c)));
        setControllers((l) => [...l.filter((c) => c.id !== d.id), { id: d.id, name: d.name, status: 'connecting' }]);
        const conn = new ControllerConnection(shift, () => {
          controllerRefs.current.delete(d.id);
          patch({ status: 'disconnected' });
          dropped();
        }, addLog, (battery) => patch({ battery }), d.kind);
        conn.onPad = (b, down) => padListeners.current.forEach((fn) => fn(b, down));
        try {
          await conn.connect(d.id);
        } catch (e) { await conn.disconnect(); throw e; }
        controllerRefs.current.set(d.id, conn);
        patch({ status: 'connected' });
        save((s) => ({ ...s, controllers: [...s.controllers.filter((c) => c.id !== d.id), { id: d.id, name: d.name, kind: d.kind }] }));
      }
    } catch (e: any) {
      addLog(`${d.name}: connect failed: ${e?.message ?? e}`);
      if (d.role === 'trainer') setTrainer((t) => ({ ...t, status: 'disconnected' }));
      else setControllers((l) => l.map((c) => (c.id === d.id ? { ...c, status: 'disconnected' } : c)));
      if (attempt > 0) connectRef.current(d, attempt + 1);
    }
  }, [addLog, onBikeData, pushControl, shift]);
  useEffect(() => { connectRef.current = connect; }, [connect]);

  /** Scan; remembered devices connect as soon as they are seen. */
  const scan = useCallback(async () => {
    stopScan();
    if (!(await ensureBlePermissions())) { addLog('Bluetooth permission denied'); return; }
    setFound([]);
    setScanning(true);
    stopScanRef.current = startScan(
      (d) => {
        if (d.role === 'hr') return;
        setFound((f) => (f.some((x) => x.id === d.id) ? f : [...f, d]));
        const live = d.role === 'trainer' ? trainerRef.current != null : controllerRefs.current.has(d.id);
        if (wanted(d) && !live) connectRef.current(d);
      },
      (e) => { addLog(`Scan error: ${e.message}`); stopScan(); },
    );
    scanTimer.current = setTimeout(stopScan, SCAN_MS);
  }, [addLog, stopScan]);

  const forget = useCallback((id: string) => {
    if (saved.current.trainer?.id === id) {
      save((s) => ({ ...s, trainer: undefined }));
      trainerRef.current?.disconnect();
      trainerRef.current = null;
      setTrainer({ status: 'disconnected' });
    } else {
      save((s) => ({ ...s, controllers: s.controllers.filter((c) => c.id !== id) }));
      controllerRefs.current.get(id)?.disconnect();
      controllerRefs.current.delete(id);
      setControllers((l) => l.filter((c) => c.id !== id));
    }
  }, []);

  // Scan when the app opens.
  const scanRef = useRef(scan);
  useEffect(() => { scanRef.current = scan; }, [scan]);
  useEffect(() => {
    AsyncStorage.getItem(KEY).then((v) => {
      if (v) { try { saved.current = { controllers: [], ...JSON.parse(v) }; } catch { /* start fresh */ } }
      scanRef.current();
    });
    return () => stopScanRef.current?.();
  }, []);

  const onPad = useCallback((fn: (b: PadButton, down: boolean) => void) => {
    padListeners.current.add(fn);
    return () => { padListeners.current.delete(fn); };
  }, []);

  return (
    <Ctx.Provider value={{
      live, liveRef, gear, gradePct, setGrade, onPad, trainer, controllers, scanning, found,
      scan, connect: (d) => { connect(d); }, forget, log,
    }}>
      {children}
    </Ctx.Provider>
  );
}
