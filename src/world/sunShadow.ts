// Sun shadows in three rings around the camera, where Three.js has two, so
// that a bicycle's shadow shows its spokes while hills far away still cast theirs.
import * as THREE from 'three';
import { through } from './seams';
import { SunLight } from 'three/addons/lights/SunLight.js';
import { SunLightShadow } from 'three/addons/lights/SunLightShadow.js';

export const RINGS = 3;
const FADE = 0.12;
/** Where each ring ends, in metres, how soft its edges are, in metres, and its share of the depth bias. */
const ENDS = [14, 70], SOFT = [0.022, 0.060, 0.22], BIAS = [0.18, 0.45, 1];
/** Blur of a shadow's edge per metre from what casts it. */
const BLUR = 0.0085;

/** Where the origin of the area the player is in lies in the world, for what runs on through all areas: waves, mist, the shade of clouds. The materials of each area have a `uPlaceAt` of their own. */
export const placeAt = { uPlaceAt: { value: new THREE.Vector2() } };
/** Clouds shade whole blocks at a time, softly, so sun and shade alternate along a ride. */
export const CLOUD_SHADE = `uniform vec2 uPlaceAt;
    float cloudHash( vec2 p ) { p = fract( p * vec2( 0.1031, 0.1030 ) + 0.37 ); p += dot( p, p.yx + 33.33 ); return fract( ( p.x + p.y ) * p.x * 7.0 ); }
    float cloudNoise( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f ); return mix( mix( cloudHash( i ), cloudHash( i + vec2( 1.0, 0.0 ) ), f.x ), mix( cloudHash( i + vec2( 0.0, 1.0 ) ), cloudHash( i + 1.0 ), f.x ), f.y ); }
    float cloudShade( vec2 p ) { p += uPlaceAt + 210.0; float n = 0.62 * cloudNoise( p / 310.0 ) + 0.26 * cloudNoise( p / 120.0 + 7.3 ) + 0.12 * cloudNoise( p / 48.0 + 3.1 ); return 1.0 - 0.80 * smoothstep( 0.55, 0.68, n ); }`;

