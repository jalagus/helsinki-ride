// What makes the town look lived in: trams with open doors, a driver and passengers; people and birds whole in the water's mirror; a rider whose body stays one body as they get off the bike.
import * as THREE from 'three';
import { Body, OVER, posture } from '../src/game/body';
import { FOOT_DOWN, mounting, shifted } from '../src/game/mount';
import { walk } from '../src/game/pedestrian';
import { kit } from '../src/game/passers';
import { joints, Person } from '../src/game/person';
import { Terrain } from '../src/world/terrain';
import { DOOR, DOORS, doorSide, END, HALF, MID, type Rider, ridersOf, ROOF, rows } from '../src/world/tramInside';
import { Trams } from '../src/world/trams';
import { MIRRORED, mirrored } from '../src/world/waterMirror';
import { mapOf, TRAMMED } from './maps';

describe('a tram', () => {
  it('has a driver, and people who sit in seats or stand clear of the doors, all within its walls', () => {
    let most = 0, least = 99;
    for (let seed = 1; seed < 60; seed++) {
      const all = ridersOf(seed * 1.37); expect(all.filter((r) => r.pose === 'drive').map((r) => r.part)).toEqual([0]); most = Math.max(most, all.length); least = Math.min(least, all.length);
      for (const r of all) {
        const end = r.part !== 1, side = doorSide(r.part), doors = end ? DOORS.end : DOORS.mid;
        expect(Math.abs(r.x)).toBeLessThan(HALF - 0.2); expect(Math.abs(r.z)).toBeLessThan((end ? END : MID) / 2 - 0.3); expect(r.y).toBeLessThan(ROOF - 1);
        if (r.pose === 'stand' && r.x * side > 0.3) for (const d of doors) expect(Math.abs(r.z - d)).toBeGreaterThan(DOOR * 0.5);
        if (r.pose === 'sit') expect(rows(end, Math.sign(r.x) === side).some((z) => Math.abs(z - r.z) < 1e-6)).toBe(true);
      }
      for (const [i, a] of all.entries()) for (const b of all.slice(i + 1)) if (a.part === b.part) expect(Math.hypot(a.x - b.x, a.z - b.z), `seed ${seed}`).toBeGreaterThan(0.3);
    }
    expect(least).toBeGreaterThan(3); expect(most).toBeLessThan(60);
  });
});

describe.each(TRAMMED.map((a) => a.id))('trams on their way: %s', (id) => {
  const map = mapOf(id), terrain = new Terrain(map);
  it('open their doors at every stop, on the right, and never while they move', () => {
    const trams = new Trams(map.world, terrain), was = trams.list.map(() => 0), open = trams.list.map(() => 0), stops = trams.list.map((t) => t.next), seen: { r: Rider; m: THREE.Matrix4 }[] = []; let halts = 0, moving = 0;
    trams.board({ group: new THREE.Group(), night: 0, begin: () => { seen.length = 0; }, put: (r, m) => { seen.push({ r, m: m.clone() }); }, end: () => {} });
    for (let k = 0; k < 20 * 260; k++) {
      const eye = trams.list[0].parts[0]; trams.update(0.05, [], { x: eye.x, z: eye.z });
      trams.list.forEach((t, i) => {
        open[i] = Math.max(open[i], t.doors); if (t.v > 0.02 && t.doors > 0) moving++;
        if (was[i] > 0 && t.wait <= 0 && k > 400 && stops[i] !== t.next) { halts++; expect(open[i]).toBeGreaterThan(0.98); expect(t.doors).toBe(0); }
        if (t.wait <= 0) { open[i] = 0; stops[i] = t.next; } was[i] = t.wait;
      });
      for (const { r, m } of seen) { const p = trams.list.map((t) => t.parts[r.part]).find((q) => Math.hypot(q.x - m.elements[12], q.z - m.elements[14]) < 1e-3)!, side = new THREE.Vector3(doorSide(r.part), 0, 0).transformDirection(m); expect(-Math.cos(p.heading) * side.x + Math.sin(p.heading) * side.z).toBeGreaterThan(0.9); if (r.pose === 'drive') { const at = new THREE.Vector3(r.x, r.y, r.z).applyMatrix4(m); expect((at.x - p.x) * Math.sin(p.heading) + (at.z - p.z) * Math.cos(p.heading)).toBeGreaterThan(3); } }
    }
    expect(halts).toBeGreaterThan(trams.list.length); expect(moving).toBe(0);
  });
});

