import { Rider, nextSpeed } from '../src/game/rider';
import { RoadGraph, Route } from '../src/game/roads';
import { Walker } from '../src/game/walker';
import type { Edge } from '../src/world/data';
import { Terrain, deckHeight } from '../src/world/terrain';

// A crossroads at the origin: roads to north (-z), south, east and west, all joined by an outer loop.
const nodes: [number, number][] = [[0, 0], [0, -100], [100, 0], [0, 100], [-100, 0]];
const road = (a: number, b: number, n?: string): Edge => ({ a, b, p: [nodes[a], nodes[b]], k: 'residential', w: 6, n });
const world = { nodes, edges: [road(0, 1, 'Main'), road(0, 2), road(0, 3, 'Main'), road(0, 4), road(1, 2), road(2, 3), road(3, 4), road(4, 1)] };
const graph = new RoadGraph(world);
const NORTH = Math.PI;

const ride = (r: Route, d: number) => { for (let i = 0; i < d * 4; i++) r.advance(0.25); return r.sample(0, () => 0); };

describe('following roads', () => {
  it('goes straight on by default', () => {
    const p = ride(new Route(graph, 0, 50, NORTH), 80);
    expect(p.x).toBeCloseTo(0); expect(p.z).toBeCloseTo(-30);
  });
  it('turns right (east when riding north) and left when asked, once', () => {
    const right = new Route(graph, 0, 50, NORTH);
    right.ask('right');
    expect(right.turnIn).toBeCloseTo(50);
    const p = ride(right, 80);
    expect(p.x).toBeCloseTo(30); expect(p.dx).toBeCloseTo(1);
    expect(right.turn).toBeNull();
    const left = new Route(graph, 0, 50, NORTH);
    left.ask('left');
    expect(ride(left, 80).x).toBeCloseTo(-30);
  });
  it('cancels a turn with the opposite direction, and can turn back', () => {
    const r = new Route(graph, 0, 50, NORTH);
    r.ask('right'); r.ask('left');
    expect(r.turn).toBeNull();
    expect(ride(r, 60).z).toBeCloseTo(-10);
    r.turnBack();
    expect(ride(r, 40).z).toBeCloseTo(30);
  });
  it('says where each turn leads: a name, the first named street, or a dead end', () => {
    const at: [number, number][] = [[0, 0], [0, 50], [40, 0], [40, -40], [0, -50], [-30, 0]];
    const way = (a: number, b: number, k: string, n?: string): Edge => ({ a, b, p: [at[a], at[b]], k, w: 4, n });
    const g = new RoadGraph({ nodes: at, edges: [way(1, 0, 'residential', 'Main'), way(0, 4, 'residential', 'Main'), way(0, 2, 'cycleway'), way(2, 3, 'residential', 'Side'), way(3, 4, 'residential', 'Side'), way(4, 1, 'residential', 'Ring'), way(0, 5, 'service')] });
    const r = new Route(g, 0, 40, NORTH);
    expect(r.offer('right')).toEqual({ to: 'Cycle path to Side', towards: null, distance: 40 });
    expect(r.offer('left')).toEqual({ to: 'Side road, dead end', towards: null, distance: 40 });
    r.ask('right');
    expect(r.turnTo?.to).toBe('Cycle path to Side');
    expect(g.towards({ edge: 0, dir: 1 })).toBe('towards Side');
    expect(g.towards({ edge: 0, dir: -1 })).toBe('towards Ring');
  });
  it('moves without jumps through a corner', () => {
    const r = new Route(graph, 0, 50, NORTH);
    r.ask('right');
    let q = r.sample(0, () => 1.5);
    for (let i = 0; i < 400; i++) {
      r.advance(0.25);
      const p = r.sample(0, () => 1.5);
      expect(Math.hypot(p.x - q.x, p.z - q.z)).toBeLessThan(0.7);
      q = p;
    }
  });
  it('turns round at a dead end', () => {
    const g = new RoadGraph({ nodes: [[0, 0], [30, 0]], edges: [{ a: 0, b: 1, p: [[0, 0], [30, 0]], k: 'service', w: 4 }] });
    const p = ride(new Route(g, 20, 0, Math.PI / 2), 20);
    expect(p.x).toBeCloseTo(20); expect(p.dx).toBeCloseTo(-1);
  });
});

