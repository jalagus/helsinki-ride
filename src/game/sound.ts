// Everything heard in the game, made from noise and sine waves as it plays: no recordings.
import type { World } from '../world/data';
import { squareOf } from '../world/nearWays';
import { SOLID, WATER } from '../world/surfaces';
import type { Terrain } from '../world/terrain';

export interface Heard {
  /** The mallard nearest by, if there is one. */
  duck?: { x: number; z: number; d: number } | null;
  /** Moving cars nearby, the closest first. */
  cars?: { id: number; x: number; z: number; v: number; heading: number; /** Set for a tram: how often its bell has rung so far. */ tram?: number }[];
  x: number; y: number; z: number; /** Direction of the ears; forward is (sin, cos). */ heading: number;
  /** m/s of the bike, or of someone on foot; pedalling rpm; watts. */
  speed: number; cadence: number; power: number; walking: boolean; braking: boolean;
  /** Strides taken on foot, two steps in each. */
  strides: number; hour: number; paused: boolean;
}
export type Ground = 'hard' | 'sand' | 'gravel' | 'setts' | 'grass' | 'wood' | 'rock';
/** What the wheels or shoes are on, from the class of the ground. */
export const groundSound = (cls: number): Ground => ({ 3: 'setts', 5: 'gravel', 6: 'grass', 7: 'grass', 8: 'grass', 9: 'rock', 10: 'sand', 11: 'grass', 14: 'grass', 15: 'wood' } as Record<number, Ground>)[cls & ~SOLID] ?? 'hard';
/** Freewheel clicks a second at a speed: 36 teeth in a wheel 2.1 m round. */
export const clicks = (speed: number) => (speed / 2.1) * 36;
/** Strokes of the church bell between two moments on the clock, in hours: as many as the hour, from eight to nine. */
export function strokes(before: number, now: number): number {
  const h = Math.floor(now); if (Math.floor(before) === h || now < before || now - before > 0.5 || h < 8 || h > 21) return 0;
  return ((h + 11) % 12) + 1;
}

const near = (d: number, close: number, far: number) => Math.max(0, Math.min(1, (far - d) / (far - close)));

/** Metres from which a passing car is heard. */
export const EARSHOT = 90;
/** A car `d` metres away at `v` m/s: loudness of its tyres and its engine, and the pitch above which distance has dulled it. */
export function passing(d: number, v: number): { tyres: number; engine: number; tone: number } {
  const close = (6 / Math.max(6, d)) * near(d, 25, EARSHOT), fast = Math.min(1.2, v / 11);
  return { tyres: 0.34 * fast ** 1.4 * close, engine: 0.1 * (1 - 0.6 * Math.min(1, fast)) * close, tone: 450 + 1000 * close + 500 * fast * close };
}
/** A tram `d` metres away at `v` m/s: the low roll of its wheels, the hum of its motors and the pitch of that, Hz. */
export function tramSound(d: number, v: number): { roll: number; hum: number; pitch: number } {
  const close = (7 / Math.max(7, d)) ** 0.8 * near(d, 30, EARSHOT * 1.3), fast = Math.min(1.1, v / 10);
  return { roll: 0.42 * fast ** 0.8 * close, hum: (0.012 + 0.03 * Math.min(1, v / 5)) * (1 - 0.4 * Math.min(1, fast)) * close, pitch: 92 + 21 * v };
}
interface Passer { id: number; /** Seconds until another car may use it. */ rest: number; tyres: GainNode; engine: GainNode; tone: BiquadFilterNode; pan: StereoPannerNode; roll: AudioBufferSourceNode; hum: AudioBufferSourceNode }

/** Ticks a second that the freewheel is made for; the nearest two are heard, so that its pitch hardly changes with speed. */
const RATES = [24, 48, 96, 192, 384];
/** How much of each of `RATES` is heard at `n` ticks a second, and how much faster than made it runs. */
export function gearing(n: number): { share: number; rate: number }[] {
  const at = Math.max(0, Math.min(RATES.length - 1, Math.log2(Math.max(1, n) / RATES[0])));
  return RATES.map((r, i) => ({ share: Math.max(0, 1 - Math.abs(at - i)), rate: Math.max(0.3, Math.min(1.6, n / r)) }));
}
/** What small hard things sound like when they knock together: many a second, in a range of pitches, ringing for a moment. */
interface Knocks { rate: number; low: number; high: number; ring: number; /** Share of noise in each knock, and how unevenly they come. */ rough: number; uneven: number }

const HEARD = 420; // metres from which a road is heard
export const groveOf = (x: number, z: number) => squareOf(Math.floor(x / 40), Math.floor(z / 40));
export class Sound {
  private ctx?: AudioContext;
  private master!: GainNode;
  private echo!: GainNode;
  private layers: Record<string, { gain: GainNode; tone?: BiquadFilterNode; source?: AudioBufferSourceNode }> = {};
  private noise!: AudioBuffer;
  private grit!: AudioBuffer;
  private air!: GainNode;
  private passers: Passer[] = [];
  private tram: { roll: GainNode; tone: BiquadFilterNode; hum: GainNode; whine: OscillatorNode[]; pan: StereoPannerNode; id: number; rings: number } | null = null;
  private volume = 0.7;
  private wait = { look: 0, bird: 2, gull: 6, duck: 5 };
  private around = { water: 0, trees: 0, road: 0 };
  private steps = 0;
  private hour = -1;
  private trees: ReadonlyMap<number, number> = new Map();
  /** Points of roads with traffic and how loud each is (x, z, loudness, one after the other), by squares as wide as they are heard. */
  private roads = new Map<number, number[]>();

