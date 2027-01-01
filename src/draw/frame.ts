// What a picture is made from, for whoever draws it: `Frame` is all that changes from one picture to the next, `Fields` all that is drawn or worked out from the world now and then. Knows neither WebGL nor WebGPU. See docs/webgpu.md, "The seam".
import type * as THREE from 'three';
import type { Settings } from '../game/settings';
import type { Around } from '../world/around';
import type { Things } from '../world/blocks';
import type { Edge, World } from '../world/data';
import type { Look, Weather } from '../world/daylight';
import type { Bore4, Spot } from '../world/lamplight';
import type { Parts } from '../world/parts';
import type { Plants } from '../world/plants';
import type { Shelter } from '../world/waves';

/** A boat's wake: place and direction; speed in m/s, half its length and half its width, where the path behind it lies (metres to the right: lean × distance + bend × distance²), and the colour and height of the lamp seen from here. */
export interface Wake { x: number; z: number; dx: number; dz: number; speed: number; long: number; wide: number; bend: number; lean: number; light: [number, number, number]; high: number }
/** Something large that moves in one piece: its middle, the height it stands at, where it looks, and half its length and width. */
export interface Roller { x: number; y: number; z: number; heading: number; half: readonly [number, number]; tall: number }

/** As many of `Frame.treads` as anyone may count on. */
export const TREADS = 16;

/** Filled in one place, `Game.picture`, right before it is drawn. Good for that one picture: what it holds goes on moving. */
export interface Frame {
  /** Everything that stands in the world, and all that moves. Builders go on hanging meshes into it. */
  scene: THREE.Scene; camera: THREE.PerspectiveCamera;
  /** What the player has chosen, for whatever is left out or made simpler on weak machines. It may change between any two pictures. */ quality: Settings['quality'];
  /** The eye has jumped: nothing of the picture before can be used. */
  cut: boolean;
  /** Seconds since the game began, and since the step before (in a pause they run on). */
  time: number; dt: number;
  /** The hour on the clock. The whole sky depends on it alone. */
  hour: number; /** The clock has jumped: the sky and what is kept of the light change at once instead of fading. */ relit: boolean;
  look: Look; weather: Weather; /** Towards the sun or, at night, the moon. */ sun: THREE.Vector3; /** How strongly the northern lights shine, 0 to 1. */ aurora: number;
  plants: Plants | null;
  /** Height of the water that mirrors in this picture; null where none is in view, or the quality asks for no mirror. */
  waterLevel: number | null; /** How much that mirror counts, 0 to 1: it comes and goes softly. */ waterShare: number;
  /** Boats under way near the viewer, nearest first. */ wakes: readonly Wake[];
  /** Birds on the water: place, velocity, size, how much they splash. */ paddlers: readonly (readonly number[])[];
  /** Cars and trams, so that the blending of pictures can follow them. */ rollers: readonly Roller[];
  /** Rings of blades of grass round the viewer, the finest first: metres between plants, where each begins and ends, and blades to a plant. None on Low. */ grass: readonly { step: number; from: number; to: number; blades: number }[];
  /** Feet and wheels near the viewer, which press the grass down: x, height of the ground, z, and how far from there. At most `TREADS`. */ treads: readonly (readonly number[])[];
  /** The part that leans with the rider, or whoever is on foot: what is in its box moves with it. Null until they are made. */ bike: THREE.Object3D | null;
  /** On the rider's helmet; `power` 0 is off. */ headlight: { at: THREE.Vector3; to: THREE.Vector3; power: number };
  /** Film shots only: metres to what is sharp, and how strongly the rest blurs. */ focus: { at: number; blur: number };
  /** How far the picture is faded out: 1 is black. */ dark: number;
  /** How dense the bank of fog round the viewer is, per metre. Nothing sets it so far. */ bank: number;
}

/** Tracks to press into the map of the sand, which wraps round and moves along with the viewer. */
export interface Press {
  /** Middle of what it shows, in metres. */ mid: { x: number; y: number };
  /** The viewer has jumped: empty the map first. */ fresh: boolean;
  /** Four numbers each: place in the map and which way is ahead; half length, half width, kind (0 shoe, 1 wheel, 2 smooth again), depth in metres, below zero for a left foot. */
  at: Float32Array; how: Float32Array; count: number;
  /** What the wind smooths this time, after the pressing: a stripe of the map (0 to 1 where it starts, 1/16 high) loses this share of its depth. */
  wind: { from: number; less: number } | null;
}

/** Maps drawn or worked out from the world. Told by `Town` and `Game`; heard by WebGL's `Maps` (src/world/maps.ts) and by whoever else draws. */
export interface Fields {
  /** The ground of a block as triangles with their class (`aClass`), in the world's metres, comes or goes. */
  ground(classes: THREE.Object3D, on: boolean): void;
  /** Within this square the ground is another one now. */
  changed(x: number, z: number, side: number): void;
  /** Houses of a block with their walls, for what covers the sky and throws light back. */
  roofs(houses: THREE.Object3D, on: boolean): void;
  /** Heights, surfaces and trees of the square round the viewer (`HALF`), worked out bit by bit; what is returned puts all of it in place at once. `data` counts from `mid`, its trees and `height` do not. */
  land(a: Around, height: (x: number, z: number) => number, mid: readonly [number, number]): Parts<() => void>;
  lamps(spots: readonly Spot[], half: number, mid: readonly [number, number]): void;
  /** Underpasses, the nearest first. */
  bores(list: readonly Bore4[]): void;
  /** How the sea lies round the player. */
  shore(s: Shelter): void;
  /** All ways of the world, in lists that stay as they are: once, when there is a world. */
  streets(lists: readonly (readonly Edge[])[]): void;
  /** What stands on a block, in the block's own metres, which lie at `at` in the world's; its middle; and its pitches, in the world's metres. Null when it goes. */
  stands(name: string, block: { things: Things; at: readonly [number, number]; x: number; z: number; yards: World['yards'] } | null): void;
  /** Once for each picture. */
  press(p: Press): void;
}
