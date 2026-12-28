// Where two loaded areas overlap, each draws only what lies on its own side of the seam (`SEAMS` in plane.ts). Every shader asks this for every point it paints, those that draw shadows too.
// It is put into the piece that all of Three's materials share, so importing this module is enough; own shaders add `...seamUniforms`, SEAM_PARS and SEAM_CUT.
import * as THREE from 'three';
import type { AreaId } from './crossings';
import { HALF, SEAMS, toWorld } from './plane';

const MOST = 3, KNOTS = 8, EACH = 2 + KNOTS / 2;
/** Plain arrays of numbers, because Three hands those on to all materials as they are and copies everything else. */
export const seamUniforms = {
  /** How many neighbours are loaded, and the middle and half the width of the area that is drawn. */
  uBorderOn: { value: new Float32Array(4) },
  /** From a point of the picture to the world's metres. */
  uBorderFrom: { value: new Float32Array(16) },
  /** Outside the area's own square lies its far shore. While one far shore turns into another, each draws a part of the points there: from, to (0 to 1), and the number of the picture, so that every picture takes others. */
  uBorderFar: { value: new Float32Array([0, 1, 0, 0]) },
  /** For each neighbour: 1 if the line runs east, 1 if this area has the side with the greater numbers and -1 if not; the neighbour's middle and half its width; the points of the line, how far across first. */
  uBorders: { value: new Float32Array(MOST * EACH * 4) },
};

export const SEAM_PARS = `
  uniform vec4 uBorderOn, uBorderFar; uniform highp mat4 uBorderFrom; uniform highp vec4 uBorders[ ${MOST * EACH} ];
  bool offSeamAt( highp vec2 p ) {
    highp vec2 m = abs( p - uBorderOn.yz ); bool beyond = max( m.x, m.y ) > uBorderOn.w;
    if ( beyond && uBorderFar.y - uBorderFar.x < 1.0 ) { float n = fract( 52.9829189 * fract( dot( gl_FragCoord.xy + 5.588238 * uBorderFar.z, vec2( 0.06711056, 0.00583715 ) ) ) ); if ( n < uBorderFar.x || n >= uBorderFar.y ) return true; }
    for ( int i = 0; i < ${MOST}; i ++ ) {
      if ( float( i ) >= uBorderOn.x ) break;
      int k = i * ${EACH}; vec4 how = uBorders[ k ]; highp vec4 there = uBorders[ k + 1 ]; vec2 q = abs( p - there.xy ); if ( max( q.x, q.y ) > there.z ) continue;
      if ( beyond ) return true;
      highp vec2 u = how.x > 0.5 ? p.yx : p, was = uBorders[ k + 2 ].xy; highp float line = was.x;
      for ( int j = 1; j < ${KNOTS}; j ++ ) { highp vec4 two = uBorders[ k + 2 + j / 2 ]; highp vec2 now = ( j & 1 ) == 1 ? two.zw : two.xy; line = mix( line, now.x, clamp( ( u.y - was.y ) / ( now.y - was.y ), 0.0, 1.0 ) ); was = now; }
      if ( ( u.x - line ) * how.y < 0.0 ) return true;
    }
    return false;
  }
  bool offSeam() { highp vec4 h = uBorderFrom * vec4( gl_FragCoord.xyz, 1.0 ); return offSeamAt( h.xz / h.w ); }`;
export const SEAM_CUT = 'if ( uBorderOn.x > 0.0 && offSeam() ) discard;';

{
  const chunks = THREE.ShaderChunk as Record<string, string>;
  // A tree, a lamp or a car is drawn whole by the area its middle is in: cut in two, its halves would have to be alike in both maps. Only what is made as one of many has such a middle.
  chunks.clipping_planes_pars_vertex += '\nflat varying highp vec3 vSeam; uniform vec4 uBorderOn;\n';
  chunks.clipping_planes_vertex += `
    #ifdef USE_INSTANCING
      vSeam = vec3( ( modelMatrix * instanceMatrix * vec4( 0.0, 0.0, 0.0, 1.0 ) ).xz + uBorderOn.yz, 1.0 );
    #else
      vSeam = vec3( 0.0 );
    #endif
  `;
  chunks.clipping_planes_pars_fragment += `\nflat varying highp vec3 vSeam;${SEAM_PARS}`; chunks.clipping_planes_fragment += '\nif ( uBorderOn.x > 0.0 && ( vSeam.z > 0.5 ? offSeamAt( vSeam.xy ) : offSeam() ) ) discard;\n';
  for (const lib of Object.values(THREE.ShaderLib) as { uniforms: Record<string, THREE.IUniform> }[]) Object.assign(lib.uniforms, seamUniforms);
}

