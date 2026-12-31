// A rider with power on is never kept standing for good: rides in which that happened, found by riding from every start with many seeds.
import * as THREE from 'three';
import { expect, it, vi } from 'vitest';
vi.mock('../src/game/bikeModel', () => ({ BikeModel: class { group = new THREE.Group(); straps = {}; setJersey() {} update() {} } }));
vi.mock('../src/game/townBike', () => ({ TownBike: class { group = new THREE.Group(); update() {} distance() {} } }));
vi.mock('../src/game/pedestrian', () => ({ Pedestrian: class { group = new THREE.Group(); update() {} distance() {} } }));
vi.mock('../src/world/cars', async (real) => ({ ...(await real<object>()), CarSet: class { group = new THREE.Group(); begin() {} end() {} put() {} static kind() { return 'hatch'; } static lamps() { return []; } } }));
import { areaBy } from '../src/areas';
import { BUILT } from './maps';
import { ride } from './longRide';

/** Sheet, start, seed and seconds to ride: with the rules as they were each of these stood for 80 s to 4 min, most of them until the ride ended. */
const RIDES = [
  ['kuusisaari', 'lehtisaari', 4649, 50], // a car across the way at the lights that could not go on nor back
  ['kuusisaari', 'kaskisaari', 508, 70], // cars and bikes in a ring in a narrow street
  ['munkkiniemi', 'tamminiemi', 710, 45], // face to face with someone on foot
  ['munkkiniemi', 'munkkivuori', 104, 60],
  ['otaniemi', 'otaniemi-shore', 811, 95], // someone on foot who wants to pass in front of the wheel
  ['otaniemi', 'keilalahti', 407, 105], // ridden into the back of a car, which was then held there
  ['lauttasaari', 'beach', 306, 240], // past a queue with room to spare, and then still swung out into the first car of it
] as const;

for (const [id, name, seed, seconds] of RIDES) if (BUILT.some((a) => a.id === id)) it(`rides on from ${name}, seed ${seed}`, () => {
  const { stops, inside } = ride(id, areaBy(id).starts.find((s) => s.id === name)!, seed, seconds, 70);
  // Behind others at a red light one waits as long as it takes.
  expect(stops.filter((s) => s.long - s.red > 25)).toEqual([]); expect(inside).toBeLessThan(1);
}, 120_000);
