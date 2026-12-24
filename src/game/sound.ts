// Everything heard in the game, made from noise and sine waves as it plays: no recordings.
import type { World } from '../world/data';
import { SOLID, WATER } from '../world/surfaces';
import type { Terrain } from '../world/terrain';

export interface Heard {
  x: number; y: number; z: number; /** Direction of the ears; forward is (sin, cos). */ heading: number;
  /** m/s of the bike, or of someone on foot; pedalling rpm; watts. */
  speed: number; cadence: number; power: number; walking: boolean; braking: boolean;
  /** Strides taken on foot, two steps in each. */
  strides: number; hour: number; paused: boolean;
}
export type Ground = 'hard' | 'gravel' | 'setts' | 'grass' | 'wood' | 'rock';
/** What the wheels or shoes are on, from the class of the ground. */
export const groundSound = (cls: number): Ground => ({ 3: 'setts', 5: 'gravel', 6: 'grass', 7: 'grass', 8: 'grass', 9: 'rock', 10: 'gravel', 11: 'grass', 14: 'grass', 15: 'wood' } as Record<number, Ground>)[cls & ~SOLID] ?? 'hard';
/** Freewheel clicks a second at a speed: 36 teeth in a wheel 2.1 m round. */
export const clicks = (speed: number) => (speed / 2.1) * 36;
const BELLS = { x: -544, z: -170.5 }; // the church's tower
/** Strokes of the church bell between two moments on the clock, in hours: as many as the hour, from eight to nine. */
export function strokes(before: number, now: number): number {
  const h = Math.floor(now); if (Math.floor(before) === h || now < before || now - before > 0.5 || h < 8 || h > 21) return 0;
  return ((h + 11) % 12) + 1;
}

const near = (d: number, close: number, far: number) => Math.max(0, Math.min(1, (far - d) / (far - close)));

export class Sound {
  private ctx?: AudioContext;
  private master!: GainNode;
  private echo!: GainNode;
  private layers: Record<string, { gain: GainNode; tone?: BiquadFilterNode; source?: AudioBufferSourceNode }> = {};
  private noise!: AudioBuffer;
  private grit!: AudioBuffer;
  private volume = 0.7;
  private wait = { look: 0, bird: 2, gull: 6 };
  private around = { water: 0, trees: 0, road: 0 };
  private steps = 0;
  private hour = -1;
  private trees = new Map<number, number>();
  private roads: [number, number, number][] = [];

  constructor(world: World, private terrain: Terrain) {
    for (const [x, z, kind] of world.trees) if (kind !== 'bush') { const k = Math.floor(x / 40) * 1000 + Math.floor(z / 40); this.trees.set(k, (this.trees.get(k) ?? 0) + 1); }
    const loud: Record<string, number> = { secondary: 0.8, secondary_link: 0.6, tertiary: 0.5, tertiary_link: 0.4, residential: 0.12 };
    for (const e of world.edges) if (loud[e.k]) for (const [x, z] of e.p) this.roads.push([x, z, loud[e.k]]);
    for (const b of world.bridges) if (b.big) for (const [x, z] of b.p) this.roads.push([x, z, 1]);
  }

