// The kinds of car on the street, built from their measures: panels on the skin of `carSurface.ts`, with openings cut into it for wheels,
// windows, lamps and grille, and what sits in them. No real makes: the measures are typical of each class. Pure numbers, so that a worker can do it.
import * as THREE from 'three';
import { bent, cut, ease, lay, sdf, Skin, smax, smin, type Fineness, type Form, type Fun, type Knot, type Net, type P3, type Rim } from './carSurface';

export type CarKind = 'small' | 'hatch' | 'estate' | 'sedan' | 'suv' | 'ev' | 'van' | 'taxi';
type Look = [colour: string, rough: number, metal: number, glow?: number];
interface Style {
  form: Form;
  /** Side windows: back end at their foot and how much it leans, frame below the roof; middle of the pillar between the doors, and of the one behind the rear door. */
  glass: { end: number; rake: number; frame: number; b: number; c?: number; chrome?: boolean };
  /** Foot and top of the windscreen by z; lower and upper edge of the rear window, by height, and its half width; on a boot lid, by z. */
  screen: [number, number]; rear: [number, number, number] | null; lying?: boolean;
  doors: [number, number, number];
  /** Head lamps: inner end, lower and upper edge there, how much they rise outwards, how far back round the corner; kind of light in them. */
  lamp: { x: number; lo: number; hi: number; rise: number; back: number; type: 'twin' | 'round' | 'bar' };
  tail: { x: number; lo: number; hi: number; rise: number; back: number; type: 'loop' | 'bar' | 'tall' };
  /** Grille: half width at the top and at the foot, lower and upper edge, bars; the same for the opening in the bumper. */
  grille: { top: number; foot: number; lo: number; hi: number; bars: number; frame: 'chrome' | 'black' } | null; mouth: { top: number; foot: number; lo: number; hi: number; bars: number };
  vent?: [number, number, number, number];
  /** Height below which the ends are of bare plastic; arches and sills too. */
  black: { front: number; rear: number; clad?: number };
  plate: [number, number]; rails?: 'chrome' | 'black'; rim: { n: number; pair: number; wide: number; twist: number; look: Look; cover?: boolean };
  gate: { half: number; lo: number; hi: number }; pipe?: boolean; sign?: boolean; handle: number;
}

const TYRE: Look = ['#151617', 0.9, 0], VOID: Look = ['#050505', 1, 0], PLASTIC: Look = ['#17181a', 0.62, 0], GLOSS: Look = ['#060708', 0.1, 0], CHROME: Look = ['#c9cdd0', 0.12, 1], SATIN: Look = ['#8d9296', 0.3, 1], ALLOY: Look = ['#83888c', 0.3, 0.9], DARKRIM: Look = ['#34383b', 0.32, 0.8], STEEL: Look = ['#6f7376', 0.38, 0.9], REFLECTOR: Look = ['#b9c0c6', 0.14, 0.9], CLOTH: Look = ['#1d1e20', 0.9, 0], LINING: Look = ['#77756f', 0.95, 0], DASH: Look = ['#131415', 0.7, 0], RED: Look = ['#7c0709', 0.16, 0], DEEP: Look = ['#2a0305', 0.2, 0], GLOWRED: Look = ['#96100d', 0.22, 0, 4], GLOWWHITE: Look = ['#c3c9cd', 0.25, 0, 6], AMBER: Look = ['#c4661a', 0.25, 0];
const CLEAR: Tint = ['#0a0d0e', 0.12], PANE: Tint = ['#050908', 0.50], DEEPGLASS: Tint = ['#030505', 0.80];
type Tint = [string, number];

const FLANK: Knot[] = [[0.12, 0.085], [0.215, 0.036, 0.02], [0.275, 0.010, 0.012], [0.40, 0.024, 0.09], [0.64, 0, 0.08], [1, 0]], PRESS: Knot[] = [[-0.4, 0], [-0.3, 0, 0.06], [-0.15, 0.016, 0.08], [0, -0.004, 0.005], [0.022, 0.010, 0.012], [0.14, 0.020, 0.05], [0.5, 0.026]], LEAN: Knot[] = [[-0.1, 0], [0, 0, 0.008], [0.012, 0.014, 0.008], [0.1, 0.034, 0.06], [0.3, 0.094, 0.16], [0.55, 0.205]];
const NOSE_IN: Knot[] = [[0, 0], [0.32, 0.014, 0.2], [0.62, 0.085, 0.2], [0.9, 0.30]], TAIL_IN: Knot[] = [[0, 0], [0.42, 0.012, 0.25], [0.78, 0.085, 0.16], [0.95, 0.19]];

