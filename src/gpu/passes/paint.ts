// Paints the pictures that never change, once at start: the first picture of the game waits for them.
import type * as THREE from 'three';
import { noiseTexture } from '../../world/surfaces';
import type { Go, Part } from '../part';
import { Painter, type Surfaces } from '../paint/painter';

const done = new WeakMap<Go, Surfaces>();
/** Surfaces with their relief (`LAYERS` in src/world/textures.ts); null until they are painted. */
export const surfacesOf = (go: Go) => done.get(go) ?? null;

const noises = new WeakMap<Go, THREE.Texture>();
/** The noise that all surfaces share, as WebGL's materials have it. */
export const noiseOf = (go: Go) => { let t = noises.get(go); if (!t) noises.set(go, t = noiseTexture()); return go.pictures.of(t)!; };

export const paint = (go: Go): Part => {
  const painter = new Painter(go.device, go.pictures); let over = false;
  // The page gets a turn between two layers, or loading would stand still meanwhile.
  const all = async () => { const work = painter.surfaces(); for (;;) { const step = work.next(); if (step.done) { done.set(go, step.value); return; } await new Promise((r) => { setTimeout(r, 0); }); if (over) return; } };
  return { name: 'paint', stage: 'fields', ready: all(), run() { /* Nothing changes later. */ }, dispose() { over = true; painter.dispose(); } };
};
