// From the lit scene to the picture: ambient occlusion, sun shafts, the sea
// with reflections, haze, bloom, and film-like tone and colour.
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { placeAt, type RingShadow } from './sunShadow';
import { SKY_LOOKUP, type Sky } from './sky';
import { over, THIN } from './thin';
import { Air, AIR_LOOKUP } from './air';
import type { Company } from './company';
import { inMirror, STILL, type WaterMirror } from './waterMirror';
import { BESIDE, SHORES, LAID, SWELL, WIND, type Waves } from './waves';

// Solid surfaces leave the share of their light that is not direct sun in the
// picture's alpha, so that shade can be added here without darkening it twice.
// Lamps do not count as sun: `notSun` holds what spotlights, street lamps and the lamps of underpasses gave (see lamplight.ts).
THREE.ShaderChunk.lights_fragment_begin = THREE.ShaderChunk.lights_fragment_begin.replace('#if ( NUM_SUN_LIGHTS > 0 ) && defined( RE_Direct )', `
  vec3 notSun = reflectedLight.directDiffuse + reflectedLight.directSpecular;
  $&`);
THREE.ShaderChunk.opaque_fragment = THREE.ShaderChunk.opaque_fragment.replace('gl_FragColor =', `
  #if defined( OPAQUE ) && defined( RE_Direct )
    diffuseColor.a = 1.0 - clamp( dot( reflectedLight.directDiffuse + reflectedLight.directSpecular - notSun, vec3( 1.0 ) ) / max( dot( outgoingLight, vec3( 1.0 ) ), 1e-4 ), 0.0, 1.0 );
  #endif
  gl_FragColor =`);

// The rider's lamp is met by eyes that narrow: what faces it from close by (a birch, a road sign) grows brighter ever more slowly instead of burning out; the road, lit at a slant, hardly changes.
THREE.ShaderChunk.lights_fragment_begin = THREE.ShaderChunk.lights_fragment_begin.replace('getSpotLightInfo( spotLight, geometryPosition, directLight );', `$&
		directLight.color /= 1.0 + max( 0.0, dot( geometryNormal, directLight.direction ) ) * directLight.color.r / 3.0;`);

const VERTEX = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const DEPTH = `
  varying vec2 vUv; uniform sampler2D uDepth; uniform vec3 uClip; uniform vec2 uTan;
  float linear(float d) { return uClip.x / (uClip.y + d * uClip.z); }
  // The sky is drawn at the far plane.
  const float SKY = 8200.0;
  float depthAt(vec2 uv) { return linear(textureLod(uDepth, uv, 0.0).r); }
  vec3 viewAt(vec2 uv, float z) { return vec3((uv * 2.0 - 1.0) * uTan * z, -z); }
  uniform float uFrame;
  float ign(vec2 p) { p += 5.588238 * uFrame; return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }`;

/** How many boats leave a wake at once. */
export const WAKES = 10;
/** How many cars and tram parts the blending of frames follows, nearest first. */
const ROLLERS = 12;

/** Half size. Red: how open each point is to the sky. Blue: depth, for the blur. Alpha: sun reaching past small things nearby. */
const OCCLUSION = `${DEPTH}
  uniform vec2 uTexel; uniform vec3 uSunView; uniform float uDirect; uniform mat4 uLens;
  /** The nearest pixel's own centre: at half size every read would otherwise fall between two rows. */
  vec2 snap(vec2 uv) { return (floor(uv / uTexel - 0.01) + 0.5) * uTexel; }
  void main() {
    vec2 here = snap(vUv);
    float z = depthAt(here), open = 1.0, sunny = 1.0;
    float turn = ign(gl_FragCoord.xy), jitter = ign(gl_FragCoord.xy + 17.3);
    if (z < 420.0) {
      vec3 p = viewAt(here, z);
      vec2 dx = vec2(uTexel.x, 0.0), dy = vec2(0.0, uTexel.y);
      float l = depthAt(here - dx), r = depthAt(here + dx), b = depthAt(here - dy), t = depthAt(here + dy);
      vec3 ex = abs(l - z) < abs(r - z) ? p - viewAt(here - dx, l) : viewAt(here + dx, r) - p;
      vec3 ey = abs(b - z) < abs(t - z) ? p - viewAt(here - dy, b) : viewAt(here + dy, t) - p;
      vec3 n = normalize(cross(ex, ey)), v = normalize(-p);
      p += n * z * 0.0015;
      // A wider search further away, where small creases are below a pixel anyway.
      float radius = 1.1 + z * 0.035, vis = 0.0;
      vec2 span = min(radius / (z * uTan * 2.0), vec2(0.16));
      for (int s = 0; s < 3; s++) {
        float a = (float(s) + turn) * 1.0471976; vec2 w = vec2(cos(a), sin(a));
        vec3 dir = vec3(w, 0.0), ortho = dir - dot(dir, v) * v, axis = normalize(cross(dir, v)), pn = n - axis * dot(n, axis);
        float pl = max(length(pn), 1e-4), nn = sign(dot(ortho, pn)) * acos(clamp(dot(pn, v) / pl, 0.0, 1.0));
        vec2 h = vec2(cos(nn + 1.5708), cos(nn - 1.5708));
        for (int k = 0; k < 5; k++) {
          float q = (float(k) + jitter) / 5.0; q = q * q + 0.012;
          for (int e = 0; e < 2; e++) {
            vec2 uv = snap(here + (e == 0 ? -1.0 : 1.0) * w * span * q);
            vec3 o = viewAt(uv, depthAt(uv)) - p; float len = length(o);
            float c = dot(o / len, v);
            c = mix(c, e == 0 ? h.x : h.y, smoothstep(radius * 0.5, radius * 1.3, len));
            if (e == 0) h.x = max(h.x, c); else h.y = max(h.y, c);
          }
        }
        float h0 = nn + max(-acos(clamp(h.x, -1.0, 1.0)) - nn, -1.5708), h1 = nn + min(acos(clamp(h.y, -1.0, 1.0)) - nn, 1.5708);
        vis += pl * 0.25 * ((-cos(2.0 * h0 - nn) + cos(nn) + 2.0 * h0 * sin(nn)) + (-cos(2.0 * h1 - nn) + cos(nn) + 2.0 * h1 * sin(nn)));
      }
      // Walk a short way towards the sun: thin things such as spokes and railings are lost in the shadow maps.
      if (z < 60.0 && uDirect > 0.0) {
        float reach = 0.22 + z * 0.022, grade = max(abs(ex.z), abs(ey.z)) * 1.5, least = z * 0.0012 + grade, thick = 0.05 + z * 0.012 + grade;
        for (int i = 0; i < 14; i++) {
          vec3 q = p + n * z * 0.0012 + uSunView * reach * (float(i) + jitter) / 14.0; vec4 c = uLens * vec4(q, 1.0); vec2 uv = c.xy / c.w * 0.5 + 0.5;
          if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) break;
          float gap = -q.z - depthAt(uv);
          if (gap > least && gap < thick) { sunny = smoothstep(0.75, 1.0, float(i) / 14.0); break; }
        }
        sunny = mix(1.0, sunny, uDirect * smoothstep(60.0, 35.0, z));
      }
      open = mix(clamp(vis / 3.0, 0.0, 1.0), 1.0, smoothstep(260.0, 420.0, z));
    }
    gl_FragColor = vec4(open, 0.0, z, sunny);
  }`;

/** Half size. Light that lit surfaces throw on each other, gathered from what is on screen. */
const BOUNCE = `${DEPTH}
  uniform vec2 uTexel; uniform sampler2D uColour;
  /** The nearest pixel's own centre: at half size every read would otherwise fall between two rows. */
  vec2 snap(vec2 uv) { return (floor(uv / uTexel - 0.01) + 0.5) * uTexel; }
  void main() {
    vec2 here = snap(vUv);
    float z = depthAt(here); vec3 sum = vec3(0.0);
    if (z < 250.0) {
      vec3 p = viewAt(here, z); vec2 dx = vec2(uTexel.x, 0.0), dy = vec2(0.0, uTexel.y);
      float l = depthAt(here - dx), r = depthAt(here + dx), b = depthAt(here - dy), t = depthAt(here + dy);
      vec3 ex = abs(l - z) < abs(r - z) ? p - viewAt(here - dx, l) : viewAt(here + dx, r) - p;
      vec3 ey = abs(b - z) < abs(t - z) ? p - viewAt(here - dy, b) : viewAt(here + dy, t) - p;
      vec3 n = normalize(cross(ex, ey)); float turn = ign(gl_FragCoord.xy + 3.7), jitter = ign(gl_FragCoord.xy + 41.0), radius = 3.0 + z * 0.06;
      vec2 span = min(radius / (z * uTan * 2.0), vec2(0.30));
      for (int s = 0; s < 6; s++) for (int k = 0; k < 4; k++) {
        float a = (float(s) + turn) * 1.0471976, q = (float(k) + jitter) / 4.0; vec2 uv = snap(here + vec2(cos(a), sin(a)) * span * (q * q + 0.02));
        if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) continue;
        float d = depthAt(uv); if (d > 400.0) continue;
        vec3 o = viewAt(uv, d) - p; float len = length(o) + 1e-4, w = max(dot(n, o / len) - 0.06, 0.0) / (1.0 + pow(len / radius * 1.6, 2.0));
        sum += min(textureLod(uColour, uv, 0.0).rgb, vec3(6.0)) * w;
      }
    }
    gl_FragColor = vec4(sum / 24.0, z);
  }`;
const SPREAD = `varying vec2 vUv; uniform sampler2D uImage; uniform vec2 uStep;
  void main() {
    vec4 m = texture2D(uImage, vUv); vec3 sum = m.rgb; float w = 1.0;
    for (int i = -4; i <= 4; i++) { if (i == 0) continue; vec4 s = texture2D(uImage, vUv + uStep * float(i) * 1.5); float e = exp(-float(i * i) * 0.09 - abs(s.a - m.a) / (0.03 * m.a + 0.05)); sum += s.rgb * e; w += e; }
    gl_FragColor = vec4(sum / w, m.a);
  }`;

/** Build the picture at the screen's full size from smaller ones, each taken from a slightly different place inside its pixels, blended with
 * the frames before, found again through the movement of the camera and the rider. Alpha: how much has been gathered for each point. */
