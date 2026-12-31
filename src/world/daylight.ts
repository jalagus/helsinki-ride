// The time of day: where the sun and the moon stand over Helsinki in late
// August, and how bright and how warm everything is at each height of the sun.

export type TimeOfDay = 'cycle' | 'morning' | 'day' | 'evening' | 'night';
/** Clock times of the fixed choices, and where the cycle begins. */
export const HOURS: Record<TimeOfDay, number> = { cycle: 7, morning: 6.75, day: 13.6, evening: 20.35, night: 0.6 };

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
  [-13, { sun: [0.55, 0.70, 1], power: 0.052, ambient: 6.6, exposure: 3.0, haze: 0.00022, windows: 1.3, shafts: 0, lamps: 1, stars: 1, sky: 0.016 }],
  [-9, { sun: [0.55, 0.70, 1], power: 0.032, ambient: 5.4, exposure: 3.05, haze: 0.00024, windows: 1.5, shafts: 0, lamps: 1, stars: 0.6, sky: 0.02 }],
  [-7, { sun: [0.55, 0.70, 1], power: 0, ambient: 3.4, exposure: 3.1, haze: 0.00026, windows: 1.5, shafts: 0, lamps: 1, stars: 0.25, sky: 0.6 }],
  [-4, { sun: [1, 0.42, 0.18], power: 0, ambient: 2.5, exposure: 2.85, haze: 0.00028, windows: 1.4, shafts: 0, lamps: 1, stars: 0, sky: 1 }],
  [-0.8, { sun: [1, 0.36, 0.13], power: 0, ambient: 2.5, exposure: 2.2, haze: 0.0003, windows: 1.2, shafts: 0, lamps: 0.7, stars: 0, sky: 1 }],
  [1.5, { sun: [1, 0.44, 0.19], power: 3.2, ambient: 2.5, exposure: 1.75, haze: 0.00032, windows: 0.9, shafts: 0.5, lamps: 0.15, stars: 0, sky: 1 }],
  [4, { sun: [1, 0.56, 0.30], power: 6.6, ambient: 2.5, exposure: 1.62, haze: 0.00034, windows: 0.6, shafts: 0.7, lamps: 0, stars: 0, sky: 1 }],
  [8, { sun: [1, 0.64, 0.38], power: 9.2, ambient: 2.9, exposure: 1.50, haze: 0.00036, windows: 0.4, shafts: 0.7, lamps: 0, stars: 0, sky: 1 }],
  [20, { sun: [1, 0.82, 0.62], power: 11.4, ambient: 4.2, exposure: 1.14, haze: 0.00030, windows: 0.15, shafts: 0.5, lamps: 0, stars: 0, sky: 1 }],
  [40, { sun: [1, 0.88, 0.71], power: 11.6, ambient: 5.1, exposure: 0.73, haze: 0.00013, windows: 0, shafts: 0.15, lamps: 0, stars: 0, sky: 1 }],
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
/** What the sky is like at an hour: share of it under heaps of cloud, veils of ice cloud high up, mist on low ground and water, and how far the clouds have drifted, in km. */
export interface Weather { cover: number; ice: number; mist: number; drift: [number, number] }
/** By the clock, round and round: [hour, cover, ice, mist]. Clear and misty at dawn, heaps of cloud by day, high veils at sunset. */
const WEATHER = [[0, 0.06, 0.15, 0], [4.5, 0.12, 0.5, 0.5], [6.5, 0.12, 0.95, 1], [8.5, 0.2, 0.7, 0.35], [10.5, 0.32, 0.4, 0], [13.6, 0.42, 0.25, 0], [17, 0.34, 0.4, 0], [19.5, 0.2, 1, 0], [21, 0.18, 1, 0.1], [22.5, 0.1, 0.4, 0]];
export function weatherAt(hour: number): Weather {
  const h = ((hour % 24) + 24) % 24, i = WEATHER.findLastIndex((w) => w[0] <= h), a = WEATHER[i], b = WEATHER[i + 1] ?? [24, ...WEATHER[0].slice(1)], u = (h - a[0]) / (b[0] - a[0]), t = u * u * (3 - 2 * u), m = (k: number) => a[k] + (b[k] - a[k]) * t;
  // Round a wide circle, so that midnight joins up and no two parts of the day see the same clouds. Its middle leaves the sun in a gap at the hours in the menu.
  const turn = (h / 24) * 2 * Math.PI; return { cover: m(1), ice: m(2), mist: m(3), drift: [4 + 15 * Math.cos(turn), 16 + 15 * Math.sin(turn)] };
}
/** Below this height of the sun the moon gives the light. Neither shines at the moment of the change. */
export const MOONLIT = -5.5;

