// Owns the 3D scene and the ride. The interface talks to it through methods and `snapshot()`.
import * as THREE from 'three';
import { buildBuildings, facadeMaterial } from '../world/buildings';
import type { MapData } from '../world/data';
import { buildBridges, buildGround, buildShore } from '../world/ground';
import { Grass } from '../world/grass';
import { GroundMap } from '../world/groundMap';
import { Plants } from '../world/plants';
import { Post, shoreTexture } from '../world/post';
import { Props } from '../world/props';
import { Sky } from '../world/sky';
import { clockText, HOURS, pace, type TimeOfDay } from '../world/daylight';
import { Garden } from '../world/flowers';
import { Boulders, scatterBoulders } from '../world/boulders';
import { carLines, ParkedCars } from '../world/cars';
import { LINES, Monuments, SOLID as MONUMENTS } from '../world/monuments';
import { Lamplight } from '../world/lamplight';
import { groundMaterial, noiseTexture, surfaceUniforms, WATER, type SurfaceUniforms } from '../world/surfaces';
import { Obstacles } from '../world/obstacles';
import { Terrain } from '../world/terrain';
import { surfaceTextures } from '../world/textures';
import { BikeModel } from './bikeModel';
import { Life, STEP } from './life';
import { Sound } from './sound';
import { SIGHTS, type Sight } from './sights';
import { mapImage } from './mapImage';
import { Rider } from './rider';
import { RoadGraph, type Offer, type Turn } from './roads';
import { EYE, Walker, type Pace } from './walker';
import { STARTS } from './starts';
import { CAMERAS, type Camera, type Settings } from './settings';

/** What the game needs from the real bike. */
export interface BikeLink { connected: () => boolean; power: () => number; cadence: () => number; setGrade: (pct: number) => void }

export interface Snapshot {
  x: number; z: number; heading: number; speedKmh: number; powerW: number; cadence: number; grade: number; altitude: number;
  sight: Sight | null; distance: number; climb: number; seconds: number; joules: number; street?: string; follow: boolean; hour: string; walking: boolean; bike: { x: number; z: number; near: boolean }; turn: Turn; turnIn: number | null; turnTo: Omit<Offer, 'distance'> | null; left: Offer | null; right: Offer | null; camera: Camera; fps: number;
}

const ROADS_ONLY = (e: { k: string }) => e.k !== 'service' && e.k !== 'path' && e.k !== 'footway' && e.k !== 'track';
const bearing = (deg: number) => Math.PI - (deg * Math.PI) / 180; // compass to game heading

export class Game {
  readonly map: HTMLCanvasElement;
  readonly rider: Rider;
  readonly terrain: Terrain;
  readonly walker: Walker;
  /** Off the bike and on foot. */
  walking = false;
  mode: 'menu' | 'ride' | 'paused' = 'menu';
  private graph: RoadGraph;
  private obstacles: Obstacles;
  private boulders: Boulders;
  private garden: Garden;
  private monuments: Monuments;
  private parked: ParkedCars;
  private life: Life;
  private sound: Sound;
  private reach = 1; // how much of the camera's usual distance has room
  private link: BikeLink | null = null;
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(58, 1, 0.2, 9000);
  private sky: Sky;
  private post: Post;
  private plants: Plants;
  private grass: Grass;
  private around: GroundMap;
  private props: Props;
  private facade: THREE.MeshStandardMaterial;
  private surfaces: SurfaceUniforms;
  private bike = new BikeModel();
  private afoot = this.bike.afoot();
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
  private standing = false;
  private sentAt = 0;
  /** Set by the interface: keys and controller. */
  readonly keys = { pedal: false, sprint: false, cruise: false, left: false, right: false, brake: false };

  /** The same, for walking. */
  readonly pace: Pace = { ahead: 0, side: 0, run: false, turn: 0, tilt: 0 };