  /** Browsers allow sound only after a key or a click. */
  start() {
    if (this.ctx) { if (this.ctx.state === 'suspended' && !document.hidden) void this.ctx.resume(); return; }
    if (typeof AudioContext === 'undefined') return;
    const c = (this.ctx = new AudioContext()), out = c.createDynamicsCompressor();
    out.threshold.value = -14; out.ratio.value = 5; out.connect(c.destination);
    this.master = c.createGain(); this.master.gain.value = 0; this.master.connect(out);
    this.noise = this.fill(4, () => { let b = 0; return () => { const w = Math.random() * 2 - 1; b = 0.985 * b + 0.12 * w; return b * 0.9 + w * 0.16; }; });
    // Loose stones: separate grains instead of a steady hiss.
    this.grit = this.fill(3, () => { let e = 0; return () => { if (Math.random() < 0.0042) e = 0.25 + Math.random() * 0.75; e *= 0.9945; return e * (Math.random() * 2 - 1); }; });
    // An underpass answers with an echo.
    const room = c.createConvolver(), tail = c.createBuffer(2, c.sampleRate * 1.3, c.sampleRate);
    for (let k = 0; k < 2; k++) { const d = tail.getChannelData(k); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.exp((-i / c.sampleRate) * 5.2); }
    room.buffer = tail; this.echo = c.createGain(); this.echo.gain.value = 0; this.master.connect(this.echo); this.echo.connect(room); room.connect(out);
    this.loop('breeze', this.noise, 'lowpass', 420, 0.5); this.loop('leaves', this.noise, 'bandpass', 3400, 0.6); this.loop('air', this.noise, 'bandpass', 520, 0.7);
    this.loop('tyre', this.noise, 'bandpass', 900, 0.9); this.loop('grit', this.grit, 'bandpass', 2600, 0.6); this.loop('rattle', this.noise, 'lowpass', 160, 1.2);
    this.loop('sea', this.noise, 'lowpass', 520, 0.4); this.loop('lap', this.grit, 'lowpass', 900, 0.8); this.loop('town', this.noise, 'lowpass', 260, 0.4); this.loop('brake', this.noise, 'bandpass', 2900, 7);
    // One second of freewheel and of chain, played faster or slower.
    this.loop('wheel', this.ticks(40, 5200, 0.0011), 'highpass', 1800, 0.4); this.loop('chain', this.ticks(26, 1500, 0.006), 'bandpass', 1500, 0.8);
  }

  setVolume(v: number) { this.volume = v; }
  dispose() { void this.ctx?.close(); this.ctx = undefined; }