  private terrain!: Terrain; private bells: [number, number][] = [];

  /** The world to be heard. `bells` are the churches that strike the hours, `trees` counts those that stand in squares of 40 m, as `groveOf` names them; it may change. */
  enter(world: Pick<World, 'edges' | 'drives' | 'bridges'>, terrain: Terrain, bells: [number, number][], trees: Map<number, number>) {
    this.terrain = terrain; this.bells = bells; this.trees = trees; this.roads.clear(); const put = (x: number, z: number, much: number) => { const k = squareOf(Math.floor(x / HEARD), Math.floor(z / HEARD)), l = this.roads.get(k); if (l) l.push(x, z, much); else this.roads.set(k, [x, z, much]); };
    const loud: Record<string, number> = { motorway: 1, motorway_link: 0.7, secondary: 0.8, secondary_link: 0.6, tertiary: 0.5, tertiary_link: 0.4, residential: 0.12 };
    for (const e of [...world.edges, ...(world.drives ?? [])]) if (loud[e.k]) for (const [x, z] of e.p) put(x, z, loud[e.k]);
    for (const b of world.bridges) if (b.big) for (const [x, z] of b.p) put(x, z, 1);
  }

  /** Asking for a pause or for more just before the sound is closed for good is no error. */
  private turn(on: boolean, c: AudioContext) { (on ? c.resume() : c.suspend()).catch(() => {}); }

  /** Browsers allow sound only after a key or a click. */
  start() {
    this.prepare(); this.awake = true; if (this.ctx?.state === 'suspended' && !document.hidden) this.turn(true, this.ctx);
  }
  private awake = false;
  /** A hidden page gets no frames, so `update` cannot silence it: fade out here, and stop until it is seen again. */
  private onSeen = () => {
    const c = this.ctx; if (!c || !this.awake) return;
    if (!document.hidden) { this.turn(true, c); return; }
    this.master.gain.cancelScheduledValues(c.currentTime); this.master.gain.setTargetAtTime(0, c.currentTime, 0.06);
    setTimeout(() => { if (document.hidden && this.ctx === c) this.turn(false, c); }, 400);
  };
  /** Opening the sound card and making the sounds takes a moment, so it is done while loading; nothing is heard before `start`. */
  prepare() {
    if (this.ctx || typeof AudioContext === 'undefined') return;
    const c = (this.ctx = new AudioContext()); this.turn(false, c); const out = c.createDynamicsCompressor();
    out.threshold.value = -14; out.ratio.value = 5;
    // Room to spare at the top, so that nothing ever clips.
    const spare = c.createGain(); spare.gain.value = 0.8; out.connect(spare); spare.connect(c.destination); document.addEventListener('visibilitychange', this.onSeen);
    this.master = c.createGain(); this.master.gain.value = 0; this.master.connect(out);
    // Nothing outdoors hisses: the top end is rolled off as it is by air and distance.
    const soft = c.createBiquadFilter(); soft.type = 'highshelf'; soft.frequency.value = 4200; soft.gain.value = -7; soft.connect(out); this.master.disconnect(); this.master.connect(soft);
    // The rest takes a while, so it is made a piece at a time between pictures.
    const work = this.make(c, out), on = () => { if (this.ctx !== c) return; if (work.next().done) this.ready = true; else setTimeout(on, 30); }; setTimeout(on, 30);
  }
  private ready = false;
  private *make(c: AudioContext, out: AudioNode): Generator<void> {
    // Pink noise: as loud in every octave, like wind and water.
    this.noise = this.fill(7, () => { let a = 0, b = 0, d = 0, e = 0; return () => { const w = Math.random() * 2 - 1; a = 0.99765 * a + w * 0.099; b = 0.963 * b + w * 0.2965; d = 0.57 * d + w * 1.0527; e = a + b + d + w * 0.1848; return e * 0.11; }; });
    yield;
    this.grit = this.knocks(6, [{ rate: 420, low: 900, high: 3400, ring: 0.0022, rough: 0.6, uneven: 0.5 }, { rate: 90, low: 280, high: 800, ring: 0.007, rough: 0.35, uneven: 0.7 }]);
    yield;
    const sparse = this.knocks(7, [{ rate: 70, low: 800, high: 3000, ring: 0.0026, rough: 0.55, uneven: 0.8 }, { rate: 22, low: 240, high: 700, ring: 0.009, rough: 0.3, uneven: 0.8 }]);
    yield;
    const setts = this.knocks(6, [{ rate: 26, low: 75, high: 190, ring: 0.022, rough: 0.12, uneven: 0.25 }, { rate: 26, low: 320, high: 900, ring: 0.006, rough: 0.4, uneven: 0.4 }]);
    yield;
    // Birds and bells are heard across open air, which blurs them a little.
    const open = c.createConvolver(), far = c.createBuffer(2, c.sampleRate * 1.6, c.sampleRate);
    for (let k = 0; k < 2; k++) { const d = far.getChannelData(k); let l = 0; for (let i = 0; i < d.length; i++) { l += 0.35 * (Math.random() * 2 - 1 - l); d[i] = l * Math.exp((-i / c.sampleRate) * 3.6); } }
    open.buffer = far; this.air = c.createGain(); const wet = c.createGain(), dull = c.createBiquadFilter(); wet.gain.value = 0.55; dull.type = 'lowpass'; dull.frequency.value = 5200; this.air.connect(dull); dull.connect(this.master); dull.connect(open); open.connect(wet); wet.connect(this.master);
    yield;
    // An underpass answers with an echo.
    const room = c.createConvolver(), tail = c.createBuffer(2, c.sampleRate * 1.3, c.sampleRate);
    for (let k = 0; k < 2; k++) { const d = tail.getChannelData(k); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.exp((-i / c.sampleRate) * 5.2); }
    room.buffer = tail; this.echo = c.createGain(); this.echo.gain.value = 0; this.master.connect(this.echo); this.echo.connect(room); room.connect(out);
    yield;
    this.loop('breeze', this.noise, 'lowpass', 420, 0.3); this.loop('leaves', this.noise, 'bandpass', 2300, 0.45); this.loop('air', this.noise, 'lowpass', 420, 0.3);
    this.loop('tyre', this.noise, 'bandpass', 520, 0.5); this.loop('sparse', sparse, 'lowpass', 4200, 0.4); this.loop('grit', this.grit, 'lowpass', 4200, 0.4); this.loop('rattle', setts, 'lowpass', 1500, 0.4);
    this.loop('brush', this.noise, 'bandpass', 1500, 0.5); this.loop('sand', this.noise, 'bandpass', 640, 0.45);
    yield;
    this.loop('sea', this.washes(14), 'lowpass', 1500, 0.3); this.loop('town', this.noise, 'lowpass', 210, 0.3); this.loop('brake', this.noise, 'bandpass', 900, 0.8);
    yield;
    for (const [i, r] of RATES.entries()) { this.loop(`wheel${i}`, this.ticks(r, 1900, 0.0016, 2), 'lowpass', 3600, 0.5); yield; } this.loop('chain', this.ticks(62, 820, 0.004, 1), 'bandpass', 900, 0.5);
    yield; const purr = this.purr(); for (let i = 0; i < 3; i++) this.passers.push(this.passer(purr)); yield; this.tram = this.tramVoice();
  }

