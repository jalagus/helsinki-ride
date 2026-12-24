// The time of day: where the sun and the moon stand over Helsinki in late
// August, and how bright and how warm everything is at each height of the sun.

export type TimeOfDay = 'cycle' | 'morning' | 'day' | 'evening' | 'night';
/** Clock times of the fixed choices, and where the cycle begins. */
export const HOURS: Record<TimeOfDay, number> = { cycle: 9.5, morning: 8.1, day: 13.6, evening: 19.75, night: 0.6 };

const LATITUDE = (60.16 * Math.PI) / 180, NOON = 13.35; // summer time
export interface Place { azimuth: number; height: number }

/** Compass bearing and height in degrees of something that stands `tilt` degrees north of the equator. */
function placeAt(hour: number, tilt: number): Place {
  const turn = ((hour - NOON) * 15 * Math.PI) / 180, d = (tilt * Math.PI) / 180;
  const up = Math.sin(LATITUDE) * Math.sin(d) + Math.cos(LATITUDE) * Math.cos(d) * Math.cos(turn);
  const north = Math.cos(LATITUDE) * Math.sin(d) - Math.sin(LATITUDE) * Math.cos(d) * Math.cos(turn), east = -Math.cos(d) * Math.sin(turn);
  return { azimuth: ((Math.atan2(east, north) * 180) / Math.PI + 360) % 360, height: (Math.asin(up) * 180) / Math.PI };
}
export const sunAt = (hour: number) => placeAt(hour, 12);
/** A full moon: up when the sun is down. */
export const moonAt = (hour: number) => placeAt(hour + 12, 4);

export interface Look {
  /** Colour (linear) and strength of the sun or, at night, the moon. */
  sun: [number, number, number]; power: number;
  /** Ambient light, camera exposure, haze per metre, lit windows, strength of sun shafts. */
  ambient: number; exposure: number; haze: number; windows: number; shafts: number;
  /** Street lamps and stars, 0 to 1; how much of the sky's own light is left. */
  lamps: number; stars: number; sky: number;
}

/** By height of the sun, in degrees. */
const KEYS: [number, Look][] = [
  [-13, { sun: [0.55, 0.70, 1], power: 0.20, ambient: 2.2, exposure: 4.6, haze: 0.00022, windows: 1.3, shafts: 0, lamps: 1, stars: 1, sky: 0.016 }],
  [-9, { sun: [0.55, 0.70, 1], power: 0.12, ambient: 2.2, exposure: 4.3, haze: 0.00024, windows: 1.5, shafts: 0, lamps: 1, stars: 0.6, sky: 0.02 }],
  [-7, { sun: [0.55, 0.70, 1], power: 0, ambient: 2.4, exposure: 3.9, haze: 0.00026, windows: 1.5, shafts: 0, lamps: 1, stars: 0.25, sky: 0.6 }],
  [-4, { sun: [1, 0.42, 0.18], power: 0, ambient: 2.5, exposure: 3.1, haze: 0.00028, windows: 1.4, shafts: 0, lamps: 1, stars: 0, sky: 1 }],
  [-0.8, { sun: [1, 0.36, 0.13], power: 0, ambient: 2.5, exposure: 2.2, haze: 0.0003, windows: 1.2, shafts: 0, lamps: 0.7, stars: 0, sky: 1 }],
  [1.5, { sun: [1, 0.44, 0.19], power: 3.2, ambient: 2.5, exposure: 1.75, haze: 0.00032, windows: 0.9, shafts: 0.5, lamps: 0.15, stars: 0, sky: 1 }],
  [4, { sun: [1, 0.56, 0.30], power: 6, ambient: 2.5, exposure: 1.45, haze: 0.00034, windows: 0.6, shafts: 0.7, lamps: 0, stars: 0, sky: 1 }],
  [8, { sun: [1, 0.65, 0.41], power: 8, ambient: 2.8, exposure: 1.3, haze: 0.00036, windows: 0.4, shafts: 0.7, lamps: 0, stars: 0, sky: 1 }],
  [20, { sun: [1, 0.84, 0.67], power: 10.5, ambient: 3.3, exposure: 1.05, haze: 0.00030, windows: 0.15, shafts: 0.5, lamps: 0, stars: 0, sky: 1 }],
  [40, { sun: [1, 0.89, 0.74], power: 11, ambient: 2.65, exposure: 0.73, haze: 0.00013, windows: 0, shafts: 0.15, lamps: 0, stars: 0, sky: 1 }],
];

export function lookAt(height: number): Look {
  const i = KEYS.findIndex(([h]) => h > height);
  if (i === 0) return KEYS[0][1];
  if (i < 0) return KEYS[KEYS.length - 1][1];
  const [h0, a] = KEYS[i - 1], [h1, b] = KEYS[i], t = (height - h0) / (h1 - h0), m = (x: number, y: number) => x + (y - x) * t;
  return {
    sun: [m(a.sun[0], b.sun[0]), m(a.sun[1], b.sun[1]), m(a.sun[2], b.sun[2])], power: m(a.power, b.power), ambient: m(a.ambient, b.ambient), exposure: m(a.exposure, b.exposure), haze: m(a.haze, b.haze),
    windows: m(a.windows, b.windows), shafts: m(a.shafts, b.shafts), lamps: m(a.lamps, b.lamps), stars: m(a.stars, b.stars), sky: m(a.sky, b.sky),
  };
}
/** Below this height of the sun the moon gives the light. Neither shines at the moment of the change. */
export const MOONLIT = -5.5;

/** Hours that pass per second: a whole day takes about 25 minutes, and the night goes faster. */
export const pace = (hour: number) => (sunAt(hour).height > -3 ? 1 / 75 : 1 / 45);
export const clockText = (hour: number) => { const m = Math.floor((((hour % 24) + 24) % 24) * 60); return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`; };
