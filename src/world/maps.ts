// The maps that WebGL's materials read of the world round the viewer: classes of the ground, sky view, bounced light, lamps, underpasses, tracks, sea. It hears of the world through `Fields` alone, as any other renderer does.
import * as THREE from 'three';
import type { Fields, Press } from '../draw/frame';
import type { Around } from './around';
import { Bounce } from './bounce';
import { HALF } from './around';
import { Grass } from './grass';
import { GroundMap } from './groundMap';
import { hangAs } from './hung';
import { type Bore4, Lamplight, type Spot } from './lamplight';
import type { World } from './data';
import type { Parts } from './parts';
import type { Sky } from './sky';
import { SkyView } from './skyView';
import type { Terrain } from './terrain';
import type { Tracks } from './tracks';
import type { Shelter, Waves } from './waves';

export class Maps implements Fields {
  private classes = new THREE.Group(); private houses = new THREE.Group(); private roofScene = new THREE.Scene();
  readonly around = new GroundMap(this.classes); readonly open: SkyView; grass!: Grass; lamplight!: Lamplight; bounce!: Bounce;
  constructor(private renderer: THREE.WebGLRenderer, private sky: Sky, readonly tracks: Tracks, private waves: Waves, /** Does no WebGL draw? Then nobody reads these maps: the materials need the uniforms, but not what is in them. */ private idle = false) {
    this.roofScene.add(this.houses); this.open = new SkyView(renderer, { world: { half: HALF } } as never, this.houses, () => 0, {});
  }
  /** The first square: until there is one, nothing of the world can be drawn. */
  *begin(a: Around, height: (x: number, z: number) => number, noise: THREE.Texture, terrain: Terrain): Parts {
    const world = { ...a.data.world, lamps: [] } as unknown as World, { mid } = a; hangAs(world, []);
    if (!this.idle) (yield* this.open.renew(this.renderer, a.data, this.houses, height, mid))(); yield; this.lamplight = new Lamplight(world, a.ground, this.open); this.lamplight.renew([], HALF, mid);
    this.bounce = new Bounce(this.renderer, a.data, this.sky, this.open); this.bounce.lamps = this.lamplight.map; yield;
    this.grass = new Grass({ ...a.data, world }, a.ground, this.around.uniforms, noise, terrain); if (this.idle) { this.grass.empty(); this.bounce.empty(); } else this.grass.renew(a.data, a.ground, mid);
  }

  ground(classes: THREE.Object3D, on: boolean) { if (on) this.classes.add(classes); else classes.removeFromParent(); }
  changed(x: number, z: number, side: number) { this.around.changed(x, z, side); }
  roofs(houses: THREE.Object3D, on: boolean) { if (on) this.houses.add(houses); else houses.removeFromParent(); }
  *land(a: Around, height: (x: number, z: number) => number, mid: readonly [number, number]): Parts<() => void> {
    if (this.idle) return () => {};
    const put = yield* this.open.renew(this.renderer, a.data, this.houses, height, mid); return () => { put(); this.bounce.renew(a.data); this.grass.renew(a.data, a.ground, mid); };
  }
  lamps(spots: readonly Spot[], half: number, mid: readonly [number, number]) { if (this.idle) return; this.lamplight.renew(spots, half, mid); this.bounce.lamps = this.lamplight.map; }
  bores(list: readonly Bore4[]) { this.lamplight.bores(list); this.grass.bores(list); }
  shore(s: Shelter) { this.waves.enter(s); }
  streets() {} // WebGL's asphalt wears by the distance to the kerb
  stands() {} // nor does its grass know what stands on it
  press(p: Press) { this.tracks.draw(p, this.renderer); }
}
