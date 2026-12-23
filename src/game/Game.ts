// Owns the 3D scene and the ride. The interface talks to it through methods and `snapshot()`.
import * as THREE from 'three';
import { buildBuildings, facadeMaterial } from '../world/buildings';
import type { MapData } from '../world/data';
import { buildBridges, buildGround, buildShore } from '../world/ground';
import { Grass } from '../world/grass';
import { Plants } from '../world/plants';
import { Post, shoreTexture } from '../world/post';
import { Props } from '../world/props';
import { Sky, type TimeOfDay } from '../world/sky';
import { groundMaterial, noiseTexture, WATER } from '../world/surfaces';
import { Terrain } from '../world/terrain';
import { BikeModel } from './bikeModel';
import { mapImage } from './mapImage';
import { Rider } from './rider';
import { RoadGraph, type Turn } from './roads';
import { STARTS } from './starts';
import { CAMERAS, type Camera, type Settings } from './settings';

/** What the game needs from the real bike. */
export interface BikeLink { connected: () => boolean; power: () => number; cadence: () => number; setGrade: (pct: number) => void }

export interface Snapshot {
  x: number; z: number; heading: number; speedKmh: number; powerW: number; cadence: number; grade: number; altitude: number;
  distance: number; climb: number; seconds: number; joules: number; street?: string; follow: boolean; turn: Turn; turnIn: number | null; camera: Camera; fps: number;
}

const ROADS_ONLY = (e: { k: string }) => e.k !== 'service' && e.k !== 'path' && e.k !== 'footway' && e.k !== 'track';
const bearing = (deg: number) => Math.PI - (deg * Math.PI) / 180; // compass to game heading

export class Game {
  readonly map: HTMLCanvasElement;
  readonly rider: Rider;
  readonly terrain: Terrain;
  mode: 'menu' | 'ride' | 'paused' = 'menu';
  private link: BikeLink | null = null;
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(58, 1, 0.2, 9000);
  private sky: Sky;
  private post: Post;
  private plants: Plants;
  private grass: Grass;
  private props: Props;
  private facade: THREE.MeshStandardMaterial;
  private bike = new BikeModel();
  private view: Camera = 'behind';
  private eye = new THREE.Vector3();
  private look = new THREE.Vector3();
  private cut = true; // jump the camera instead of gliding
  private frame = 0;
  private last = 0;
  private clock = 0;
  private maxPixels = 2;
  private pixels = 1;
  private frames = { n: 0, t: 0, fps: 60 };
  private power = 0;
  private cadence = 0;
  private sentAt = 0;
  /** Set by the interface: keys and controller. */
  readonly keys = { pedal: false, sprint: false, cruise: false, left: false, right: false, brake: false };