const STEADY = `varying vec2 vUv; uniform float uBusy, uRollUp[${ROLLERS}]; uniform int uRollers; uniform vec4 uRollAt[${ROLLERS}], uRollBox[${ROLLERS}], uRollWas[${ROLLERS}]; uniform sampler2D uNow, uBefore, uPast; uniform vec2 uTexel, uOut, uTan, uJitter; uniform mat3 uToWorld; uniform vec3 uEye; uniform mat4 uWas, uInBike, uWasInBike, uBikeStep; uniform vec3 uEyeWas; uniform float uKeep, uExposure;
  /** Whether a wheel stands between two places, given as the bike sees them. */
  bool hidden(vec3 a, vec3 b) {
    vec3 d = b - a; if (abs(d.x) < 1e-5) d.x = 1e-5; vec2 s = (vec2(-0.03, 0.03) - a.x) / d.x; float t0 = max(min(s.x, s.y), 0.0), t1 = min(max(s.x, s.y), 1.0); if (t0 >= t1) return false;
    for (int i = 0; i < 2; i++) { vec2 o = a.yz - vec2(0.34, i == 0 ? -0.5 : 0.5); float t = clamp(-dot(o, d.yz) / max(dot(d.yz, d.yz), 1e-6), t0, t1); if (length(o + d.yz * t) < 0.35) return true; }
    return false;
  }
  // As bright as it will look, so that small bright spots weigh the same by night as by day.
  vec3 squeeze(vec3 c) { c *= uExposure * 1.5; return c / (1.0 + max(c.r, max(c.g, c.b))); }
  vec3 release(vec3 c) { return c / max(1.0 - max(c.r, max(c.g, c.b)), 1e-3) / (uExposure * 1.5); }
  vec3 toY(vec3 c) { return vec3(dot(c, vec3(0.25, 0.5, 0.25)), dot(c, vec3(0.5, 0.0, -0.5)), dot(c, vec3(-0.25, 0.5, -0.25))); }
  vec3 fromY(vec3 c) { float t = c.x - c.z; return vec3(t + c.y, c.x + c.z, t - c.y); }
  vec3 before(vec2 uv) {
    // Sharp sampling with five reads, so that repeated blending does not soften the picture.
    vec2 size = 1.0 / uOut, at = uv * size, m = floor(at - 0.5) + 0.5, f = at - m;
    vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f)), w1 = 1.0 + f * f * (-2.5 + 1.5 * f), w2 = f * (0.5 + f * (2.0 - 1.5 * f)), w3 = f * f * (-0.5 + 0.5 * f), w12 = w1 + w2;
    vec2 t0 = (m - 1.0) * uOut, t3 = (m + 2.0) * uOut, t12 = (m + w2 / w12) * uOut;
    vec4 c = vec4(texture2D(uBefore, vec2(t12.x, t0.y)).rgb, 1.0) * w12.x * w0.y + vec4(texture2D(uBefore, vec2(t0.x, t12.y)).rgb, 1.0) * w0.x * w12.y + vec4(texture2D(uBefore, t12).rgb, 1.0) * w12.x * w12.y
      + vec4(texture2D(uBefore, vec2(t3.x, t12.y)).rgb, 1.0) * w3.x * w12.y + vec4(texture2D(uBefore, vec2(t12.x, t3.y)).rgb, 1.0) * w12.x * w3.y;
    return max(c.rgb / c.a, 0.0);
  }
  vec3 now(vec2 uv) { return toY(squeeze(texture2D(uNow, uv).rgb)); }
  void main() {
    // Where this point lies among the points that were really drawn this time.
    vec2 at = vUv / uTexel, zoom = uTexel / uOut; ivec2 mid = ivec2(floor(at - uJitter)), last = textureSize(uNow, 0) - 1; vec2 off = vec2(mid) + 0.5 + uJitter - at;
    vec3 near9[9]; vec3 mean = vec3(0.0), sq = vec3(0.0); float near = 1e9;
    for (int i = 0; i < 9; i++) { vec4 s = texelFetch(uNow, clamp(mid + ivec2(i % 3 - 1, i / 3 - 1), ivec2(0), last), 0); vec3 q = toY(squeeze(s.rgb)); near9[i] = q; mean += q; sq += q * q; near = min(near, s.a); }
    mean /= 9.0; vec3 dev = sqrt(max(sq / 9.0 - mean * mean, 0.0));
    vec3 ray = normalize(uToWorld * vec3((vUv * 2.0 - 1.0) * uTan, -1.0)), w = uEye + ray * near, l = (uInBike * vec4(w, 1.0)).xyz;
    float body = 0.0;
    // Low down only the wheels move along: the road beside them, which may rise a little, stays behind.
    if (abs(l.x) < (l.y < 0.16 ? 0.035 + max(l.y - 0.07, 0.0) * 1.2 : 0.42) && l.y > 0.03 && l.y < 1.85 && abs(l.z) < (l.y < 0.16 ? 0.72 : 0.95)) { w = (uBikeStep * vec4(w, 1.0)).xyz; body = 1.0; }
    // Cars and trams: where this point of them was a moment ago.
    bool rolls = false;
    if (body == 0.0 && near < 140.0) for (int i = 0; i < uRollers; i++) {
      vec4 a = uRollAt[i], b = uRollBox[i], was = uRollWas[i]; vec2 d = w.xz - a.xy, m = vec2(dot(d, vec2(a.w, -a.z)), dot(d, a.zw)); if (abs(m.x) > b.x || abs(m.y) > b.y || w.y < b.z || w.y > b.z + b.w) continue;
      w = vec3(was.x + was.w * m.x + was.z * m.y, w.y + uRollUp[i], was.y - was.z * m.x + was.w * m.y); rolls = true; break;
    }
    // The road that a wheel has just left was not to be seen before: what the last picture shows there is the tyre.
    bool bared = body == 0.0 && !rolls && l.y < 0.4 && dot(l.xz, l.xz) < 16.0 && hidden((uWasInBike * vec4(uEyeWas, 1.0)).xyz, (uWasInBike * vec4(w, 1.0)).xyz) && !hidden((uInBike * vec4(uEye, 1.0)).xyz, l);
    vec4 q = uWas * vec4(w, 1.0); vec2 uv = q.xy / q.w * 0.5 + 0.5; float had = uKeep > 0.0 ? texture2D(uBefore, uv).a : 0.0;
    if (bared) {
      // Road like it lies beside the tyre and was in view: that is a better start than one grainy frame, which left a pale strip behind the wheel.
      vec3 aside = 0.085 * vec3(uInBike[0][0], uInBike[1][0], uInBike[2][0]); vec3 eye = (uWasInBike * vec4(uEyeWas, 1.0)).xyz;
      for (int e = 0; e < 2 && bared; e++) { vec3 b = w + (e == 0 ? aside : -aside); if (hidden(eye, (uWasInBike * vec4(b, 1.0)).xyz)) continue; w = b; q = uWas * vec4(w, 1.0); uv = q.xy / q.w * 0.5 + 0.5; had = uKeep > 0.0 ? min(texture2D(uBefore, uv).a, 4.0) : 0.0; bared = false; }
    }
    if (q.w <= 0.0 || uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0 || bared) had = 0.0;
    if (had > 0.0 && body == 0.0) {
      // Someone or something moving stood in front of this a moment ago: all that was drawn here then was nearer. (Among leaves some of it was not.)
      ivec2 o = ivec2(uv / uTexel); float was = 0.0; for (int i = 0; i < 9; i++) was = max(was, texelFetch(uPast, clamp(o + ivec2(i % 3 - 1, i / 3 - 1), ivec2(0), last), 0).a);
      if (was > 0.01 && was < distance(w, uEyeWas) * 0.97 - 0.12) had = 0.0;
    }
    // At rest the rider keeps still like everything else, and may be built up as finely.
    float limb = body * uBusy;
    // With nothing to build on, spread this frame's points smoothly; otherwise each point counts only right around itself.
    float narrow = mix(1.9, 1.5 * zoom.x * zoom.x + 0.6, clamp(had / 1.5, 0.0, 1.0)), all = 0.0, wide = 0.0; vec3 c = vec3(0.0), smooth_ = c;
    for (int i = 0; i < 9; i++) { vec2 d = off + vec2(float(i % 3 - 1), float(i / 3 - 1)); float r2 = dot(d, d), k = exp(-r2 * narrow), g = exp(-r2 * 1.7); c += near9[i] * k; all += k; smooth_ += near9[i] * g; wide += g; }
    c /= all; smooth_ /= wide;
    // One frame alone has stairs along its edges: average along the edge instead of across it.
    vec2 slope = vec2(near9[2].x + 2.0 * near9[5].x + near9[8].x - near9[0].x - 2.0 * near9[3].x - near9[6].x, near9[6].x + 2.0 * near9[7].x + near9[8].x - near9[0].x - 2.0 * near9[1].x - near9[2].x); float steep = length(slope);
    if (steep > mix(0.12, 0.05, limb)) {
      vec2 along = vec2(-slope.y, slope.x) / steep; along = clamp(along / max(min(abs(along.x), abs(along.y)), 0.14), -5.0, 5.0) * uTexel; vec2 here = (at - uJitter) * uTexel;
      vec3 close = 0.5 * (now(here - along * 0.17) + now(here + along * 0.17)), far = 0.5 * close + 0.25 * (now(here - along * 0.5) + now(here + along * 0.5));
      // Swinging legs are always seen in one frame alone, and their long steep edges have long steps.
      if (limb > 0.0) far = 0.6 * far + 0.2 * (now(here - along) + now(here + along));
      vec3 r = abs(far - mean) / max(dev * 1.6, vec3(1e-4)); smooth_ = mix(smooth_, max(r.x, max(r.y, r.z)) > 1.0 ? close : far, smoothstep(mix(0.12, 0.05, limb), mix(0.3, 0.14, limb), steep));
    }
    vec2 o = off * zoom; float got = max(exp(-dot(o, o) * 1.6), 0.03), sum = got;
    if (had > 0.0) {
      // What was there before must be believable now. A picture that stands still may keep finer things than one frame can show.
      float still = 1.0 - smoothstep(0.0, 6.0, length((uv - vUv) / uOut));
      vec3 h = toY(squeeze(before(uv))), d = h - mean, r = abs(d) / max(dev * mix(1.35, 2.1, still), vec3(1e-4)); float out_ = max(r.x, max(r.y, r.z));
      // Something moved here: start again from a smooth picture of this frame.
      if (out_ > 1.0) { float gone = clamp((out_ - 1.0) * mix(0.6, 1.6, limb), 0.0, 1.0); // Limbs swing by themselves, so there the past is no guide at all; leaves need it, being made of grain.
        h = mix(mean + d / out_, smooth_, mix(0.5, 1.0, limb) * gone); had *= mix(1.0, 0.55, gone); c = mix(c, smooth_, gone); }
      // On the rider an edge may look believable and yet be where the leg was a moment ago.
      if (limb > 0.0) { float off_ = smoothstep(0.03, 0.12, abs(h.x - smooth_.x)); h = mix(h, smooth_, off_); c = mix(c, smooth_, off_); }
      sum = had + got; c = mix(h, c, got / sum);
    }
    gl_FragColor = vec4(min(release(max(fromY(c), 0.0)), vec3(80.0)), min(sum, uKeep));
  }`;