const HATCH: Form = {
  long: 4.28, wide: 1.79, axles: [1.28, -1.35], wheel: 0.316, tyre: 0.205,
  low: [[-2.14, 0.24], [-1.7, 0.2, 0.1], [-0.9, 0.165, 0.2], [0.9, 0.165, 0.2], [2.14, 0.2]],
  top: [[-2.2, 1.24], [-1.70, 1.35, 0.1], [-1.2, 1.43, 0.5], [-0.35, 1.465, 0.5], [0.2, 1.385, 0.24], [1.04, 1.0, 0.05], [1.62, 0.945, 0.4], [2.14, 0.82]],
  belt: [[-2, 1.0], [-1, 0.965, 0.6], [1, 0.925]], fold: [[-2.14, 0.87], [-1, 0.82, 0.6], [1.9, 0.765]],
  nose: [[0.15, 0.14], [0.21, 0.06, 0.03], [0.30, 0.012, 0.05], [0.46, 0, 0.06], [0.64, 0.008, 0.05], [0.79, 0.06, 0.05], [0.95, 0.19]],
  tail: [[0.18, 0.12], [0.27, 0.03, 0.04], [0.52, 0, 0.05], [0.60, 0.014, 0.02], [0.66, 0.045, 0.02], [0.95, 0.08, 0.05], [1.285, 0.46, 0.03], [1.31, 0.385, 0.012], [1.5, 0.385]],
  noseIn: NOSE_IN, tailIn: TAIL_IN, taper: [[-2.14, 0.10], [-1.4, 0.015, 0.5], [0, 0, 0.8], [1.3, 0.02, 0.5], [2.14, 0.10]], flank: FLANK, press: PRESS, lean: LEAN,
  edge: [[-2.14, 0.07], [-1, 0.085, 0.3], [0.1, 0.075, 0.2], [0.95, 0.05, 0.1], [1.15, 0.075, 0.05], [2.14, 0.07]], corner: [0.11, 0.10], crown: 0.075, flare: 0.012, gap: 0.045, dome: [0.012, 0.50, 0.30],
};
const S: Record<Exclude<CarKind, 'taxi'>, Style> = {
  hatch: {
    form: HATCH, glass: { end: -1.46, rake: 0.85, frame: 0.062, b: -0.20, c: -1.14 }, screen: [1.0, 0.24], rear: [1.0, 1.262, 0.60], doors: [0.86, -0.20, -1.16],
    lamp: { x: 0.47, lo: 0.655, hi: 0.76, rise: 0.10, back: 0.50, type: 'twin' }, tail: { x: 0.50, lo: 0.75, hi: 0.90, rise: 0.05, back: 0.33, type: 'loop' },
    grille: { top: 0.44, foot: 0.40, lo: 0.68, hi: 0.745, bars: 2, frame: 'chrome' }, mouth: { top: 0.46, foot: 0.56, lo: 0.245, hi: 0.42, bars: 3 }, vent: [0.64, 0.76, 0.27, 0.44],
    black: { front: 0.225, rear: 0.33 }, plate: [0.50, 0.725], rim: { n: 5, pair: 1, wide: 1, twist: 0, look: ALLOY }, gate: { half: 0.66, lo: 0.62, hi: 1.31 }, handle: 0.80,
  },
  small: {
    form: { ...HATCH, long: 3.62, wide: 1.655, axles: [1.13, -1.29], wheel: 0.288, tyre: 0.175,
      low: [[-1.8, 0.24], [-1.4, 0.2, 0.1], [-0.9, 0.17, 0.2], [0.8, 0.17, 0.2], [1.8, 0.2]],
      top: [[-1.9, 1.40], [-1.58, 1.44, 0.1], [-1.0, 1.495, 0.4], [-0.3, 1.505, 0.4], [0.28, 1.42, 0.24], [0.98, 1.02, 0.05], [1.36, 0.945, 0.26], [1.8, 0.79]],
      belt: [[-1.8, 1.02], [-0.8, 0.975, 0.5], [1, 0.95]], fold: [[-1.8, 0.80], [0, 0.76, 0.6], [1.8, 0.74]],
      nose: [[0.15, 0.10], [0.21, 0.04, 0.03], [0.32, 0.005, 0.05], [0.5, 0, 0.08], [0.66, 0.02, 0.06], [0.80, 0.08, 0.06], [1, 0.22]],
      tail: [[0.18, 0.10], [0.27, 0.025, 0.04], [0.50, 0, 0.05], [0.58, 0.012, 0.02], [0.63, 0.035, 0.02], [0.98, 0.055, 0.06], [1.385, 0.19, 0.03], [1.41, 0.13, 0.012], [1.6, 0.13]],
      noseIn: [[0, 0], [0.26, 0.02, 0.2], [0.56, 0.11, 0.2], [0.83, 0.34]], tailIn: [[0, 0], [0.35, 0.015, 0.25], [0.68, 0.09, 0.16], [0.85, 0.2]], taper: [[-1.8, 0.09], [-1.2, 0.01, 0.4], [0, 0.004, 0.8], [1.1, 0.01, 0.4], [1.8, 0.10]],
      press: [[-0.4, 0], [-0.25, 0.004, 0.06], [0, 0.008, 0.05], [0.02, 0.006, 0.02], [0.2, 0.016, 0.06], [0.5, 0.03]], lean: [[-0.1, 0], [0, 0, 0.008], [0.012, 0.012, 0.008], [0.1, 0.034, 0.06], [0.3, 0.092, 0.16], [0.55, 0.215]], corner: [0.14, 0.12], flare: 0.016, dome: [0.008, 0.44, 0.34] },
    glass: { end: -1.36, rake: 0.42, frame: 0.062, b: -0.20 }, screen: [0.94, 0.31], rear: [1.02, 1.355, 0.55], doors: [0.80, -0.20, -1.02],
    lamp: { x: 0.44, lo: 0.63, hi: 0.80, rise: 0.10, back: 0.46, type: 'round' }, tail: { x: 0.56, lo: 0.70, hi: 0.97, rise: 0.02, back: 0.22, type: 'tall' },
    grille: { top: 0.34, foot: 0.32, lo: 0.665, hi: 0.70, bars: 0, frame: 'black' }, mouth: { top: 0.50, foot: 0.44, lo: 0.25, hi: 0.42, bars: 3 },
    black: { front: 0.23, rear: 0.32 }, plate: [0.53, 0.72], rim: { n: 9, pair: 0, wide: 1.5, twist: 0.1, look: ['#8f9497', 0.42, 0.5], cover: true }, gate: { half: 0.58, lo: 0.60, hi: 1.40 }, handle: 0.80,
  },
  estate: {
    form: { ...HATCH, long: 4.70, wide: 1.83, axles: [1.44, -1.33], wheel: 0.326, tyre: 0.225,
      low: [[-2.35, 0.25], [-1.85, 0.2, 0.1], [-0.9, 0.165, 0.2], [0.9, 0.165, 0.2], [2.35, 0.19]],
      top: [[-2.5, 1.375], [-2.08, 1.405, 0.1], [-1.3, 1.455, 0.5], [-0.35, 1.465, 0.5], [0.30, 1.375, 0.24], [1.17, 0.98, 0.05], [1.78, 0.925, 0.4], [2.35, 0.80]],
      belt: [[-2.2, 0.975], [-1, 0.95, 0.6], [1, 0.915]], fold: [[-2.35, 0.86], [-1, 0.825, 0.6], [2.1, 0.76]],
      nose: [[0.15, 0.15], [0.20, 0.06, 0.03], [0.28, 0.012, 0.05], [0.45, 0, 0.06], [0.63, 0.006, 0.05], [0.775, 0.055, 0.05], [0.95, 0.19]],
      tail: [[0.18, 0.13], [0.27, 0.03, 0.04], [0.50, 0, 0.05], [0.575, 0.014, 0.02], [0.64, 0.05, 0.02], [0.94, 0.085, 0.06], [1.345, 0.30, 0.03], [1.37, 0.235, 0.012], [1.5, 0.235]],
      taper: [[-2.35, 0.12], [-1.4, 0.015, 0.6], [0, 0, 0.8], [1.4, 0.02, 0.5], [2.35, 0.11]] },
    glass: { end: -1.98, rake: 0.42, frame: 0.058, b: -0.12, c: -1.10, chrome: true }, screen: [1.13, 0.34], rear: [0.98, 1.325, 0.62], doors: [0.97, -0.12, -1.10],
    lamp: { x: 0.46, lo: 0.645, hi: 0.745, rise: 0.07, back: 0.54, type: 'twin' }, tail: { x: 0.48, lo: 0.735, hi: 0.865, rise: 0.06, back: 0.40, type: 'bar' },
    grille: { top: 0.41, foot: 0.33, lo: 0.49, hi: 0.755, bars: 6, frame: 'chrome' }, mouth: { top: 0.56, foot: 0.60, lo: 0.235, hi: 0.335, bars: 2 }, vent: [0.64, 0.77, 0.36, 0.44],
    black: { front: 0.215, rear: 0.31 }, plate: [0.41, 0.715], rails: 'chrome', rim: { n: 10, pair: 0, wide: 1.0, twist: 0, look: ALLOY }, gate: { half: 0.70, lo: 0.60, hi: 1.365 }, pipe: true, handle: 0.80,
  },
  sedan: {
    form: { ...HATCH, long: 4.72, wide: 1.83, axles: [1.50, -1.34], wheel: 0.334, tyre: 0.225,
      low: [[-2.36, 0.25], [-1.85, 0.2, 0.1], [-0.9, 0.155, 0.2], [0.9, 0.155, 0.2], [2.36, 0.18]],
      top: [[-2.4, 1.03], [-2.24, 1.055, 0.03], [-1.76, 1.045, 0.10], [-0.98, 1.355, 0.22], [-0.30, 1.435, 0.4], [0.28, 1.36, 0.24], [1.16, 0.965, 0.05], [1.80, 0.915, 0.4], [2.36, 0.79]],
      belt: [[-2.2, 0.98], [-1, 0.945, 0.6], [1, 0.90]], fold: [[-2.36, 0.88], [-1, 0.82, 0.6], [2.1, 0.75]],
      nose: [[0.15, 0.15], [0.19, 0.06, 0.03], [0.27, 0.012, 0.05], [0.44, 0, 0.06], [0.62, 0.004, 0.05], [0.765, 0.055, 0.05], [0.95, 0.2]],
      tail: [[0.18, 0.14], [0.27, 0.035, 0.04], [0.50, 0, 0.05], [0.60, 0.018, 0.02], [0.66, 0.05, 0.02], [0.95, 0.045, 0.06], [1.03, 0.005, 0.03], [1.2, 0]],
      taper: [[-2.36, 0.13], [-1.5, 0.02, 0.6], [0, 0, 0.8], [1.4, 0.02, 0.5], [2.36, 0.12]],
      edge: [[-2.36, 0.05], [-1.9, 0.06, 0.1], [-1.3, 0.09, 0.3], [0.1, 0.08, 0.2], [1.1, 0.05, 0.1], [1.3, 0.075, 0.05], [2.36, 0.07]], dome: [0.014, 0.52, 0.27] },
    glass: { end: -1.36, rake: 1.05, frame: 0.055, b: -0.14, c: -1.08, chrome: true }, screen: [1.12, 0.32], rear: [-1.70, -1.02, 0.56], lying: true, doors: [0.96, -0.14, -1.08],
    lamp: { x: 0.44, lo: 0.645, hi: 0.735, rise: 0.06, back: 0.56, type: 'bar' }, tail: { x: 0.34, lo: 0.80, hi: 0.91, rise: 0.04, back: 0.40, type: 'bar' },
    grille: { top: 0.40, foot: 0.42, lo: 0.50, hi: 0.735, bars: 0, frame: 'chrome' }, mouth: { top: 0.50, foot: 0.60, lo: 0.225, hi: 0.35, bars: 2 }, vent: [0.66, 0.78, 0.25, 0.42],
    black: { front: 0.205, rear: 0.31 }, plate: [0.42, 0.72], rim: { n: 5, pair: 1, wide: 1.25, twist: 0.05, look: DARKRIM }, gate: { half: 0.66, lo: 0.63, hi: 1.05 }, pipe: true, handle: 0.79,
  },
  suv: {
    form: { ...HATCH, long: 4.50, wide: 1.85, axles: [1.35, -1.33], wheel: 0.352, tyre: 0.225,
      low: [[-2.25, 0.33], [-1.8, 0.27, 0.1], [-0.9, 0.225, 0.2], [0.9, 0.225, 0.2], [2.25, 0.28]],
      top: [[-2.4, 1.52], [-2.0, 1.565, 0.1], [-1.2, 1.63, 0.5], [-0.35, 1.655, 0.5], [0.24, 1.57, 0.22], [1.03, 1.155, 0.05], [1.66, 1.115, 0.4], [2.25, 1.0]],
      belt: [[-2.1, 1.16], [-1, 1.105, 0.6], [1, 1.06]], fold: [[-2.25, 0.99], [-1, 0.95, 0.6], [2, 0.88]],
      nose: [[0.2, 0.15], [0.29, 0.05, 0.03], [0.38, 0.01, 0.05], [0.58, 0, 0.06], [0.78, 0.004, 0.05], [0.97, 0.05, 0.05], [1.15, 0.2]],
      tail: [[0.24, 0.13], [0.35, 0.03, 0.04], [0.60, 0, 0.05], [0.68, 0.014, 0.02], [0.74, 0.045, 0.02], [1.12, 0.075, 0.06], [1.50, 0.26, 0.03], [1.53, 0.185, 0.012], [1.7, 0.185]],
      noseIn: [[0, 0], [0.4, 0.014, 0.2], [0.70, 0.08, 0.16], [0.93, 0.27]], flank: [[0.18, 0.07], [0.30, 0.026, 0.03], [0.50, 0.018, 0.08], [0.76, 0, 0.1], [1.2, 0]], taper: [[-2.25, 0.09], [-1.4, 0.012, 0.5], [0, 0, 0.8], [1.3, 0.012, 0.5], [2.25, 0.09]], corner: [0.09, 0.09], flare: 0.022, gap: 0.05, dome: [0.016, 0.58, 0.44] },
    glass: { end: -1.72, rake: 0.50, frame: 0.065, b: -0.20, c: -1.18 }, screen: [0.99, 0.28], rear: [1.15, 1.475, 0.62], doors: [0.86, -0.20, -1.18],
    lamp: { x: 0.52, lo: 0.83, hi: 0.93, rise: 0.05, back: 0.46, type: 'twin' }, tail: { x: 0.52, lo: 0.86, hi: 1.01, rise: 0.03, back: 0.32, type: 'loop' },
    grille: { top: 0.49, foot: 0.40, lo: 0.645, hi: 0.92, bars: 4, frame: 'chrome' }, mouth: { top: 0.50, foot: 0.44, lo: 0.36, hi: 0.50, bars: 2 }, vent: [0.66, 0.79, 0.49, 0.62],
    black: { front: 0.40, rear: 0.50, clad: 0.40 }, plate: [0.555, 0.83], rails: 'black', rim: { n: 5, pair: 0, wide: 2.5, twist: 0, look: ALLOY }, gate: { half: 0.70, lo: 0.70, hi: 1.525 }, handle: 0.94,
  },
  ev: {
    form: { ...HATCH, long: 4.56, wide: 1.88, axles: [1.44, -1.40], wheel: 0.360, tyre: 0.235,
      low: [[-2.28, 0.31], [-1.85, 0.25, 0.1], [-0.9, 0.185, 0.2], [0.9, 0.185, 0.2], [2.28, 0.23]],
      top: [[-2.4, 1.36], [-1.96, 1.415, 0.1], [-1.2, 1.545, 0.7], [-0.30, 1.59, 0.6], [0.46, 1.455, 0.32], [1.34, 1.025, 0.07], [1.75, 0.95, 0.3], [2.28, 0.815]],
      belt: [[-2.1, 1.11], [-1, 1.045, 0.7], [1.2, 0.975]], fold: [[-2.28, 0.98], [-1, 0.90, 0.6], [2, 0.80]],
      nose: [[0.18, 0.13], [0.25, 0.04, 0.03], [0.34, 0.01, 0.05], [0.50, 0, 0.08], [0.68, 0.014, 0.08], [0.82, 0.075, 0.06], [1, 0.22]],
      tail: [[0.22, 0.13], [0.33, 0.03, 0.04], [0.60, 0, 0.05], [0.69, 0.02, 0.02], [0.75, 0.055, 0.02], [1.03, 0.055, 0.03], [1.08, 0.08, 0.03], [1.36, 0.33, 0.03], [1.385, 0.25, 0.012], [1.6, 0.25]],
      noseIn: [[0, 0], [0.36, 0.025, 0.24], [0.68, 0.12, 0.2], [0.94, 0.36]], taper: [[-2.28, 0.10], [-1.4, 0.006, 0.6], [0, 0.012, 0.6], [1.4, 0.008, 0.6], [2.28, 0.10]],
      press: [[-0.5, 0], [-0.42, 0, 0.08], [-0.2, 0.026, 0.12], [0, 0.004, 0.022], [0.05, 0.010, 0.03], [0.16, 0.024, 0.06], [0.5, 0.03]], corner: [0.14, 0.11], flare: 0.018, gap: 0.045, dome: [0.010, 0.50, 0.42] },
    glass: { end: -1.70, rake: 0.85, frame: 0.055, b: -0.16, c: -1.16 }, screen: [1.29, 0.50], rear: [1.10, 1.335, 0.60], doors: [1.05, -0.16, -1.16],
    lamp: { x: 0.46, lo: 0.70, hi: 0.765, rise: 0.09, back: 0.62, type: 'bar' }, tail: { x: 0, lo: 0.90, hi: 0.965, rise: 0.05, back: 0.40, type: 'bar' },
    grille: null, mouth: { top: 0.52, foot: 0.62, lo: 0.28, hi: 0.42, bars: 3 }, vent: [0.72, 0.80, 0.34, 0.56],
    black: { front: 0.27, rear: 0.44, clad: 0.27 }, plate: [0.50, 0.80], rim: { n: 5, pair: 0, wide: 3.0, twist: 0.22, look: DARKRIM }, gate: { half: 0.70, lo: 0.71, hi: 1.38 }, handle: 0.88,
  },
  van: {
    form: { ...HATCH, long: 4.96, wide: 1.92, axles: [1.55, -1.50], wheel: 0.335, tyre: 0.215,
      low: [[-2.48, 0.32], [-2.0, 0.24, 0.1], [-0.9, 0.2, 0.2], [0.9, 0.2, 0.2], [2.48, 0.24]],
      top: [[-2.6, 1.915], [-2.3, 1.925, 0.1], [-1.2, 1.945, 0.5], [0.2, 1.94, 0.4], [0.80, 1.83, 0.24], [1.62, 1.20, 0.05], [2.05, 1.07, 0.2], [2.48, 0.90]],
      belt: [[-2.4, 1.10], [0.4, 1.10, 0.4], [1.7, 1.04]], fold: [[-2.48, 0.92], [0, 0.90, 0.8], [2.3, 0.86]],
      nose: [[0.18, 0.12], [0.26, 0.04, 0.03], [0.36, 0.01, 0.05], [0.56, 0, 0.06], [0.72, 0.012, 0.06], [0.90, 0.07, 0.06], [1.1, 0.2]],
      tail: [[0.25, 0.09], [0.33, 0.02, 0.03], [0.50, 0, 0.03], [0.53, 0.012, 0.01], [0.55, 0.045, 0.012], [1.10, 0.05, 0.1], [1.90, 0.10, 0.06], [2, 0.11]],
      noseIn: [[0, 0], [0.4, 0.03, 0.24], [0.70, 0.12, 0.2], [0.96, 0.36]], tailIn: [[0, 0], [0.6, 0.006, 0.2], [0.86, 0.03, 0.08], [0.98, 0.07]], taper: [[-2.48, 0.045], [-1.4, 0.005, 0.6], [0.4, 0, 0.8], [1.5, 0.015, 0.5], [2.48, 0.12]],
      flank: [[0.16, 0.06], [0.28, 0.022, 0.03], [0.5, 0.012, 0.1], [0.8, 0, 0.1], [1.2, 0]], press: [[-0.5, 0], [-0.03, 0, 0.012], [0, 0.012, 0.012], [0.10, 0.016, 0.06], [0.5, 0.02]], lean: [[-0.1, 0], [0, 0, 0.02], [0.014, 0.005, 0.02], [0.2, 0.022, 0.1], [0.5, 0.07, 0.2], [0.9, 0.18]],
      edge: [[-2.48, 0.09], [-1, 0.10, 0.3], [0.6, 0.09, 0.2], [1.5, 0.06, 0.1], [1.75, 0.08, 0.05], [2.48, 0.08]], corner: [0.13, 0.06], crown: 0.05, flare: 0.012, gap: 0.05, dome: [0.012, 0.56, 0.40] },
    glass: { end: 0.42, rake: -0.02, frame: 0.10, b: 9 }, screen: [1.56, 0.85], rear: null, doors: [1.32, 0.36, -0.86],
    lamp: { x: 0.54, lo: 0.76, hi: 0.98, rise: 0.08, back: 0.44, type: 'twin' }, tail: { x: 0.80, lo: 0.62, hi: 1.12, rise: 0, back: 0.10, type: 'tall' },
    grille: { top: 0.48, foot: 0.44, lo: 0.74, hi: 0.86, bars: 2, frame: 'black' }, mouth: { top: 0.62, foot: 0.56, lo: 0.30, hi: 0.45, bars: 3 },
    black: { front: 0.60, rear: 0.52, clad: 0.33 }, plate: [0.52, 0.76], rim: { n: 8, pair: 0, wide: 1.5, twist: 0, look: ['#5d6164', 0.5, 0.6], cover: true }, gate: { half: 0.80, lo: 0.56, hi: 1.86 }, handle: 0.98,
  },
};
export const STYLES: Record<CarKind, Style> = { ...S, taxi: { ...S.estate, sign: true, rails: undefined, rim: { ...S.sedan.rim, look: ALLOY } } };
export const KINDS = Object.keys(STYLES) as CarKind[];