/** Hours that pass per second: a whole day takes about 25 minutes, and the night goes faster. */
export const pace = (hour: number) => (sunAt(hour).height > -3 ? 1 / 75 : 1 / 45);
export const clockText = (hour: number) => { const m = Math.floor((((hour % 24) + 24) % 24) * 60); return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`; };

export type Three = [number, number, number];
/** What stands in the sky at an hour and how it is painted, for both renderers. */
export interface Above {
  look: Look; weather: Weather;
  /** Ways towards the sun, the moon, and the one of them that lights the world. */ sun: Three; moon: Three; light: Three;
  /** Which of them lights the painted sky, how strongly, and how much of the glow of the night there is. */ painted: Three; gain: number; night: number;
  /** The sun's disc as light, and what is seen below the horizon where nothing stands. */ disc: Three; below: Three;
  /** What lit ground sends up, for the sky's light on undersides. */ ground: Three;
  /** How much of the sky's cast is taken out of the light it gives, and how blue it is left. */ even: [number, number];
}
/** Below this height of the sun its last glow has gone out, and the painted sky takes the faint light of the moon. */
const DARK = -9.6;
/** Compass bearing to game axes: north is -z, east is +x. */
function direction(p: Place): Three { const a = (p.azimuth * Math.PI) / 180, h = (p.height * Math.PI) / 180; return [Math.sin(a) * Math.cos(h), Math.sin(h), -Math.cos(a) * Math.cos(h)]; }
/** Mean colour of the ground, linear (#8e8b7f). */
const GROUND: Three = [0x8e, 0x8b, 0x7f].map((v) => ((v / 255 + 0.055) / 1.055) ** 2.4) as Three;
const within = (x: number) => Math.min(1, Math.max(0, x));

export function aboveAt(hour: number): Above {
  const at = sunAt(hour), look = lookAt(at.height), weather = weatherAt(hour), sun = direction(at), moon = direction(moonAt(hour)), times = (c: Three, k: number) => c.map((v) => v * k) as Three;
  // One light does for both, as they never shine together.
  const moonlit = at.height < MOONLIT, light = moonlit ? moon : sun;
  // The painted sky keeps the last glow of the sun until it has gone out by itself, and only then takes the faint light of the moon:
  // the moon's sky is as bright as day until it is turned down, so it must never show at the sun's strength.
  const dusk = at.height > DARK, up = 4 * look.power * Math.max(0, light[1]) * 0.055, own = 0.03 * Math.min(1, look.sky + 0.06) * Math.min(1, 1.3 / look.exposure);
  // While the sun is low and red, more of its cast is taken out, and towards blue: beside warm sun shade is seen as cool. Less at night, which is blue.
  const low = within(at.height > 0 ? (14 - at.height) / 10 : (at.height + 6) / 5), dark = within((-at.height - 5) / 5);
  return {
    look, weather, sun, moon, light, painted: dusk ? sun : moon, gain: dusk ? 1 : 0.009 * Math.min(1, (DARK - at.height) / 3.5), night: within((look.exposure - 2.2) / 1.3),
    disc: times(look.sun, moonlit ? 0 : 60 * Math.min(1, look.power / 3)), below: times([0.02, 0.045, 0.05], Math.min(1, look.sky + 0.05)),
    ground: GROUND.map((v, i) => v * look.sun[i] * up + own) as Three, even: [0.62 + 0.16 * low - 0.20 * dark, low],
  };
}