const BLUR = `varying vec2 vUv; uniform sampler2D uImage; uniform vec2 uStep;
  void main() {
    vec4 m = texture2D(uImage, vUv); vec3 sum = m.rga; float w = 1.0, ws = 1.0;
    for (int i = -3; i <= 3; i++) {
      if (i == 0) continue;
      vec4 s = texture2D(uImage, vUv + uStep * float(i));
      float k = exp(-float(i * i) * 0.14), e = k * exp(-abs(s.b - m.b) / (0.02 * m.b + 0.03) * 1.2);
      sum += vec3(s.r * e, s.g * k, s.a * e); w += e; ws += k;
    }
    gl_FragColor = vec4(sum.r / w, sum.g / ws, m.b, sum.b / w);
  }`;

const COMPOSE = `${DEPTH} ${SKY_LOOKUP}
  uniform vec2 uPlaceAt;
  // The same place in the metres all areas share: patterns on the water run on from one to the next.
  #define pW (p + uPlaceAt)
  uniform sampler2D uColour, uOpen, uBounce, uNoise; ${AIR_LOOKUP}
  uniform mat4 uProjection; uniform mat3 uToWorld; uniform vec3 uEye, uSun, uSunColour;
  uniform float uCalm, uTime, uHaze, uMist, uBank, uReflect, uHalf, uSeaFine; uniform vec2 uTexel;
  uniform sampler2D uLong, uMiddle, uShort; uniform vec4 uBoatAt[${WAKES}], uBoatIs[${WAKES}], uBoatLamp[${WAKES}]; uniform float uBoatLean[${WAKES}]; uniform int uBoats; uniform vec4 uFowl[14]; uniform vec2 uFowlIs[14]; uniform int uFowls;
  const vec2 WIND = vec2(${WIND.join(', ')});
  ${SWELL}

  ${SHORES}
  const vec4 LAID1 = vec4(${[Math.cos(LAID[0][0]), Math.sin(LAID[0][0]), 1 / LAID[0][1], 1].map((v) => v.toFixed(6)).join(', ')}), LAID2 = vec4(${[Math.cos(LAID[1][0]), Math.sin(LAID[1][0]), 1 / LAID[1][1], LAID[0][1] / LAID[1][1]].map((v) => v.toFixed(6)).join(', ')});
  const vec4 MID1 = vec4(0.9689, -0.2474, 0.047619, 1.0), MID2 = vec4(0.9211, 0.3894, 0.029412, 0.6176), SHORT1 = vec4(0.9553, 0.2955, 0.188679, 1.0), SHORT2 = vec4(0.9801, -0.1987, 0.116279, 0.6163), TINY = vec4(0.8253, 0.5646, 0.625, 3.3125);
  /** One square of waves laid out turned and stretched: height, slopes east and south, mean square of the slopes. */
  vec4 laid(sampler2D q, vec2 p, vec2 px, vec2 py, vec4 l) {
    mat2 r = mat2(l.x, -l.y, l.y, l.x); vec4 w = textureGrad(q, r * pW * l.z, r * px * l.z, r * py * l.z);
    return vec4(w.x, (w.yz * r) * l.w, w.w * l.w * l.w);
  }
  float high(vec2 p, float lod) {
    mat2 a = mat2(LAID1.x, -LAID1.y, LAID1.y, LAID1.x), b = mat2(LAID2.x, -LAID2.y, LAID2.y, LAID2.x);
    return textureLod(uLong, a * pW * LAID1.z, lod).r + textureLod(uLong, b * pW * LAID2.z, lod).r;
  }
  /** Waves that have turned towards the beach and rise before they run up it: height above still water. */
  float surfAt(vec2 p, vec2 shore, float time) {
    if (shore.x > 16.0 || shore.x < -4.5) return 0.0;
    float n = textureLod(uNoise, p * 0.013, 0.0).r, m = textureLod(uNoise, p * 0.021 + time * 0.006, 0.0).r, s = max(shore.x, -1.0);
    float c = 0.5 + 0.5 * cos(6.2831853 * (time / 3.7 + 1.15 * pow(s + 1.4, 0.72) * 0.42 + 2.6 * n));
    return (0.012 + 0.078 * smoothstep(60.0, 3000.0, shore.y)) * (0.35 + 1.1 * smoothstep(0.35, 0.65, m)) * (c * c * mix(1.0, c, 0.7) - 0.18) * smoothstep(16.0, 2.5, s) * smoothstep(-4.5, -2.0, shore.x);
  }
  float surf(vec2 p, vec2 shore) { return surfAt(p, shore, uTime); }
  /** What boats leave behind them: slopes, foam, and how much smaller waves are flattened. */
  vec4 wakes(vec2 p) {
    vec4 sum = vec4(0.0);
    for (int i = 0; i < ${WAKES}; i++) {
      if (i >= uBoats) break;
      vec4 at = uBoatAt[i], is = uBoatIs[i]; vec2 d = p - at.xy; float back = -dot(d, at.zw), reach = 14.0 + is.x * 15.0;
      if (back < -is.y * 1.1 || back > reach) continue;
      vec2 side = vec2(-at.w, at.z); float past = max(back, 0.0), b = dot(d, side) - (uBoatLean[i] + is.w * past) * past, a = back + is.y, o = abs(b), arm = is.z * 0.55 + a * mix(0.33, 0.21, smoothstep(4.0, 9.0, is.x)); if (o > arm + 5.0) continue;
      float old = clamp(back / reach, 0.0, 1.0), fade = (1.0 - old) * (1.0 - old) * smoothstep(0.0, 2.0, a), strong = clamp(is.x / 7.0, 0.0, 1.3);
      // The two arms, made of short waves side by side, and the round waves that follow slow boats.
      float wide = 0.7 + a * 0.035, q = (o - arm) / wide, long_ = 0.9 + 0.35 * is.x, pack = exp(-q * q), wave = sin((o - arm * 0.75) * 6.2831853 / long_ + a * 0.25);
      vec2 out_ = side * (b < 0.0 ? -0.86 : 0.86) - at.zw * -0.5; sum.xy += out_ * pack * wave * 0.34 * strong * fade;
      float inside = smoothstep(arm, arm * 0.5, o), k = 9.81 / max(is.x * is.x, 3.0); sum.xy += at.zw * inside * cos(back * k) * 0.05 * min(1.0, strong * 1.6) * fade;
      // Churned water behind the stern, smooth afterwards; a white moustache at the bow.
      float trail = is.z * (0.75 + 0.022 * max(back, 0.0)), t = exp(-b * b / (trail * trail)) * smoothstep(-is.y * 0.95, -is.y * 0.7, -is.y * 2.0 + a), n = texture(uNoise, pW * 0.23 + 0.05 * sin(uTime * 0.5)).b * 0.5 + texture(uNoise, pW * 0.71).b * 0.3 + texture(uNoise, pW * 2.3).b * 0.2;
      float churn = t * exp(-max(back - is.y, 0.0) / (2.0 + is.x * 1.7)) * smoothstep(3.4, 5.5, is.x);
      float off = (o - arm * 0.86) / (0.20 + 0.045 * a), bow = exp(-off * off) * exp(-a / (0.8 + is.x * 0.42)) * smoothstep(1.5, 7.0, is.x) * smoothstep(0.1, 0.8, a);
      sum.z = max(sum.z, max(smoothstep(0.66 - 0.36 * churn, 0.80 - 0.22 * churn, n) * min(1.0, 0.25 + churn), bow * smoothstep(0.32, 0.62, n)));
      sum.w = max(sum.w, t * fade * 0.85);
    }
    return sum;
  }

  /** Ripples of birds on the water: a narrow fan of small waves behind those that swim, rings round those that splash. */
  vec2 paddled(vec2 p) {
    vec2 sum = vec2(0.0);
    for (int i = 0; i < 14; i++) {
      if (i >= uFowls) break;
      vec2 d = p - uFowl[i].xy, go = uFowl[i].zw; float big = uFowlIs[i].x, r = length(d), v = length(go); if (r > 4.0 * big + 1.0) continue;
      if (v > 0.05) {
        vec2 f = go / v; float a = 0.20 * big - dot(d, f), b = dot(d, vec2(-f.y, f.x)), o = abs(b), arm = 0.05 * big + a * 0.34, q = (o - arm) / (0.05 * big + 0.09 * max(a, 0.0));
        float fade = smoothstep(0.0, 0.12 * big, a) * exp(-a / (1.15 * big)) * min(1.0, v / 0.35);
        sum += (vec2(-f.y, f.x) * sign(b) * 0.86 + f * 0.5) * exp(-q * q) * sin((o - arm * 0.7) * 6.2831853 / (0.13 * sqrt(big))) * 0.30 * fade;
      }
      float rings = max(uFowlIs[i].y, 0.10); sum += d / max(r, 0.05) * sin(r * 34.0 / sqrt(big) - uTime * 7.0) * 0.26 * rings * exp(-r / ((0.35 + 0.7 * rings) * big)) * smoothstep(0.05, 0.2, r);
    }
    return sum;
  }

  /** Follow a reflected ray across the picture, at most so many metres. Returns uv and how much to trust it. */
  ${STILL}
  vec3 trace(vec3 p, vec3 d, float most) {
    float t = 0.4 + 0.02 * -p.z, last = 0.0, jit = 0.75 + 0.5 * ign(gl_FragCoord.xy);
    for (int i = 0; i < 26; i++) {
      if (t > most) break;
      vec3 q = p + d * t * jit; vec4 c = uProjection * vec4(q, 1.0); vec2 uv = c.xy / c.w * 0.5 + 0.5;
      if (c.w <= 0.0 || uv.x < 0.0 || uv.x > 1.0 || uv.y > 1.0 || uv.y < 0.0) break;
      float z = depthAt(uv), gap = -q.z - z;
      if (gap > 0.0 && gap < max(2.5, (t - last) * 2.2)) {
        float lo = last, hi = t;
        for (int k = 0; k < 5; k++) {
          float m = (lo + hi) * 0.5; q = p + d * m * jit; c = uProjection * vec4(q, 1.0); uv = c.xy / c.w * 0.5 + 0.5;
          if (-q.z > depthAt(uv)) hi = m; else lo = m;
        }
        vec2 e = smoothstep(vec2(0.0), vec2(0.22, 0.08), uv) * smoothstep(vec2(1.0), vec2(0.78, 0.92), uv); // at the sides little of the mirror image is on the picture: let it go early
        return vec3(uv, e.x * smoothstep(1.0, 0.94, uv.y));
      }
      last = t; t *= 1.32;
    }
    return vec3(0.0);
  }

  void main() {
    float raw = textureLod(uDepth, vUv, 0.0).r, z = linear(raw);
    vec3 view = viewAt(vUv, 1.0), ray = uToWorld * view; float len = length(ray); ray /= len;
    float dist = z * len;
    vec4 open = texture2D(uOpen, vUv);
    vec4 own = texture2D(uColour, vUv); vec3 c = own.rgb;
    bool sky = z > SKY;
    if (!sky) {
      // Shade the sky's part of the light by how open the place is, and the sun's part by what is close by.
      float bright = clamp(dot(c, vec3(0.3, 0.5, 0.2)) * 0.8, 0.0, 1.0), sunlit = max(1.0 - own.a, bright * 0.55), ao = open.r;
      vec3 tint = clamp(c / (max(c.r, max(c.g, c.b)) + 0.01), 0.0, 1.0);
      vec3 shade = mix(vec3(pow(ao, 1.25)), vec3(1.0), 0.20 * tint * (1.0 - ao));
      c = c * (1.0 - sunlit) * shade + c * sunlit * mix(mix(1.0, ao, 0.22), 1.0, bright * 0.5) * (1.0 - (1.0 - open.a) * (1.0 - own.a) / max(sunlit, 1e-4));
      c += texture2D(uBounce, vUv).rgb * tint * mix(0.40, 0.16, bright);
    }

    // Stone and sand stay dark where the waves have just been.
    if (!sky && dist < 400.0) {
      float wet = uEye.y + ray.y * dist;
      if (wet < 0.3) {
        vec3 at = uEye + ray * dist; c *= mix(0.72, 1.0, smoothstep(0.05, 0.17, wet + 0.05 * (texture2D(uNoise, at.xz * 0.23).b - 0.5)));
        // Where a wave has just drawn back a film of water is left, which mirrors the sky until it has sunk in.
        if (dist < 120.0 && wet > 0.0) {
          vec2 land = shoreAt(at.xz); float film = 0.0;
          for (int k = 0; k < 5; k++) { float ago = float(k) * 0.55; film = max(film, smoothstep(-0.004, 0.012, 0.022 + surfAt(at.xz, land, uTime - ago) - wet) * (1.0 - ago / 2.9)); }
          film *= smoothstep(120.0, 70.0, dist); float f = 0.02 + 0.98 * pow(1.0 - max(-ray.y, 0.0), 5.0);
          c = mix(c * (1.0 - 0.22 * film), skyAt(normalize(vec3(ray.x, abs(ray.y) + 0.02, ray.z)), 2.5), film * f * 0.85);
        }
      }
    }
    float hit = ray.y < -0.0002 ? (0.02 - uEye.y) / ray.y : 1e9;
    // How fast the place looked at changes from pixel to pixel; taken on the flat sea, where it is smooth.
    vec2 flat_ = uEye.xz + ray.xz * min(hit, 60000.0), px = dFdx(flat_), py = dFdy(flat_);
    vec2 shore = hit < 1e8 ? shoreAt(flat_) : vec2(400.0, 7000.0); float tall = swell(shore.x, shore.y), rise = 0.32 * tall + 0.10 * smoothstep(16.0, 6.0, shore.x) * smoothstep(-9.0, -5.0, shore.x);
    float first = ray.y < -0.0002 ? max((0.02 + rise - uEye.y) / ray.y, 0.0) : 1e9, level = 0.02;
    if (uSeaFine > 0.0 && first < min(dist, 260.0) && rise > 0.01) {
      // Near the viewer crests stand up and hide what is behind them: walk along the ray until it is below the water.
      float end = min((0.02 - rise - uEye.y) / ray.y, first + 70.0), t = first, was = first, gap0 = 1.0, lod = log2(max(length(px) * 3.1, 1.0)), stand = smoothstep(260.0, 110.0, first); bool under = false;
      for (int i = 0; i <= 12; i++) {
        float u = (float(i) + 0.0) / 12.0; t = mix(first, end, u); vec2 p = uEye.xz + ray.xz * t; vec2 s = shore.x < 24.0 ? shoreAt(p) : shore; float y = 0.02 + (high(p, lod) * swell(s.x, s.y) + surf(p, s)) * stand, gap = uEye.y + ray.y * t - y;
        if (gap < 0.0) { t = mix(was, t, gap0 / (gap0 - gap)); under = true; break; }
        was = t; gap0 = gap;
      }
      if (under) { hit = t; level = uEye.y + ray.y * t; shore = shoreAt(uEye.xz + ray.xz * hit); }
    }
    if (hit < (sky ? 90000.0 : dist)) {
      vec3 w = uEye + ray * hit, v = -ray; vec2 p = w.xz;
      // Gusts roughen the water in patches that travel with the wind; between them lie smoother streaks.
      float gust = smoothstep(0.34, 0.66, 0.65 * texture(uNoise, (pW - WIND * uTime * 4.0) * 0.00147).r + 0.35 * texture(uNoise, (pW.yx - WIND.yx * uTime * 3.0) * 0.0051).r);
      float streak = smoothstep(0.30, 0.52, textureLod(uNoise, vec2(dot(pW, WIND) * 0.0009, dot(pW, vec2(-WIND.y, WIND.x)) * 0.0063) + 0.3 * textureLod(uNoise, pW * 0.0011, 2.0).rg, 1.0).r);
      float open = smoothstep(20.0, 1500.0, shore.y), wind = mix(0.6, 1.0, open) * (0.50 + 0.70 * gust) * mix(mix(0.45, 0.8, open), 1.0, streak);
      wind *= 1.0 - 0.80 * uCalm * (1.0 - smoothstep(250.0, 2200.0, shore.y)); // towards evening and until the morning the wind dies down where land is near
      tall = swell(shore.x, shore.y); vec4 wake = uBoats > 0 ? wakes(p) : vec4(0.0);
      float mid = (0.16 + 0.84 * smoothstep(60.0, 1300.0, shore.y)) * smoothstep(-1.0, 9.0, shore.x) * mix(1.0, wind, 0.6) * (1.0 - 0.6 * wake.w), small = (0.30 + 0.70 * smoothstep(0.0, 400.0, shore.y)) * smoothstep(-2.0, 3.0, shore.x) * wind * (1.0 - wake.w);
      vec4 a = laid(uLong, p, px, py, LAID1), a2 = laid(uLong, p, px, py, LAID2), b = laid(uMiddle, p, px, py, MID1), c1 = laid(uShort, p, px, py, SHORT1);
      vec2 s = (a.yz + a2.yz) * tall + b.yz * mid + c1.yz * small;
      // Waves too small to be seen one by one still scatter light: this is the mean square of their slopes.
      float blur = (max(a.w - dot(a.yz, a.yz), 0.0) + max(a2.w - dot(a2.yz, a2.yz), 0.0)) * tall * tall + max(b.w - dot(b.yz, b.yz), 0.0) * mid * mid + max(c1.w - dot(c1.yz, c1.yz), 0.0) * small * small + 0.0005 + 0.0045 * wind * wind * (1.0 - wake.w);
      if (uSeaFine > 0.0) { vec4 b2 = laid(uMiddle, p, px, py, MID2), c2 = laid(uShort, p, px, py, SHORT2); s = (a.yz + a2.yz) * tall + (b.yz + b2.yz) * mid * 0.8 + (c1.yz + c2.yz) * small * 0.8; blur += max(b2.w - dot(b2.yz, b2.yz), 0.0) * mid * mid * 0.6 + max(c2.w - dot(c2.yz, c2.yz), 0.0) * small * small * 0.6;
        if (hit < 60.0) { vec4 e = laid(uShort, p, px, py, TINY); float k = 0.30 * small * smoothstep(60.0, 25.0, hit); s += e.yz * k; blur += max(e.w - dot(e.yz, e.yz), 0.0) * k * k * 0.7; } }
      if (uFowls > 0 && hit < 70.0) s += paddled(p) * smoothstep(70.0, 40.0, hit) * smoothstep(0.10, 0.03, max(length(px), length(py)));
      float run = 0.0;
      if (shore.x < 16.0 && hit < 400.0) {
        const float E = 0.35; run = surf(p, shore); vec2 sx = shoreAt(p + vec2(2.0, 0.0)), sz = shoreAt(p + vec2(0.0, 2.0)), to = (vec2(sx.x, sz.x) - shore.x) / 2.0;
        s += to * (surf(p, shore + vec2(E, 0.0)) - surf(p, shore - vec2(E, 0.0))) / (2.0 * E) * smoothstep(400.0, 100.0, hit);
      }
      s += wake.xy;
      float sigma = sqrt(blur);
      vec3 n = normalize(vec3(-s.x, 1.0, -s.y));
      // At grazing angles only the wave faces turned towards us are seen, so far water mirrors the sky well above the horizon.
      float low = max(dot(n, v), 0.0); vec2 us = normalize(v.xz + 1e-5); n = normalize(n + vec3(us.x, 0.0, us.y) * sigma * 0.95 * exp(-low * low / (blur * 3.0 + 1e-4)) + v * max(0.0, 0.015 - dot(n, v)));
      float facing = max(dot(n, v), 0.0), f = 0.02 + 0.98 * pow(1.0 - facing, 5.0 * exp(-2.69 * sigma)) / (1.0 + 22.7 * pow(sigma, 1.5));
      vec3 r = reflect(-v, n); r.y = abs(r.y) + 0.004; r = normalize(r);
      vec3 mirror = skyAt(r, clamp(1.2 + sigma * 22.0, 1.2, 4.5)); float hidden = 0.0;
      if (uReflect > 0.0) {
        vec3 at = viewAt(vUv, hit / len), flatN = normalize(vec3(-s.x * 0.55, 1.0, -s.y * 0.55) + vec3(us.x, 0.0, us.y) * sigma * 0.30);
        vec3 q = reflect(-v, flatN); q.y = abs(q.y);
        // Whatever stands or moves there from the view drawn below the surface. Without that view, from the picture itself, which lacks what the thing in front hides: people came in pieces, a swan's bill as a long bar.
        bool still = uStillAt.w > 0.0 && abs(uStillAt.x - 0.02) < 0.05;
        if (still) { vec4 m = stillAt(w, hit, r, sigma); mirror = mirror * (1.0 - m.a) + m.rgb; hidden = m.a; }
        float lacks = still ? 1.0 - uStillAt.w : 1.0; vec3 found = lacks > 0.0 ? trace(at, normalize(q * uToWorld), min(160.0 / max(q.y, 0.001), 1e9)) : vec3(0.0); // nothing stands higher
        if (found.z > 0.0) {
          // Smeared upright by the waves too small to see.
          float o = min(sigma * 0.10, 0.018); vec3 m = vec3(0.0); for (int i = 0; i < 4; i++) m += min(textureLod(uColour, found.xy + vec2(0.0, (float(i) - 1.5) * o), 0.0).rgb, vec3(4.0));
          float much = lacks * found.z * (1.0 - 0.35 * smoothstep(0.05, 0.16, sigma)); mirror = mix(mirror, m * 0.25, much); hidden = max(hidden, much);
        }
      }
      // Baltic water: greenish brown, clear for a metre or two; the bed is out of sight long before it ends.
      float deep = sky ? 60.0 : max(0.0, dist - hit);
      vec2 bend = vUv + s * 0.05 * min(1.0, deep) / (1.0 + hit * 0.1);
      if (depthAt(bend) * len < hit) bend = vUv;
      vec3 clear = exp(-deep * vec3(1.20, 1.02, 1.45)), up = skyAt(vec3(0.0, 1.0, 0.0), 6.0), light = up * 0.9 + uSunColour * max(uSun.y, 0.0) * 0.30;
      vec3 body = mix(vec3(0.050, 0.055, 0.026), vec3(0.022, 0.031, 0.025), smoothstep(2.0, 45.0, shore.x)) * light;
      // The sun shines through the backs of crests.
      body += vec3(0.016, 0.028, 0.012) * uSunColour * clamp((level - 0.02) * 5.0 + dot(s, uSun.xz) * 0.5, 0.0, 1.0) * 0.35 * smoothstep(0.0, 0.2, uSun.y);
      // Wet stones are dark, a brown film grows on them, and a little of the murk lies in front of even the nearest.
      vec3 below = texture2D(uColour, bend).rgb; below = mix(vec3(dot(below, vec3(0.3, 0.5, 0.2))), below, 0.8) * mix(vec3(0.62, 0.56, 0.46), vec3(0.40, 0.355, 0.255), smoothstep(0.02, 0.35, deep));
      vec3 water = mix(body, below, clear * mix(1.0, 0.86, smoothstep(0.0, 0.25, deep)));
      // The sun on all those slopes: each point shows the share of its small waves that are tilted just so.
      vec3 h = normalize(uSun + v); vec2 tilt = -h.xz / max(h.y, 0.02) - s; float var = blur + 0.0012, spread = exp(-dot(tilt, tilt) / var) / (3.14159 * var);
      float glint = min(spread * (0.02 + 0.98 * pow(1.0 - max(dot(h, v), 0.0), 5.0)) / (4.0 * max(v.y, 0.35 * sigma + 0.02) * pow(max(h.y, 0.1), 4.0)), mix(2.5, 9.0, smoothstep(0.3, 4.0, uSunColour.g))) * (1.0 - hidden);
      // Small faces flash one by one: a sheet of sun breaks up into sparkles a few pixels wide, that come and go as the water moves.
      { float foot = max(length(px), length(py)) * 5.0, o = log2(max(foot, 0.02)), k = floor(o), f1 = exp2(-k) * 0.045, f2 = f1 * 0.5; vec2 go = vec2(uTime * 0.11, -uTime * 0.07);
        float g1 = textureLod(uNoise, pW * f1 + go, 0.0).b * 0.6 + textureLod(uNoise, pW.yx * f1 * 1.7 - go, 0.0).g * 0.4, g2 = textureLod(uNoise, pW * f2 + go * 0.5, 0.0).b * 0.6 + textureLod(uNoise, pW.yx * f2 * 1.7 - go * 0.5, 0.0).g * 0.4;
        glint *= mix(1.0, 0.015 + 2.2 * smoothstep(0.56, 0.74, mix(g1, g2, o - k)), 0.97); }
      water = mix(water, mirror, clamp(f, 0.0, 1.0)) + uSunColour * glint * smoothstep(0.0, 0.05, uSun.y);
      // Lamps of boats draw long streaks on the water.
      for (int i = 0; i < ${WAKES}; i++) {
        if (i >= uBoats) break; vec4 l = uBoatLamp[i]; if (dot(l.rgb, vec3(1.0)) < 0.02) continue;
        vec3 to = vec3(uBoatAt[i].x, l.a, uBoatAt[i].y) - w; float d2 = dot(to, to); vec3 g = normalize(to / sqrt(d2) + v); vec2 q = -g.xz / max(g.y, 0.02) - s;
        water += l.rgb * min(4.0 / d2 * exp(-dot(q, q) / var) / (3.14159 * var) * (0.02 + 0.98 * pow(1.0 - max(dot(g, v), 0.0), 5.0)) / (4.0 * max(v.y, 0.35 * sigma + 0.02) * pow(max(g.y, 0.1), 4.0)), 1.5);
      }
      // Foam: wakes, a thin broken edge where water meets land, the fronts of waves running up, and here and there a crest that breaks where it is open and gusty.
      float upright = deep * -ray.y, lace = texture(uNoise, pW * 0.33 + s * 0.3).b * 0.55 + texture(uNoise, pW * 1.13 - uTime * 0.012).b * 0.45, foam = wake.z;
      if (!sky && shore.x < 6.0 && hit < 500.0) {
        float bold = 0.35 + 0.65 * smoothstep(80.0, 2000.0, shore.y);
        // Only where waves arrive, and only for as long as each lasts: a calm shore has none.
        float fine_ = texture(uNoise, pW * 2.7 + uTime * 0.02).g, web = lace * 0.7 + fine_ * 0.3, some = smoothstep(0.44, 0.62, texture(uNoise, pW * 0.047 + uTime * 0.004).r) * smoothstep(0.012, 0.05, run + 0.012);
        foam = max(foam, smoothstep(0.035, 0.004, upright) * smoothstep(0.50, 0.66, web + 0.08 * bold) * bold * some * 0.6);
        // The front of what runs up is a narrow line of bubbles; behind it the foam is torn into a net that thins out.
        vec2 w = p + 0.35 * (texture(uNoise, pW * 0.21 + uTime * 0.006).rg - 0.5); float n1 = abs(texture(uNoise, w * 0.61).r - 0.5), n2 = abs(texture(uNoise, w * 1.47 + 0.4).g - 0.5), px = clamp(hit * 0.012, 0.0, 1.0);
        float net = max(smoothstep(0.050 + 0.05 * px, 0.006, n1), 0.75 * smoothstep(0.045 + 0.05 * px, 0.004, n2)) * mix(1.0, 0.6, px), piece = smoothstep(0.40, 0.58, texture(uNoise, pW * 0.085 - uTime * 0.005).b);
        foam = max(foam, smoothstep(0.019, 0.005, upright + 0.010 * (fine_ - 0.5)) * smoothstep(0.0, 0.003, upright) * (0.35 + 0.65 * piece) * smoothstep(0.004, 0.030, run + 0.014) * 0.8 * bold);
        foam = max(foam, smoothstep(0.018, 0.070, run) * smoothstep(4.5, 0.8, shore.x) * net * (0.25 + 0.75 * piece) * 0.55 * bold);
      }
      if (uSeaFine > 0.0 && tall > 0.35 && hit < 900.0) {
        float crest = (a.x + a2.x) * tall + b.x * mid; vec2 q = vec2(dot(p, WIND) - uTime * 0.5, dot(p, vec2(-WIND.y, WIND.x)));
        foam = max(foam, smoothstep(0.17, 0.27, crest + 0.10 * (gust - 0.6)) * smoothstep(0.55, 0.72, texture(uNoise, q * vec2(0.031, 0.017)).g) * smoothstep(0.40, 0.62, lace) * smoothstep(0.35, 0.8, tall) * gust);
        // Old foam gathers in lines along the wind.
        foam = max(foam, 0.16 * smoothstep(0.62, 0.74, texture(uNoise, q * vec2(0.0045, 0.075)).g) * smoothstep(0.50, 0.70, lace) * smoothstep(0.5, 1.0, tall) * smoothstep(300.0, 80.0, hit));
      }
      water = mix(water, light * 0.62, clamp(foam, 0.0, 1.0) * 0.85);
      c = mix(c, water, smoothstep(0.0, 0.010, max(upright, deep * 0.12)));
      dist = hit; sky = false;
    }

    // Haze thins out with height and takes its colour from the sky behind it.
    if (!sky) {
      float top = uEye.y + ray.y * dist, k = abs(top - uEye.y) < 0.5 ? exp(-uEye.y / 160.0) : (exp(-uEye.y / 160.0) - exp(-top / 160.0)) * 160.0 / (top - uEye.y);
      float haze = 1.0 - exp(-pow(uHaze * dist * k, 1.15));
      vec3 far = notGreen(skyAt(normalize(vec3(ray.x, max(ray.y, 0.0) + 0.045, ray.z)), 6.0));
      // Towards a low sun the haze is lit from behind.
      float to = max(dot(ray, uSun), 0.0); far += uSunColour * (0.030 * pow(to, 10.0) + 0.045 * pow(to, 60.0)) * smoothstep(0.0, 0.08, uSun.y) * smoothstep(0.75, 0.30, uSun.y); far = notGreen(far);
      // Far off no colour is strong: light from all round mixes with it on its way. The stronger it is, the more it loses.
      float most = max(c.r, max(c.g, c.b)), strong = (most - min(c.r, min(c.g, c.b))) / max(most, 1e-4);
      c = mix(c, vec3(dot(c, vec3(0.2126, 0.7152, 0.0722))), (1.0 - exp(-dist * k / 1300.0)) * mix(0.18, 0.88, smoothstep(0.25, 0.70, strong)));
      c = mix(c, far, haze);
      // Mist beyond the reach of the block of air (air.ts), or all of it where there is none: it lies low, in patches that drift.
      float from = uAirOn > 0.0 ? min(REACH * len, dist) : 0.0;
      if (uMist > 0.0 && dist > from) {
        const float LOW = 4.5; float a = max(uEye.y + ray.y * from, 0.0), b = max(top, 0.0), between = abs(b - a) < 0.05 ? exp(-a / LOW) : (exp(-a / LOW) - exp(-b / LOW)) * LOW / (b - a);
        vec3 end = uEye + ray * mix(from, dist, 0.75); float patches = 0.35 + 1.3 * smoothstep(0.30, 0.70, texture2D(uNoise, (end.xz + uPlaceAt) * 0.0021 + uTime * 0.0006).r);
        c = mix(c, far * 0.92, 0.86 * (1.0 - exp(-uMist * patches * 0.0075 * between * (dist - from))));
      }
    }
    if (uAirOn > 0.0) { vec4 air = airTo(vUv, sky ? REACH : dist / len); c = c * air.a + air.rgb; }
    // A bank of fog all round (fogBank.ts). Light from the whole sky is mixed in it until it is nearly grey, so its colour does not depend on what lies behind.
    if (uBank > 0.0) {
      vec3 all = (skyAt(vec3(0.64, 0.42, 0.64), 7.0) + skyAt(vec3(-0.64, 0.42, 0.64), 7.0) + skyAt(vec3(0.64, 0.42, -0.64), 7.0) + skyAt(vec3(-0.64, 0.42, -0.64), 7.0)) * 0.25 + uSunColour * 0.035 * smoothstep(0.0, 0.3, uSun.y);
      vec3 fog = mix(vec3(dot(all, vec3(0.2126, 0.7152, 0.0722))) * vec3(0.99, 1.0, 1.02), all, 0.18) * 1.15 * mix(0.88, 1.08, smoothstep(-0.4, 0.6, ray.y));
      float deep_ = uBank * (sky ? 1e4 : dist); c = mix(fog, c, exp(-min(deep_ * deep_, 60.0)));
    }
    gl_FragColor = vec4(min(c, vec3(80.0)), sky ? 30000.0 : min(dist, 30000.0));
  }`;