  constructor(private canvas: HTMLCanvasElement, readonly data: MapData, settings: Settings) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    this.renderer.toneMapping = THREE.NoToneMapping; // done at the end, in Post
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.terrain = new Terrain(data);
    this.rider = new Rider(this.terrain, new RoadGraph(data.world));
    const noise = noiseTexture(), ground = groundMaterial(noise);
    this.facade = facadeMaterial(noise);
    this.sky = new Sky(this.scene, this.renderer);
    this.post = new Post(this.renderer, this.sky, noise, shoreTexture(data.surface, data.world.half, WATER), data.world.half);
    this.plants = new Plants(data.world, this.terrain, this.renderer);
    this.props = new Props(data.world, this.terrain, noise);
    const rail = new THREE.MeshStandardMaterial({ color: '#59666b', roughness: 0.5, metalness: 0.4, side: THREE.DoubleSide });
    const land = buildGround(data, this.terrain, ground);
    this.grass = new Grass(data, land, noise);
    this.scene.add(
      land, this.grass.group, buildShore(data, this.terrain, ground), buildBridges(data, this.terrain, ground, rail),
      buildBuildings(data.world, this.terrain, this.facade), this.plants.group, this.props.group, this.bike.group,
    );
    this.map = mapImage(data);
    this.start(STARTS[0].id);
    this.apply(settings);
    this.resize();
    window.addEventListener('resize', this.resize);
    this.frame = requestAnimationFrame(this.tick);
  }

  setLink(link: BikeLink) { this.link = link; }

  private time?: TimeOfDay;
  private quality?: Settings['quality'];
  apply(s: Settings) {
    if (s.time !== this.time) { this.time = s.time; this.sky.set(s.time, this.facade); }
    const q = { 
      low: { px: 0.8, shadow: 1024, reach: 160, near: 35, far: 800, grass: [], post: { samples: 2, occlusion: false, reflections: false } },
      medium: { px: 1.25, shadow: 2048, reach: 260, near: 55, far: 1200, grass: [{ step: 0.14, from: 0, to: 14, blades: 3 }, { step: 0.34, from: 10, to: 34, blades: 4 }], post: { samples: 4, occlusion: true, reflections: true } },
      high: { px: 1.6, shadow: 3072, reach: 420, near: 75, far: 2400, grass: [{ step: 0.09, from: 0, to: 13, blades: 3 }, { step: 0.22, from: 9.5, to: 30, blades: 4 }, { step: 0.5, from: 22, to: 60, blades: 5 }], post: { samples: 4, occlusion: true, reflections: true } },
    }[s.quality];
    this.maxPixels = Math.min(window.devicePixelRatio, q.px);
    this.pixels = this.maxPixels;
    this.renderer.setPixelRatio(this.pixels);
    this.sky.shadows(q.shadow, q.reach);
    this.post.setQuality(q.post);
    this.plants.nearDistance = q.near; this.plants.farDistance = q.far;
    if (s.quality !== this.quality) { this.quality = s.quality; this.grass.setRings(q.grass); }
    this.bike.setJersey(s.jersey);
    this.rider.riderKg = s.riderKg;
    this.rider.setFollow(s.steering === 'road');
    this.setCamera(s.camera);
    this.resize();
  }

  start(id: string) {
    const s = STARTS.find((q) => q.id === id) ?? STARTS[0];
    this.moveTo(s.x, s.z, bearing(s.heading));
    this.rider.resetTrip();
  }

  /** Put the rider on the road nearest to a point on the map. */
  moveTo(x: number, z: number, heading = this.rider.heading) {
    this.rider.place(x, z, heading, ROADS_ONLY);
    this.power = this.cadence = 0;
    this.cut = true;
  }

  /** Back onto the nearest road or path, from anywhere. */
  toRoad() { this.rider.place(this.rider.x, this.rider.z); this.cut = true; }

  steer(turn: Turn) { if (this.rider.follow) this.rider.route.ask(turn); }
  turnBack() { this.rider.turnBack(); }
  setCamera(c: Camera) { if (c !== this.view) this.cut = true; this.view = c; this.bike.showRider(c !== 'saddle'); }
  nextCamera(): Camera { this.setCamera(CAMERAS[(CAMERAS.indexOf(this.view) + 1) % CAMERAS.length]); return this.view; }

  setMode(m: Game['mode']) {
    if (m === this.mode) return;
    if (m !== 'paused' && this.mode !== 'paused') this.cut = true;
    if (this.mode === 'paused' && m === 'menu') this.cut = true;
    this.mode = m;
    Object.assign(this.keys, { pedal: false, sprint: false, left: false, right: false, brake: false, ...(m === 'menu' ? { cruise: false } : {}) });
    if (m !== 'ride') this.link?.setGrade(0);
  }

  snapshot(): Snapshot {
    const r = this.rider;
    return {
      x: r.x, z: r.z, heading: r.heading, speedKmh: r.speed * 3.6, powerW: this.power, cadence: this.cadence, grade: r.grade, altitude: r.y,
      distance: r.distance, climb: r.climb, seconds: r.seconds, joules: r.joules, street: r.street, follow: r.follow,
      turn: r.follow ? r.route.turn : null, turnIn: r.follow ? r.route.turnIn : null, camera: this.view, fps: this.frames.fps,
    };
  }

  dispose() {
    cancelAnimationFrame(this.frame);
    window.removeEventListener('resize', this.resize);
    this.post.dispose();
    this.renderer.dispose();
  }

  private resize = () => {
    const w = this.canvas.clientWidth || window.innerWidth, h = this.canvas.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h, false);
    const px = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    this.post.setSize(px.x, px.y);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  };

  private tick = (now: number) => {
    this.frame = requestAnimationFrame(this.tick);
    const dt = Math.min(0.1, (now - this.last) / 1000 || 0.016);
    this.measure(now - this.last);
    this.last = now;
    this.step(dt);
    this.draw();
  };

  private draw() { this.post.render(this.scene, this.camera, this.clock); }

  /** Advance the ride and the view. Public so a test can run it without waiting for frames. */
  step(dt: number) {
    this.clock += dt;
    if (this.mode === 'ride') this.pedal(dt);
    const r = this.rider, moving = this.mode === 'ride';
    this.bike.group.position.set(r.x, r.y, r.z);
    this.bike.group.rotation.y = r.heading;
    if (this.mode !== 'paused') {
      this.bike.update(dt, { speed: moving ? r.speed : 0, cadence: moving ? this.cadence : 0, lean: r.lean, pitch: Math.atan(r.grade / 100), steer: Math.max(-0.5, Math.min(0.5, r.lean * 0.35 - (r.follow ? 0 : r.steer * 0.25))) });
      this.place(dt);
    }
    this.plants.time.value = this.grass.time.value = this.clock;
    this.plants.update(this.camera.position);
    this.grass.update(this.camera.position, this.renderer);
    this.props.update(this.camera.position.x, this.camera.position.z);
    this.camera.updateMatrixWorld();
    this.sky.update(this.camera.position);
  }

  private pedal(dt: number) {
    const k = this.keys, real = this.link?.connected() ?? false;
    if (real) {
      this.power = this.link!.power();
      this.cadence = this.link!.cadence();
    } else {
      const want = k.sprint ? 520 : k.pedal || k.cruise ? 190 : 0;
      this.power += (want - this.power) * Math.min(1, dt * 2.5);
      if (!want && this.power < 3) this.power = 0;
      this.cadence += ((want ? (k.sprint ? 108 : 86) : 0) - this.cadence) * Math.min(1, dt * 3);
    }
    const steer = (k.right ? 1 : 0) - (k.left ? 1 : 0);
    // Small steps keep steering and collisions honest when frames are slow.
    const n = Math.ceil(dt / 0.034);
    for (let i = 0; i < n; i++) this.rider.update(dt / n, { powerW: this.power, steer, brake: k.brake ? 1 : 0 });
    if (real && this.clock - this.sentAt > 0.5) {
      this.sentAt = this.clock;
      this.link!.setGrade(Math.round(this.rider.grade * 5) / 5);
    }
  }

  private place(dt: number) {
    const r = this.rider, s = Math.sin(r.heading), c = Math.cos(r.heading);
    const eye = new THREE.Vector3(), look = new THREE.Vector3();
    let quick = 6;
    if (this.mode === 'menu') {
      const a = this.clock * 0.035 + 0.8;
      eye.set(r.x + Math.cos(a) * 330, r.y + 125, r.z + Math.sin(a) * 330);
      look.set(r.x, r.y + 5, r.z);
      quick = 100;
    } else if (this.view === 'saddle') {
      eye.set(r.x + s * 0.12, r.y + 1.62, r.z + c * 0.12);
      look.set(r.x + s * 12, r.y + 0.9 + r.grade * 0.1, r.z + c * 12);
      quick = 100;
    } else if (this.view === 'side') {
      eye.set(r.x + c * 4.2 + s * 1.2, r.y + 1.3, r.z - s * 4.2 + c * 1.2);
      look.set(r.x, r.y + 0.95, r.z);
      quick = 9;
    } else {
      const [back, up] = this.view === 'far' ? [9.5, 4.2] : [4.6, 2.25];
      eye.set(r.x - s * back, r.y + up - (r.grade / 100) * back * 0.6, r.z - c * back);
      look.set(r.x + s * 5, r.y + 1.05 + r.grade * 0.03, r.z + c * 5);
    }
    if (this.mode !== 'menu') eye.y = Math.max(eye.y, this.terrain.ground(eye.x, eye.z) + 0.5);
    // Follow the position tightly but let the direction trail, which reads as smooth steering.
    const k = this.cut ? 1 : 1 - Math.exp(-dt * quick);
    this.moved.set(r.x, r.y, r.z).sub(this.was);
    if (!this.cut && this.mode === 'ride') { this.eye.add(this.moved); this.look.add(this.moved); }
    this.was.set(r.x, r.y, r.z);
    this.eye.lerp(eye, k); this.look.lerp(look, k);
    this.cut = false;
    this.camera.position.copy(this.eye);
    this.camera.up.set(0, 1, 0);
    if (this.mode === 'ride' && this.view === 'saddle') this.camera.up.set(c * r.lean * 0.6, 1, -s * r.lean * 0.6).normalize();
    this.camera.lookAt(this.look);
  }
  private was = new THREE.Vector3();
  private moved = new THREE.Vector3();

  /** Lower the resolution when frames take too long, and raise it again when there is room. */
  private measure(ms: number) {
    if (ms > 250) return; // a hidden tab or a hitch, not a slow scene
    const f = this.frames;
    f.n++; f.t += ms;
    if (f.t < 1500) return;
    f.fps = Math.round((f.n * 1000) / f.t);
    f.n = f.t = 0;
    const next = f.fps < 45 ? this.pixels * 0.85 : f.fps > 57 ? this.pixels * 1.08 : this.pixels;
    const px = Math.max(Math.min(0.7, this.maxPixels), Math.min(this.maxPixels, next));
    if (Math.abs(px - this.pixels) < 0.02) return;
    this.pixels = px;
    this.renderer.setPixelRatio(px);
    this.resize();
  }
}
