import { useCallback, useState } from 'react';
import type { TimeOfDay } from '../world/sky';

export interface Settings {
  steering: 'road' | 'free';
  time: TimeOfDay;
  quality: 'low' | 'medium' | 'high';
  camera: Camera;
  jersey: string;
  riderKg: number;
  /** Share of the real gradient sent to the trainer, 0 to 1. */
  gradeFeel: number;
}
export const CAMERAS = ['behind', 'far', 'saddle', 'side'] as const;
export type Camera = (typeof CAMERAS)[number];
export const JERSEYS = ['#1f6feb', '#d43f3a', '#2f9e58', '#f2b632', '#7a4fd0', '#e8e8e4'];

export const DEFAULTS: Settings = { steering: 'road', time: 'day', quality: 'high', camera: 'behind', jersey: JERSEYS[0], riderKg: 75, gradeFeel: 0.5 };
const KEY = 'settings.v1';

export function loadSettings(): Settings {
  try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }; } catch { return DEFAULTS; }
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