const COPY = `varying vec2 vUv; uniform sampler2D uImage; void main() { gl_FragColor = texture2D(uImage, vUv); }`;

const DOWN = `varying vec2 vUv; uniform sampler2D uImage; uniform vec2 uTexel; uniform float uFirst;
  vec3 s(float x, float y) { vec3 c = texture2D(uImage, vUv + vec2(x, y) * uTexel).rgb; return uFirst > 0.5 ? c / (1.0 + max(c.r, max(c.g, c.b)) * 0.12) : c; }
  void main() {
    vec3 c = s(0., 0.) * 0.125 + (s(-1., -1.) + s(1., -1.) + s(-1., 1.) + s(1., 1.)) * 0.125
      + (s(-2., 0.) + s(2., 0.) + s(0., -2.) + s(0., 2.)) * 0.0625 + (s(-2., -2.) + s(2., -2.) + s(-2., 2.) + s(2., 2.)) * 0.03125;
    gl_FragColor = vec4(c, 1.0);
  }`;
const UP = `varying vec2 vUv; uniform sampler2D uImage; uniform vec2 uTexel;
  void main() {
    vec3 c = vec3(0.0);
    for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) c += texture2D(uImage, vUv + vec2(x, y) * uTexel).rgb * float((2 - abs(x)) * (2 - abs(y)));
    gl_FragColor = vec4(c / 16.0, 1.0);
  }`;