  private fill(seconds: number, make: () => () => number) {
    const c = this.ctx!, b = c.createBuffer(1, c.sampleRate * seconds, c.sampleRate), d = b.getChannelData(0), next = make(), n = d.length, blend = Math.floor(c.sampleRate * 0.05);
    for (let i = 0; i < n; i++) d[i] = next();
    // No click where the loop closes.
    for (let i = 0; i < blend; i++) { const t = i / blend; d[n - blend + i] = d[n - blend + i] * (1 - t) + d[i] * t; }
    return b;
  }
  private ticks(count: number, pitch: number, decay: number) {
    const c = this.ctx!, b = c.createBuffer(1, c.sampleRate, c.sampleRate), d = b.getChannelData(0);
    for (let k = 0; k < count; k++) { const at = Math.floor((k / count) * d.length), loud = 0.7 + 0.3 * Math.random(); for (let i = 0; i < c.sampleRate * decay * 6; i++) { const t = i / c.sampleRate; d[(at + i) % d.length] += loud * Math.exp(-t / decay) * (Math.sin(t * pitch * Math.PI * 2) * 0.6 + (Math.random() - 0.5) * 0.9); } }
    return b;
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
    pan.pan.value = Math.max(-0.9, Math.min(0.9, (-dx * Math.cos(h.heading) + dz * Math.sin(h.heading)) / d)); g.gain.value = loud; g.connect(pan); pan.connect(this.master);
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
    const t = this.ctx!.currentTime + 0.05, a = Math.random() * 7, far = 14 + Math.random() * 45, to = this.from(h, h.x + Math.cos(a) * far, h.z + Math.sin(a) * far, 0.11 * near(far, 8, 80)), kind = Math.random(), p = 0.93 + Math.random() * 0.14;
    if (kind < 0.36) for (let k = 0; k < 4 + Math.random() * 4; k++) { this.note(to, t + k * 0.36, 0.13, 5300 * p, 5100 * p, 0.8); this.note(to, t + k * 0.36 + 0.16, 0.15, 3900 * p, 3850 * p, 0.9); } // great tit
    else if (kind < 0.62) { let at = t; for (let k = 0; k < 15; k++) { const f = (5000 - k * 165) * p; this.note(to, at, 0.075, f, f * 0.72, 0.45 + k * 0.03); at += 0.155 - k * 0.0055; } this.note(to, at, 0.16, 2600 * p, 4300 * p, 0.9); } // chaffinch
    else if (kind < 0.88) { let at = t; for (let k = 0; k < 5 + Math.random() * 4; k++) { const f = (1900 + Math.random() * 1000) * p, l = 0.12 + Math.random() * 0.2; this.note(to, at, l, f, f * (0.8 + Math.random() * 0.5), 0.8); at += l * 1.15; } for (let k = 0; k < 4; k++) this.note(to, at + k * 0.05, 0.045, 5200 + Math.random() * 1700, 4300, 0.22); } // blackbird
    else for (let k = 0; k < 3; k++) this.note(to, t + k * 0.42, 0.22, 640 * p, 520 * p, 0.34, 'sawtooth', 58); // crow
  }
  private gull(h: Heard) {
    const t = this.ctx!.currentTime + 0.05, a = Math.random() * 7, to = this.from(h, h.x + Math.cos(a) * 50, h.z + Math.sin(a) * 50, 0.035 + 0.04 * this.around.water), tone = this.ctx!.createBiquadFilter(), n = 2 + Math.floor(Math.random() * 5), p = 0.9 + Math.random() * 0.25;
    tone.type = 'bandpass'; tone.frequency.value = 1700; tone.Q.value = 1.1; tone.connect(to);
    for (let k = 0; k < n; k++) { const l = k ? 0.24 : 0.55; this.note(tone, t + (k ? 0.35 + k * 0.33 : 0), l, 820 * p, 1350 * p, 0.5, 'sawtooth', 9); this.note(tone, t + (k ? 0.35 + k * 0.33 : 0), l, 1640 * p, 2500 * p, 0.2, 'triangle', 9); }
  }
  private bell(h: Heard, count: number) {
    const d = Math.hypot(h.x - BELLS.x, h.z - BELLS.z), loud = 0.42 * near(d, 30, 1500) ** 2.2; if (loud < 0.004) return;
    const to = this.from(h, BELLS.x, BELLS.z, loud), t = this.ctx!.currentTime + 0.1 + d / 340;
    // Partials of a bell: hum, prime, minor third, fifth, octave and above, the high ones dying first.
    for (let k = 0; k < count; k++) for (const [f, a, s] of [[0.5, 0.5, 5.5], [1, 0.42, 3.8], [1.19, 0.4, 3], [1.5, 0.18, 2.4], [2, 0.5, 2.2], [2.52, 0.16, 1.2], [3.01, 0.14, 0.9], [4.1, 0.09, 0.5]]) {
      const o = this.ctx!.createOscillator(), g = this.ctx!.createGain(), at = t + k * 2.3; o.frequency.value = 294 * f; g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(a, at + 0.006); g.gain.setTargetAtTime(0, at + 0.006, s * 0.42); o.connect(g); g.connect(to); o.start(at); o.stop(at + s * 2.6);
    }
  }
  private step(on: Ground, hard: number) {
    const c = this.ctx!, t = c.currentTime, [f, q, l, loud] = ({ hard: [1100, 0.8, 0.05, 0.2], rock: [1400, 0.7, 0.05, 0.2], setts: [1200, 0.8, 0.05, 0.2], gravel: [2300, 0.5, 0.15, 0.36], grass: [900, 0.4, 0.13, 0.13], wood: [260, 1.6, 0.09, 0.5] } as Record<Ground, number[]>)[on];
    for (const [delay, k] of [[0, 1], [0.075, 0.55]]) {
      const s = c.createBufferSource(), b = c.createBiquadFilter(), g = c.createGain(); s.buffer = on === 'gravel' ? this.grit : this.noise; b.type = 'bandpass'; b.frequency.value = f * (0.85 + Math.random() * 0.3) * (k < 1 ? 1.35 : 1); b.Q.value = q;
      g.gain.setValueAtTime(0, t + delay); g.gain.linearRampToValueAtTime(loud * k * hard, t + delay + 0.006); g.gain.setTargetAtTime(0, t + delay + 0.012, l * 0.4); s.connect(b); b.connect(g); g.connect(this.master); s.start(t + delay, Math.random() * 2.5); s.stop(t + delay + l * 3 + 0.05);
    }
    if (on === 'hard' || on === 'wood') this.note(this.master, t, 0.05, on === 'wood' ? 130 : 95, 55, 0.12 * hard);
  }

