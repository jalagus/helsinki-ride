// Sun shadows in three rings around the camera, where Three.js has two, so
// that a bicycle's shadow shows its spokes while hills far away still cast theirs.
import * as THREE from 'three';
import { SunLight } from 'three/addons/lights/SunLight.js';
import { SunLightShadow } from 'three/addons/lights/SunLightShadow.js';

const RINGS = 3, FADE = 0.12;
/** Where each ring ends, in metres, how soft its edges are, in metres, and its share of the depth bias. */
const ENDS = [14, 70], SOFT = [0.022, 0.060, 0.22], BIAS = [0.18, 0.45, 1];

const chunks = THREE.ShaderChunk;
chunks.shadowmap_pars_fragment = chunks.shadowmap_pars_fragment
  .replace('#define SUN_LIGHT_CASCADES 2', `#define SUN_LIGHT_CASCADES ${RINGS}`)
  .replace(/(float cascadeShadow = getShadow\([\s\S]*?)sunLightShadow\.shadowBias,(\s*)sunLightShadow\.shadowRadius,/, `$1sunLightShadow.shadowBias * ( i == 0 ? ${BIAS[0]} : i == 1 ? ${BIAS[1]} : 1.0 ),$2cascade.w,`)
  // Clouds shade whole blocks at a time, softly, so sun and shade alternate along a ride.
  .replace('float getSunShadow(', `float cloudHash( vec2 p ) { p = fract( p * vec2( 0.1031, 0.1030 ) + 0.37 ); p += dot( p, p.yx + 33.33 ); return fract( ( p.x + p.y ) * p.x * 7.0 ); }
    float cloudNoise( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f ); return mix( mix( cloudHash( i ), cloudHash( i + vec2( 1.0, 0.0 ) ), f.x ), mix( cloudHash( i + vec2( 0.0, 1.0 ) ), cloudHash( i + 1.0 ), f.x ), f.y ); }
    float cloudShade( vec2 p ) { p += 210.0; float n = 0.62 * cloudNoise( p / 310.0 ) + 0.26 * cloudNoise( p / 120.0 + 7.3 ) + 0.12 * cloudNoise( p / 48.0 + 3.1 ); return 1.0 - 0.80 * smoothstep( 0.55, 0.68, n ); }
    float getSunShadow(`);
{
  // The last statement of getSunShadow.
  const s = chunks.shadowmap_pars_fragment, at = s.indexOf('return shadow;', s.indexOf('float getSunShadow('));
  chunks.shadowmap_pars_fragment = `${s.slice(0, at)}return shadow * cloudShade( vSunShadowWorldPosition.xz );${s.slice(at + 14)}`;
}

/** The parts of Three's class that are not in its type definitions. */
interface Inner {
  _cameras: THREE.OrthographicCamera[]; _matrices: THREE.Matrix4[]; _frustums: THREE.Frustum[]; _cascadeData: THREE.Vector4[]; _viewports: THREE.Vector4[];
  _viewportCount: number; _frameExtents: THREE.Vector2; _updateMatrix(c: THREE.Camera, m: THREE.Matrix4, f: THREE.Frustum, v: THREE.Vector4): void;
}

const turn = new THREE.Matrix4(), back = new THREE.Matrix4(), down = new THREE.Vector3(), up = new THREE.Vector3(), zero = new THREE.Vector3();

class RingShadow extends SunLightShadow {
  constructor() {
    super();
    const s = this as unknown as Inner;
    s._viewportCount = RINGS;
    s._frameExtents.set(2, 2);
    s._cameras = Array.from({ length: RINGS }, () => new THREE.OrthographicCamera());
    s._matrices = Array.from({ length: RINGS }, () => new THREE.Matrix4());
    s._frustums = Array.from({ length: RINGS }, () => new THREE.Frustum());
    s._cascadeData = Array.from({ length: RINGS }, () => new THREE.Vector4());
    s._viewports = Array.from({ length: RINGS }, () => new THREE.Vector4());
  }

  updateMatrices(light: THREE.Light, view?: THREE.PerspectiveCamera) {
    if (!view) return;
    const s = this as unknown as Inner, size = this.mapSize.x, far = Math.min(this.camera.far, view.far), inset = 10 / size, inner = size * (1 - 2 * inset);
    down.setFromMatrixPosition(light.matrixWorld).negate().normalize();
    up.set(0, Math.abs(down.y) > 0.99 ? 0 : 1, Math.abs(down.y) > 0.99 ? 1 : 0);
    turn.lookAt(zero.set(0, 0, 0), down, up);
    back.copy(turn).transpose().multiply(view.matrixWorld);
    // The view's corners per metre of depth, without the tiny per-frame shifts that smooth edges.
    const ty = Math.tan((view.fov * Math.PI) / 360) / view.zoom, tx = ty * view.aspect;
    const corners = (d: number) => [[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([x, y]) => new THREE.Vector3(x * tx * d, y * ty * d, -d).applyMatrix4(back));
    const ceiling = Math.max(...[...corners(view.near), ...corners(far)].map((c) => c.z)) + far;
    let from = view.near;
    for (let i = 0; i < RINGS; i++) {
      const start = i ? s._cascadeData[i - 1].z : view.near, end = i < RINGS - 1 ? Math.min(ENDS[i], far) : far, all = [...corners(start), ...corners(end)];
      const centre = all.reduce((a, c) => a.add(c), new THREE.Vector3()).divideScalar(8);
      const r = Math.ceil((Math.max(...all.map((c) => c.distanceTo(centre))) / (1 - 1 / inner)) * 16) / 16, texel = (2 * r) / inner, low = centre.z - r;
      s._cascadeData[i].set(i ? start : -1e10, end, end - FADE * (end - from), Math.min(8, Math.max(1, SOFT[i] / texel)));
      from = end;
      // Whole texels only, or edges would crawl as the camera moves.
      centre.x = Math.round(centre.x / texel) * texel; centre.y = Math.round(centre.y / texel) * texel; centre.z = ceiling + 0.5;
      const c = s._cameras[i];
      c.position.copy(centre.applyMatrix4(turn)); c.quaternion.setFromRotationMatrix(turn);
      c.left = c.bottom = -r; c.right = c.top = r; c.near = 0.5; c.far = ceiling - low + 1;
      (c as unknown as { _reversedDepth: boolean })._reversedDepth = view.reversedDepth;
      c.updateProjectionMatrix(); c.updateMatrixWorld();
      s._viewports[i].set((i % 2) + inset, Math.floor(i / 2) + inset, 1 - 2 * inset, 1 - 2 * inset);
      s._updateMatrix(c, s._matrices[i], s._frustums[i], s._viewports[i]);
    }
  }
}

export function sunLight(): SunLight {
  const l = new SunLight();
  l.shadow = new RingShadow();
  return l;
}