/** One pixel: how much brighter or darker than the hour's own exposure this view should be, following slowly as eyes do. */
const METER = `varying vec2 vUv; uniform sampler2D uImage, uBefore; uniform float uExposure, uShare;
  void main() {
    float sum = 0.0, all = 0.0;
    for (int y = 0; y < 10; y++) for (int x = 0; x < 14; x++) {
      // The middle and the ground count most; the sky alone should not darken everything.
      vec2 uv = (vec2(x, y) + 0.5) / vec2(14.0, 10.0), q = uv - vec2(0.5, 0.42); float w = exp(-dot(q, q) * 5.0) * (uv.y > 0.62 ? 0.45 : 1.0);
      sum += w * log2(clamp(dot(texture2D(uImage, uv).rgb, vec3(0.2126, 0.7152, 0.0722)) * uExposure, 0.004, 3.0)); all += w;
    }
    // After dark it stays dark: eyes open up only so far.
    float want = clamp(-0.62 * (sum / all + 1.75), -0.35, mix(1.6, 0.80, smoothstep(1.2, 1.5, uExposure)));
    gl_FragColor = vec4(mix(texture2D(uBefore, vec2(0.5)).r, want, uShare), 0.0, 0.0, 1.0);
  }`;

/** A long lens for film shots: what lies nearer or further than the sharp distance melts into discs. */
const LENS = `${DEPTH} uniform sampler2D uImage; uniform vec2 uTexel; uniform float uFocus, uBlur, uAspect;
  float disc(float z) { return clamp(uBlur * 0.011 * abs(1.0 - uFocus / z), 0.0, 0.011); }
  void main() {
    vec3 sum = texture2D(uImage, vUv).rgb; float z = depthAt(vUv);
    // The soft rim of something sharp belongs to it, not to what is behind.
    for (int i = 0; i < 8; i++) { vec2 o = vec2(cos(float(i) * 0.7854), sin(float(i) * 0.7854)) * 1.5 * uTexel; float d = depthAt(vUv + o); if (d < z && disc(d) < 0.0012) z = d; }
    float mine = disc(z), all = 1.0, turn = ign(gl_FragCoord.xy) * 6.2832;
    for (int i = 1; i <= 44; i++) {
      float r = 0.011 * sqrt(float(i) / 44.0), a = float(i) * 2.39996 + turn; vec2 uv = vUv + vec2(cos(a) / uAspect, sin(a)) * r;
      // Nothing behind may spill over something sharp in front.
      float d = depthAt(uv), size = disc(d); if (d > z) size = min(size, mine * 2.0);
      float w = smoothstep(r - 0.0012, r + 0.0012, size); vec3 c = texture2D(uImage, uv).rgb; sum += mix(sum / all, c, w); all += 1.0;
    }
    gl_FragColor = vec4(sum / all, 1.0);
  }`;

