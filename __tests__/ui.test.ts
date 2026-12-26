// What the menus need of every area, so that a new one cannot spoil them unseen. How it looks still has to be looked at.
import { readFileSync } from 'node:fs';
import { AREAS } from '../src/areas';
import { explainBluetooth, lostText } from '../src/bike/problems';
import { CREDITS, LICENCES } from '../src/ui/credits';
import { alongRim, rimOf, within } from '../src/ui/edges';
import { onWay } from '../src/ui/Hud';
import { isDownload } from '../src/ui/Loading';
import { BUILT, mapOf } from './maps';

describe('every area', () => {
  it.each(AREAS)('$name has names that fit the menu', (a) => {
    expect(a.name.length).toBeLessThanOrEqual(28);
    expect(a.starts.length).toBeGreaterThan(0); expect(a.starts.length).toBeLessThanOrEqual(8); // two rows at 1280 pixels
    for (const s of a.starts) { expect(s.name.length, s.name).toBeLessThanOrEqual(24); expect(s.about.length, s.about).toBeLessThanOrEqual(30); }
    for (const s of a.sights) { expect(s.name.length, s.name).toBeLessThanOrEqual(30); expect(s.fact.length, s.name).toBeLessThanOrEqual(160); }
  });

  it.each(BUILT)('$name knows where its map is cut off and where there is coast', ({ id }) => {
    const { world } = mapOf(id), rim = rimOf(world);
    expect(rim).toEqual({ x0: id === 'otaniemi' ? -700 : -world.half, x1: id === 'otaniemi' ? 900 : world.half, z0: -world.half, z1: world.half });
    let coast = 0; for (const r of world.shore) r.forEach((p, i) => { const q = r[(i + 1) % r.length]; if (!alongRim(rim, p, q)) coast += Math.hypot(p[0] - q[0], p[1] - q[1]); });
    expect(coast).toBeGreaterThan(3000);
  });
});

it('leaves out names on the sea that is drawn beyond the map', () => {
  const { world } = mapOf('otaniemi'), rim = rimOf(world), shown = (n: string) => world.places.filter((p) => p.n === n).some((p) => within(rim, p.x, p.z, 70));
  for (const n of ['Maari', 'Otsonvalkama']) expect(shown(n), n).toBe(false);
  expect(shown('Otaranta')).toBe(true);
});

it('has as many sights as the README says', () => {
  const said = /There are (\d+) sights/.exec(readFileSync(new URL('../README.md', import.meta.url), 'utf8'))?.[1];
  expect(Number(said)).toBe(AREAS.reduce((n, a) => n + a.sights.length, 0));
});

it('credits in the game every source the README names', () => {
  const text = readFileSync(new URL('../README.md', import.meta.url), 'utf8').replace(/\s+/g, ' '), sources = text.slice(text.indexOf('Sources: '), text.indexOf('Keep these credits'));
  // Each source ends with its licence there.
  expect(sources.match(/\((?:[^()]|\([^()]*\))*(?:CC BY 4\.0|ODbL)\)/g)).toHaveLength(CREDITS.length);
  for (const c of CREDITS) { const short = /\((\w+)\)$/.exec(c.name)?.[1] ?? c.name; expect(sources, c.name).toContain(short); expect(LICENCES[c.licence]).toMatch(/^https:/); }
});

it('knows a path without a name from open ground', () => {
  const edges = [{ p: [[0, 0], [20, 0]] as [number, number][], w: 3 }];
  expect(onWay(edges, 10, 2)).toBe(true); expect(onWay(edges, 10, 4)).toBe(false); expect(onWay(edges, 30, 0)).toBe(false);
});

it('tries only a download again without loading the page', () => {
  expect(isDownload(new TypeError('Failed to fetch'))).toBe(true); expect(isDownload(new Error('Could not load map/x (404)'))).toBe(true);
  expect(isDownload(new Error('Error creating WebGL context.'))).toBe(false);
});

it('puts Bluetooth problems in plain words', () => {
  expect(explainBluetooth(new DOMException('Bluetooth adapter not available.', 'NotFoundError'), 'trainer')).toMatch(/^Bluetooth is off/);
  expect(explainBluetooth(new DOMException('Web Bluetooth API globally disabled.', 'NotFoundError'), 'trainer')).toMatch(/turned off in the settings of this browser/);
  expect(explainBluetooth(new Error('timed out; is it awake and free?'), 'controller')).toMatch(/Wake them up/);
  expect(lostText({}, [{}])).toBeNull();
  expect(lostText({ lost: 'retrying' }, [])).toBe('Trainer lost, connecting again');
  expect(lostText({}, [{ lost: 'gone' }])).toBe('Controllers lost: connect again under Bike in the menu');
});