const chunks = THREE.ShaderChunk;
chunks.shadowmap_pars_fragment = chunks.shadowmap_pars_fragment
  .replace('#define SUN_LIGHT_CASCADES 2', `#define SUN_LIGHT_CASCADES ${RINGS}`)
  .replace(/(float cascadeShadow = getShadow\([\s\S]*?)sunLightShadow\.shadowBias,(\s*)sunLightShadow\.shadowRadius,/, `$1sunLightShadow.shadowBias * ( i == 0 ? ${BIAS[0]} : i == 1 ? ${BIAS[1]} : 1.0 ),$2cascade.w,`)
  // Shade is sharp close to what casts it and softer further away. How far that is, is felt out by asking whether something at least so many
  // metres nearer to the sun is in the way, over as wide a ring as its shade would be soft. `gSoft`: map widths per metre of blur, map depth per metre.
  .replace(/(shadowCoord\.z \+= shadowBias;[\s\S]*?)vec2 texelSize = vec2\( 1\.0 \) \/ shadowMapSize;\s*vec2 radius = shadowRadius \* texelSize;([\s\S]*?PI2;)/, `$1$2
				float wide = shadowRadius / shadowMapSize.x;
				if ( gSoft.x > 0.0 ) {
					#ifdef USE_REVERSED_DEPTH_BUFFER
						float nearer = gSoft.y;
					#else
						float nearer = - gSoft.y;
					#endif
					vec2 a = vogelDiskSample( 1, 2, phi + 1.3 ), b = vec2( - a.y, a.x );
					float near = 1.0 - 0.5 * ( texture( shadowMap, vec3( shadowCoord.xy + a * gSoft.x * 2.5, shadowCoord.z + nearer * 2.5 ) ) + texture( shadowMap, vec3( shadowCoord.xy - a * gSoft.x * 2.5, shadowCoord.z + nearer * 2.5 ) ) );
					float far = 1.0 - 0.5 * ( texture( shadowMap, vec3( shadowCoord.xy + b * gSoft.x * 9.0, shadowCoord.z + nearer * 9.0 ) ) + texture( shadowMap, vec3( shadowCoord.xy - b * gSoft.x * 9.0, shadowCoord.z + nearer * 9.0 ) ) );
					wide = max( wide, gSoft.x * ( 2.5 * near + 9.0 * far ) );
				}
				vec2 radius = vec2( wide );`)
  .replace('float cascadeShadow = getShadow(', `mat4 m = sunShadowMatrix[ cascadeOffset + i ];
					gSoft = i == 2 ? vec2( 0.0 ) : vec2( length( vec3( m[ 0 ].x, m[ 1 ].x, m[ 2 ].x ) ) * ${BLUR}, length( vec3( m[ 0 ].z, m[ 1 ].z, m[ 2 ].z ) ) );
					// A coarse map (Low) blurs over a wider ring than the edge asks for, and the ground would shade itself in stripes: step off it by as much as that is too wide.
					vec4 off = vec4( vSunShadowWorldNormal * ( i == 2 ? 0.0 : clamp( 1.6 * ( cascade.w / ( sunLightShadow.shadowMapSize.x * length( vec3( m[ 0 ].x, m[ 1 ].x, m[ 2 ].x ) ) ) - ( i == 0 ? ${SOFT[0]} : ${SOFT[1]} ) ), 0.0, 0.45 ) ), 0.0 );
					float cascadeShadow = getShadow(`)
  .replace('sunShadowMatrix[ cascadeOffset + i ] * shadowWorldPosition', 'm * ( shadowWorldPosition + off )')
  // A new pattern of samples every frame, blended by the picture's own memory; `radius` carries the number of the frame.
  .replace('interleavedGradientNoise( gl_FragCoord.xy ) * PI2;', 'interleavedGradientNoise( gl_FragCoord.xy + 5.588238 * gShadowFrame ) * PI2;')
  .replace('float getShadow(', 'float gShadowFrame = 0.0; vec2 gSoft = vec2( 0.0 );\nfloat getShadow(')
  .replace('float viewDepth = vSunShadowWorldPosition.w;', 'float viewDepth = vSunShadowWorldPosition.w; gShadowFrame = sunLightShadow.shadowRadius;')
  .replace('float getSunShadow(', `${CLOUD_SHADE}
    float getSunShadow(`);
{
  // The last statement of getSunShadow.
  const s = chunks.shadowmap_pars_fragment, at = s.indexOf('return shadow;', s.indexOf('float getSunShadow('));
  chunks.shadowmap_pars_fragment = `${s.slice(0, at)}return shadow * cloudShade( vSunShadowWorldPosition.xz );${s.slice(at + 14)}`;
}

/** Sunlight that has come through leaves, red, green and blue: it dies away with the metres between here and the first leaf on its way, `dim` of it per metre.
 *  A shadow map only answers whether something is in the way. Asked from a place moved towards the sun, by distances of which there are the fewer the longer
 *  they are, it answers yes as often as light would have got lost: that share is exp(-dim · metres). Each colour has its own weight, so what comes from deep is green.
 *  A house or a hill in front lies much too far away to let anything through. */
export const THROUGH_LEAVES = `
  #if defined( USE_SHADOWMAP ) && NUM_SUN_LIGHT_SHADOWS > 0 && defined( SHADOWMAP_TYPE_PCF )
  vec3 sunThrough( vec3 toSun, vec3 dim ) {
    vec2 size = sunLightShadows[ 0 ].shadowMapSize; float depth = vSunShadowWorldPosition.w, slow = min( dim.r, min( dim.g, dim.b ) );
    float turn = fract( 52.9829189 * fract( dot( gl_FragCoord.xy + 5.588238 * sunLightShadows[ 0 ].shadowRadius + 13.0, vec2( 0.06711056, 0.00583715 ) ) ) );
    int ring = depth < sunShadowCascade[ 0 ].y ? 0 : depth < sunShadowCascade[ 1 ].y ? 1 : 2; if ( depth >= sunShadowCascade[ 2 ].y ) return vec3( 1.0 );
    mat4 m = sunShadowMatrix[ ring ]; float metre = length( vec3( m[ 0 ].x, m[ 1 ].x, m[ 2 ].x ) ); vec3 sum = vec3( 0.0 );
    for ( int k = 0; k < 6; k ++ ) {
      float far = 0.05 - log( 1.0 - 0.985 * ( float( k ) + turn ) / 6.0 ) / slow, a = 2.39996 * float( k ) + 6.2832 * turn;
      vec4 p = m * vec4( vSunShadowWorldPosition.xyz + toSun * far, 1.0 );
      // What has gone from leaf to leaf comes from a little to all sides.
      p.xy = p.xy / p.w + vec2( cos( a ), sin( a ) ) * max( 0.7 / size.x, metre * 0.10 * min( far, 2.0 ) );
      sum += texture( sunShadowMap[ 0 ], vec3( p.xy, p.z / p.w ) ) * dim / slow * exp( - ( dim - slow ) * far );
    }
    return sum / 6.0 * cloudShade( vSunShadowWorldPosition.xz );
  }
  #else
  vec3 sunThrough( vec3 toSun, vec3 dim ) { return vec3( 1.0 ); }
  #endif`;

/** The parts of Three's class that are not in its type definitions. */
export interface Inner {
  _cameras: THREE.OrthographicCamera[]; _matrices: THREE.Matrix4[]; _frustums: THREE.Frustum[]; _cascadeData: THREE.Vector4[]; _viewports: THREE.Vector4[];
  _viewportCount: number; _frameExtents: THREE.Vector2; _updateMatrix(c: THREE.Camera, m: THREE.Matrix4, f: THREE.Frustum, v: THREE.Vector4): void;
}

const turn = new THREE.Matrix4(), back = new THREE.Matrix4(), down = new THREE.Vector3(), up = new THREE.Vector3(), zero = new THREE.Vector3();

/** How much wider than the view the outer rings are drawn, and every how many frames. In between they stay as they were. */
const SPARE = [1, 1.10, 1.14], EVERY = [1, 2, 4];

/** Small things, marked `userData.small`, cast no shadow worth drawing in the widest ring. */
export class WideFrustum extends THREE.Frustum { intersectsObject(o: THREE.Object3D) { return !o.userData.small && super.intersectsObject(o); } }

export class RingShadow extends SunLightShadow {
  private turns = 0; private drawing = false; private reversed = true;
  /** The rings that are drawn anew in this frame. */
  now = [0, 1, 2];
  private drawn = Array.from({ length: RINGS }, () => ({ centre: new THREE.Vector3(1e9, 0, 0), size: 0 }));

  constructor() {
    super();
    const s = this as unknown as Inner;
    s._viewportCount = RINGS;
    s._frameExtents.set(2, 2);
    s._cameras = Array.from({ length: RINGS }, () => new THREE.OrthographicCamera());
    s._matrices = Array.from({ length: RINGS }, () => new THREE.Matrix4());
    s._frustums = Array.from({ length: RINGS }, (_, i) => (i === RINGS - 1 ? new WideFrustum() : new THREE.Frustum()));
    s._cascadeData = Array.from({ length: RINGS }, () => new THREE.Vector4());
    s._viewports = Array.from({ length: RINGS }, () => new THREE.Vector4());
  }

  /** For finding the shade in the air: where each ring lies in the map, and how far from the eye it begins and ends. */
  get rings() { const s = this as unknown as Inner; return { matrices: s._matrices, ends: s._cascadeData }; }

  /** The player's area has changed, and with it where places are counted from. */
  shift(by: THREE.Vector3) {
    const s = this as unknown as Inner, back = new THREE.Matrix4().makeTranslation(-by.x, 0, -by.z);
    // The outer rings are not drawn anew every frame.
    s._matrices.forEach((m) => m.multiply(back)); for (const d of this.drawn) d.centre.add(by);
    for (const c of s._cameras) { c.position.add(by); c.updateMatrixWorld(); }
  }

  // Three asks how many rings to draw, then once more how many there are for the shaders.
  getViewportCount() { if (!this.drawing) return RINGS; this.drawing = false; return this.now.length; }
  getCamera(i = 0) { return (this as unknown as Inner)._cameras[this.now[i]]; }
  getFrustum(i = 0) { this.cutFor(this.getCamera(i), this.now[i]); return (this as unknown as Inner)._frustums[this.now[i]]; }
  /** Three is about to draw this ring: let the seams between areas be cut there too. */
  cutFor(c: THREE.Camera, ring: number) { const v = (this as unknown as Inner)._viewports[ring], { x: w, y: h } = this.mapSize; through(c, Math.floor(w * v.x), Math.floor(h * v.y), Math.floor(w * v.z), Math.floor(h * v.w), this.reversed); }
  getViewport(i: number) { return (this as unknown as Inner)._viewports[this.now[i]]; }
  /** Done in `begin`, before Three asks how many rings to draw. */
  updateMatrices() {}

  /** Before each frame: choose the rings to draw and place them. */
  begin(sun: THREE.Vector3, view: THREE.PerspectiveCamera, reversed: boolean) {
    const s = this as unknown as Inner, size = this.mapSize.x, far = Math.min(this.camera.far, view.far), inset = 10 / size, inner = size * (1 - 2 * inset), t = this.turns++;
    this.drawing = true; this.reversed = reversed; this.radius = t % 64;
    down.copy(sun).negate().normalize();
    up.set(0, Math.abs(down.y) > 0.99 ? 0 : 1, Math.abs(down.y) > 0.99 ? 1 : 0);
    turn.lookAt(zero.set(0, 0, 0), down, up);
    back.copy(turn).transpose().multiply(view.matrixWorld);
    // The view's corners per metre of depth, without the tiny per-frame shifts that smooth edges.
    const ty = Math.tan((view.fov * Math.PI) / 360) / view.zoom, tx = ty * view.aspect;
    const corners = (d: number) => [[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([x, y]) => new THREE.Vector3(x * tx * d, y * ty * d, -d).applyMatrix4(back));
    const ceiling = Math.max(...[...corners(view.near), ...corners(far)].map((c) => c.z)) + far;
    const rings = Array.from({ length: RINGS }, (_, i) => {
      const start = i ? s._cascadeData[i - 1].z : view.near, end = i < RINGS - 1 ? Math.min(ENDS[i], far) : far, all = [...corners(start), ...corners(end)], from = i ? Math.min(ENDS[i - 1], far) : view.near;
      const centre = all.reduce((a, c) => a.add(c), new THREE.Vector3()).divideScalar(8), need = Math.max(...all.map((c) => c.distanceTo(centre)));
      const r = Math.ceil(((need * SPARE[i]) / (1 - 1 / inner)) * 16) / 16, texel = (2 * r) / inner;
      s._cascadeData[i].set(i ? start : -1e10, end, end - FADE * (end - from), Math.min(8, Math.max(1, SOFT[i] / texel)));
      const place = centre.clone().applyMatrix4(turn), was = this.drawn[i];
      // Still wide enough for where we look now?
      return { centre, place, need, r, texel, low: centre.z - r, late: was.size !== r || was.centre.distanceTo(place) > r - need - 2 * texel };
    });
    const due = rings.map((q, i) => i === 0 || q.late || (i === 1 ? t % EVERY[1] === 0 : t % EVERY[2] === 1));
    // The first ring shares a side of the map with either of the others, so one rectangle holds what is drawn again.
    this.now = !this.map || (due[1] && due[2]) ? [0, 1, 2] : due[1] ? [0, 1] : due[2] ? [0, 2] : [0];
    if (this.map) { this.map.scissorTest = this.now.length < RINGS; this.map.scissor.set(0, 0, this.now.includes(1) ? size * 2 : size, this.now.includes(2) ? size * 2 : size); }
    for (const i of this.now) {
      const { centre, place, r, texel, low } = rings[i];
      this.drawn[i].centre.copy(place); this.drawn[i].size = r;
      // Whole texels only, or edges would crawl as the camera moves.
      centre.x = Math.round(centre.x / texel) * texel; centre.y = Math.round(centre.y / texel) * texel; centre.z = ceiling + 0.5;
      const c = s._cameras[i];
      c.position.copy(centre.applyMatrix4(turn)); c.quaternion.setFromRotationMatrix(turn);
      c.left = c.bottom = -r; c.right = c.top = r; c.near = 0.5; c.far = ceiling - low + 1;
      (c as unknown as { _reversedDepth: boolean })._reversedDepth = reversed;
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