  setVolume(v: number) { this.volume = v; }
  dispose() { document.removeEventListener('visibilitychange', this.onSeen); this.passers = []; this.tram = null; void this.ctx?.close(); this.ctx = undefined; this.ready = false; }

  /** Two channels made apart, so that it sounds wide. */
  private fill(seconds: number, make: () => () => number) {
    const c = this.ctx!, b = c.createBuffer(2, c.sampleRate * seconds, c.sampleRate);
    for (const k of [0, 1]) {
      const d = b.getChannelData(k), next = make(), n = d.length, blend = Math.floor(c.sampleRate * 0.08), more = new Float32Array(blend);
      for (let i = 0; i < n; i++) d[i] = next();
      for (let i = 0; i < blend; i++) more[i] = next();
      // No click where the loop closes: it begins with what would have come after its end.
      for (let i = 0; i < blend; i++) { const t = i / blend; d[i] = d[i] * Math.sqrt(t) + more[i] * Math.sqrt(1 - t); }
    }
    return b;
  }
  /** Bring a buffer to the same loudness as all the others. */
  private level(b: AudioBuffer, rms = 0.12) {
    for (let k = 0; k < b.numberOfChannels; k++) { const d = b.getChannelData(k); let e = 0; for (const v of d) e += v * v; const g = rms / (Math.sqrt(e / d.length) || 1); for (let i = 0; i < d.length; i++) d[i] = Math.tanh(d[i] * g * 1.1) / 1.1; }
    return b;
  }
  private knocks(seconds: number, kinds: Knocks[]) {
    const c = this.ctx!, rate = c.sampleRate, b = c.createBuffer(2, rate * seconds, rate), left = b.getChannelData(0), right = b.getChannelData(1), n = left.length;
    for (const q of kinds) for (let t = 0; t < seconds;) {
      // They come in bursts, small ones far more often than big ones.
      const busy = 1 + q.uneven * (Math.sin(t * 5.3) * 0.5 + Math.sin(t * 13.7 + 1) * 0.5); t += -Math.log(1 - Math.random()) / (q.rate * Math.max(0.15, busy));
      const loud = 0.12 + 0.88 * Math.random() ** 3.5, f = q.low * (q.high / q.low) ** Math.random() * (1.15 - 0.3 * loud), ring = q.ring * (0.6 + 0.8 * Math.random()) * (0.7 + 0.6 * loud), at = Math.floor(t * rate), side = 0.25 + 0.5 * Math.random(), w1 = (f * 2 * Math.PI) / rate, w2 = w1 * (1.5 + 0.8 * Math.random()), rise = rate * 0.0004;
      let dull = 0; for (let i = 0; i < ring * 6 * rate; i++) { dull += 0.4 * (Math.random() * 2 - 1 - dull); const v = loud * Math.min(1, i / rise) * Math.exp(-i / (ring * rate)) * ((1 - q.rough) * (Math.sin(i * w1) + 0.5 * Math.sin(i * w2)) + q.rough * 1.6 * dull), k = (at + i) % n; left[k] += v * (1 - side); right[k] += v * side; }
    }
    return this.level(b);
  }
  /** Small waves: each runs up with a rush and draws back more quietly. */
  private washes(seconds: number) {
    const c = this.ctx!, rate = c.sampleRate, b = this.fill(seconds, () => { let l = 0; return () => { l += 0.25 * (Math.random() * 2 - 1 - l); return l; }; }), n = b.length, shape = new Float32Array(n).fill(0.22);
    for (let t = 0; t < seconds; t += 2.1 + Math.random() * 1.6) { const loud = 0.5 + 0.5 * Math.random(), up = 0.7 + 0.5 * Math.random(), down = 1.3 + Math.random(); for (let i = 0; i < 6 * rate; i++) { const s = i / rate; shape[(Math.floor(t * rate) + i) % n] += loud * (s < up ? (s / up) ** 2 : Math.exp(-(s - up) / down * 1.6)); } }
    for (const k of [0, 1]) { const d = b.getChannelData(k); let l = 0; for (let i = 0; i < 2 * n; i++) { const j = i % n; l += Math.min(0.6, 0.05 + 0.22 * shape[j]) * (d[j] * shape[j] - l); if (i >= n) d[j] = l; } }
    return this.level(b, 0.1);
  }
  /** One second of even ticks: each a small muffled click with some body. */
  private ticks(count: number, pitch: number, decay: number, hard: number) {
    const c = this.ctx!, rate = c.sampleRate, b = c.createBuffer(2, rate, rate), l = b.getChannelData(0), r = b.getChannelData(1);
    for (let k = 0; k < count; k++) {
      const at = Math.floor(((k + 0.05 * (Math.random() - 0.5)) / count) * rate + rate) % rate, loud = 0.8 + 0.2 * Math.random(), f = pitch * (0.97 + 0.06 * Math.random());
      for (let i = 0; i < rate * decay * 6; i++) { const t = i / rate, v = loud * Math.min(1, t / 0.0003) * Math.exp(-t / decay) * (Math.sin(t * f * Math.PI * 2) + 0.5 * Math.sin(t * f * 1.62 * Math.PI * 2) + (hard > 1 ? 0.25 * (Math.random() - 0.5) : 0)), q = (at + i) % rate; l[q] += v; r[q] += v; }
    }
    // Leave single ticks as loud as they are however many there are.
    for (const d of [l, r]) for (let i = 0; i < d.length; i++) d[i] *= 0.3;
    return b;
  }
  /** Two seconds of an engine turning over slowly: a few low tones that swell unevenly, with no edge to them. */
  private purr() {
    const c = this.ctx!, rate = c.sampleRate, b = c.createBuffer(1, rate * 2, rate), d = b.getChannelData(0);
    for (const [f, a] of [[29, 0.25], [58, 1], [87, 0.35], [116, 0.4], [174, 0.12]]) { const p = Math.random() * 7; for (let i = 0; i < d.length; i++) { const t = i / rate; d[i] += a * Math.sin(2 * Math.PI * f * t + p + 0.5 * Math.sin(2 * Math.PI * 1.5 * t + p)) * (1 + 0.25 * Math.sin(2 * Math.PI * 14.5 * t)); } }
    return this.level(b);
  }
  /** The rush of tyres and the low purr of one passing car, from its own side. */
  private passer(purr: AudioBuffer): Passer {
    const c = this.ctx!, roll = c.createBufferSource(), hum = c.createBufferSource(), low = c.createBiquadFilter(), tone = c.createBiquadFilter(), tyres = c.createGain(), engine = c.createGain(), pan = c.createStereoPanner();
    roll.buffer = this.noise; hum.buffer = purr; roll.loop = hum.loop = true; low.type = 'highpass'; low.frequency.value = 170; low.Q.value = 0.3; tone.type = 'lowpass'; tone.frequency.value = 500; tone.Q.value = 0.2; tyres.gain.value = engine.gain.value = 0;
    roll.connect(low); low.connect(tone); tone.connect(tyres); tyres.connect(pan); hum.connect(engine); engine.connect(pan); pan.connect(this.master); roll.start(0, Math.random() * 6); hum.start(0, Math.random() * 2);
    return { id: -1, rest: 0, tyres, engine, tone, pan, roll, hum };
  }
  /** Steel on steel, low and wide, and two soft tones of the motors above it. */
  private tramVoice() {
    const c = this.ctx!, source = c.createBufferSource(), tone = c.createBiquadFilter(), roll = c.createGain(), hum = c.createGain(), pan = c.createStereoPanner(), soft = c.createBiquadFilter();
    source.buffer = this.noise; source.loop = true; tone.type = 'lowpass'; tone.frequency.value = 260; tone.Q.value = 0.6; soft.type = 'lowpass'; soft.frequency.value = 900; roll.gain.value = hum.gain.value = 0;
    const whine = [0.6, 0.35].map((a, k) => { const o = c.createOscillator(), g = c.createGain(); o.type = 'triangle'; o.frequency.value = 92 * (k ? 2.98 : 1); g.gain.value = a; o.connect(g); g.connect(soft); o.start(); return o; });
    source.connect(tone); tone.connect(roll); roll.connect(pan); soft.connect(hum); hum.connect(pan); pan.connect(this.master); source.start(0, Math.random() * 6); return { roll, tone, hum, whine, pan, id: 0, rings: 0 };
  }
  private trams(h: Heard) {
    const w = this.tram, t = this.ctx!.currentTime, q = h.cars?.find((o) => o.tram != null); if (!w) return;
    if (!q) { w.roll.gain.setTargetAtTime(0, t, 0.4); w.hum.gain.setTargetAtTime(0, t, 0.4); w.id = 0; return; }
    const dx = q.x - h.x, dz = q.z - h.z, d = Math.hypot(dx, dz) || 1, now = tramSound(d, q.v), side = (-dx * Math.cos(h.heading) + dz * Math.sin(h.heading)) / Math.max(d, 9);
    w.roll.gain.setTargetAtTime(now.roll, t, 0.25); w.hum.gain.setTargetAtTime(now.hum, t, 0.25); w.tone.frequency.setTargetAtTime(170 + 34 * q.v + 260 * now.roll, t, 0.2); w.pan.pan.setTargetAtTime(side * 0.7, t, 0.2);
    // Higher as it comes, lower as it goes, like every other sound that moves.
    const away = ((Math.sin(q.heading) * q.v - Math.sin(h.heading) * h.speed) * dx + (Math.cos(q.heading) * q.v - Math.cos(h.heading) * h.speed) * dz) / Math.max(d, 4), shift = 1 / (1 + away / 340);
    w.whine.forEach((o, k) => o.frequency.setTargetAtTime(now.pitch * shift * (k ? 2.98 : 1), t, 0.25));
    // Two strokes on a small bell when it has to brake for someone.
    if (w.id === q.id && q.tram! > w.rings && d < 70) { const to = this.from(h, q.x, q.z, 0.16 * near(d, 6, 80)); for (const at of [0.05, 0.42]) for (const [f, a, s] of [[1180, 0.5, 0.7], [1760, 0.22, 0.45], [2830, 0.12, 0.25]]) { const o = this.ctx!.createOscillator(), g = this.ctx!.createGain(); o.frequency.value = f; g.gain.setValueAtTime(0, t + at); g.gain.linearRampToValueAtTime(a, t + at + 0.004); g.gain.setTargetAtTime(0, t + at + 0.004, s * 0.4); o.connect(g); g.connect(to); o.start(t + at); o.stop(t + at + s * 3); } }
    w.id = q.id; w.rings = q.tram!;
  }
  private traffic(dt: number, h: Heard) {
    this.trams(h);
    const t = this.ctx!.currentTime, cars = (h.cars ?? []).filter((q) => q.tram == null);
    for (const p of this.passers) if (p.id >= 0 && !cars.some((q) => q.id === p.id)) { p.id = -1; p.rest = 1; p.tyres.gain.setTargetAtTime(0, t, 0.25); p.engine.gain.setTargetAtTime(0, t, 0.25); } else p.rest -= dt;
    for (const q of cars) {
      let p = this.passers.find((o) => o.id === q.id); if (!p) { p = this.passers.find((o) => o.id < 0 && o.rest <= 0); if (!p) continue; p.id = q.id; }
      const dx = q.x - h.x, dz = q.z - h.z, d = Math.hypot(dx, dz) || 1, now = passing(d, q.v);
      // Softly panned: a car close by is wide. The pitch falls a little as it goes past.
      const side = (-dx * Math.cos(h.heading) + dz * Math.sin(h.heading)) / Math.max(d, 7), away = ((Math.sin(q.heading) * q.v - Math.sin(h.heading) * h.speed) * dx + (Math.cos(q.heading) * q.v - Math.cos(h.heading) * h.speed) * dz) / Math.max(d, 4), shift = 1 / (1 + away / 340);
      p.tyres.gain.setTargetAtTime(now.tyres, t, 0.15); p.engine.gain.setTargetAtTime(now.engine, t, 0.2); p.tone.frequency.setTargetAtTime(now.tone, t, 0.15); p.pan.pan.setTargetAtTime(side * 0.75, t, 0.12);
      p.roll.playbackRate.setTargetAtTime(shift, t, 0.15); p.hum.playbackRate.setTargetAtTime((0.85 + q.v * 0.05) * shift, t, 0.3);
    }
  }
  private loop(name: string, buffer: AudioBuffer, type: BiquadFilterType, frequency: number, q: number) {
    const c = this.ctx!, source = c.createBufferSource(), tone = c.createBiquadFilter(), gain = c.createGain();
    source.buffer = buffer; source.loop = true; tone.type = type; tone.frequency.value = frequency; tone.Q.value = q; gain.gain.value = 0;
    source.connect(tone); tone.connect(gain); gain.connect(this.master); source.start(0, Math.random() * buffer.duration);
    this.layers[name] = { gain, tone, source };
  }
  private set(name: string, gain: number, tone?: number, rate?: number, ease = 0.12) {
    const l = this.layers[name], t = this.ctx!.currentTime;
    l.gain.gain.setTargetAtTime(gain, t, ease); if (tone) l.tone!.frequency.setTargetAtTime(tone, t, ease); if (rate) l.source!.playbackRate.setTargetAtTime(rate, t, 0.05);
  }