export const FINENESS: Fineness[] = [
  { front: 12, corner: 16, side: 60, rows: 26, lid: 10, rim: [0.085, 0.058, 0.038, 0.023, 0.011, 0.003] },
  { front: 5, corner: 6, side: 26, rows: 11, lid: 4, rim: [0.07, 0.034, 0.012] },
  { front: 3, corner: 3, side: 20, rows: 8, lid: 2, rim: [0.05, 0.012] },
];

/** Numbers of a mesh on their way to the graphics card. */
export interface Bulk { [name: string]: { n: number; of: Float32Array } | Uint32Array; index: Uint32Array }
class Sink {
  v: Record<string, number[]>; index: number[] = []; count = 0;
  constructor(private sizes: Record<string, number>) { this.v = Object.fromEntries(Object.keys(sizes).map((k) => [k, []])); }
  corner(p: P3, n: P3, more: number[][]) { this.v.position.push(...p); this.v.normal.push(...n); Object.keys(this.sizes).slice(2).forEach((k, i) => this.v[k].push(...more[i])); return this.count++; }
  bulk(): Bulk { return { ...Object.fromEntries(Object.entries(this.sizes).map(([k, n]) => [k, { n, of: Float32Array.from(this.v[k]) }])), index: Uint32Array.from(this.index) } as Bulk; }
}
const rgb = (c: string) => new THREE.Color(c).toArray() as number[];
const flip = (p: P3): P3 => [-p[0], p[1], p[2]];