  constructor(private canvas: HTMLCanvasElement, readonly data: MapData, settings: Settings) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, reversedDepthBuffer: true, powerPreference: 'high-performance' });
    this.renderer.toneMapping = THREE.NoToneMapping; // done at the end, in Post
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.terrain = new Terrain(data);
    const stones = scatterBoulders(data.world, this.terrain);
    this.obstacles = new Obstacles({ ...data.world, block: [...(data.world.block ?? []), ...LINES, ...carLines(data.world)] }, [...stones, ...MONUMENTS], this.terrain.bores, this.terrain.perch);
    this.graph = new RoadGraph(data.world);
    this.rider = new Rider(this.terrain, this.graph, this.obstacles);
    this.walker = new Walker(this.terrain, this.obstacles, data.world.piers);
    this.sky = new Sky(this.scene, this.renderer);
    const noise = noiseTexture();
    this.surfaces = surfaceUniforms(surfaceTextures(this.renderer), this.sky.dir);
    const land = new THREE.Group();
    this.around = new GroundMap(land);
    const ground = groundMaterial(noise, this.surfaces, this.around.uniforms);
    this.facade = facadeMaterial(noise, this.surfaces);
    this.post = new Post(this.renderer, this.sky, noise, shoreTexture(data.surface, data.world.half, WATER), data.world.half);
    this.plants = new Plants(data.world, this.terrain, this.renderer, this.surfaces);
    this.props = new Props(data.world, this.terrain, noise, ground);
    this.boulders = new Boulders(stones, this.terrain, ground);
    this.garden = new Garden(this.terrain, ground, this.plants.time);
    this.monuments = new Monuments(this.terrain, this.facade, ground);
    this.parked = new ParkedCars(data.world, this.terrain);
    this.life = new Life(data.world, this.terrain, this.obstacles);
    this.sound = new Sound(data.world, this.terrain);
    const rail = new THREE.MeshStandardMaterial({ color: '#59666b', roughness: 0.5, metalness: 0.4, side: THREE.DoubleSide });
    land.add(buildGround(data, this.terrain, ground));
    this.grass = new Grass(data, this.terrain, this.around.uniforms, noise);
    this.scene.add(
      land, this.boulders.group, this.garden.group, this.monuments.group, this.parked.set.group, this.life.group, this.grass.group, buildShore(data, this.terrain, ground), buildBridges(data, this.terrain, ground, rail),
      buildBuildings(data.world, this.terrain, this.facade), this.plants.group, this.props.group, this.bike.group, this.afoot.group,
    );
    this.lamplight = new Lamplight(data.world, this.terrain);
    this.headlight.position.set(0, 0.95, 0.55); this.headlight.target.position.set(0, 0, 9);
    this.bike.group.add(this.headlight, this.headlight.target);
    this.map = mapImage(data);
    this.start(STARTS[0].id);
    this.apply(settings);
    this.resize();
    window.addEventListener('resize', this.resize);
    this.frame = requestAnimationFrame(this.tick);
  }

  setLink(link: BikeLink) { this.link = link; }

  private daylight?: TimeOfDay;
  private lamplight: Lamplight;
  private headlight = new THREE.SpotLight('#fff0d8', 0, 45, 0.42, 0.75, 1.6);
  /** Time on the clock, in hours. */
  hour = HOURS.cycle;

  /** Set the clock, and everything that shines by it. */
  setHour(hour: number, atOnce = true) {
    this.hour = ((hour % 24) + 24) % 24;
    this.sky.aim(this.hour, this.facade);
    const on = this.sky.look.lamps;
    this.props.light(on); this.lamplight.power = on * 1.15; this.headlight.intensity = on * 26; this.life.night = on;
    if (atOnce) this.sky.repaint(); else this.sky.follow();
  }
  private quality?: Settings['quality'];
  apply(s: Settings) {
    const q = {
      low: { px: 0.8, shadow: 1024, reach: 160, near: 35, far: 800, grass: [], post: { samples: 2, occlusion: false, reflections: false, bounce: false, steady: false } },
      medium: { px: 1.25, shadow: 2048, reach: 260, near: 55, far: 1200, grass: [{ step: 0.14, from: 0, to: 14, blades: 3 }, { step: 0.34, from: 10, to: 34, blades: 4 }], post: { samples: 4, occlusion: true, reflections: true, bounce: false, steady: true } },
      high: { px: 1.6, shadow: 3072, reach: 420, near: 75, far: 2400, grass: [{ step: 0.09, from: 0, to: 13, blades: 3 }, { step: 0.22, from: 9.5, to: 30, blades: 4 }, { step: 0.5, from: 22, to: 60, blades: 5 }], post: { samples: 4, occlusion: true, reflections: true, bounce: true, steady: true } },
      ultra: { px: 2, shadow: 4096, reach: 420, near: 110, far: 3200, grass: [{ step: 0.075, from: 0, to: 15, blades: 3 }, { step: 0.17, from: 11, to: 36, blades: 4 }, { step: 0.40, from: 28, to: 85, blades: 5 }], post: { samples: 4, occlusion: true, reflections: true, bounce: true, steady: true } },
    }[s.quality];
    this.surfaces.uDeep.value = s.quality === 'low' ? 0 : 1;
    this.maxPixels = Math.min(window.devicePixelRatio, q.px);
    this.pixels = this.maxPixels;
    this.renderer.setPixelRatio(this.pixels);
    this.sky.shadows(q.shadow, q.reach);
    this.post.setQuality(q.post);
    this.plants.nearDistance = q.near; this.plants.farDistance = q.far; this.boulders.reach = Math.min(420, q.far * 0.18); this.garden.reach = Math.min(150, q.near * 1.6);
    if (s.quality !== this.quality) { this.quality = s.quality; this.grass.setRings(q.grass); }
    this.bike.setJersey(s.jersey);
    this.rider.riderKg = s.riderKg;
    this.rider.setFollow(s.steering === 'road');
    this.life.amount = !s.life ? 0 : s.quality === 'low' ? 0.5 : 1; this.life.group.visible = s.life; this.parked.reach = s.quality === 'low' ? 160 : 330; this.sound.setVolume(s.sound);
    this.setCamera(s.camera);
    this.lamplight.reach(this.scene);
    if (s.daylight !== this.daylight) { this.daylight = s.daylight; this.setHour(HOURS[s.daylight]); }
    this.resize();
  }

  start(id: string) {
    this.onBike(true);
    const s = STARTS.find((q) => q.id === id) ?? STARTS[0];
    this.moveTo(s.x, s.z, bearing(s.heading));
    this.rider.resetTrip();
  }

  /** Start afresh a little way from a sight, riding towards it with nothing in between. */
  visit(id: string) {
    const s = SIGHTS.find((q) => q.id === id)!, ways = (e: { k: string }) => e.k !== 'service';
    const trees = this.data.world.trees.filter((t) => t[2] !== 'bush' && Math.hypot(t[0] - s.x, t[1] - s.z) < 90);
    let best = { x: s.x, z: s.z, heading: 0, score: -9 };
    this.graph.edges.forEach((e, i) => {
      if (!ways(e) || e.t || !e.p.some(([x, z]) => Math.hypot(x - s.x, z - s.z) < 250)) return;
      for (let d = 2; d < this.graph.length[i]; d += 6) for (const dir of e.o ? [1] as const : [1, -1] as const) {
        const p = this.graph.pose({ edge: i, dir }, d), dx = s.x - p.x, dz = s.z - p.z, far = Math.hypot(dx, dz); if (far < 14 || far > 90) continue;
        const ahead = (dx * p.dx + dz * p.dz) / far; if (ahead < 0.5) continue;
        // The last metres to a building are its own walls.
        const hidden = trees.filter(([x, z]) => { const u = ((x - p.x) * dx + (z - p.z) * dz) / far; return u > 0 && u < far - 4 && Math.abs((x - p.x) * dz - (z - p.z) * dx) / far < 1 + u * 0.06; }).length;
        const score = ahead - Math.min(1.6, hidden * 0.4) + Math.min(1, (this.obstacles.sight(p.x, p.z, s.x, s.z, 0.1) * far + 12) / far) * 2.2 - Math.abs(far - 38) / 60; if (score > best.score) best = { x: p.x, z: p.z, heading: Math.atan2(p.dx, p.dz), score };
      }
    });
    this.onBike(true); this.rider.place(best.x, best.z, best.heading, ways); this.cut = true; this.rider.resetTrip();
  }

  /** The sight someone is at, if any: the closest one within its own distance. */
  private sightHere(x: number, z: number): Sight | null {
    let best: Sight | null = null, near = 1; for (const s of SIGHTS) { const d = Math.hypot(s.x - x, s.z - z) / s.near; if (d < near) { near = d; best = s; } } return best;
  }

  /** Sound may start only after a key or a click. */
  wake() { this.sound.start(); }

  /** Put the rider on the road nearest to a point on the map. */
  moveTo(x: number, z: number, heading = this.rider.heading) {
    this.rider.place(x, z, heading, ROADS_ONLY);
    this.power = this.cadence = 0;
    this.cut = true;
    if (this.walking) this.beside();
  }

  /** Back onto the nearest road or path, from anywhere. */
  toRoad() { if (this.walking) this.rider.place(this.walker.x, this.walker.z); else this.rider.place(this.rider.x, this.rider.z);
    this.cut = true;
    if (this.walking) this.beside();
  }

  /** Step off, or get back on: where the bike stands if it is close, or else with the bike brought here. Returns whether now on foot. */
  hop(): boolean {
    const p = this.camera;
    this.from = { at: p.position.clone(), turn: p.quaternion.clone(), fov: p.fov, left: 1 };
    if (this.walking) {
      if (!this.nearBike()) this.rider.place(this.walker.x, this.walker.z, this.walker.heading);
      this.onBike(true);
      this.cut = true;
    } else {
      this.onBike(false);
      this.beside();
    }
    return this.walking;
  }

  private onBike(on: boolean) {
    this.walking = !on;
    this.rider.speed = this.power = this.cadence = 0;
    Object.assign(this.keys, { pedal: false, sprint: false, cruise: false, left: false, right: false, brake: false });
    if (!on) this.link?.setGrade(0);
    this.bike.park(!on);
    this.afoot.group.visible = !on;
    this.bike.showRider(on && this.view !== 'saddle');
  }

  /** Stand to the left of the bike, a step behind, so that it is in sight. */
  private beside() {
    const r = this.rider, s = Math.sin(r.heading), c = Math.cos(r.heading), w = this.walker;
    w.place(r.x, r.z, r.y, r.heading);
    const free = [1, -1].map((k) => [r.x + c * 1.2 * k - s * 1.5, r.z - s * 1.2 * k - c * 1.5]).find(([x, z]) => w.fits(x, z));
    if (free) w.place(free[0], free[1], r.y, r.heading);
  }

  private nearBike() { return Math.hypot(this.walker.x - this.rider.x, this.walker.z - this.rider.z) < 6; }

  steer(turn: Turn) { if (this.rider.follow) this.rider.route.ask(turn); }
  turnBack() { this.rider.turnBack(); }
  setCamera(c: Camera) { if (c !== this.view) this.cut = true; this.view = c; this.bike.showRider(c !== 'saddle' && !this.walking); }
  nextCamera(): Camera { this.setCamera(CAMERAS[(CAMERAS.indexOf(this.view) + 1) % CAMERAS.length]); return this.view; }

  setMode(m: Game['mode']) {
    if (m === this.mode) return;
    if (m === 'menu' && this.walking) this.onBike(true);
    Object.assign(this.pace, { ahead: 0, side: 0, run: false, turn: 0, tilt: 0 });
    if (m !== 'paused' && this.mode !== 'paused') this.cut = true;
    if (this.mode === 'paused' && m === 'menu') this.cut = true;
    this.mode = m;
    Object.assign(this.keys, { pedal: false, sprint: false, left: false, right: false, brake: false, ...(m === 'menu' ? { cruise: false } : {}) });
    if (m !== 'ride') this.link?.setGrade(0);
  }

  snapshot(): Snapshot {
    const r = this.rider, on = this.walking, at = on ? this.walker : r;
    return {
      x: at.x, z: at.z, heading: at.heading, speedKmh: at.speed * 3.6, hour: clockText(this.hour), walking: on, bike: { x: r.x, z: r.z, near: this.nearBike() }, powerW: this.power, cadence: this.cadence, grade: r.grade, altitude: r.y,
      sight: this.sightHere(at.x, at.z), distance: r.distance, climb: r.climb, seconds: r.seconds, joules: r.joules, street: on ? this.streetHere() : r.street, follow: r.follow,
      turn: r.follow ? r.route.turn : null, turnIn: r.follow ? r.route.turnIn : null,
      turnTo: r.follow ? r.route.turnTo : null, left: r.follow ? r.route.offer('left') : null, right: r.follow ? r.route.offer('right') : null, camera: this.view, fps: this.frames.fps,
    };
  }

  /** The named street someone on foot is on or next to. */
  private streetHere() {
    const n = this.graph.nearest(this.walker.x, this.walker.z, (e) => !!e.n);
    return n.distance < 18 ? this.graph.edges[n.edge].n : undefined;
  }

  dispose() {
    cancelAnimationFrame(this.frame);
    window.removeEventListener('resize', this.resize);
    this.sound.dispose();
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

  private draw() { this.post.render(this.scene, this.camera, this.clock, this.walking ? this.afoot.group : this.bike.group); }

  /** Advance the ride and the view. Public so a test can run it without waiting for frames. */
  step(dt: number) {
    this.clock += dt;
    if (this.daylight === 'cycle' && this.mode !== 'paused') this.setHour(this.hour + dt * pace(this.hour), false);
    const r = this.rider, moving = this.mode === 'ride' && !this.walking;
    if (moving) this.pedal(dt); else if (this.mode === 'ride') this.walker.update(dt, this.pace);
    this.bike.group.position.set(r.x, r.y, r.z);
    this.bike.group.rotation.y = r.heading;
    if (this.mode !== 'paused') {
      // Riders stand up to sprint, and sit down again a little below the power they stood up at.
      const perKg = moving ? this.power / this.rider.riderKg : 0;
      this.standing = moving && this.cadence > 30 && perKg > (this.standing ? 4.2 : 5.2);
      this.bike.update(dt, { hard: Math.max(0, Math.min(1, (perKg - 1.2) / 4)), stand: this.standing, speed: moving ? r.speed : 0, cadence: moving ? this.cadence : 0, lean: this.walking ? 0.16 : r.lean, pitch: Math.atan(r.grade / 100), steer: this.walking ? 0.25 : Math.max(-0.5, Math.min(0.5, r.lean * 0.35 - (r.follow ? 0 : r.steer * 0.25))) });
      if (this.walking) this.afoot.update(dt, this.walker, (x, z) => this.terrain.stand(x, z, this.walker.y));
      this.place(dt);
    }
    this.plants.time.value = this.grass.time.value = this.clock;
    this.plants.update(this.camera.position);
    this.around.update(this.camera.position, this.renderer);
    this.grass.update(this.camera.position);
    this.props.update(this.camera.position.x, this.camera.position.z);
    this.boulders.update(this.camera.position.x, this.camera.position.z);
    this.garden.update(this.camera.position.x, this.camera.position.z);
    this.monuments.update(this.camera.position.x, this.camera.position.z);
    this.parked.update(this.camera.position.x, this.camera.position.z);
    const me = this.walking ? this.walker : r;
    if (this.life.amount) this.life.update(this.mode === 'paused' ? 0 : dt, { x: me.x, z: me.z, speed: me.speed, heading: me.heading, walking: this.walking, path: this.walking ? undefined : Array.from({ length: 11 }, (_, k) => this.rider.foresee(k * STEP)) });
    this.sound.update(dt, { x: me.x, y: me.y, z: me.z, heading: me.heading, speed: me.speed, cadence: this.cadence, power: this.power, walking: this.walking, braking: this.keys.brake, strides: this.afoot.strides, hour: this.hour, paused: this.mode !== 'ride' });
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
    this.rider.dodge = this.life.amount ? this.life.dodge({ x: this.rider.x, z: this.rider.z, speed: this.rider.speed, heading: this.rider.heading, walking: false }, this.rider.swung) : 0;
    for (let i = 0; i < n; i++) this.rider.update(dt / n, { powerW: this.power, steer, brake: k.brake ? 1 : 0 });
    if (real && this.clock - this.sentAt > 0.5) {
      this.sentAt = this.clock;
      this.link!.setGrade(Math.round(this.rider.grade * 5) / 5);
    }
  }

  /** Where the picture came from when stepping on or off, and how much of the way is left. */
  private from: { at: THREE.Vector3; turn: THREE.Quaternion; fov: number; left: number } | null = null;

  private place(dt: number) {
    const c = this.camera, f = this.from, eyes = new THREE.Vector3();
    let fov = 58;
    if (this.walking) {
      const w = this.walker, flat = Math.cos(w.tilt);
      fov = 66;
      // Bending the neck moves the eyes forwards and down.
      const s = Math.sin(w.heading), k = Math.cos(w.heading), on = 0.17 * Math.max(0, -Math.sin(w.tilt)), x = w.x + s * on, z = w.z + k * on, y = w.y + EYE - on * 0.3;
      eyes.set(x, y, z); c.position.copy(eyes);
      c.up.set(0, 1, 0);
      c.lookAt(x + s * flat, y + Math.sin(w.tilt), z + k * flat);
    } else this.chase(dt);
    if (f) {
      f.left -= dt / 0.7;
      if (f.left <= 0 || f.at.distanceTo(c.position) > 25) this.from = null;
      else {
        const k = f.left * f.left * (3 - 2 * f.left);
        // Down over the shoulder and helmet, not through them.
        const over = this.walking ? Math.min(0.9, 0.17 * f.at.distanceTo(c.position)) * Math.sin(Math.PI * f.left) ** 2 : 0;
        c.position.lerp(f.at, k); c.position.y += over; c.quaternion.slerp(f.turn, k); fov += (f.fov - fov) * k;
      }
    }
    if (this.walking) this.afoot.showHead(c.position.distanceTo(eyes) > 0.42);
    if (Math.abs(c.fov - fov) > 0.01) { c.fov = fov; c.updateProjectionMatrix(); }
  }

  private chase(dt: number) {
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
    if (this.mode !== 'menu') {
      eye.y = Math.max(eye.y, this.terrain.ride(eye.x, eye.z, r.y) + 0.5);
      const bore = this.terrain.bore(eye.x, eye.z, r.y);
      if (bore) eye.y = Math.min(eye.y, bore.u.c - 0.25);
    }
    // Follow the position tightly but let the direction trail, which reads as smooth steering.
    const k = this.cut ? 1 : 1 - Math.exp(-dt * quick);
    this.moved.set(r.x, r.y, r.z).sub(this.was);
    if (!this.cut && this.mode === 'ride') { this.eye.add(this.moved); this.look.add(this.moved); }
    this.was.set(r.x, r.y, r.z);
    this.eye.lerp(eye, k); this.look.lerp(look, k);
    this.camera.position.copy(this.eye);
    if (this.mode !== 'menu' && this.view !== 'saddle' && !this.terrain.onDeck(r.x, r.z, r.y)) {
      // Never look out from inside a house: come closer at once, move back gently.
      const room = Math.max(0.3, this.obstacles.sight(r.x, r.z, this.eye.x, this.eye.z, 0.35));
      this.reach = room < this.reach || this.cut ? room : this.reach + (room - this.reach) * (1 - Math.exp(-dt * 2.5));
      this.camera.position.set(r.x + (this.eye.x - r.x) * this.reach, this.eye.y, r.z + (this.eye.z - r.z) * this.reach);
    }
    this.cut = false;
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
    const [slow, fast] = this.quality === 'ultra' ? [27, 40] : [45, 57], next = f.fps < slow ? this.pixels * 0.85 : f.fps > fast ? this.pixels * 1.08 : this.pixels;
    const px = Math.max(Math.min(0.7, this.maxPixels), Math.min(this.maxPixels, next));
    if (Math.abs(px - this.pixels) < 0.02) return;
    this.pixels = px;
    this.renderer.setPixelRatio(px);
    this.resize();
  }
}