  /** A sound at a place: louder from its own side. */
  private from(h: Heard, x: number, z: number, loud: number): AudioNode {
    const c = this.ctx!, g = c.createGain(), pan = c.createStereoPanner(), dx = x - h.x, dz = z - h.z, d = Math.hypot(dx, dz) || 1;
    // The right hand points along (-cos, sin).
    pan.pan.value = Math.max(-0.9, Math.min(0.9, (-dx * Math.cos(h.heading) + dz * Math.sin(h.heading)) / d)); g.gain.value = loud; g.connect(pan); pan.connect(this.air);
    return g;
  }
  /** One note that glides from one pitch to another. */
  private note(to: AudioNode, at: number, long: number, f0: number, f1: number, loud: number, shape: OscillatorType = 'sine', wobble = 0) {
    const c = this.ctx!, o = c.createOscillator(), g = c.createGain(); o.type = shape;
    o.frequency.setValueAtTime(f0, at); o.frequency.exponentialRampToValueAtTime(f1, at + long);
    g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(loud, at + Math.min(0.02, long * 0.25)); g.gain.setTargetAtTime(0, at + long * 0.6, long * 0.16);
    if (wobble) { const w = c.createOscillator(), a = c.createGain(); w.frequency.value = wobble; a.gain.value = f0 * 0.05; w.connect(a); a.connect(o.frequency); w.start(at); w.stop(at + long * 1.6); }
    o.connect(g); g.connect(to); o.start(at); o.stop(at + long * 1.6 + 0.1);
  }