const FINISH = `varying vec2 vUv; uniform sampler2D uImage, uBloom, uWide, uMeter; uniform vec2 uTexel; uniform float uTime, uExposure, uDark;
  /** A film-like curve with a toe, a straight middle and a shoulder (Uchimura, Gran Turismo). */
  vec3 curve(vec3 x) {
    const float P = 1.0, a = 1.04, m = 0.19, l = 0.40, c = 1.24;
    const float l0 = (P - m) * l / a, S0 = m + l0, S1 = m + a * l0, CP = -a * P / (P - S1);
    vec3 w0 = 1.0 - smoothstep(0.0, m, x), w2 = step(S0, x), w1 = 1.0 - w0 - w2;
    return m * pow(x / m, vec3(c)) * w0 + (m + a * (x - m)) * w1 + (P - (P - S1) * exp(CP * (x - S0))) * w2;
  }
  vec3 film(vec3 c) {
    vec3 t = curve(c);
    // Very bright colours turn paler on film, but keep a little of their hue.
    t = mix(t, c / max(max(c.r, max(c.g, c.b)), 1e-5) * max(t.r, max(t.g, t.b)), 0.18);
    // At night eyes see less colour.
    float l = dot(t, vec3(0.2126, 0.7152, 0.0722)); t = max(mix(vec3(l), t, mix(1.0, 0.84, smoothstep(2.2, 3.0, uExposure))), 0.0);
    vec3 g = pow(t, vec3(0.4545));
    // Cool shadows, warm highlights.
    return g * mix(vec3(0.976, 0.982, 1.046), vec3(1.022, 1.0, 0.970), smoothstep(0.12, 0.72, dot(g, vec3(0.333))));
  }
  void main() {
    vec3 c = texture2D(uImage, vUv).rgb;
    // Sharpen, but never past the neighbours' own range.
    vec3 a = texture2D(uImage, vUv + vec2(uTexel.x, 0.0)).rgb, b = texture2D(uImage, vUv - vec2(uTexel.x, 0.0)).rgb, d = texture2D(uImage, vUv + vec2(0.0, uTexel.y)).rgb, e = texture2D(uImage, vUv - vec2(0.0, uTexel.y)).rgb;
    c = clamp(c + (c * 4.0 - a - b - d - e) * 0.30, min(c, min(min(a, b), min(d, e))), max(c, max(max(a, b), max(d, e))));
    // Glow in the lens: the blurred copies are added up, six of them.
    c = mix(c, texture2D(uBloom, vUv).rgb / 6.0, 0.055);
    float light = uExposure * exp2(texture2D(uMeter, vec2(0.5)).r) * 0.74;
    // Lift dark parts of the view and hold back bright ones, as eyes do when they move from one to the other.
    float around = dot(texture2D(uWide, vUv).rgb, vec3(0.2126, 0.7152, 0.0722)) * 0.25 * light;
    light *= clamp(pow(0.20 / max(around, 1e-4), 0.22), 0.72, mix(1.45, 1.15, smoothstep(2.2, 3.0, uExposure)));
    vec2 q = vUv - 0.5; light *= 1.0 - dot(q, q) * 0.34;
    c = film(c * light);
    float n = fract(sin(dot(gl_FragCoord.xy + fract(uTime) * 61.0, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
    gl_FragColor = vec4((c + n * 0.009) * (1.0 - uDark), 1.0);
  }`;

type Uniforms = Record<string, THREE.IUniform>;
const pass = (fragmentShader: string, uniforms: Uniforms) => {
  const m = new THREE.ShaderMaterial({ vertexShader: VERTEX, fragmentShader, uniforms, depthTest: false, depthWrite: false, toneMapped: false });
  return { quad: new FullScreenQuad(m), u: uniforms, m };
};
const target = (options: THREE.RenderTargetOptions = {}) => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false, ...options });

/** A boat's wake: place and direction; speed in m/s, half its length and half its width, where the path behind it lies (metres to the right: lean × distance + bend × distance²), and the colour and height of the lamp seen from here. */
export interface Wake { x: number; z: number; dx: number; dz: number; speed: number; long: number; wide: number; bend: number; lean: number; light: [number, number, number]; high: number }
export interface PostQuality { samples: number; occlusion: boolean; reflections: boolean; bounce: boolean; steady: boolean; /** water shows a view of its own of what stands round it */ mirror: boolean }

/** Something large that moves in one piece: its middle, the height it stands at, where it looks, and half its length and width. */
export interface Roller { x: number; y: number; z: number; heading: number; half: readonly [number, number]; tall: number }