  update(dt: number, h: Heard) {
    const c = this.ctx; if (!c || c.state !== 'running') return;
    this.master.gain.setTargetAtTime(h.paused ? 0 : this.volume, c.currentTime, 0.15);
    const rang = this.hour < 0 ? 0 : strokes(this.hour, h.hour); this.hour = h.hour;
    if (h.paused) return;
    if ((this.wait.look -= dt) < 0) { this.wait.look = 0.4; this.listen(h); }
    const w = this.around, v = h.walking ? 0 : h.speed, on = groundSound(this.terrain.surface(h.x, h.z)), deck = this.terrain.onDeck(h.x, h.z, h.y), under = !!this.terrain.bore(h.x, h.z, h.y), ground: Ground = deck || under ? 'hard' : on;
    const t = c.currentTime, gust = 0.55 + 0.3 * Math.sin(t * 0.23) + 0.15 * Math.sin(t * 0.71 + 2), day = near(Math.abs(h.hour - 12.5), 7.5, 9.5);
    this.echo.gain.setTargetAtTime(under ? 0.5 : 0, t, 0.12);
    this.set('breeze', under ? 0.01 : (0.035 + 0.03 * w.water) * gust, 330 + 160 * gust, undefined, 0.6); this.set('leaves', under ? 0 : 0.05 * w.trees * gust ** 2, 3000 + 700 * gust, undefined, 0.6);
    this.set('air', Math.min(0.3, 0.0021 * (v + h.speed * 0.15) ** 2), 380 + v * 34);
    const soft = ground === 'grass' ? 0.5 : 1; this.set('tyre', soft * Math.min(0.13, v * 0.0085), (ground === 'grass' ? 420 : 620) + v * 75);
    this.set('grit', ground === 'gravel' ? Math.min(0.55, v * 0.1) : ground === 'grass' ? Math.min(0.08, v * 0.02) : 0, 1900 + v * 160, 0.7 + v * 0.06);
    this.set('rattle', ground === 'setts' ? Math.min(0.75, v * 0.13) : ground === 'rock' || ground === 'wood' ? Math.min(0.4, v * 0.08) : 0, 110 + v * 14, 0.8 + v * 0.05);
    const coasting = !h.walking && v > 0.6 && h.cadence < 8; this.set('wheel', coasting ? 0.09 + Math.min(0.035, v * 0.004) : 0, undefined, Math.max(0.05, clicks(v) / 40), 0.03);
    this.set('chain', h.walking || h.cadence < 8 ? 0 : 0.012 + Math.min(0.03, h.power * 0.00007), 1300 + h.power, Math.max(0.1, ((h.cadence / 60) * 44) / 26), 0.06);
    this.set('brake', !h.walking && h.braking && v > 0.8 ? 0.035 : 0, 2500 + v * 60, undefined, 0.04);
    const swell = 0.6 + 0.4 * Math.sin(t * 0.62) * Math.sin(t * 0.17 + 1); this.set('sea', 0.2 * w.water * swell, 360 + 240 * swell, undefined, 0.4); this.set('lap', 0.2 * w.water ** 2 * swell, 800, 0.5, 0.3);
    this.set('town', (0.016 + 0.085 * w.road) * (0.35 + 0.65 * day), undefined, undefined, 0.8);
    if (h.walking) { const now = Math.floor(h.strides * 2 + 0.2); if (now !== this.steps) { this.steps = now; if (h.speed > 0.4) this.step(this.terrain.onDeck(h.x, h.z, h.y) ? 'hard' : on, 0.6 + Math.min(0.7, h.speed * 0.12)); } }
    if (!under) {
      if ((this.wait.bird -= dt * day * (0.15 + w.trees)) < 0) { this.wait.bird = 1.6 + Math.random() * 6; this.song(h); }
      if ((this.wait.gull -= dt * (0.05 + day) * (0.08 + w.water)) < 0) { this.wait.gull = 4 + Math.random() * 12; this.gull(h); }
    }
    if (rang) this.bell(h, rang);
  }

  /** How close the sea, trees and roads with traffic are, each 0 to 1. */
  private listen(h: Heard) {
    let water = 0, trees = 0, road = 0;
    for (const [r, much] of [[8, 1], [25, 0.8], [55, 0.5], [110, 0.22]]) for (let k = 0; k < 8; k++) if (this.terrain.surface(h.x + Math.cos(k * 0.785) * r, h.z + Math.sin(k * 0.785) * r) === WATER) water = Math.max(water, much);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) trees += (this.trees.get((Math.floor(h.x / 40) + i) * 1000 + Math.floor(h.z / 40) + j) ?? 0) * (i || j ? 0.5 : 1);
    for (const [x, z, loud] of this.roads) { const d = Math.abs(x - h.x) + Math.abs(z - h.z); if (d < 420) road = Math.max(road, loud * near(d, 10, 420) ** 1.5); }
    this.around = { water, trees: Math.min(1, trees / 45), road };
  }
}