  private song(h: Heard) {
    const t = this.ctx!.currentTime + 0.05, a = Math.random() * 7, far = 14 + Math.random() * 45, to = this.from(h, h.x + Math.cos(a) * far, h.z + Math.sin(a) * far, 0.05 * near(far, 8, 80)), kind = Math.random() * 0.88, p = 0.93 + Math.random() * 0.14;
    if (kind < 0.36) for (let k = 0; k < 4 + Math.random() * 4; k++) { this.note(to, t + k * 0.36, 0.13, 5300 * p, 5100 * p, 0.8); this.note(to, t + k * 0.36 + 0.16, 0.15, 3900 * p, 3850 * p, 0.9); } // great tit
    else if (kind < 0.62) { let at = t; for (let k = 0; k < 15; k++) { const f = (5000 - k * 165) * p; this.note(to, at, 0.075, f, f * 0.72, 0.45 + k * 0.03); at += 0.155 - k * 0.0055; } this.note(to, at, 0.16, 2600 * p, 4300 * p, 0.9); } // chaffinch
    else { let at = t; for (let k = 0; k < 5 + Math.random() * 4; k++) { const f = (1900 + Math.random() * 1000) * p, l = 0.12 + Math.random() * 0.2; this.note(to, at, l, f, f * (0.8 + Math.random() * 0.5), 0.8); at += l * 1.15; } for (let k = 0; k < 4; k++) this.note(to, at + k * 0.05, 0.045, 5200 + Math.random() * 1700, 4300, 0.22); } // blackbird
  }
  private gull(h: Heard) {
    // A clear cry that breaks upwards and falls, sent through the hollow of a throat; softer the further off.
    const c = this.ctx!, t = c.currentTime + 0.05, a = Math.random() * 7, to = this.from(h, h.x + Math.cos(a) * 50, h.z + Math.sin(a) * 50, 0.016 + 0.022 * this.around.water), n = 1 + Math.floor(Math.random() * 4), p = 0.92 + Math.random() * 0.2;
    const throat = [[1050, 3], [2100, 4]].map(([f, q]) => { const b = c.createBiquadFilter(); b.type = 'bandpass'; b.frequency.value = f * p; b.Q.value = q; b.connect(to); return b; });
    for (let k = 0; k < n; k++) {
      const at = t + (k ? 0.5 + k * 0.42 : 0), long = k ? 0.3 : 0.7, o = c.createOscillator(), g = c.createGain(); o.type = 'triangle';
      o.frequency.setValueAtTime(620 * p, at); o.frequency.linearRampToValueAtTime(1080 * p, at + long * 0.25); o.frequency.linearRampToValueAtTime(980 * p, at + long * 0.6); o.frequency.linearRampToValueAtTime(700 * p, at + long);
      g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(k ? 0.7 : 1, at + long * 0.2); g.gain.setTargetAtTime(0, at + long * 0.55, long * 0.16); o.connect(g); for (const b of throat) g.connect(b); o.start(at); o.stop(at + long * 1.8);
    }
  }
  /** A few low, nasal quacks that fall and fade, from the mallard nearest by: a buzz through a narrow throat, with nothing sharp left on top. */
  private quack(h: Heard, x: number, z: number, d: number) {
    const c = this.ctx!, t = c.currentTime + 0.05, to = this.from(h, x, z, 0.085 * near(d, 5, 60)), n = 1 + Math.floor(Math.random() ** 1.5 * 5), p = 0.92 + Math.random() * 0.16, soft = c.createBiquadFilter(); soft.type = 'lowpass'; soft.frequency.value = 2300; soft.Q.value = 0.3; soft.connect(to);
    const throat = [[780, 2.2, 1], [1450, 3.5, 0.6]].map(([f, q, a]) => { const b = c.createBiquadFilter(), g = c.createGain(); b.type = 'bandpass'; b.frequency.value = f * p; b.Q.value = q; g.gain.value = a; b.connect(g); g.connect(soft); return b; });
    let at = t; for (let k = 0; k < n; k++) {
      const long = (k ? 0.13 : 0.19) + Math.random() * 0.03, loud = 0.9 * 0.82 ** k, o = c.createOscillator(), g = c.createGain(); o.type = 'sawtooth';
      o.frequency.setValueAtTime(215 * p, at); o.frequency.linearRampToValueAtTime(262 * p, at + long * 0.3); o.frequency.linearRampToValueAtTime(196 * p, at + long * 1.3);
      g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(loud, at + 0.035); g.gain.setTargetAtTime(0, at + long * 0.6, long * 0.2); o.connect(g); for (const b of throat) g.connect(b); o.start(at); o.stop(at + long * 2.2); at += long + 0.12 + Math.random() * 0.05;
    }
  }
  private bell(h: Heard, count: number) {
    const b = this.bells.reduce<[number, number] | null>((p, q) => (!p || Math.hypot(h.x - q[0], h.z - q[1]) < Math.hypot(h.x - p[0], h.z - p[1]) ? q : p), null); if (!b) return; const [x, z] = b, d = Math.hypot(h.x - x, h.z - z), loud = 0.42 * near(d, 30, 1500) ** 2.2; if (loud < 0.004) return;
    const to = this.from(h, x, z, loud), t = this.ctx!.currentTime + 0.1 + d / 340;
    // Partials of a bell: hum, prime, minor third, fifth, octave and above, the high ones dying first.
    for (let k = 0; k < count; k++) for (const [f, a, s] of [[0.5, 0.5, 5.5], [1, 0.42, 3.8], [1.19, 0.4, 3], [1.5, 0.18, 2.4], [2, 0.5, 2.2], [2.52, 0.16, 1.2], [3.01, 0.14, 0.9], [4.1, 0.09, 0.5]]) {
      const o = this.ctx!.createOscillator(), g = this.ctx!.createGain(), at = t + k * 2.3; o.frequency.value = 294 * f; g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(a, at + 0.006); g.gain.setTargetAtTime(0, at + 0.006, s * 0.42); o.connect(g); g.connect(to); o.start(at); o.stop(at + s * 2.6);
    }
  }
  private step(on: Ground, hard: number) {
    // Heel, then the ball of the foot: a dull knock, and what lies under the shoe giving way.
    const c = this.ctx!, t = c.currentTime + 0.005, [f, l, loud, thud, tap] = ({ hard: [900, 0.045, 0.32, 0.10, 0.50], rock: [1000, 0.05, 0.32, 0.08, 0.50], setts: [950, 0.05, 0.32, 0.09, 0.52], gravel: [3000, 0.16, 0.34, 0.05, 0], sand: [620, 0.17, 0.26, 0.05, 0], grass: [1250, 0.15, 0.16, 0.05, 0], wood: [650, 0.06, 0.24, 0.085, 0.34] } as Record<Ground, number[]>)[on];
    for (const [delay, k] of [[0, 1], [0.09, 0.6]]) {
      const s = c.createBufferSource(), b = c.createBiquadFilter(), g = c.createGain(), pick = 0.85 + Math.random() * 0.3; s.buffer = on === 'gravel' ? this.grit : this.noise; b.type = 'lowpass'; b.frequency.value = f * pick * (k < 1 ? 1.25 : 1); b.Q.value = 0.4;
      const slow = on === 'sand' || on === 'grass' || on === 'gravel' ? 0.03 : 0.005; g.gain.setValueAtTime(0, t + delay); g.gain.linearRampToValueAtTime(loud * k * hard * pick, t + delay + slow); g.gain.setTargetAtTime(0, t + delay + slow, l * 0.4); s.connect(b); b.connect(g); g.connect(this.master); s.start(t + delay, Math.random() * 4); s.stop(t + delay + l * 3 + 0.1);
    }
    // The sole itself, heard on anything firm.
    if (tap) { const s = c.createBufferSource(), b = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.noise; b.type = 'bandpass'; b.frequency.value = (on === 'wood' ? 900 : 1500) * (0.88 + Math.random() * 0.24); b.Q.value = 0.9; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(tap * hard * (0.8 + Math.random() * 0.4), t + 0.004); g.gain.setTargetAtTime(0, t + 0.004, 0.012); s.connect(b); b.connect(g); g.connect(this.master); s.start(t, Math.random() * 6); s.stop(t + 0.12); }
    const board = on === 'wood' ? 0.8 + Math.random() * 0.5 : 0.95 + Math.random() * 0.1; // every board has its own sound
    this.note(this.master, t, on === 'wood' ? 0.09 : 0.06, (on === 'wood' ? 150 : 88) * board, (on === 'wood' ? 95 : 52) * board, thud * hard * (0.75 + 0.5 * Math.random()));
  }

