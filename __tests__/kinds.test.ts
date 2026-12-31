import { readdirSync, readFileSync } from 'node:fs';
import * as THREE from 'three';
import { FLAG, flagged, kindOf, KINDS, LAYER, named } from '../src/draw/kinds';
import { DRAWN } from '../src/gpu/kinds/table';
import { propMaterial } from '../src/world/propKit';
import { thinMeshes, THIN } from '../src/world/thin';

/** Never part of the world: they send shapes to the graphics card, or hold a place in a worker. */
const ASIDE = ['world/slim.ts', 'world/treesAhead.ts', 'world/block.worker.ts'];

test('every material of the world is given a kind where it is made', () => {
  const made: string[] = [];
  for (const f of readdirSync('src', { recursive: true, encoding: 'utf8' })) {
    if (!f.endsWith('.ts') || f.startsWith('gpu/') || ASIDE.includes(f)) continue; const text = readFileSync(`src/${f}`, 'utf8'), n = text.match(/new THREE\.Mesh(Standard|Physical|Basic|Lambert|Phong|Toon)Material\(/g)?.length ?? 0, told = text.match(/\bnamed\(/g)?.length ?? 0;
    if (n > told) made.push(`${f}: ${n} made, ${told} named`);
  }
  expect(made).toEqual([]);
});

test('a row says what the material says, also after it has changed', () => {
  const m = named(new THREE.MeshPhysicalMaterial({ color: '#336699', roughness: 0.3, clearcoat: 1, emissive: '#ffffff', emissiveIntensity: 0 }), 'plain', { moves: true, own: [1, 2] });
  expect(kindOf(m)).toMatchObject({ kind: 'plain', row: { colour: '#336699', rough: 0.3, glow: [0, 0, 0], coat: [1, 0], alpha: 1, own: [1, 2], both: false } });
  m.color.set('#aa0000'); m.emissiveIntensity = 3; expect(kindOf(m)!.row).toMatchObject({ colour: '#aa0000', glow: [3, 3, 3] });
  expect(kindOf(m.clone())!.kind).toBe('plain'); expect(kindOf(new THREE.MeshBasicMaterial())).toBeNull();
});

test('thin things keep what they are made of and say which half they are', () => {
  const eye = { value: 1 }, mesh = thinMeshes(() => flagged(propMaterial(true).clone(), FLAG.prop.home, { uEye: eye }))(new THREE.BufferGeometry()), veil = mesh.children[0] as THREE.Mesh, near = kindOf(mesh.material as THREE.Material)!, far = kindOf(veil.material as THREE.Material)!;
  expect([near.kind, near.row.flags]).toEqual(['prop', FLAG.prop.world | FLAG.prop.home | FLAG.prop.bars]); expect(far.row.flags).toBe(FLAG.prop.world | FLAG.prop.home | FLAG.prop.veil); expect(far.row.live!.uEye).toBe(eye); expect(veil.layers.mask).toBe(1 << THIN);
});

test('flags are single bits and layers count from 0', () => {
  for (const [kind, bits] of Object.entries(FLAG)) { expect(KINDS).toContain(kind); const all = Object.values(bits); expect(new Set(all).size).toBe(all.length); for (const b of all) expect(Number.isInteger(Math.log2(b))).toBe(true); }
  for (const [kind, l] of Object.entries(LAYER)) { expect(KINDS).toContain(kind); expect(Object.values(l)).toEqual(Object.values(l).map((_, i) => i)); }
});

// The tiled pool at Didrichsen is not see-through. Drawn with the solid things it read the depth being written, and the screen was black within a kilometre of it.
test('whoever reads the depth of the picture is drawn with the glass', () => {
  for (const [kind, k] of Object.entries(DRAWN)) if (k.reads.some((r) => r.texture?.sampleType === 'depth')) expect([kind, !!k.behind]).toEqual([kind, true]);
  expect(DRAWN.water?.behind).toBe(true);
});
