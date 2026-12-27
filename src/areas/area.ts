// What an area is made of besides its map files. Each has a file of its own here; `index.ts` lists them.
import type { Parts } from '../world/parts';
import type * as THREE from 'three';
import type { Walk } from '../game/stroll';
import type { Mesher } from '../world/buildings';
import type { AreaId } from '../world/crossings';
import type { World } from '../world/data';
import type { Cover } from '../world/groundMap';
import type { Thing } from '../world/kasinonranta';
import type { Floods } from '../world/mats';
import type { Loop } from '../world/sailing';
import type { Terrain } from '../world/terrain';
import type { Toilet } from '../world/toilets';
import type { TramLine } from '../world/trams';

/** A place to start from: metres on the map and the compass bearing to set off in. */
export interface Start {
  /** Unlike that of any other start, in this area or another. */
  id: string; name: string; about: string; x: number; z: number; heading: number;
  /** May begin on a path; otherwise the nearest street is taken. */
  path?: true;
  /** The menu shows someone on foot here. */
  walk?: Walk;
}
/** A place worth stopping at. */
export interface Sight { /** Unlike that of any other sight anywhere. */ id: string; name: string; x: number; z: number; /** Metres from which it counts as reached. */ near: number; fact: string; /** Where the fact is from. */ from: string }

/** What there is to build with. `time` is in seconds, for what moves in the wind; `ground` is the material of the ground and of rock, `facade` that of walls. */
export interface Site { world: World; terrain: Terrain; facade: THREE.Material; ground: THREE.Material; time: { value: number } }
/** Something with meshes of its own. */
export interface Scene {
  group: THREE.Object3D;
  /** Hears where the viewer is before each picture, to leave out what is far. */
  update?(x: number, z: number): void;
  /** From how far small things show; set by the quality of the picture. */
  reach?: number;
  /** Too small to be worth a place in the widest ring of shadows. */
  small?: boolean;
}

/** What is modelled by hand at fixed places. All of it may be left out. Buildings with a name in the map are not here but in `BY_NAME` in `landmarks.ts`. */
export interface Hand {
  /** Furniture and the like, made with `propKit.ts`; also stops people. */
  things?: () => Iterable<Thing>;
  /** Walls and masonry drawn with the material of the houses, for what is no building in the map. */
  build?: { at: [number, number]; make: (m: Mesher, t: Terrain) => void }[];
  /** Chimneys that are not of pale concrete: x, z, colour. */
  chimneys?: [number, number, string][];
  /** Whatever brings meshes and materials of its own. */
  scenes?: ((s: Site) => Scene | Parts<Scene>)[];
  /** What stops people: lines, and round things. */
  lines?: [number, number][][]; solid?: { x: number; z: number; r: number }[];
  /** Lamps of its own that light the ground: x, z, height above the sea, height above the ground, and strength against a street lamp. */
  glow?: (t: Terrain) => [number, number, number, number, number][];
  /** Rails that stop people, where the ground has to be asked for them. */
  rails?: (t: Terrain) => [number, number][][];
  /** Masts that light the artificial turf. */
  floods?: Floods;
  /** What lies on the ground so that nothing grows up through it, such as boats drawn up on land or crushed stone along a wall. */
  covers?: (world: World, t: Terrain) => Cover[];
  /** The trams that run on the map's tracks. */
  trams?: TramLine[];
  /** Public and private toilets, as the map has them: huts by a point inside, and cabins that stand by themselves. */
  toilets?: Toilet[];
  /** Where a church strikes the hours. */
  bells?: [number, number];
  /** Boats under way (checked by `sailing.test.ts`). */
  loops?: Loop[];
  /** Bays where swans live, and how many. */
  swans?: [number, number, number][];
  /** A point on each patch of rubber ground large enough for something to play on. */
  patches?: [number, number][];
}

export interface Area {
  id: AreaId; name: string;
  /** Folder of its files under `public/map/`, with a slash at the end. */
  path: string;
  /** What the map screen shows first: its middle and the metres across. */
  map: { x: number; z: number; across: number };
  /** From where the picture on the loading screen is seen, and what it looks at. */
  picture: { eye: { x: number; y: number; z: number }; aim: { x: number; y: number; z: number } };
  starts: Start[]; sights: Sight[]; hand: Hand;
}
