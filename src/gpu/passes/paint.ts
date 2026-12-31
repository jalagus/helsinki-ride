// Paints the pictures that never change, once at start: the first picture of the game waits for them.
import type * as THREE from 'three';
import { noiseTexture } from '../../world/surfaces';
import type { Go, Part } from '../part';
import { Painter, type Surfaces } from '../paint/painter';

/** Points across a layer at its finest. */ const WHOLE = 1024;
const done = new WeakMap<Go, Surfaces>();
/** Surfaces with their relief (`LAYERS` in src/world/textures.ts); null until they are painted. */
export const surfacesOf = (go: Go) => done.get(go) ?? null;

const noises = new WeakMap<Go, THREE.Texture>();
/** The noise that all surfaces share, as WebGL's materials have it. */
export const noiseOf = (go: Go) => { let t = noises.get(go); if (!t) noises.set(go, t = noiseTexture()); return go.pictures.of(t)!; };

export const paint = (go: Go): Part => {
  const painter = new Painter(go.device, go.pictures); let over = false;
  // The page gets a turn between two layers, or loading would stand still meanwhile.
  const all = async () => { const work = painter.surfaces(WHOLE); for (;;) { const step = work.next(); if (step.done) { done.set(go, step.value); return; } await new Promise((r) => { setTimeout(r, 0); }); if (over) return; } };
  // With the quality they change between full and half as fine; full ones are painted again, a layer a frame.
  let again: ReturnType<Painter['surfaces']> | null = null; const swap = (g: Go, to: Surfaces) => { for (const t of Object.values(done.get(go)!) as GPUTexture[]) g.drop(painter.leave(t)); done.set(go, to); };
  return { name: 'paint', stage: 'fields', ready: all(), run(g) {
    const has = done.get(go); if (!has) return; const small = has.colour.width < WHOLE;
    if (again) { const step = again.next(); if (step.done) { again = null; swap(g, step.value); } } else if (g.lean.surfaces && !small) swap(g, { colour: painter.smaller(has.colour), relief: painter.smaller(has.relief), lumps: painter.smaller(has.lumps) }); else if (!g.lean.surfaces && small) again = painter.surfaces(WHOLE);
  }, dispose() { over = true; painter.dispose(); } };
};
