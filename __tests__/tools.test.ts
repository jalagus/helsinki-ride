// The map tools agree with each other: what one names, another has.
import { readdirSync, readFileSync } from 'node:fs';
import { AREA_IDS } from '../src/world/crossings';

const DIR = 'tools/map/', read = (f: string) => readFileSync(DIR + f, 'utf8'), files = readdirSync(DIR).filter((f) => f.endsWith('.py'));

describe('the map tools', () => {
  it('have a line in blank.py for everything an area may set', () => {
    const asked = new Set(files.flatMap((f) => [...read(f).matchAll(/given\("([A-Z_]+)"\)/g)].map((m) => m[1]))), blank = read('blank.py');
    expect([...asked].filter((n) => !new RegExp(`\\b${n}\\b`).test(blank))).toEqual([]); expect(asked.size).toBeGreaterThan(30);
  });
  it('have a module for every area', () => { for (const id of AREA_IDS.slice(1)) expect(files).toContain(`${id}.py`); });
  it('know every kind of road that a street of the game can be', () => {
    const kinds = read('kinds.py'); for (const k of ['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'residential']) expect(kinds).toContain(`"${k}"`);
  });
  it('compare every part of the ground that the build writes', () => {
    // A part added to the file has to be added to compare.py and data.ts as well.
    const line = read('build.py').split('\n').find((l) => l.includes('"ground.bin.gz.new"'))!;
    expect([...line.matchAll(/(heights|surface|cells|blocks|cut_cells|blob)\b/g)].map((m) => m[1]).filter((n, i, all) => all.indexOf(n) === i)).toEqual(['heights', 'surface', 'cells', 'blocks', 'cut_cells', 'blob']);
  });
});
