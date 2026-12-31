// The network of ways is written by Python and read here: both must mean the same, also far from the middle of the world.
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { expect, it } from 'vitest';
import { readEverywhere } from '../src/world/waysFile';

const world = {
  tile: 200, grid: 4, rules: 9, stamp: 'abc', nodes: [[-24600, -23399.99], [5399.99, 6600], [0.01, -0.01]], places: [{ n: 'Tähtelä', x: 1.5, z: -2, k: 'suburb' }], rails: [],
  edges: [
    { a: 0, b: 1, p: [[-24600.05, -23400], [-24580, -23390.55], [5399.99, 6600]], k: 'residential', w: 6.5, n: 'Itätie', o: 1, l: [[150, 152, -3], [], [270], [-300, 299]] },
    { a: 1, b: 1, p: [[5399.99, 6600], [5400, 6601], [5399.99, 6600]], k: 'path', w: 1.4, d: 1, t: 1 }, { a: 2, b: 0, p: [[0.01, -0.01], [0, 0]], k: 'residential', w: 8, c: 1, x: 1, n: 'Itätie' },
  ],
  drives: [{ a: 2, b: 1, p: [[0, 0], [700.7, -0.07]], k: 'motorway', w: 14.1, d: 0 }], cars: [[-9600.25, 3, -3.141, 999], [2, -8400.1, 0.002, 0]], shore: [[[1, 2], [3, 4], [1, 2]], [[-20000, 5], [-20001.11, 6], [-20000, 7], [-20000, 5]]],
  sheets: [{ area: 'espoo', at: [-9600, -8400], half: 15000, blocks: [[-200, 400]], bridges: [{ o: [[1, 1], [2, 1], [2, 2]], p: [[1, 1, 4.25], [2, 2, -0.5]], m: { 1: [1, 1, 2, 1, 2, 2], 16: [] }, big: 1 }, { o: [[-5, 5]], p: [], m: {}, big: 0, own: 1 }] }],
};

// GitHub's machines may be without uv.
it.runIf(spawnSync('uv', ['--version']).status === 0)('comes back as it was', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ways-')), open = (f: string) => { const b = gunzipSync(readFileSync(join(dir, f))); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };
  try {
    writeFileSync(join(dir, 'w.json'), JSON.stringify(world));
    execFileSync('uv', ['run', '-q', '--with', 'numpy', 'python', '-c', `import json, sys, pathlib; sys.path.insert(0, 'tools/map'); import ways_file; d = pathlib.Path(sys.argv[1]); ways_file.write(d, json.loads((d / 'w.json').read_text()))`, dir]);
    expect(readEverywhere(open('world.json.gz'), open('ways.bin.gz'))).toEqual(world);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
