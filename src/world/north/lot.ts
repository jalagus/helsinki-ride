// The cleared site of Lehtisaari's shopping centre as the city's aerial photo of 2026 shows it: ruts of the machines, broken stone strewn over the southern half and an orange net
// round its south-west corner. Ground, ditch and heights are in tools/map/lehtisaari.py. Just where each rut runs is a guess.
import { LAYER, named } from '../../draw/kinds';
import * as THREE from 'three';
import type { Scene, Site } from '../../areas/area';
import { stone } from '../boulders';
import { NOISE_GLSL } from '../propKit';
import type { P2 } from '../shapes';

/** Ways the machines took, from the opening to the street. */
const RUTS: P2[][] = [
  [[-303.5, 6], [-311, 6.5], [-319, 3], [-327, -3], [-335, -7], [-345, -7]], [[-303.5, 7], [-310, 9], [-318, 16], [-323, 26], [-323, 38], [-315, 47], [-306, 47]], [[-334, -5], [-326, 1], [-320, 10], [-322, 20], [-330, 25], [-335.5, 20]],
  [[-303.5, 5], [-314, 1], [-324, 6], [-331, 15], [-332, 28], [-327, 40], [-329, 50]], [[-349, 1], [-356, 10], [-359, 22], [-356, 35], [-350, 44], [-352, 53]], [[-346, 14], [-353, 18], [-362, 17], [-367, 9]],
];
/** The orange net, from its western end. */
export const NET: P2[] = [[-365.4, 45.5], [-363.6, 52], [-361, 57], [-358.6, 58.6], [-351, 57.6], [-343.5, 56.4], [-336, 54.6], [-329, 53]];