describe('the mirror of the water', () => {
  it('takes people, bikes and birds whole, and leaves out pictures and what is hidden from the eye', () => {
    const g = new THREE.Group(), one = new THREE.Mesh(), inner = new THREE.Group(), two = new THREE.Mesh(), glow = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.ShaderMaterial()); inner.add(two); g.add(one, inner, glow); mirrored(g);
    const seen = new THREE.Layers(); seen.set(MIRRORED); expect([one, two, glow].map((o) => o.layers.test(seen))).toEqual([true, true, false]); expect(one.layers.isEnabled(0)).toBe(true);
  });
});

/** Points of skinned meshes as they stand. */
function points(group: THREE.Object3D): THREE.Vector3[] {
  group.updateMatrixWorld(true); const out: THREE.Vector3[] = [];
  group.traverse((o) => { const m = o as THREE.SkinnedMesh; if (!m.isSkinnedMesh || !m.visible) return; m.skeleton.update(); const p = m.geometry.attributes.position; for (let i = 0; i < p.count; i += 2) out.push(m.applyBoneTransform(i, new THREE.Vector3().fromBufferAttribute(p as THREE.BufferAttribute, i)).applyMatrix4(m.matrixWorld)); });
  return out;
}

describe('getting off the bike', () => {
  const down = 1, p = posture({ angle: Math.PI, effort: 0, hard: 0, stand: 0, steer: 0, lean: 0, time: 0, breaths: 0, down }), tilt = new THREE.Group(), sat = new Body(() => new THREE.MeshBasicMaterial());
  sat.pose(Math.PI, p); tilt.add(sat.group); tilt.rotation.z = -OVER;
  const end = walk({ strides: 0, going: 0, run: 0, dir: { x: 0, z: 1 }, time: 0, down: 0 }), off = new Person(kit('#2060c0')); off.set(mounting(FOOT_DOWN, shifted(end, new THREE.Vector3(0.62, 0, -0.26)), joints(0)));
  const a = points(tilt), b = points(off.group);
  it('leaves the upper body where it was when the one figure takes the place of the other', () => {
    const lean = (y: number) => Math.tan(OVER) * y, slice = (l: THREE.Vector3[], y: number, wide: number) => { const s = l.filter((q) => Math.abs(q.y - y) < 0.012 && Math.abs(q.x - lean(y)) < wide); return { front: Math.max(...s.map((q) => q.z)), back: Math.min(...s.map((q) => q.z)) }; };
    const top = (l: THREE.Vector3[]) => Math.max(...l.map((q) => q.y)), off_: string[] = []; expect(Math.abs(top(a) - top(b))).toBeLessThan(0.03);
    for (let y = 1.10; y < 1.66; y += 0.04) { const u = slice(a, y, 0.06), v = slice(b, y, 0.06); if (Math.abs(v.front - u.front) > 0.035 || Math.abs(v.back - u.back) > 0.055) off_.push(`${y.toFixed(2)} ${(v.front - u.front).toFixed(3)} ${(v.back - u.back).toFixed(3)}`); }
    expect(off_).toEqual([]);
  });
  it('has no tear down the flanks of the jersey', () => {
    const g = (sat.group.children.find((o) => (o as THREE.SkinnedMesh).isSkinnedMesh) as THREE.SkinnedMesh).geometry, q = g.attributes.position, i = g.index!, of = new Map<string, THREE.Vector3[]>(), v = [0, 1, 2].map(() => new THREE.Vector3());
    for (let t = 0; t < i.count; t += 3) { const n = [0, 1, 2].map((k) => i.getX(t + k)); n.forEach((m, k) => v[k].fromBufferAttribute(q as THREE.BufferAttribute, m)); const face = v[1].clone().sub(v[0]).cross(v[2].clone().sub(v[0])).normalize(); n.forEach((m, k) => { const o = n[(k + 1) % 3], key = m < o ? `${m},${o}` : `${o},${m}`; of.set(key, [...(of.get(key) ?? []), face]); }); }
    let folds = 0; for (const [key, f] of of) { const m = Number(key.split(',')[0]), x = Math.abs(q.getX(m)), y = q.getY(m); if (x > 0.10 && y > 1.12 && y < 1.24 && f[1] && f[0].dot(f[1]) < 0.3) folds++; }
    expect(folds).toBeLessThan(6);
  });
});