export interface Model { paint: Bulk; rest: Bulk; glass: Bulk }
/** One kind of car at one of three finenesses: the painted sheet metal, everything solid that is not painted, and glass. */
export function buildCar(kind: CarKind, level: 0 | 1 | 2): Model {
  const k = STYLES[kind], f = k.form, s = new Skin(f), { end, half } = s, near = level === 0, some = level < 2, R = f.wheel;
  const paint = new Sink({ position: 3, normal: 3, aPlain: 1 }), rest = new Sink({ position: 3, normal: 3, color: 3, aLook: 3, aHub: 2 }), glass = new Sink({ position: 3, normal: 3, color: 4 });
  const more = (l: Look) => [rgb(l[0]), [l[1], l[2], l[3] ?? 0], [0, 0]];
  /** Part of the skin, moved in by `deep`; `back` to be seen from inside. */
  const sheet = (n: Net, to: Sink, extra: number[][] | ((p: P3) => number[][]), deep = 0, back = false) => {
    const nor = n.p.map((q) => s.normal(...q)); for (const e of [1, -1]) {
      const id = n.p.map((q, i) => { const m = nor[i], p: P3 = [q[0] - m[0] * deep, q[1] - m[1] * deep, q[2] - m[2] * deep], w: P3 = back ? [-m[0], -m[1], -m[2]] : m; return to.corner(e > 0 ? p : flip(p), e > 0 ? w : flip(w), typeof extra === 'function' ? extra(q) : extra); });
      for (let i = 0; i < n.t.length; i += 3) { const [a, b, c] = [id[n.t[i]], id[n.t[i + 1]], id[n.t[i + 2]]]; if (e > 0 !== back) to.index.push(a, b, c); else to.index.push(a, c, b); }
    }
  };
  /** A strip of a given section along a cut: how far into the opening and how far out from the skin. */
  const ribbon = (rim: Rim, g: Fun, way: [number, number][], look: Look | null) => {
    const to = look ? rest : paint, extra = look ? more(look) : [[1]], turn = way.map((_, i) => { let a = 0, b = 0; for (const j of [i, i + 1]) if (j > 0 && j < way.length) { const u = way[j][0] - way[j - 1][0], v = way[j][1] - way[j - 1][1], l = Math.hypot(u, v) || 1; a += -v / l; b += u / l; } const l = Math.hypot(a, b) || 1; return [a / l, b / l]; });
    const frame = (p: P3) => { const n = s.normal(...p), e = 0.002, h = [g(p[0] + e, p[1], p[2]) - g(p[0] - e, p[1], p[2]), g(p[0], p[1] + e, p[2]) - g(p[0], p[1] - e, p[2]), g(p[0], p[1], p[2] + e) - g(p[0], p[1], p[2] - e)], d = h[0] * n[0] + h[1] * n[1] + h[2] * n[2], b = [d * n[0] - h[0], d * n[1] - h[1], d * n[2] - h[2]], l = Math.hypot(...b) || 1; return { p, n, b: [b[0] / l, b[1] / l, b[2] / l] as P3 }; };
    const seen = new Map<P3, number[][]>(), put = (p: P3) => { let q = seen.get(p); if (!q) { const { n, b } = frame(p); q = [1, -1].map((e) => way.map(([u, v], i) => { const at: P3 = [p[0] + b[0] * u + n[0] * v, p[1] + b[1] * u + n[1] * v, p[2] + b[2] * u + n[2] * v], w: P3 = [b[0] * turn[i][0] + n[0] * turn[i][1], b[1] * turn[i][0] + n[1] * turn[i][1], b[2] * turn[i][0] + n[2] * turn[i][1]]; if (p[0] === 0) { at[0] = 0; } return to.corner(e > 0 ? at : flip(at), e > 0 ? w : flip(w), extra); })); seen.set(p, q); } return q; };
    for (const [a, b] of rim) { const A = put(a), B = put(b); for (const e of [0, 1]) for (let i = 1; i < way.length; i++) { const q = [A[e][i - 1], B[e][i - 1], B[e][i], A[e][i]]; if (e) q.reverse(); to.index.push(q[0], q[1], q[2], q[0], q[2], q[3]); } }
  };
  const solid = (g: THREE.BufferGeometry, look: Look | null, both = false, hub: [number, number] = [0, 0], tint?: Tint) => {
    const p = g.attributes.position, n = g.attributes.normal, to = tint ? glass : look ? rest : paint, extra = tint ? [[...rgb(tint[0]), tint[1]]] : look ? [...more(look).slice(0, 2), hub] : [[1]];
    for (const e of both ? [1, -1] : [1]) { const from = to.count; for (let i = 0; i < p.count; i++) to.corner([p.getX(i) * e, p.getY(i), p.getZ(i)], [n.getX(i) * e, n.getY(i), n.getZ(i)], extra); const ix = g.index ? Array.from(g.index.array) : Array.from({ length: p.count }, (_, i) => i); for (let i = 0; i < ix.length; i += 3) to.index.push(from + ix[i], from + ix[i + (e > 0 ? 1 : 2)], from + ix[i + (e > 0 ? 2 : 1)]); }
  };
  const block = (w: number, h: number, l: number, r: number, n = near ? 2 : 1) => { const g = new THREE.BoxGeometry(w, h, l, n * 2, n * 2, n * 2), p = g.attributes.position, q = g.attributes.normal, v = new THREE.Vector3(), c = new THREE.Vector3(); if (n === 1) return g; for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const push = (t: number, m: number) => { const u = t / m; return m * Math.sign(u) * Math.min(1, Math.abs(u) ** (1 / 1.7)); }; v.set(push(v.x, w / 2), push(v.y, h / 2), push(v.z, l / 2)); c.set(Math.max(-w / 2 + r, Math.min(w / 2 - r, v.x)), Math.max(-h / 2 + r, Math.min(h / 2 - r, v.y)), Math.max(-l / 2 + r, Math.min(l / 2 - r, v.z))); v.sub(c); if (v.lengthSq() > 1e-10) v.normalize(); q.setXYZ(i, v.x, v.y, v.z); c.addScaledVector(v, r); p.setXYZ(i, c.x, c.y, c.z); } return g; };
  const tube = (p: P3[], r: number, look: Look, both = true, n = 6) => solid(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(p.map((q) => new THREE.Vector3(...q))), near ? Math.max(4, p.length * 2) : Math.ceil(p.length / 2), r, near ? n : 4), look, both);

  // The whole skin, then the openings in it one after another.
  const { net, edge } = lay(s, FINENESS[level]), rail = bent(edge), wide = bent(edge.map(([z, y]) => [z, s.side(y, z), 0.01] as Knot)); let skin = net;
  const take = (g: Fun) => { const c = cut(s, skin, g); skin = c.out; return c; };
  const arch: Fun = (x, y, z) => Math.max(Math.min(...f.axles.map((a) => (y < R ? Math.abs(z - a) : Math.hypot(z - a, y - R)))) - R - f.gap, half - 0.36 - x);
  const wells = take(arch); if (some) { if (near) ribbon(wells.rim, arch, [[0, 0], [0.003, -0.0015], [0.005, -0.006], [0.005, -0.012]], k.black.clad ? PLASTIC : null); ribbon(wells.rim, arch, near ? [[0.005, -0.012], [0.004, -0.06]] : [[0, 0], [0.004, -0.05]], PLASTIC); }

  // Glass. Side windows follow the roof; behind the glass a black frame, seals and pillars.
  const w = k.glass, side: Fun = (x, y, z) => { const top = rail(z) - w.frame, d = smax(smax(y - top, s.belt(z) + 0.022 - y, 0.03), w.end + w.rake * (y - s.belt(z)) - z, 0.05); return Math.max(d, z - k.screen[0] + 0.02, wide(z) * 0.55 - x); };
  const pane = (net: Net, deep: number, tint: Tint | ((p: P3) => Tint)) => { if (some) sheet(net, glass, (p) => { const t = typeof tint === 'function' ? tint(p) : tint; return [[...rgb(t[0]), t[1]]]; }, deep); else sheet(net, rest, more(['#07090a', 0.06, 0]), deep); };
  const s1 = take(side), seal: [number, number][] = [[-0.004, -0.004], [-0.002, -0.001], [0.004, -0.007]], rubber: Look = ['#0b0b0c', 0.75, 0], shown = (n: Net) => pane(n, 0.007, (p) => (p[2] < w.b ? DEEPGLASS : PANE));
  { // Each pillar is left between two cuts, so that it stays whole however wide the net.
    const inset: Fun = (x, y, z) => smax(side(x, y, z) + 0.016, z - k.doors[0] + 0.10, 0.01), a = cut(s, s1.in, inset); sheet(a.out, rest, more(GLOSS), 0.004); if (near) ribbon(a.rim, inset, seal, rubber); let left = a.in;
    for (const [z0, tilt, h] of [[w.b, -0.10, 0.036], ...(w.c == null ? [] : [[w.c, 0.16, 0.022]])]) { const off: Fun = (_x, y, z) => z - z0 - tilt * (y - s.belt(z)), ahead_: Fun = (x, y, z) => h - off(x, y, z), after: Fun = (x, y, z) => h + off(x, y, z), f1 = cut(s, left, ahead_), f2 = cut(s, f1.out, after); shown(f1.in); sheet(f2.out, rest, more(GLOSS), 0.004); left = f2.in; if (near) { ribbon(f1.rim, ahead_, seal, rubber); ribbon(f2.rim, after, seal, rubber); } }
    shown(left); if (some) ribbon(s1.rim, side, [[0, 0], [0.001, -0.004]], GLOSS);
  }
  if (w.chrome && some) ribbon(s1.rim.filter(([a]) => a[1] < s.belt(a[2]) + 0.05 || a[1] > rail(a[2]) - w.frame - 0.02), side, near ? [[-0.009, 0], [-0.008, 0.003], [-0.001, 0.003], [0.001, -0.004]] : [[-0.009, 0.002], [0.002, 0.002]], CHROME);
  const [foot, head] = k.screen, lean = (x: number) => 0.17 * x * x, shield: Fun = (x, y, z) => Math.max(smax(smax(z + lean(x) - foot, head - z - lean(x), 0.02), x - wide(z) + (k === S.van ? 0.055 : 0.046), 0.05), s.belt(z) - 0.12 - y), clearOf: Fun = (x, y, z) => smax(shield(x, y, z) + 0.022, z + lean(x) - foot + 0.05, 0.03);
  const s3 = take(shield), s4 = cut(s, s3.in, clearOf); sheet(s4.out, rest, more(['#040505', 0.06, 0]), 0.003); pane(s4.in, 0.003, PANE); if (some) ribbon(s3.rim, shield, [[0, 0], [0.002, -0.004]], VOID);
  if (k.rear) {
    const [a, b, c] = k.rear, g: Fun = k.lying ? (x, _y, z) => { const q = z - 0.17 * x * x; return smax(smax(a - q, q - b, 0.03), x - c - 0.10 * ((q - b) / (a - b)) , 0.07); } : (x, y, z) => Math.max(smax(smax(a - y, y - b, 0.03), x - c - 0.16 * (b - y), 0.06), z + end - 0.75), inner: Fun = (x, y, z) => g(x, y, z) + 0.03;
    const q = take(g), r = cut(s, q.in, inner); sheet(r.out, rest, more(['#040505', 0.06, 0]), 0.003); pane(r.in, 0.003, DEEPGLASS); if (some) ribbon(q.rim, g, [[0, 0], [0.002, -0.004]], VOID);
  }

  // Lamps: a clear cover over a dark box with lights in it.
  const L = k.lamp, ahead: Fun = (x, y, z) => { const q = end - z, up = L.rise * Math.max(0, q - 0.05); return Math.max(smax(smax(smax(L.lo + up * 0.75 - y, y - L.hi - up, 0.02), L.x + (y - L.lo) * 0.25 - x, 0.02), q - L.back - (y - L.lo) * 0.5, 0.03), 0.4 - z); };
  const h1 = take(ahead); if (!some) sheet(h1.in, rest, more(['#30363a', 0.1, 0.3, 0.8]));
  else {
    sheet(h1.in, glass, [[...rgb(CLEAR[0]), CLEAR[1]]], 0.001); ribbon(h1.rim, ahead, near ? [[0, 0], [0.003, -0.004], [0.008, -0.075]] : [[0, 0], [0.006, -0.06]], ['#0b0c0d', 0.3, 0]); sheet(h1.in, rest, more(['#0d0f10', 0.28, 0.2]), 0.06);
    const at = (x: number, y: number, deep: number): P3 => { const c = s.cast([x, y, end - 0.62], [0, 0, 1]), n = s.normal(...c); return [c[0] - n[0] * deep, c[1] - n[1] * deep, c[2] - n[2] * deep]; }, line = (y: (t: number) => number, a: number, b: number, deep: number) => Array.from({ length: 9 }, (_, i) => { const t = a + ((b - a) * i) / 8, x = L.x + 0.02 + t * (half - 0.16 - L.x); const c = at(x, 0.5 * (L.lo + L.hi), 0), up = L.rise * Math.max(0, end - c[2] - 0.05); return at(x, y(t) + up * 0.85, deep); });
    const tall = L.hi - L.lo, mid = (L.lo + L.hi) / 2, eye = (x: number, r: number) => { const c = at(x, mid, 0), y = mid + L.rise * 0.85 * Math.max(0, end - c[2] - 0.05), [a, , z] = at(x, y, 0.05), put = (g: THREE.BufferGeometry, l: Look) => solid(g.rotateX(Math.PI / 2).translate(a, y, z), l, true), n = near ? 24 : 10;
      put(new THREE.CylinderGeometry(r * 1.18, r * 0.9, 0.035, n, 1, true), REFLECTOR); put(new THREE.TorusGeometry(r * 1.16, 0.0035, 6, n).rotateX(Math.PI / 2).translate(0, 0.017, 0), CHROME); put(new THREE.CylinderGeometry(r * 0.9, r * 0.9, 0.004, n).translate(0, -0.012, 0), ['#1a1d20', 0.2, 0.6]); put(new THREE.SphereGeometry(r * 0.86, n, 8, 0, 6.2832, 0, Math.PI / 2).scale(1, 0.5, 1).translate(0, -0.006, 0), ['#9fb0bb', 0.05, 0.75]); };
    if (L.type === 'twin') { const r = Math.min(0.036, tall * 0.33); eye(L.x + 0.085, r); eye(L.x + 0.185, r); tube(line(() => L.lo + 0.013, 0, 1, 0.018), 0.0055, GLOWWHITE); }
    else if (L.type === 'round') { const r = tall * 0.36; eye(L.x + 0.15, r); const c = at(L.x + 0.15, mid, 0), y = mid + L.rise * 0.85 * Math.max(0, end - c[2] - 0.05), z = at(L.x + 0.15, y, 0.03)[2]; solid(new THREE.TorusGeometry(r * 1.32, 0.006, 6, near ? 32 : 12).translate(L.x + 0.15, y, z), GLOWWHITE, true); }
    else { for (let i = 0; i < 3; i++) eye(L.x + 0.075 + i * 0.075, Math.min(0.026, tall * 0.3)); tube(line(() => L.hi - 0.010, 0, 1, 0.014), 0.0055, GLOWWHITE); }
  }
  const T = k.tail, behind: Fun = (x, y, z) => { const q = z + end, up = T.rise * Math.max(0, q - 0.05); return Math.max(smax(smax(smax(T.lo + up - y, y - T.hi - up * 0.6, 0.02), T.x ? T.x - (y - T.lo) * 0.2 - x : -1, 0.02), q - T.back - (y - T.lo) * 0.3, 0.03), z + 0.6, T.back < 0.2 ? half * 0.86 - x : -1); };
  const h2 = take(behind); if (!some) sheet(h2.in, rest, more(['#5c0608', 0.16, 0, 2]));
  else {
    sheet(h2.in, glass, [[...rgb('#2c0204'), 0.42]], 0.001); ribbon(h2.rim, behind, [[0, 0], [0.003, -0.003], [0.005, -0.035]], ['#100204', 0.3, 0]); sheet(h2.in, rest, more(DEEP), 0.03);
    const at = (x: number, y: number, deep: number): P3 => { const c = s.cast([x, y, 0.62 - end], [0, 0, -1]), n = s.normal(...c); return [c[0] - n[0] * deep, c[1] - n[1] * deep, c[2] - n[2] * deep]; }, x0 = T.x + 0.025, x1 = half - 0.115, run = (y: number, a = x0, b = x1) => Array.from({ length: 9 }, (_, i) => { const x = a + ((b - a) * i) / 8, c = at(x, y, 0), up = T.rise * Math.max(0, c[2] + end - 0.05); return at(x, y + up * 0.8, 0.014); });
    if (T.type === 'loop') { tube(run(T.lo + 0.024), 0.007, GLOWRED); tube(run(T.hi - 0.024), 0.007, GLOWRED); tube([at(x0, T.lo + 0.024, 0.014), at(x0 - 0.01, (T.lo + T.hi) / 2, 0.014), at(x0 - 0.018, T.hi - 0.024, 0.014)], 0.007, GLOWRED); tube(run((T.lo + T.hi) / 2, x0 + 0.05, x1 - 0.04), 0.012, AMBER); }
    else if (T.type === 'bar') { tube(run((T.lo + T.hi) / 2 + 0.012, T.x ? x0 : 0, x1), 0.009, GLOWRED); if (T.x) { tube(run(T.lo + 0.022, x0 + 0.02, x0 + 0.13), 0.009, ['#b9bcbc', 0.2, 0.3]); tube(run(T.lo + 0.022, x0 + 0.16, x1), 0.009, AMBER); } }
    else { const x = (Math.max(T.x, 0.5) + half - 0.10) / 2; for (const [t, l] of [[0.80, GLOWRED], [0.5, AMBER], [0.2, ['#b9bcbc', 0.2, 0.3]]] as [number, Look][]) { const y = T.lo + (T.hi - T.lo) * t, p = at(x, y, 0.024), r = Math.min(0.045, (T.hi - T.lo) * 0.13, (half - 0.09 - T.x) * 0.45); solid(new THREE.CylinderGeometry(r, r * 0.8, 0.012, near ? 24 : 10).rotateX(-Math.PI / 2).translate(...p), l, true); } }
  }

  // Openings in the nose.
  const hole = (o: { top: number; foot: number; lo: number; hi: number; bars: number }, frame: Look, thick: number) => {
    const g: Fun = (x, y, z) => { const t = (y - o.lo) / (o.hi - o.lo); return Math.max(smax(smax(o.lo - y, y - o.hi, 0.02), x - o.foot - (o.top - o.foot) * t, 0.035), 0.5 - z); }, c = take(g); if (!some) { sheet(c.in, rest, more(VOID)); return; }
    ribbon(c.rim, g, near ? [[-0.001, 0], [0.001, thick * 0.6], [thick, thick * 0.7], [thick * 1.6, -0.004], [thick * 1.6, -0.05]] : [[0, 0.002], [thick * 1.5, 0.001], [thick * 1.5, -0.05]], frame); sheet(c.in, rest, more(o.bars || near ? VOID : ['#0b0c0d', 0.5, 0]), 0.055);
    const blade = (y: number, tall: number, deep: number, look: Look) => { const p: P3[] = []; const m0 = near ? 14 : 6; for (let i = 0; i <= m0; i++) { const x = (o.top + 0.06) * (i / m0), q = s.cast([x, y, end - 0.62], [0, 0, 1]); if (g(...q) < -0.004) p.push(q); } const G = new THREE.BufferGeometry(), v: number[] = [], ix: number[] = []; p.forEach((q, i) => { const m = s.normal(...q); for (const [u, d] of [[-tall, deep + 0.03], [-tall * 0.6, deep], [tall * 0.6, deep], [tall, deep + 0.03]]) v.push(q[0] - m[0] * d, q[1] + u, q[2] - m[2] * d); if (i) for (let j = 0; j < 3; j++) { const a = (i - 1) * 4 + j, b = i * 4 + j; ix.push(a, b, b + 1, a, b + 1, a + 1); } }); if (p.length < 2) return; G.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); G.setIndex(ix); G.computeVertexNormals(); solid(G, look, true); };
    if (o.bars) for (let i = 0; i < o.bars; i++) blade(o.lo + ((o.hi - o.lo) * (i + 0.5)) / o.bars, Math.min(0.012, (o.hi - o.lo) / o.bars * 0.22), 0.012, frame === CHROME && o.bars < 4 ? SATIN : ['#0c0d0e', 0.3, 0]);
    else if (near) { for (let y = o.lo + 0.012; y < o.hi; y += 0.02) blade(y, 0.0025, 0.02, ['#101112', 0.35, 0]); for (let x = 0.015; x < o.top; x += 0.03) { const a = s.cast([x, o.lo + 0.01, end - 0.62], [0, 0, 1]), b = s.cast([x, o.hi - 0.01, end - 0.62], [0, 0, 1]); if (g(...a) < 0 && g(...b) < 0) tube([[a[0], a[1], a[2] - 0.022], [b[0], b[1], b[2] - 0.022]], 0.003, ['#101112', 0.35, 0], true, 4); } }
  };
  if (k.grille) hole(k.grille, k.grille.frame === 'chrome' ? CHROME : GLOSS, 0.008); hole(k.mouth, PLASTIC, 0.004);
  if (k.vent) { const [a, b, c, d] = k.vent, g: Fun = (x, y, z) => Math.max(smax(smax(c - y, y - d, 0.02), smax(a - x, x - b - (y - c) * 0.2, 0.02), 0.03), 0.5 - z), q = take(g); if (some) ribbon(q.rim, g, [[0, 0], [0.004, -0.004], [0.010, -0.035]], GLOSS); sheet(q.in, rest, more(VOID), some ? 0.035 : 0); }

  // Bare plastic: under the ends, along the sills and round the arches; and the strip at the foot of the windscreen.
  const low: Fun = (_x, y, z) => { const t = ease(end - 0.75, end - 0.35, z), u = ease(0.75 - end, 0.35 - end, z), sill = k.black.clad ?? s.low(z) + 0.022; return y - (sill + (k.black.front - sill) * t + (k.black.rear - sill) * u); };
  const plastic: Fun = k.black.clad ? (x, y, z) => Math.min(low(x, y, z), arch(x, y, z) - (k === S.van ? 0.012 : 0.052)) : low, p1 = take(plastic); sheet(p1.in, rest, more(PLASTIC), some && k.black.clad ? -0.004 : 0); if (near) ribbon(p1.rim, plastic, k.black.clad ? [[-0.001, 0], [0.001, 0.004]] : [[-0.002, 0], [0, -0.004], [0.002, 0]], k.black.clad ? PLASTIC : VOID);
  const cowl: Fun = (x, y, z) => Math.max(z + lean(x) - foot - 0.055, foot - 0.2 - z, x - wide(z) + 0.05, s.belt(z) - 0.2 - y), p2 = take(cowl); sheet(p2.in, rest, more(PLASTIC), 0.006); if (some) ribbon(p2.rim, cowl, [[0, 0], [0.002, -0.007]], VOID);
  sheet(skin, paint, [[0]]);

  // Underneath, and the wheel wells.
  { const z: number[] = Array.from({ length: near ? 24 : 9 }, (_, i, l = near ? 24 : 9) => -end + 0.12 + ((2 * end - 0.24) * i) / (l - 1)), v: number[] = [], ix: number[] = []; z.forEach((q, i) => { const y = s.low(q) + 0.012; let x = Math.min(s.side(y, q), half) - 0.03 - 0.28 * ease(end - 0.5, end, Math.abs(q)); if (f.axles.some((a) => Math.abs(q - a) < R + f.gap)) x = half - 0.34; v.push(-x, y, q, x, y, q); if (i) ix.push(i * 2 - 2, i * 2, i * 2 - 1, i * 2 - 1, i * 2, i * 2 + 1); }); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); for (let i = 0; i < ix.length; i += 3) { const t = ix[i]; ix[i] = ix[i + 1]; ix[i + 1] = t; } g.setIndex(ix); g.computeVertexNormals(); if (g.attributes.normal.getY(0) > 0) { for (let i = 0; i < ix.length; i += 3) { const t = ix[i]; ix[i] = ix[i + 1]; ix[i + 1] = t; } g.setIndex(ix); g.computeVertexNormals(); } solid(g, VOID); }
  for (const a of f.axles) {
    const r = R + f.gap + 0.006, seg = near ? 24 : 9, x0 = half - 0.34, x1 = s.side(R * 1.5, a) - 0.02, v: number[] = [], nn: number[] = [], ix: number[] = []; for (let i = 0; i <= seg; i++) { const t = -0.35 + ((Math.PI + 0.7) * i) / seg, c = Math.cos(t), q = Math.sin(t); for (const x of [x0, x1]) { v.push(x, R + q * r, a + c * r); nn.push(0, -q, -c); } if (i) { const j = i * 2; ix.push(j - 2, j - 1, j, j, j - 1, j + 1); } }
    const from = v.length / 3; v.push(x0, R, a); nn.push(1, 0, 0); for (let i = 0; i <= seg; i++) { v.push(x0, v[i * 6 + 1], v[i * 6 + 2]); nn.push(1, 0, 0); if (i) ix.push(from, from + i, from + i + 1); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nn, 3));
    for (let i = 0; i < ix.length; i += 3) { const [A, B, C] = [0, 1, 2].map((m) => new THREE.Vector3(...(v.slice(ix[i + m] * 3, ix[i + m] * 3 + 3) as P3))), n = B.sub(A).cross(C.sub(A)); if (n.x * nn[ix[i] * 3] + n.y * nn[ix[i] * 3 + 1] + n.z * nn[ix[i] * 3 + 2] < 0) { const t = ix[i + 1]; ix[i + 1] = ix[i + 2]; ix[i + 2] = t; } } g.setIndex(ix); solid(g, VOID, true);
    wheel(a, x1 + 0.006, level, k, solid, block);
  }
  if (!some) {
    for (const e of [1, -1]) { const y = k.plate[e > 0 ? 0 : 1], q = s.cast([0.2, y, e * (end - 0.62)], [0, 0, e]); solid(new THREE.BoxGeometry(0.44, 0.10, 0.03).translate(0, y, q[2]), ['#a9aaa8', 0.4, 0]); }
    { const z = foot - 0.38, y = s.belt(z) + (kind === 'van' ? 0.18 : 0.095); solid(new THREE.BoxGeometry(0.21, kind === 'van' ? 0.22 : 0.12, 0.12).translate(s.side(s.belt(z), z) + 0.16, y, z), null, true); }
    if (k.sign) solid(block(0.30, 0.13, 0.14, 0.03).translate(0, s.roof(0, 0) + 0.07, 0), ['#e8c21c', 0.4, 0, 1]); return { paint: paint.bulk(), rest: rest.bulk(), glass: glass.bulk() }; }

  // Inside: lining, dashboard, seats and steering wheel.
  const van = kind === 'van', lined = lay(s, { front: 3, corner: 4, side: near ? 24 : 16, rows: near ? 10 : 7, lid: 3, rim: [0.06, 0.02] }).net, inside: Fun = (x, y, z) => Math.min(side(x, y, z), shield(x, y, z), 9), room: Fun = (_x, y, z) => Math.max(0.36 - y, z - foot - 0.06, (van ? 0.3 : -end + 0.2) - z);
  let inner = cut(s, lined, room).in; inner = cut(s, inner, inside).out; if (k.rear) { const [a, b, c] = k.rear; inner = cut(s, inner, k.lying ? (x, _y, z) => Math.max(a - z, z - b, x - c) : (x, y, z) => Math.max(a - y, y - b, x - c, z + end - 0.7)).out; }
  sheet(inner, rest, (p) => more(p[1] > s.belt(p[2]) + 0.16 ? LINING : CLOTH), 0.032, true);
  const be = s.belt(0), floor = be - 0.62, ax = half * 0.42, seat = (x: number, z: number, wide: number, both: boolean, rests: number[]) => { const b = block(wide, 0.56, 0.13, 0.055); b.rotateX(-0.20).translate(x, floor + 0.50, z); solid(b, CLOTH, both); solid(block(wide, 0.16, 0.50, 0.06).translate(x, floor + 0.20, z + 0.28), CLOTH, both); for (const r of rests) solid(block(0.25, 0.17, 0.10, 0.045).translate(x + r, floor + 0.88, z - 0.09), CLOTH, both); };
  seat(ax, w.b === 9 ? 0.52 : w.b - 0.12, 0.50, true, [0]); if (!van) seat(0, k.lying ? w.b - 0.93 : Math.max(w.b - 1.03, w.end + 0.16), half * 1.42, false, [-half * 0.42, 0, half * 0.42]);
  else solid(new THREE.BoxGeometry(half * 1.5, 1.45, 0.03).translate(0, 1.08, 0.33), LINING);
  solid(block(half * 1.62, 0.24, 0.42, 0.07).translate(0, be - 0.13, foot - 0.40), DASH); solid(block(0.34, 0.15, 0.24, 0.05).translate(ax, be - 0.005, foot - 0.50), DASH); solid(new THREE.BoxGeometry(half * 1.7, 0.02, foot + end - 0.5).translate(0, floor + 0.05, (foot - end + 0.1) / 2), CLOTH); solid(new THREE.BoxGeometry(0.26, 0.15, 0.012).rotateX(-0.2).translate(0, be + 0.02, foot - 0.60), ['#0a1016', 0.08, 0]);
  solid(new THREE.TorusGeometry(0.182, 0.015, near ? 8 : 5, near ? 32 : 14).rotateX(-0.42).translate(ax, be - 0.02, foot - 0.74), DASH); solid(block(0.15, 0.10, 0.05, 0.02).rotateX(-0.42).translate(ax, be - 0.025, foot - 0.735), DASH); solid(new THREE.BoxGeometry(0.34, 0.028, 0.012).rotateX(-0.42).translate(ax, be - 0.015, foot - 0.735), DASH);
  solid(block(0.22, 0.065, 0.03, 0.014).translate(0, s.roof(0, head) - 0.11, head + 0.10), DASH);

  // Mirrors.
  { const z = foot - 0.36 - (van ? 0.12 : 0), y = s.belt(z) + (van ? 0.18 : 0.095), x = s.side(s.belt(z) - 0.02, z), tall = van ? 0.235 : 0.135, wideM = van ? 0.19 : 0.225, cx = x + 0.055 + wideM / 2, shell = block(wideM, tall, 0.15, 0.052, near ? 4 : 2), p = shell.attributes.position; for (let i = 0; i < p.count; i++) { const u = p.getX(i) / wideM + 0.5, v = p.getZ(i) / 0.15 + 0.5; p.setZ(i, p.getZ(i) * (1 - 0.28 * u) - 0.02 * u); p.setY(i, p.getY(i) * (1 - 0.20 * v) + 0.010 * u); } shell.computeVertexNormals();
    solid(shell.translate(cx, y, z), null, true); solid(block(wideM * 0.92, tall * 0.76, 0.03, 0.012).translate(cx, y, z - 0.078), GLOSS, true); solid(block(wideM * 0.84, tall * 0.66, 0.008, 0.003).translate(cx, y, z - 0.094), ['#aeb6bc', 0.04, 1], true);
    solid(block(0.13, 0.034, 0.075, 0.015).translate(x + 0.03, y - tall * 0.42, z), GLOSS, true); solid(block(wideM * 0.62, 0.008, 0.012, 0.003).rotateY(0.19).translate(cx + 0.02, y - 0.002, z + 0.0475), AMBER, true); }
  // Handles.
  for (const d of van ? [k.doors[1]] : k.doors.slice(1)) { const z = d + 0.13, y = k.handle + (s.fold(z) - s.fold(0)) + 0.0, x = s.side(y, z), g = block(0.020, 0.026, 0.20, 0.009), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const t = p.getZ(i) / 0.1; p.setX(i, p.getX(i) + 0.022 * (1 - t * t * t * t) + x + (s.side(y, z + p.getZ(i)) - x)); p.setY(i, p.getY(i) + y); p.setZ(i, p.getZ(i) + z); } g.computeVertexNormals(); solid(g, null, true); if (near && !van && d === k.doors[1]) solid(new THREE.CylinderGeometry(0.007, 0.007, 0.004, 10).rotateZ(Math.PI / 2).translate(s.side(y, z + 0.125) + 0.001, y, z + 0.125), SATIN); }
  // Plates, emblems.
  [1, -1].forEach((e) => {
    const y = k.plate[e > 0 ? 0 : 1], q = s.cast([0, y, e * (end - 0.62)], [0, 0, e]), side_ = s.cast([0.24, y, e * (end - 0.62)], [0, 0, e]), n = s.normal(...q), tilt = Math.atan2(n[1], Math.abs(n[2])), z = Math.max(Math.abs(q[2]), Math.abs(side_[2])) + 0.008, put = (g: THREE.BufferGeometry, l: Look, bar?: number) => { g.rotateX(-tilt); if (e < 0) g.rotateY(Math.PI); solid(g.translate(0, y, e * z), l, false, bar == null ? undefined : [bar, -1]); };
    put(block(0.462, 0.116, 0.014, 0.004), PLASTIC); put(new THREE.BoxGeometry(0.442, 0.098, 0.003).translate(0, 0, 0.0075), ['#dcddd8', 0.4, 0]); put(new THREE.BoxGeometry(0.036, 0.098, 0.003).translate(-0.203, 0, 0.0082), ['#133a86', 0.4, 0]);
    // Every stroke of every place is there; the shader keeps those that the plate of this car needs.
    for (let i = 0; i < 6; i++) { const x = -0.135 + i * 0.056 + (i > 2 ? 0.03 : 0); Object.values(BARS).forEach(([bw, bh, dx, dy], b) => put(new THREE.PlaneGeometry(bw, bh).translate(x + dx, dy, 0.0095), ['#101010', 0.6, 0], i * 8 + b)); }
    if (near) { const em = e > 0 ? (k.grille ? k.grille.hi + 0.045 : k.lamp.hi - 0.01) : k.plate[1] + (k.lying ? 0.13 : 0.155), c = s.cast([0, em, e * (end - 0.62)], [0, 0, e]), m = s.normal(...c), t = Math.atan2(m[1], Math.abs(m[2])), set = (g: THREE.BufferGeometry, l: Look) => { g.rotateX(-t); if (e < 0) g.rotateY(Math.PI); solid(g.translate(0, c[1], c[2]), l); }; if (!(e < 0 && T.x === 0)) { set(new THREE.TorusGeometry(0.031, 0.0045, 8, 32), CHROME); set(new THREE.CylinderGeometry(0.029, 0.029, 0.004, 28).rotateX(Math.PI / 2), GLOSS); set(new THREE.BoxGeometry(0.056, 0.006, 0.008), CHROME); } }
  });
  // Reflectors, exhaust, wipers, roof rails, aerial.
  { const y = k.black.rear + 0.05, p = s.cast([half - 0.24, y, 0.62 - end], [0, 0, -1]), n = s.normal(...p); solid(block(0.15, 0.022, 0.012, 0.004).rotateY(Math.atan2(n[0], n[2]) + Math.PI).translate(p[0], p[1], p[2]), RED, true); }
  if (k.pipe) { const y = k.black.rear - 0.045, z = s.cast([half - 0.33, y, 0.62 - end], [0, 0, -1])[2]; solid(block(0.13, 0.055, 0.05, 0.02).translate(half - 0.33, y, z + 0.012), CHROME, true); solid(block(0.11, 0.038, 0.05, 0.016).translate(half - 0.33, y, z + 0.0095), VOID, true); }
  if (near) {
    const on = (x: number, z: number, up: number): P3 => [x, s.roof(Math.abs(x), z) + up, z]; for (const [a, b] of [[0.56, -0.04], [-0.06, -0.58]]) { const P = [0, 0.25, 0.5, 0.75, 1].map((t) => { const x = a + (b - a) * t; return on(x, foot - 0.012 - lean(x) - 0.03 * t, 0.012); }); tube(P, 0.0065, GLOSS, false, 5); tube([on(b, foot + 0.03 - lean(b), 0.004), on(b + (a - b) * 0.2, foot + 0.005 - lean(b), 0.026), P[2]], 0.007, GLOSS, false, 5); }
    if (k.rear && !k.lying) { const [a] = k.rear, q = (x: number, y: number): P3 => { const c = s.cast([Math.abs(x), y, 0.75 - end], [0, 0, -1]); return [x, y, c[2] - 0.014]; }; tube([q(0, a - 0.01), q(0.12, a + 0.03), q(0.34, a + 0.035)], 0.007, GLOSS, false, 5); }
  }
  if (k.rails) { const a = head - 0.24, b = 0.36 - end + (f.tail[f.tail.length - 1][1]), P: P3[] = [], n = 13; for (let i = 0; i < n; i++) { const t = i / (n - 1), z = a + (b - a) * t, x = wide(z) - 0.075; P.push([x, s.roof(x, z) - 0.004 + 0.034 * Math.min(1, 10 * t, 10 * (1 - t)), z]); } tube(P, 0.012, k.rails === 'chrome' ? SATIN : PLASTIC, true, near ? 8 : 5); }
  if (!van) { const z = 0.45 - end + f.tail[f.tail.length - 1][1] + (k.lying ? 0.95 : 0), g = new THREE.SphereGeometry(1, 14, 8, 0, 6.2832, 0, Math.PI / 2).scale(0.020, 0.052, 0.075), p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) - p.getY(i) * 0.9); g.computeVertexNormals(); solid(g.translate(0, s.roof(0, z) - 0.003, z), null); }
  if (k.sign) { const y = s.roof(0, 0.05); solid(block(0.34, 0.13, 0.13, 0.03).translate(0, y + 0.085, 0.05), ['#e9c51f', 0.35, 0, 1]); solid(block(0.36, 0.022, 0.16, 0.01).translate(0, y + 0.012, 0.05), PLASTIC); for (const e of [1, -1]) [...'TAKSI'].forEach((m, i) => { for (const b of LETTERS[m]) solid(new THREE.BoxGeometry(b[2], b[3], 0.003).rotateZ(b[4] ?? 0).translate(-0.108 + i * 0.054 + b[0], b[1], 0.0665).rotateY(e > 0 ? 0 : Math.PI).translate(0, y + 0.088, 0.05), ['#0c0c0c', 0.5, 0]); }); }
  return { paint: paint.bulk(), rest: rest.bulk(), glass: glass.bulk() };
}
const LETTERS: Record<string, number[][]> = { T: [[0, 0.026, 0.04, 0.01], [0, 0, 0.01, 0.06]], A: [[-0.010, 0, 0.01, 0.062, -0.28], [0.010, 0, 0.01, 0.062, 0.28], [0, -0.010, 0.024, 0.009]], K: [[-0.014, 0, 0.01, 0.06], [0.004, 0.014, 0.01, 0.036, -0.75], [0.004, -0.014, 0.01, 0.036, 0.75]], S: [[0, 0.026, 0.034, 0.009], [0, 0, 0.034, 0.009], [0, -0.026, 0.034, 0.009], [-0.013, 0.013, 0.009, 0.03], [0.013, -0.013, 0.009, 0.03]], I: [[0, 0, 0.01, 0.06]] };

