import { useCallback, useState } from 'react';
import type { TimeOfDay } from '../world/daylight';

export interface Settings {
  steering: 'road' | 'free';
  daylight: TimeOfDay;
  quality: 'low' | 'medium' | 'high' | 'ultra';
  camera: Camera;
  jersey: string;
  riderKg: number;
  /** Share of the real gradient sent to the trainer, 0 to 1. */
  gradeFeel: number;
  /** Loudness, 0 to 1. */
  sound: number;
  /** Traffic, people and birds. */
  life: boolean;
}
export const CAMERAS = ['behind', 'far', 'saddle', 'side'] as const;
export type Camera = (typeof CAMERAS)[number];
export const JERSEYS = ['#1f6feb', '#d43f3a', '#2f9e58', '#f2b632', '#7a4fd0', '#e8e8e4'];

export const DEFAULTS: Settings = { steering: 'road', daylight: 'cycle', quality: 'ultra', camera: 'behind', jersey: JERSEYS[0], riderKg: 75, gradeFeel: 0.5, sound: 0.7, life: true };
const KEY = 'settings.v2', OLD = 'settings.v1';

export function loadSettings(): Settings {
  try {
    // Settings saved before the top quality level existed keep everything but the quality.
    const saved = localStorage.getItem(KEY), old = JSON.parse(localStorage.getItem(OLD) ?? '{}');
    return { ...DEFAULTS, ...(saved ? JSON.parse(saved) : { ...old, quality: DEFAULTS.quality }) };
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
