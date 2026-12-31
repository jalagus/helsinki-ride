import { useCallback, useState } from 'react';
import { HOURS, type TimeOfDay } from '../world/daylight';
import { STARTS } from '../areas';

export interface Settings {
  /** Go anywhere, or be led along the roads and pick the turns. */
  mode: 'free' | 'road';
  /** Where rides begin. */
  start: string;
  daylight: TimeOfDay;
  quality: 'low' | 'medium' | 'high' | 'ultra';
  /** Has the quality been found by measuring (fit.ts), or chosen by the player? Until then the game looks for it. */
  fitted: boolean;
  camera: Camera;
  jersey: string;
  riderKg: number;
  /** Share of the real gradient sent to the trainer, 0 to 1. */
  gradeFeel: number;
  /** Loudness, 0 to 1. */
  sound: number;
  /** Northern lights on dark nights. A switch for now; meant to become a rare chance. */
  aurora: boolean;
  /** Traffic, people and birds. */
  life: boolean;
}
export const CAMERAS = ['behind', 'far', 'saddle', 'side'] as const;
export type Camera = (typeof CAMERAS)[number];
export const JERSEYS = ['#1f6feb', '#d43f3a', '#2f9e58', '#f2b632', '#7a4fd0', '#e8e8e4'];

export const DEFAULTS: Settings = { mode: 'free', start: 'bridge', daylight: 'cycle', quality: 'ultra', fitted: false, camera: 'behind', jersey: JERSEYS[0], riderKg: 75, gradeFeel: 0.5, sound: 0.7, aurora: false, life: true };
const KEY = 'settings.v3', OLD = 'settings.v2';

const ONE_OF: Partial<Record<keyof Settings, readonly unknown[]>> = { mode: ['free', 'road'], start: STARTS.map((q) => q.id), daylight: Object.keys(HOURS), quality: ['low', 'medium', 'high', 'ultra'], camera: CAMERAS };
const WITHIN: Partial<Record<keyof Settings, [number, number]>> = { riderKg: [30, 200], gradeFeel: [0, 1], sound: [0, 1] };
/** What was stored, without anything this version does not know: a bad value would stop the game from starting. */
export function checked(stored: unknown): Settings {
  const out: Settings = { ...DEFAULTS }, from = (stored && typeof stored === 'object' ? stored : {}) as Record<string, unknown>;
  for (const k of Object.keys(DEFAULTS) as (keyof Settings)[]) {
    const v = from[k], span = WITHIN[k]; if (typeof v !== typeof DEFAULTS[k] || (ONE_OF[k] && !ONE_OF[k].includes(v)) || (span && !((v as number) >= span[0] && (v as number) <= span[1])) || (k === 'jersey' && !/^#[0-9a-f]{6}$/i.test(v as string))) continue;
    Object.assign(out, { [k]: v });
  }
  // Whoever played before there was measuring keeps what they had.
  if (from.fitted === undefined && out.quality === from.quality) out.fitted = true;
  return out;
}

export function loadSettings(): Settings {
  try {
    // Settings from before there were two ways to ride keep everything else.
    return checked(JSON.parse(localStorage.getItem(KEY) ?? localStorage.getItem(OLD) ?? '{}'));
  } catch { return DEFAULTS; }
}

export function useSettings() {
  const [settings, set] = useState(loadSettings);
  const update = useCallback((p: Partial<Settings>) => set((s) => {
    const next = { ...s, ...p };
    try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* private mode: keep for this visit */ }
    return next;
  }), []);
  return [settings, update] as const;
}