/** Strokes of the characters on a number plate: width, height and place; and which of them make up each character. */
const BARS: Record<string, [number, number, number, number]> = { a: [0.036, 0.009, 0, 0.028], b: [0.009, 0.034, 0.0135, 0.0145], c: [0.009, 0.034, 0.0135, -0.0145], d: [0.036, 0.009, 0, -0.028], e: [0.009, 0.034, -0.0135, -0.0145], f: [0.009, 0.034, -0.0135, 0.0145], g: [0.03, 0.009, 0, 0] };
const STROKES: Record<string, string> = { A: 'abcefg', C: 'afed', E: 'afged', F: 'afge', H: 'fbgec', J: 'bcde', L: 'fed', P: 'abfge', U: 'fbecd', 1: 'bc', 2: 'abged', 3: 'abgcd', 4: 'fgbc', 5: 'afgcd', 6: 'afgecd', 7: 'abc', 8: 'abcdefg', 9: 'abfgcd' };
/** The strokes of each letter, then each digit, as bits. */
export const MARKS = Object.keys(STROKES).sort((a, b) => Number(a > '9') === Number(b > '9') ? (a < b ? -1 : 1) : a > '9' ? -1 : 1).map((k) => Object.keys(BARS).reduce((n, b, i) => n + (STROKES[k].includes(b) ? 1 << i : 0), 0));
export const LETTERS_ON_PLATES = Object.keys(STROKES).filter((k) => k > '9').length;