/** Which side of the line between two areas a place in the world is on, as the shader sees it: above 0 on the side of greater numbers. */
function across(line: readonly (readonly [number, number])[]) {
  // Every line runs steadily south or steadily east, so it is a function of one of the two.
  const east = line.every(([x], i) => !i || x > line[i - 1][0]), south = line.every(([, z], i) => !i || z > line[i - 1][1]), back = line.every(([, z], i) => !i || z < line[i - 1][1]);
  if (!east && !south && !back) throw new Error('A seam turns back on itself'); if (line.length > KNOTS) throw new Error('A seam has too many corners');
  const along = south || back; return { east: !along, knots: line.map(([x, z]) => (along ? [x, z] : [z, x])).sort((a, b) => a[1] - b[1]) };
}
/** The seams of an area with those neighbours that are loaded: what the shader needs. */
export function seamsOf(id: AreaId, loaded: readonly AreaId[]) {
  return SEAMS.flatMap((s) => {
    if (s.left !== id && s.right !== id) return []; const to = s.left === id ? s.right : s.left; if (!loaded.includes(to)) return [];
    const { east, knots } = across(s.line), [a, b] = [s.line[0], s.line[s.line.length - 1]];
    // Left of a line that runs east lies north, of one that runs south east, of one that runs north west.
    const greater = (east ? b[0] < a[0] : b[1] > a[1]) === (s.left === id);
    return [{ to, east, greater, knots }];
  });
}
/** The same test as in the shader: does this area draw a place in the world? */
export function draws(id: AreaId, loaded: readonly AreaId[], x: number, z: number): boolean {
  const inside = (q: AreaId) => { const [u, v] = toWorld(q, 0, 0); return Math.max(Math.abs(x - u), Math.abs(z - v)) <= HALF[q]; }, mine = inside(id);
  return seamsOf(id, loaded).every(({ to, east, greater, knots }) => {
    if (!inside(to)) return true; if (!mine) return false;
    const [u, v] = east ? [z, x] : [x, z]; let line = knots[0][0]; for (let j = 1; j < knots.length; j++) line += (knots[j][0] - line) * Math.max(0, Math.min(1, (v - knots[j - 1][1]) / (knots[j][1] - knots[j - 1][1])));
    return greater ? u >= line : u <= line;
  });
}

/** Which part of the points of its far shore the area drawn next has. */
export function farPart(from = 0, to = 1, picture = 0) { seamUniforms.uBorderFar.value.set([from, to, picture, 0]); }

let at: readonly [number, number] = [0, 0];
/** From here on this area is drawn, while these others are loaded. */
export function drawing(id: AreaId, loaded: readonly AreaId[]) {
  const seams = seamsOf(id, loaded), on = seamUniforms.uBorderOn.value, to = seamUniforms.uBorders.value; at = toWorld(id, 0, 0);
  if (seams.length > MOST) throw new Error('Too many neighbours'); on.set([seams.length, ...at, HALF[id]]);
  seams.forEach((s, i) => {
    const k = i * EACH * 4; to.set([s.east ? 1 : 0, s.greater ? 1 : -1, 0, 0, ...toWorld(s.to, 0, 0), HALF[s.to], 0], k);
    for (let j = 0; j < KNOTS; j++) { const last = s.knots[s.knots.length - 1], q = s.knots[j] ?? [last[0], last[1] + 1000 * (j - s.knots.length + 1)]; to.set(q, k + 8 + j * 2); }
  });
}
const from = new THREE.Matrix4(), step = new THREE.Matrix4();
/** The camera from which the next things are drawn, and the part of the target they go to, in points of the picture. */
export function through(camera: THREE.Camera, x: number, y: number, wide: number, high: number, reversed: boolean) {
  if (!seamUniforms.uBorderOn.value[0]) return;
  const d = reversed ? 1 : 2, e = reversed ? 0 : -1; // depth runs from 0 to 1 where it is reversed, and from -1 to 1 where not
  from.makeTranslation(at[0], 0, at[1]).multiply(camera.matrixWorld).multiply(camera.projectionMatrixInverse).multiply(step.set(2 / wide, 0, 0, -1 - (2 * x) / wide, 0, 2 / high, 0, -1 - (2 * y) / high, 0, 0, d, e, 0, 0, 0, 1)).toArray(seamUniforms.uBorderFrom.value);
}

/** For what goes along with the player: they are drawn whole on either side of a seam. */
const NONE = { value: new Float32Array(4) };
export function whole(...roots: THREE.Object3D[]) {
  const free = (m: THREE.Material) => { if (m.userData.whole) return m; m.userData.whole = true; const make = m.onBeforeCompile, key = m.customProgramCacheKey(); m.onBeforeCompile = (s, r) => { make.call(m, s, r); s.uniforms.uBorderOn = NONE; }; m.customProgramCacheKey = () => key; return m; };
  for (const root of roots) root.traverse((o) => { if (!(o instanceof THREE.Mesh)) return; for (const m of [o.material].flat() as THREE.Material[]) if (!(m instanceof THREE.ShaderMaterial)) free(m); if (o.castShadow) o.customDepthMaterial ??= free(new THREE.MeshDepthMaterial()); });
}