export class Post {
  private scene = target({ depthBuffer: true, samples: 4 });
  private open = [target({ type: THREE.HalfFloatType }), target({ type: THREE.HalfFloatType })];
  private bounced = [target(), target()]; readonly air: Air;
  /** Street lamps from above, and how brightly they burn; set by the game. */
  lamps: { map: THREE.Texture | null; power: number } = { map: null, power: 0 };
  private lit = target();
  /** The one of the frame before, for how far away things were then. */
  private litWas = target();
  private past = [target(), target()];
  private bloom = Array.from({ length: 6 }, () => target());
  private black = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
  private white = new THREE.DataTexture(new Uint8Array([255, 0, 0, 255]), 1, 1);
  private lens = { uFrame: { value: 0 }, uDepth: { value: null as THREE.Texture | null }, uClip: { value: new THREE.Vector3() }, uTan: { value: new THREE.Vector2() } };
  private occlusion = pass(OCCLUSION, { ...this.lens, uTexel: { value: new THREE.Vector2() }, uDirect: { value: 1 }, uSunView: { value: new THREE.Vector3() }, uLens: { value: new THREE.Matrix4() } });
  private bounce = pass(BOUNCE, { ...this.lens, uTexel: { value: new THREE.Vector2() }, uColour: { value: null } });
  private spread = pass(SPREAD, { uImage: { value: null }, uStep: { value: new THREE.Vector2() } });
  private steady = pass(STEADY, { uOut: { value: new THREE.Vector2() }, uJitter: { value: new THREE.Vector2() }, uExposure: { value: 1 }, uNow: { value: null }, uBefore: { value: null }, uPast: { value: null }, uTexel: { value: new THREE.Vector2() }, uTan: this.lens.uTan, uToWorld: { value: new THREE.Matrix3() }, uEye: { value: new THREE.Vector3() }, uWas: { value: new THREE.Matrix4() }, uWasInBike: { value: new THREE.Matrix4() }, uEyeWas: { value: new THREE.Vector3() }, uInBike: { value: new THREE.Matrix4() }, uBikeStep: { value: new THREE.Matrix4() }, uKeep: { value: 0 }, uBusy: { value: 1 }, uRollers: { value: 0 }, uRollAt: { value: Array.from({ length: ROLLERS }, () => new THREE.Vector4()) }, uRollBox: { value: Array.from({ length: ROLLERS }, () => new THREE.Vector4()) }, uRollWas: { value: Array.from({ length: ROLLERS }, () => new THREE.Vector4()) }, uRollUp: { value: new Array<number>(ROLLERS).fill(0) } });
  private bikeWas = new THREE.Matrix4();
  private eyeWas = new THREE.Vector3();
  private fresh = true;
  private blur = pass(BLUR, { uImage: { value: null }, uStep: { value: new THREE.Vector2() } });
  private compose;
  private down = pass(DOWN, { uImage: { value: null }, uTexel: { value: new THREE.Vector2() }, uFirst: { value: 0 } });
  private up = pass(UP, { uImage: { value: null }, uTexel: { value: new THREE.Vector2() } });
  private finish = pass(FINISH, { uImage: { value: null }, uBloom: { value: null }, uTexel: { value: new THREE.Vector2() }, uWide: { value: null }, uMeter: { value: null }, uTime: { value: 0 }, uExposure: { value: 1 }, uDark: { value: 0 } });
  private glass = pass(LENS, { ...this.lens, uImage: { value: null }, uTexel: { value: new THREE.Vector2() }, uFocus: { value: 5 }, uBlur: { value: 0 }, uAspect: { value: 1 } }); private soft = target();
  /** Film shots only: metres to what is sharp, and how strongly the rest blurs. */
  focus = { at: 5, blur: 0 };
  /** Boats under way near the viewer, nearest first; set by the game. */
  wakes: Wake[] = [];
  /** How dense the bank of fog round the viewer is, per metre; 0 for none. */
  bank = 0;
  /** Birds on the water: place, velocity, size, how much they splash. At most 14. */
  paddlers: readonly (readonly number[])[] = [];
  /** What drives about: with it the blending of frames can follow cars and trams. Set by the game. */
  rollers: readonly Roller[] = [];
  /** Draws what the water mirrors, and tells the height of the water in view, if there is any; set by the game. */
  water: { mirror: WaterMirror; level: () => number | null } | null = null;
  /** 0 shows the picture, 1 is black. */
  dark = 0;
  private meter = pass(METER, { uImage: { value: null }, uBefore: { value: null }, uExposure: { value: 1 }, uShare: { value: 1 } });
  private metered = [target(), target()]; private clock = 0;
  /** What shiny materials need to find their mirror image in the frame before; set by the game. */
  mirror: { uLast: THREE.IUniform; uLastView: THREE.IUniform; uLastEye: THREE.IUniform; uLastOn: THREE.IUniform } | null = null;
  private quality: PostQuality = { samples: 4, occlusion: true, reflections: true, bounce: true, steady: true, mirror: true };
  private size = new THREE.Vector2(); private out = new THREE.Vector2();

  constructor(private renderer: THREE.WebGLRenderer, private sky: Sky, noise: THREE.Texture, private waves: Waves) {
    this.white.needsUpdate = this.black.needsUpdate = true;
    this.up.m.blending = THREE.CustomBlending;
    this.up.m.blendSrc = THREE.OneFactor; this.up.m.blendDst = THREE.OneFactor;
    this.compose = pass(COMPOSE, {
      ...this.lens, ...inMirror, ...placeAt, ...sky.aurora.uniforms, uSky: { value: sky.panorama.texture }, uColour: { value: null }, uOpen: { value: null }, uBounce: { value: null }, uAir: { value: null }, uAirOn: { value: 0 }, uNoise: { value: noise }, uShore: { value: null as THREE.Texture | null }, uShoreA: { value: null as THREE.Texture | null }, uShoreB: { value: null as THREE.Texture | null }, uBeside: { value: Array.from({ length: BESIDE }, () => new THREE.Vector4()) }, uLong: { value: waves.squares[0].texture }, uMiddle: { value: waves.squares[1].texture }, uShort: { value: waves.squares[2].texture }, uSeaFine: { value: 1 },
      uFowls: { value: 0 }, uFowl: { value: Array.from({ length: 14 }, () => new THREE.Vector4()) }, uFowlIs: { value: Array.from({ length: 14 }, () => new THREE.Vector2()) },
      uBoats: { value: 0 }, uBoatAt: { value: Array.from({ length: WAKES }, () => new THREE.Vector4()) }, uBoatIs: { value: Array.from({ length: WAKES }, () => new THREE.Vector4()) }, uBoatLamp: { value: Array.from({ length: WAKES }, () => new THREE.Vector4()) }, uBoatLean: { value: new Array<number>(WAKES).fill(0) }, uHalf: { value: 1 },
      uProjection: { value: new THREE.Matrix4() }, uToWorld: { value: new THREE.Matrix3() }, uEye: { value: new THREE.Vector3() },
      uSun: { value: sky.dir }, uSunColour: { value: new THREE.Color() }, uTime: { value: 0 }, uHaze: { value: 0 }, uCalm: { value: 0 }, uMist: { value: 0 }, uBank: { value: 0 }, uReflect: { value: 1 }, uTexel: { value: new THREE.Vector2() },
    });
    this.air = new Air(sky, noise);
    this.attachDepth();
  }

  /** Go by another area: half the width of its map, where its origin lies in the world, and what belongs to it. `by` is what to add to a place in the old area's metres, if a ride goes on. */
  enter(half: number, at: readonly [number, number], mirror: NonNullable<Post['mirror']>, lamps: THREE.Texture, water: NonNullable<Post['water']>['level'], by?: readonly [number, number]) {
    const old = this.mirror;
    this.compose.u.uHalf.value = half; this.compose.u.uShore.value = this.waves.map; placeAt.uPlaceAt.value.set(...at); this.lamps.map = lamps; this.mirror = mirror; if (this.water) this.water.level = water;
    if (!by) return;
    // The frame before was seen from the same place, by other numbers.
    const d = new THREE.Vector3(by[0], 0, by[1]), back = new THREE.Matrix4().makeTranslation(-d.x, 0, -d.z), to = new THREE.Matrix4().makeTranslation(d.x, 0, d.z);
    if (old) { mirror.uLastView.value.copy(old.uLastView.value).multiply(back); mirror.uLastEye.value.copy(old.uLastEye.value).add(d); }
    this.eyeWas.add(d); this.bikeWas.premultiply(to); this.steady.u.uWas.value.multiply(back); this.rolled = this.rolled.map((r) => ({ ...r, x: r.x + d.x, z: r.z + d.z })); this.air.shift(d); (this.sky.sun.shadow as RingShadow).shift(d);
  }

  private attachDepth() {
    // Floats that run from 1 near to 0 far keep millimetres apart at any distance; signs and windows lie that close to their walls.
    this.scene.depthTexture = new THREE.DepthTexture(4, 4, THREE.FloatType);
    this.lens.uDepth.value = this.scene.depthTexture;
  }

  setQuality(q: PostQuality) {
    if (q.samples !== this.quality.samples) {
      this.scene.dispose();
      this.scene = target({ depthBuffer: true, samples: q.samples });
      this.attachDepth();
      this.scene.setSize(Math.max(4, this.size.x), Math.max(4, this.size.y));
    }
    if (JSON.stringify(q) !== JSON.stringify(this.quality)) this.fresh = true;
    this.quality = q;
  }

  /** In real pixels: what is drawn each frame, and the picture built from it. */
  setSize(w: number, h: number, outW = w, outH = h) {
    if (!this.quality.steady) { outW = w; outH = h; }
    if (this.out.x !== outW || this.out.y !== outH) {
      this.out.set(outW, outH); this.carry(outW, outH);
      this.bloom.forEach((t, i) => t.setSize(Math.max(2, outW >> (i + 1)), Math.max(2, outH >> (i + 1))));
    }
    if (this.size.x === w && this.size.y === h) return;
    this.size.set(w, h);
    this.scene.setSize(w, h); this.lit.setSize(w, h); this.litWas.setSize(w, h);
    const hw = Math.ceil(w / 2), hh = Math.ceil(h / 2);
    [...this.open, ...this.bounced].forEach((t) => t.setSize(hw, hh));
  }

  /** Find each car and tram part in the frame before: the one nearest to where it is now, of the same size. */
  private roll(eye: THREE.Vector3) {
    const u = this.steady.u, was = this.rolled, near = (this.rollers as Roller[]).filter((r) => Math.hypot(r.x - eye.x, r.z - eye.z) < 140).sort((a, b) => Math.hypot(a.x - eye.x, a.z - eye.z) - Math.hypot(b.x - eye.x, b.z - eye.z)).slice(0, ROLLERS); let n = 0;
    for (const r of near) {
      let last: Roller | null = null, best = 2; for (const q of was) { const d = Math.hypot(q.x - r.x, q.z - r.z); if (d < best && q.half[0] === r.half[0]) { best = d; last = q; } }
      if (!last) continue;
      // The road below, and what it mirrors, stays behind.
      u.uRollAt.value[n].set(r.x, r.z, Math.sin(r.heading), Math.cos(r.heading)); u.uRollBox.value[n].set(r.half[1] + 0.12, r.half[0] + 0.1, r.y + 0.12, r.tall); u.uRollWas.value[n].set(last.x, last.z, Math.sin(last.heading), Math.cos(last.heading)); u.uRollUp.value[n++] = last.y - r.y;
    }
    u.uRollers.value = n; this.rolled = near.map((r) => ({ ...r }));
  }
  private rolled: Roller[] = []; private busy = 1;

  /** Take the blended picture along to a new size. Starting it afresh would flash the whole screen. */
  private carry(w: number, h: number) {
    const [spare, was] = this.past, r = this.renderer, auto = r.autoClear, to = r.getRenderTarget();
    spare.setSize(w, h);
    if (!this.fresh) { this.copy.u.uImage.value = was.texture; r.autoClear = false; this.run(this.copy, spare); r.autoClear = auto; r.setRenderTarget(to); }
    was.setSize(w, h); this.past.reverse();
  }
  private copy = pass(COPY, { uImage: { value: null } });

  /** Wires, bars and woven wire too thin for the picture itself, laid over it with their true transparency. */
  private veils(company: Company, camera: THREE.PerspectiveCamera) {
    const { renderer: r } = this, shade = r.shadowMap.autoUpdate, mask = camera.layers.mask;
    over.uSeen.value = this.scene.depthTexture; over.uClip.value.copy(this.lens.uClip.value); over.uThick.value.set(this.sky.look.haze, this.sky.weather.mist, this.bank);
    r.shadowMap.autoUpdate = false; camera.layers.set(THIN);
    r.setRenderTarget(this.lit); company.draw(r, camera, false);
    camera.layers.mask = mask; r.shadowMap.autoUpdate = shade; over.uFine.value = 0; over.uSeen.value = null;
  }
 