type Solid = (g: THREE.BufferGeometry, look: Look | null, both?: boolean, hub?: [number, number]) => void;
/** Tyre, rim, brake; `x` is where the outer side stands. What turns is marked with its axle, for the shader. */
function wheel(z: number, x: number, level: number, k: Style, solid: Solid, block: (w: number, h: number, l: number, r: number) => THREE.BufferGeometry) {
  const R = k.form.wheel, W = k.form.tyre, near = level === 0, seg = [44, 16, 12][level], r = R * 0.675, mid = x - W / 2, hub: [number, number] = [z, R]; // turned about x, outer side at positive u
  const put = (g: THREE.BufferGeometry, look: Look, turns = true) => solid(g.rotateZ(-Math.PI / 2).translate(mid, R - 0.004, z), look, true, turns ? hub : [0, 0]), turned = (p: [number, number][], look: Look) => put(new THREE.LatheGeometry(p.map(([a, u]) => new THREE.Vector2(a, u)), seg), look), h = W / 2;
  if (level === 2) { turned([[R * 0.6, -h], [R * 0.97, -h], [R, 0], [R * 0.97, h], [r, h]], TYRE); turned([[r, h - 0.004], [r * 0.9, h - 0.02], [0.001, h - 0.03]], k.rim.look); return; }
  const groove = near ? [-0.45, 0, 0.45].flatMap((u): [number, number][] => [[R, h * u - 0.006], [R - 0.007, h * u - 0.004], [R - 0.007, h * u + 0.004], [R, h * u + 0.006]]) : [];
  turned([[r - 0.012, -h + 0.02], [r, -h + 0.008], ...(near ? [[R * 0.80, -h - 0.004]] as [number, number][] : []), [R * 0.93, -h], [R * 0.985, -h + 0.016], [R - 0.001, -h + 0.035], ...groove, [R - 0.001, h - 0.035], [R * 0.985, h - 0.016], ...(near ? [[R * 0.955, h - 0.005]] as [number, number][] : []), ...(near ? [[R * 0.935, h - 0.0005], [R * 0.93, h - 0.003], [R * 0.90, h - 0.001]] as [number, number][] : []), [R * 0.86, h + 0.004], ...(near ? [[R * 0.79, h + 0.005], [r + 0.012, h - 0.001], [r + 0.004, h - 0.003]] as [number, number][] : []), [r - 0.002, h - 0.010]], TYRE);
  // Rim: a rounded lip, the barrel, spokes that dip towards the hub.
  const q = k.rim, lip: Look = q.look, dip = q.cover ? 0.012 : 0.030;
  turned(near ? [[r + 0.005, h - 0.006], [r + 0.006, h - 0.001], [r + 0.001, h + 0.002], [r - 0.008, h - 0.002], [r - 0.013, h - 0.012], [r - 0.016, h - 0.05], [r - 0.03, -h + 0.03]] : [[r + 0.005, h - 0.004], [r - 0.008, h - 0.001], [r - 0.016, h - 0.04], [r - 0.03, -h + 0.03]], lip); turned([[r - 0.03, -h * 0.6], [0.02, -h * 0.6]], VOID);
  if (near) { turned([[r * 0.80, h - 0.085], [r * 0.805, h - 0.078], [r * 0.80, h - 0.071], [r * 0.42, h - 0.070]], STEEL); turned([[r * 0.42, h - 0.070], [r * 0.40, h - 0.045], [0.03, h - 0.045]], ['#3a3d3f', 0.5, 0.7]); put(block(0.075, 0.075, 0.17, 0.02).translate(-r * 0.66, h - 0.080, 0), ['#26282a', 0.5, 0.3], false); }
  else turned([[r * 0.8, h - 0.075], [0.01, h - 0.07]], ['#303335', 0.45, 0.6]);
  const v: number[] = [], ix: number[] = [], steps = near ? 6 : 2, spoke = (turn: number, off: number, fan: number) => { // a strip with bevelled edges
    for (let i = 0; i <= steps; i++) { const t = i / steps, a = r * 0.13 + (r * 0.985 - r * 0.13) * t, half = (q.cover ? 0.014 + 0.018 * t : 0.017 - 0.006 * Math.sin(Math.PI * Math.min(1, t * 1.05)) + 0.007 * t * t) * q.wide * (q.pair ? 0.62 : 1), up = h - 0.010 - dip * (1 - t) ** 1.6 - 0.004 * t, w = turn + q.twist * t, c = Math.cos(w), s = Math.sin(w), m = off * (0.012 + fan * t);
      const from = v.length / 3; for (const [e, y] of [[-1, -0.030], [-1, -0.006], [-0.72, 0], [0.72, 0], [1, -0.006], [1, -0.030]]) { const b = m + e * half; v.push(a * c - b * s, up + y, a * s + b * c); } if (i) for (let j = 0; j < 5; j++) { const A = from - 6 + j, B = from + j; ix.push(A, A + 1, B, B, A + 1, B + 1); } } };
  for (let i = 0; i < q.n; i++) for (const o of q.pair ? [-1, 1] : [0]) spoke((i / q.n) * Math.PI * 2 + 0.3, o, 0.036);
  let g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.setIndex(ix); g = g.toNonIndexed(); g.computeVertexNormals(); put(g, q.look); 
  turned([[r * 0.24, h - 0.055], [r * 0.24, h - 0.042], [r * 0.20, h - 0.012 - dip], [r * 0.135, h - 0.008 - dip]], q.look); turned([[r * 0.135, h - 0.008 - dip], [r * 0.125, h - 0.003 - dip], [0.001, h - 0.002 - dip]], q.cover ? q.look : ['#1b1d1f', 0.25, 0.3]);
  if (near) for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2; put(new THREE.CylinderGeometry(0.0085, 0.0085, 0.012, 8).translate(Math.cos(a) * r * 0.185, h - 0.010 - dip, Math.sin(a) * r * 0.185), ['#2b2d2f', 0.3, 0.8]); }
}