  update(dt: number, h: Heard) {
    const c = this.ctx; if (!c || !this.ready || c.state !== 'running') return;
    this.master.gain.setTargetAtTime(h.paused ? 0 : this.volume, c.currentTime, 0.15);
    const rang = this.hour < 0 ? 0 : strokes(this.hour, h.hour); this.hour = h.hour;
    if (h.paused) return;
    if ((this.wait.look -= dt) < 0) { this.wait.look = 0.4; this.listen(h); }
    const w = this.around, v = h.walking ? 0 : h.speed, on = groundSound(this.terrain.surface(h.x, h.z)), deck = this.terrain.onDeck(h.x, h.z, h.y), under = !!this.terrain.bore(h.x, h.z, h.y), ground: Ground = deck || under ? 'hard' : on;
    const t = c.currentTime, gust = 0.55 + 0.3 * Math.sin(t * 0.23) + 0.15 * Math.sin(t * 0.71 + 2), day = near(Math.abs(h.hour - 12.5), 7.5, 9.5);
    this.echo.gain.setTargetAtTime(under ? 0.5 : 0, t, 0.12);
    this.set('breeze', under ? 0.02 : (0.10 + 0.06 * w.water) * gust, 260 + 170 * gust, undefined, 0.8); this.set('leaves', under ? 0 : 0.075 * w.trees * gust ** 2, 1900 + 500 * gust, undefined, 0.8);
    this.set('air', Math.min(0.42, 0.0032 * (v + h.speed * 0.15) ** 2), 260 + v * 26, undefined, 0.3);
    // Under the tyres: a hum on asphalt, single stones that become a steady crunch as speed grows, a dull rush in sand, a brush of blades in grass.
    const roll = Math.min(1, v / 9) ** 0.8, fast = Math.min(1, Math.max(0, (v - 1.2) / 4.5));
    this.set('tyre', (ground === 'hard' ? 0.17 : ground === 'grass' || ground === 'sand' ? 0.05 : 0.12) * roll, 330 + v * 42);
    this.set('sparse', ground === 'gravel' ? 0.28 * Math.min(1, v / 1.5) * (1 - 0.75 * fast) : 0, 3600 + v * 200, 0.75 + 0.35 * Math.min(1, v / 5)); this.set('grit', ground === 'gravel' ? 0.46 * roll * fast ** 0.7 : 0, 3400 + v * 190, 0.85 + 0.03 * Math.min(v, 9));
    this.set('rattle', ground === 'setts' ? 0.75 * roll : ground === 'rock' ? 0.34 * roll : ground === 'wood' ? 0.5 * roll : 0, 700 + v * 70, 0.6 + v * 0.07);
    this.set('sand', ground === 'sand' ? 0.34 * roll : 0, 480 + v * 40); this.set('brush', ground === 'grass' ? 0.20 * roll * (0.75 + 0.25 * Math.sin(t * 7.1) * Math.sin(t * 3.3)) : 0, 1200 + v * 60);
    const coasting = !h.walking && v > 0.6 && h.cadence < 8; gearing(clicks(v)).forEach((g, i) => this.set(`wheel${i}`, coasting ? g.share * 0.13 / (1 + v * 0.05) : 0, undefined, g.rate, 0.05));
    this.set('chain', h.walking || h.cadence < 8 ? 0 : 0.035 + Math.min(0.05, h.power * 0.00012), 760 + h.power * 0.4, Math.max(0.3, ((h.cadence / 60) * 44) / 62), 0.1);
    this.set('brake', !h.walking && h.braking && v > 0.5 ? 0.14 * Math.min(1, v / 4) : 0, 620 + v * 45, undefined, 0.08);
    this.traffic(dt, h);
    this.set('sea', 0.28 * w.water, 900 + 900 * w.water, undefined, 0.6);
    this.set('town', (0.05 + 0.22 * w.road) * (0.35 + 0.65 * day), undefined, undefined, 0.8);
    if (h.walking) { const now = Math.floor(h.strides * 2 + 0.2); if (now !== this.steps) { this.steps = now; if (h.speed > 0.4) this.step(this.terrain.onDeck(h.x, h.z, h.y) ? 'hard' : on, 0.6 + Math.min(0.7, h.speed * 0.12)); } }
    if (!under) {
      if ((this.wait.bird -= dt * day * (0.15 + w.trees)) < 0) { this.wait.bird = 3 + Math.random() * 9; this.song(h); }
      if ((this.wait.gull -= dt * (0.05 + day) * (0.08 + w.water)) < 0) { this.wait.gull = 9 + Math.random() * 22; this.gull(h); }
    }
    if (h.duck && h.duck.d < 45 && !under && (this.wait.duck -= dt * (0.1 + day)) < 0) { this.wait.duck = 14 + Math.random() * 30; this.quack(h, h.duck.x, h.duck.z, h.duck.d); }
    if (rang) this.bell(h, rang);
  }