  private run(p: ReturnType<typeof pass>, to: THREE.WebGLRenderTarget | null) {
    this.renderer.setRenderTarget(to);
    p.quad.render(this.renderer);
  }

  render(company: Company, camera: THREE.PerspectiveCamera, time: number, bike: THREE.Object3D) {
    const { renderer: r, sky, size, quality: q } = this, { look } = sky;
    const clean = camera.projectionMatrix.clone();
    if (q.steady) {
      // Look from a slightly different place inside each pixel every frame.
      const f = this.lens.uFrame.value = (this.lens.uFrame.value + 1) % 64, halton = (i: number, b: number) => { let v = 0, k = 1; for (; i > 0; i = Math.floor(i / b)) { k /= b; v += k * (i % b); } return v - 0.5; };
      const n = this.out.x > size.x * 1.2 ? 32 : 16, j = this.steady.u.uJitter.value.set(halton(f % n + 1, 2), halton(f % n + 1, 3)); // the smaller the frames, the more places to look from
      camera.projectionMatrix.elements[8] += (j.x * 2) / size.x; camera.projectionMatrix.elements[9] += (j.y * 2) / size.y;
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    }
    (sky.sun.shadow as RingShadow).begin(sky.dir, camera, r.capabilities.reversedDepthBuffer);
    const cut = this.fresh || this.eyeWas.distanceTo(camera.position) > 6;
    if (this.mirror) { const m = this.mirror; m.uLast.value = this.lit.texture; m.uLastOn.value = q.steady && q.reflections && !cut ? 1 + this.lens.uFrame.value : 0; }
    over.uFine.value = (2 * Math.tan((camera.fov * Math.PI) / 360)) / size.y;
    company.shade(r); r.setRenderTarget(this.scene);
    company.draw(r, camera, true, true);
    const shaken = camera.projectionMatrix.clone();
    camera.projectionMatrix.copy(clean); camera.projectionMatrixInverse.copy(clean).invert();
    if (this.water && q.mirror) {
      const last = this.mirror?.uLastOn.value; if (this.mirror) this.mirror.uLastOn.value = 0;
      this.water.mirror.render(r, company, camera, this.water.level(), look.haze, time, size); if (this.mirror) this.mirror.uLastOn.value = last;
    } else inMirror.uStillAt.value.w = 0;
    // Each pass covers its whole target, so clearing between them would be wasted work.
    const auto = r.autoClear;
    r.autoClear = false;

    const tan = Math.tan((camera.fov * Math.PI) / 360);
    const n = camera.near, away = camera.far;
    if (this.renderer.capabilities.reversedDepthBuffer) this.lens.uClip.value.set(n * away, n, away - n); else this.lens.uClip.value.set(n * away, away, n - away);
    this.lens.uTan.value.set(tan * camera.aspect, tan);

    if (q.occlusion) {
      const u = this.occlusion.u, [a, b] = this.open;
      u.uTexel.value.set(1 / size.x, 1 / size.y);
      // Neither the sun nor the moon shines while one takes over from the other: no shadows of them then either.
      u.uDirect.value = Math.min(1, look.power / 0.12); u.uLens.value.copy(camera.projectionMatrix); u.uSunView.value.copy(sky.dir).transformDirection(camera.matrixWorldInverse);
      this.run(this.occlusion, a);
      this.blur.u.uImage.value = a.texture; this.blur.u.uStep.value.set(1 / a.width, 0); this.run(this.blur, b);
      this.blur.u.uImage.value = b.texture; this.blur.u.uStep.value.set(0, 1 / a.height); this.run(this.blur, a);
    }

    if (q.bounce) {
      const [a, b] = this.bounced;
      this.bounce.u.uTexel.value.set(1 / size.x, 1 / size.y); this.bounce.u.uColour.value = this.scene.texture;
      this.run(this.bounce, a);
      this.spread.u.uImage.value = a.texture; this.spread.u.uStep.value.set(1 / a.width, 0); this.run(this.spread, b);
      this.spread.u.uImage.value = b.texture; this.spread.u.uStep.value.set(0, 1 / a.height); this.run(this.spread, a);
    }

    const sunColour = this.compose.u.uSunColour.value.copy(sky.sun.color).multiplyScalar(look.power);
    const air = q.occlusion ? this.air.update(r, { camera, tan: this.lens.uTan.value, time, cut, sunColour, lamps: this.lamps, half: this.compose.u.uHalf.value }) : null;

    const c = this.compose.u; this.waves.update(r, time); [c.uShoreA, c.uShoreB].forEach((u, i) => { const b = this.waves.beside[i]; u.value = b?.map ?? this.waves.map; if (b) c.uBeside.value[i].set(b.dx, b.dz, b.around.half, b.on); else c.uBeside.value[i].set(0, 0, 1, 0); }); c.uSeaFine.value = q.reflections ? 1 : 0;
    c.uFowls.value = Math.min(14, this.paddlers.length); this.paddlers.slice(0, 14).forEach((b, i) => { c.uFowl.value[i].set(b[0], b[1], b[2], b[3]); c.uFowlIs.value[i].set(b[4], b[5]); });
    c.uBoats.value = Math.min(WAKES, this.wakes.length); this.wakes.slice(0, WAKES).forEach((b, i) => { c.uBoatAt.value[i].set(b.x, b.z, b.dx, b.dz); c.uBoatIs.value[i].set(b.speed, b.long, b.wide, b.bend); c.uBoatLamp.value[i].set(...b.light, b.high); c.uBoatLean.value[i] = b.lean; });
    c.uAir.value = air ?? this.black; c.uAirOn.value = air ? 1 : 0; c.uTexel.value.set(1 / size.x, 1 / size.y);
    c.uColour.value = this.scene.texture;
    c.uOpen.value = q.occlusion ? this.open[0].texture : this.white;
    c.uBounce.value = q.bounce ? this.bounced[0].texture : this.black;
    c.uProjection.value.copy(camera.projectionMatrix);
    c.uToWorld.value.setFromMatrix4(camera.matrixWorld);
    c.uEye.value.copy(camera.position);
    // The lower the sun, the longer the exposure: a low one means calm water.
    c.uTime.value = time; c.uHaze.value = look.haze; c.uCalm.value = THREE.MathUtils.smoothstep(look.exposure, 0.95, 1.3); c.uMist.value = sky.weather.mist; c.uBank.value = this.bank; c.uReflect.value = q.reflections ? 1 : 0;
    [this.lit, this.litWas] = [this.litWas, this.lit]; this.run(this.compose, this.lit);
    camera.projectionMatrix.copy(shaken); camera.projectionMatrixInverse.copy(shaken).invert(); this.veils(company, camera); camera.projectionMatrix.copy(clean); camera.projectionMatrixInverse.copy(clean).invert();

    let picture = this.lit;
    if (q.steady) {
      const u = this.steady.u, [now, was] = this.past, inBike = bike.matrixWorld.clone().invert();
      u.uNow.value = this.lit.texture; u.uPast.value = this.litWas.texture; u.uBefore.value = was.texture; u.uTexel.value.set(1 / size.x, 1 / size.y); u.uOut.value.set(1 / this.out.x, 1 / this.out.y);
      u.uToWorld.value.copy(c.uToWorld.value); u.uEye.value.copy(camera.position);
      u.uInBike.value.copy(inBike); u.uBikeStep.value.multiplyMatrices(this.bikeWas, inBike); u.uWasInBike.value.copy(this.bikeWas).invert(); u.uEyeWas.value.copy(this.eyeWas);
      // The legs come to rest a moment after the wheels.
      const e = bike.matrixWorld.elements, f = this.bikeWas.elements; let step = 0; for (let i = 0; i < 16; i++) step = Math.max(step, Math.abs(e[i] - f[i])); this.busy = step > 2e-5 ? 1 : this.busy < 0.02 ? 0 : this.busy * 0.94; u.uBusy.value = this.busy;
      this.roll(camera.position);
      u.uExposure.value = look.exposure;
      u.uKeep.value = cut ? 0 : 5;
      this.run(this.steady, now);
      u.uWas.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      this.bikeWas.copy(bike.matrixWorld);
      this.past.reverse();
      picture = now;
    }
    if (this.mirror) { this.mirror.uLastView.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); this.mirror.uLastEye.value.copy(camera.position); }
    this.eyeWas.copy(camera.position); this.fresh = false;

    if (this.focus.blur > 0.01) {
      this.soft.setSize(picture.width, picture.height);
      const u = this.glass.u; u.uTexel.value.set(1 / size.x, 1 / size.y); u.uImage.value = picture.texture; u.uFocus.value = this.focus.at; u.uBlur.value = this.focus.blur; u.uAspect.value = camera.aspect;
      this.run(this.glass, this.soft); picture = this.soft;
    }
    let from: THREE.WebGLRenderTarget = picture;
    this.bloom.forEach((t, i) => {
      this.down.u.uImage.value = from.texture; this.down.u.uTexel.value.set(1 / from.width, 1 / from.height); this.down.u.uFirst.value = i === 0 ? 1 : 0;
      this.run(this.down, t);
      from = t;
    });
    for (let i = this.bloom.length - 1; i > 0; i--) {
      const s = this.bloom[i];
      this.up.u.uImage.value = s.texture; this.up.u.uTexel.value.set(1 / s.width, 1 / s.height);
      this.run(this.up, this.bloom[i - 1]);
    }

    {
      // On a cut the meter is right at once; otherwise it follows within a second or two.
      const u = this.meter.u, [to, was] = this.metered, dt = Math.min(0.2, Math.abs(time - this.clock)); this.clock = time;
      u.uImage.value = this.bloom[4].texture; u.uBefore.value = was.texture; u.uExposure.value = look.exposure * 0.5; u.uShare.value = cut ? 1 : 1 - Math.exp(-dt * 1.3);
      this.run(this.meter, to); this.metered.reverse();
    }
    const f = this.finish.u;
    f.uWide.value = this.bloom[2].texture; f.uMeter.value = this.metered[1].texture;
    f.uImage.value = picture.texture; f.uBloom.value = this.bloom[0].texture; f.uTexel.value.set(1 / picture.width, 1 / picture.height);
    f.uTime.value = time; f.uExposure.value = look.exposure; f.uDark.value = this.dark;
    this.run(this.finish, null);
    r.autoClear = auto;
  }

  dispose() { this.waves.dispose(); this.water?.mirror.dispose(); this.air.dispose(); [this.scene, this.lit, this.litWas, this.soft, ...this.past, ...this.bounced, ...this.open, ...this.bloom, ...this.metered].forEach((t) => t.dispose()); }
}