/** Lines pressed or cut into the sheet metal, as distances to outlines in four views: side, front, back, top. */
export const LINES = { w: 512, h: 208, long: 5.2, high: 2.1, wide: 1.1, reach: 0.04 };
export function carLinesMap(kind: CarKind): Uint8Array {
  const { w, h, long, high, wide: across, reach } = LINES, k = STYLES[kind], f = k.form, s = new Skin(f), { end, half } = s, out = new Uint8Array(w * h * 16).fill(255), R = f.wheel, van = kind === 'van', rail = bent(lay(s, { front: 2, corner: 2, side: 40, rows: 6, lid: 1, rim: [0.05, 0.01] }).edge);
  type Poly = [number, number][]; const put = (view: number, channel: number, poly: Poly, round: number, u: (i: number) => number, v: (j: number) => number, dx: number, dy: number) => {
    const xs = poly.map((p) => p[0]), ys = poly.map((p) => p[1]), a = Math.min(...xs) - reach - round, b = Math.max(...xs) + reach + round, c = Math.min(...ys) - reach - round, d = Math.max(...ys) + reach + round;
    for (let j = 0; j < h; j++) { const y = v(j); if (y < c || y > d) continue; for (let i = 0; i < w; i++) { const x = u(i); if (x < a || x > b) continue; const o = ((view * h + j) * w + i) * 4 + channel, q = Math.max(0, Math.min(255, Math.round((0.5 + (sdf(poly, x, y) - round) / (2 * reach)) * 255))); if (Math.abs(q - 127.5) < Math.abs(out[o] - 127.5) || q === 0) out[o] = q; } } void dx; void dy;
  };
  const Z = (i: number) => ((i + 0.5) / w - 0.5) * long, Y = (j: number) => ((j + 0.5) / h) * high, X = (i: number) => ((i + 0.5) / w) * across, Xt = (j: number) => ((j + 0.5) / h) * across;
  const sideways = (c: number, p: Poly, r = 0.03) => put(0, c, p, r, Z, Y, 0, 0), [d0, d1, d2] = k.doors, g = k.glass, r = 0.03, sill = (z: number) => s.low(z) + (k.black.clad ? k.black.clad - s.low(0) + 0.02 : 0.075), above = (z: number) => rail(z) - g.frame + 0.016, tilt = (z: number, y: number) => z - 0.10 * Math.max(0, y - s.belt(z));
  // Front door: from the foot of the pillar, along the roof, down behind the window; then the rear door, whose edge runs round the wheel.
  { const p: Poly = [[d0 - r, sill(d0) + r], [d0 - r, s.belt(d0) - 0.02]]; const from = k.screen[0] - 0.12, top = (z: number) => above(z) - r; for (let z = Math.min(d0 - r, from); z > d1 + 0.02; z -= 0.08) if (top(z) > s.belt(z)) p.push([z, top(z)]); p.push([tilt(d1, above(d1)) + r, top(d1)], [d1 + r, s.belt(d1)], [d1 + r, sill(d1) + r]); sideways(0, p); }
  if (!van) { const a = f.axles[1], q = R + f.gap + 0.055 + r, p: Poly = [[d1 - r, sill(d1) + r], [d1 - r, s.belt(d1)], [tilt(d1, above(d1)) - r, above(d1) - r]], zt = g.c != null ? d2 + 0.03 : d2 - 0.12; for (let z = d1 - 0.1; z > zt + r; z -= 0.08) p.push([z, above(z) - r]); p.push([zt + r + 0.02, above(zt) - r], [d2 + r - 0.03, s.belt(d2) - 0.05], [d2 + r - 0.03, Math.max(R + q * 0.72, 0.6)]); for (let t = 0.75; t > -0.05; t -= 0.13) { const z = a + Math.cos(t) * q, y = R + Math.sin(t) * q; if (y > sill(z) + r && z > d2 - 0.04) p.push([z, y]); } p.push([Math.max(a + q, d2 + r - 0.03), sill(a + q) + r]); sideways(1, p); }
  else { sideways(1, [[d1 - r, 0.40 + r], [d1 - r, 1.80], [d2 + r, 1.80], [d2 + r, 0.40 + r]]); sideways(2, [[d2 - 0.12, 1.00], [d2 - 0.12, 1.012], [-2.2, 1.012], [-2.2, 1.0]], 0.002); sideways(2, [[d2 - 0.14, 1.24], [d2 - 0.14, 1.68], [-2.2, 1.68], [-2.2, 1.24]], 0.05); sideways(3, [[d1 - 0.16, 1.24], [d1 - 0.16, 1.66], [d2 + 0.16, 1.66], [d2 + 0.16, 1.24]], 0.04); }
  // Fuel flap; where the bumpers meet the wings.
  { const z = f.axles[1] - 0.16, y = R * 2 + f.gap + 0.13, q = 0.045; if (!van) sideways(2, [[z - q, y - q], [z + q, y - q], [z + q, y + q], [z - q, y + q]], 0.022); else sideways(0, [[d1 - 0.12, 0.70], [d1 - 0.03, 0.70], [d1 - 0.03, 0.79], [d1 - 0.12, 0.79]].map(([m, n]) => [m - 0.10, n]) as Poly, 0.02);
    const L = k.lamp, T = k.tail, za = f.axles[0] + (R + f.gap) * 0.80, ya = R + (R + f.gap) * 0.60, zl = end - L.back + 0.03, yl = L.lo + L.rise * 0.75 * (L.back - 0.08) + 0.004; sideways(2, [[za - 0.08, ya - 0.02], [za, ya], [zl, yl], [end + 0.2, yl], [end + 0.2, 0], [za - 0.08, 0]], 0.001);
    const zb = f.axles[1] - (R + f.gap) * 0.80, zt = T.back - end - 0.03, yt = T.back < 0.2 ? k.gate.lo : T.lo + T.rise * (T.back - 0.08) - 0.002; sideways(2, [[zb + 0.08, ya - 0.02], [zb, ya], [Math.min(zt, zb - 0.05), Math.min(yt, k.gate.lo + 0.14)], [-end - 0.2, Math.min(yt, k.gate.lo + 0.14)], [-end - 0.2, 0], [zb + 0.08, 0]], 0.001); }
  // Front: the edge of the bonnet over bumper and lamps. Back: tailgate over the bumper. Top: sides of the bonnet, boot lid.
  { const y = k.lamp.hi + 0.012; put(1, 0, [[-1, 0], [-1, y], [k.lamp.x + 0.06, y], [1.3, y + 0.05], [1.3, 0]], 0.001, X, Y, 0, 0); }
  { const { half: a, lo, hi } = k.gate, b = k.rear && !k.lying ? k.rear[2] + 0.035 : a, foot = k.rear && !k.lying ? b + 0.16 * (k.rear[1] - k.rear[0]) : a; if (van) { put(2, 0, [[0, lo + r], [a - r, lo + r], [a - r - 0.02, hi - r], [0, hi - r]], r, X, Y, 0, 0); put(2, 2, [[0.10, 1.2], [0.62, 1.2], [0.60, 1.66], [0.10, 1.66]], 0.05, X, Y, 0, 0); } else { put(2, 0, [[-1, lo + r], [a - r - 0.04, lo + r], [a - r, lo + 0.14], [k.lying ? a - r : foot - r, (k.lying ? hi : k.rear![0]) - r], [b - r, hi - r + (k.lying ? 0.2 : 0)], [-1, hi - r + (k.lying ? 0.2 : 0)]], r, X, Y, 0, 0); }
    if (!van) { const p = k.plate[1]; put(2, 1, [[-1, p - 0.055], [0.25, p - 0.055], [0.25, p + 0.055], [-1, p + 0.055]], 0.022, X, Y, 0, 0); } }
  { const p: Poly = [], z0 = k.screen[0] + 0.03, z1 = end - 0.02; for (let z = z0; z <= z1; z += 0.06) p.push([z, s.side(rail(Math.min(z, end - 0.6)) - 0.05, Math.min(z, end - 0.5)) - 0.062 - 0.10 * ease(end - 0.6, end - 0.1, z)]); p.push([z1, -1], [z0, -1]); put(3, 0, p, 0.004, Z, Xt, 0, 0);
    if (k.lying) put(3, 1, [[k.rear![0] - 0.04, -1], [k.rear![0] - 0.12, k.gate.half - 0.02], [-end - 0.2, k.gate.half - 0.02], [-end - 0.2, -1]], 0.02, Z, Xt, 0, 0); }
  void half; void smin; return out;
}