  /** Open water with waves on it, which a pond has not. */
  private sea(x: number, z: number) { return this.terrain.surface(x, z) === WATER && this.terrain.pond(x, z) == null; }
  /** How close the sea, trees and roads with traffic are, each 0 to 1. */
  private listen(h: Heard) {
    let water = 0, trees = 0, road = 0;
    for (const [r, much] of [[8, 1], [25, 0.8], [55, 0.5], [110, 0.22]]) for (let k = 0; k < 8; k++) if (this.sea(h.x + Math.cos(k * 0.785) * r, h.z + Math.sin(k * 0.785) * r)) water = Math.max(water, much);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) trees += (this.trees.get(groveOf(h.x + i * 40, h.z + j * 40)) ?? 0) * (i || j ? 0.5 : 1);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const l = this.roads.get(squareOf(Math.floor(h.x / HEARD) + i, Math.floor(h.z / HEARD) + j)) ?? []; for (let k = 0; k < l.length; k += 3) { const x = l[k], z = l[k + 1], loud = l[k + 2], d = Math.abs(x - h.x) + Math.abs(z - h.z); if (d < HEARD) road = Math.max(road, loud * near(d, 10, HEARD) ** 1.5); } }
    this.around = { water, trees: Math.min(1, trees / 130), road };
  }
}