export function lot({ terrain: t, ground }: Site): Scene {
  const group = new THREE.Group(), pos: number[] = [], uv: number[] = [], idx: number[] = [], seed = (k: number) => { const v = Math.sin(k * 127.1) * 43758.5453; return v - Math.floor(v); };
  RUTS.forEach((way, n) => {
    const line = new THREE.CatmullRomCurve3(way.map(([x, z]) => new THREE.Vector3(x, 0, z))), long = line.getLength(), steps = Math.ceil(long / 0.5), p = line.getSpacedPoints(steps);
    for (const side of [-0.98, 0.98]) {
      const first = pos.length / 3;
      p.forEach((q, i) => {
        const a = p[Math.max(0, i - 1)], b = p[Math.min(steps, i + 1)], l = Math.hypot(b.x - a.x, b.z - a.z), nx = -(b.z - a.z) / l, nz = (b.x - a.x) / l;
        for (const e of [-0.36, 0.36]) { const x = q.x + nx * (side + e), z = q.z + nz * (side + e); pos.push(x, t.ground(x, z) + 0.022, z); uv.push(e, (i * long) / steps + n * 40, Math.min(1, i / 6, (steps - i) / 6)); }
        if (i) idx.push(...[0, 1, 2, 1, 3, 2].map((k) => first + (i - 1) * 2 + k));
      });
    }
  });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aRut', new THREE.Float32BufferAttribute(uv, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); g.setIndex(idx);
  const mud = new THREE.MeshStandardMaterial({ color: '#4d453b', roughness: 0.95, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  mud.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aRut; varying vec3 vRut; varying vec2 vLot;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRut = aRut; vLot = position.xz;');
    // Two lips pressed up beside the wheel and the print of its cleats, broken where the ground is hard.
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vRut; varying vec2 vLot;\n${NOISE_GLSL}`).replace('#include <color_fragment>', `#include <color_fragment>
      { float px = fwidth(vRut.y), u = vRut.x + 0.05 * (cloud(vec3(vLot * 1.7, 4.0)) - 0.5), across = abs(u), hard = cloud(vec3(vLot * 0.45, 2.0)), grit = cloud(vec3(vLot * 24.0, 1.0));
        float bed = smoothstep(0.24, 0.17, across), lip = smoothstep(0.16, 0.23, across) * smoothstep(0.34, 0.25, across), cleat = mix(smoothstep(0.35, 0.6, abs(fract((vRut.y + across * 0.7) / 0.27) - 0.5) * 2.0), 0.55, smoothstep(0.06, 0.2, px));
        diffuseColor.rgb = mix(diffuseColor.rgb * (0.75 + 0.5 * cleat), vec3(0.36, 0.33, 0.28), lip) * (0.75 + 0.5 * grit);
        diffuseColor.a = vRut.z * max(bed * (0.34 + 0.36 * cleat), lip * 0.55) * smoothstep(0.30, 0.55, hard) * (0.7 + 0.5 * grit); if (diffuseColor.a < 0.01) discard; }`);
  };
  mud.customProgramCacheKey = () => 'ruts'; named(mud, 'decal', { layer: LAYER.decal.ruts });
  const ruts = new THREE.Mesh(g, mud); ruts.receiveShadow = true; group.add(ruts);

  // Broken stone: thick in the south and east, a little by the ditch.
  const shapes = [6, 8, 10, 12].map((k) => stone(k, 2)), at: THREE.Matrix4[][] = shapes.map(() => []), e = new THREE.Euler(), q = new THREE.Quaternion();
  for (let k = 0; k < 5200; k++) {
    const x = -371 + seed(k + 0.1) * 72, z = -12 + seed(k + 0.2) * 70, south = Math.max(0, Math.min(1, (z - 22) / 18)) * 0.75 + (x > -330 ? 0.2 : 0) + 0.05, patch = 0.5 + 0.5 * Math.sin(x * 0.33 + Math.sin(z * 0.21) * 2) * Math.sin(z * 0.41 + 1); if (seed(k + 0.3) > south * patch) continue;
    const s = t.surface(x, z); if (s !== 5 && s !== 10) continue; const r = 0.035 + 0.16 * seed(k + 0.4) ** 4;
    at[k % 4].push(new THREE.Matrix4().compose(new THREE.Vector3(x, t.ground(x, z) + r * 0.25, z), q.setFromEuler(e.set(seed(k + 0.5) * 6, seed(k + 0.6) * 6, seed(k + 0.7) * 6)).clone(), new THREE.Vector3(r * 1.3, r, r)));
  }
  at.forEach((l, i) => { if (!l.length) return; const m = new THREE.InstancedMesh(shapes[i], ground, l.length), c = new THREE.Color(); l.forEach((v, k) => { m.setMatrixAt(k, v); const b = 0.85 + 0.45 * seed(k * 3.7 + i); m.setColorAt(k, c.setRGB(b, b * 0.97, b * 0.93)); }); m.computeBoundingSphere(); m.castShadow = m.receiveShadow = true; group.add(m); });

  // The net sags between bars of steel stuck in the ground.
  const net: number[] = [], cell: number[] = [], bars: number[][] = []; let gone = 0;
  for (let i = 1; i < NET.length; i++) {
    const [ax, az] = NET[i - 1], [bx, bz] = NET[i], l = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(l / 2.2)); if (i === 1) bars.push([ax, az]);
    for (let k = 0; k < n; k++) {
      bars.push([ax + ((bx - ax) * (k + 1)) / n, az + ((bz - az) * (k + 1)) / n]);
      for (let j = 0; j < 6; j++) { const put = (f: number, up: number) => { const d = (k + f) / n, x = ax + (bx - ax) * d, z = az + (bz - az) * d, dip = Math.sin(f * Math.PI) * (0.08 + 0.16 * seed(i * 9 + k)), bulge = Math.sin(f * 9 + k) * 0.03; net.push(x + bulge, t.ground(x, z) + 0.04 + up * (0.96 - dip), z + bulge); cell.push(gone + d * l, up); }, a = j / 6, b = (j + 1) / 6; for (const [f, up] of [[a, 0], [b, 0], [b, 1], [a, 0], [b, 1], [a, 1]]) put(f, up); }
    }
    gone += l;
  }
  const w = new THREE.BufferGeometry(); w.setAttribute('position', new THREE.Float32BufferAttribute(net, 3)); w.setAttribute('uv', new THREE.Float32BufferAttribute(cell, 2)); w.computeVertexNormals();
  const orange = new THREE.MeshStandardMaterial({ color: '#c9541f', roughness: 0.7, side: THREE.DoubleSide, transparent: true, depthWrite: false });
  orange.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vCell;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvCell = uv;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vCell;').replace('#include <alphatest_fragment>', '{ vec2 c = vCell / vec2(0.09, 0.055), px = fwidth(c), d = 0.5 - abs(fract(c) - 0.5); vec2 on = clamp((vec2(0.16, 0.22) + px * 0.5 - d) / px, 0.0, 1.0); on = mix(on, vec2(0.32, 0.44), smoothstep(0.35, 0.9, px)); diffuseColor.a = 1.0 - (1.0 - on.x) * (1.0 - on.y); if (diffuseColor.a < 0.02) discard; }');
  };
  orange.customProgramCacheKey = () => 'orange net'; named(orange, 'wire', { layer: LAYER.wire.orange, own: [0.09, 0.055, 0.16, 0.22] }); group.add(new THREE.Mesh(w, orange));
  const bar = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.009, 0.009, 1.5, 6), named(new THREE.MeshStandardMaterial({ color: '#5a4334', roughness: 0.8, metalness: 0.4 }), 'plain'), bars.length); bars.forEach(([x, z], i) => bar.setMatrixAt(i, new THREE.Matrix4().makeTranslation(x, t.ground(x, z) + 0.4, z))); bar.castShadow = true; group.add(bar);
  // Too small to be seen from afar.
  return { group, small: true, update: (x, z) => { group.visible = Math.hypot(x + 335, z - 22) < 260; } };
}