describe('riding physics', () => {
  const settle = (w: number, grade: number) => { let v = 0; for (let i = 0; i < 6000; i++) v = nextSpeed(v, w, grade, 0, 0.05); return v * 3.6; };
  it('gives believable speeds', () => {
    expect(settle(200, 0)).toBeGreaterThan(31); expect(settle(200, 0)).toBeLessThan(36);
    expect(settle(200, 6)).toBeGreaterThan(11); expect(settle(200, 6)).toBeLessThan(15);
  });
  it('coasts downhill, stops on the flat, and never rolls back', () => {
    expect(settle(0, -5)).toBeGreaterThan(35);
    expect(settle(0, 0)).toBe(0);
    expect(settle(0, 8)).toBe(0);
  });
});

describe('terrain', () => {
  // 100 m square, 4 m grid, a slope of 10% rising to the east; water beyond x = 30.
  const size = 26, heights = Float32Array.from({ length: size * size }, (_, i) => (i % size) * 0.4);
  const surface = Uint8Array.from({ length: 10000 }, (_, i) => (i % 100 >= 80 ? 255 : 1));
  const bridge = { o: [[20, -3], [48, -3], [48, 3], [20, 3]] as [number, number][], p: [[20, 0, 8], [48, 0, 12]] as [number, number, number][], m: {}, big: 0 as const };
  const terrain = new Terrain({ heights, size, surface, world: { half: 50, grid: 4, bridges: [bridge] } });
  it('interpolates heights and decks', () => {
    expect(terrain.ground(0, 13)).toBeCloseTo(5);
    expect(deckHeight(bridge, 34, 1)).toBeCloseTo(10);
  });
  it('keeps riders out of the water but lets them onto a bridge', () => {
    expect(terrain.blocked(35, 20, 8)).toBe(true);
    expect(terrain.blocked(35, 0, 10)).toBe(false);
    expect(terrain.blocked(35, 0, 2)).toBe(true); // far below the deck
  });
  it('steers right towards the west when riding south', () => {
    const r = new Rider(terrain, graph);
    r.x = 0; r.z = -20; r.y = 5; r.heading = 0; r.speed = 5; r.setFollow(false);
    for (let i = 0; i < 20; i++) r.update(0.05, { powerW: 200, steer: 1, brake: 0 });
    expect(r.x).toBeLessThan(-0.5);
    expect(r.z).toBeGreaterThan(-20);
  });
});

describe('walking', () => {
  const flat = { blocked: (x: number) => x > 5, ride: () => 0, surface: () => 0 } as unknown as Terrain;
  const go = (w: Walker, p: Partial<Parameters<Walker['update']>[1]>, n = 40) => { for (let i = 0; i < n; i++) w.update(0.05, { ahead: 0, side: 0, run: false, turn: 0, tilt: 0, ...p }); };
  it('walks forwards and sideways relative to where it looks', () => {
    const w = new Walker(flat);
    w.place(0, 0, 0, Math.PI); // north
    go(w, { ahead: 1 }); expect(w.z).toBeLessThan(-2); expect(w.x).toBeCloseTo(0);
    const z = w.z; go(w, { side: 1 }, 20); expect(w.x).toBeGreaterThan(1); expect(Math.abs(w.z - z)).toBeLessThan(0.3);
  });
  it('slides along a wall and never looks past straight up', () => {
    const w = new Walker(flat);
    w.place(4, 0, 0, Math.PI * 0.75); // north-east, wall to the east
    go(w, { ahead: 1 }, 80); expect(w.x).toBeLessThan(5); expect(w.z).toBeLessThan(-2);
    w.look(0, 9); expect(w.tilt).toBeLessThan(Math.PI / 2);
  });
});
