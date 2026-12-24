// From the lit scene to the picture: ambient occlusion, sun shafts, the sea
// with reflections, haze, bloom, and film-like tone and colour.
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { SKY_LOOKUP, type Sky } from './sky';

// Solid surfaces leave the share of their light that is not direct sun in the
// picture's alpha, so that shade can be added here without darkening it twice.
THREE.ShaderChunk.opaque_fragment = THREE.ShaderChunk.opaque_fragment.replace('gl_FragColor =', `
  #if defined( OPAQUE ) && defined( RE_Direct )
    diffuseColor.a = 1.0 - clamp( dot( reflectedLight.directDiffuse + reflectedLight.directSpecular, vec3( 1.0 ) ) / max( dot( outgoingLight, vec3( 1.0 ) ), 1e-4 ), 0.0, 1.0 );
  #endif
  gl_FragColor =`);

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

/** Half size. Red: how open each point is to the sky. Green: sunlight in the air. Blue: depth, for the blur. Alpha: sun reaching past small things nearby. */
const OCCLUSION = `${DEPTH}
  uniform vec2 uTexel; uniform vec3 uSunScreen, uSunView; uniform float uShafts, uDirect; uniform mat4 uLens;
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
    float shaft = 0.0;
    if (uShafts > 0.0 && uSunScreen.z > 0.0) {
      vec2 step_ = (uSunScreen.xy - vUv) / 20.0, uv = vUv + step_ * jitter;
      for (int i = 0; i < 20; i++, uv += step_) shaft += (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) ? 0.35 : step(SKY, depthAt(uv));
      shaft /= 20.0;
    }
    gl_FragColor = vec4(open, shaft, z, sunny);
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

/** Blend with the frames before, found again through the movement of the camera and the rider. */
const STEADY = `varying vec2 vUv; uniform sampler2D uNow, uBefore; uniform vec2 uTexel, uTan; uniform mat3 uToWorld; uniform vec3 uEye; uniform mat4 uWas, uInBike, uBikeStep; uniform float uKeep, uExposure;
  // As bright as it will look, so that small bright spots weigh the same by night as by day.
  vec3 squeeze(vec3 c) { c *= uExposure * 1.5; return c / (1.0 + max(c.r, max(c.g, c.b))); }
  vec3 release(vec3 c) { return c / max(1.0 - max(c.r, max(c.g, c.b)), 1e-3) / (uExposure * 1.5); }
  vec3 toY(vec3 c) { return vec3(dot(c, vec3(0.25, 0.5, 0.25)), dot(c, vec3(0.5, 0.0, -0.5)), dot(c, vec3(-0.25, 0.5, -0.25))); }
  vec3 fromY(vec3 c) { float t = c.x - c.z; return vec3(t + c.y, c.x + c.z, t - c.y); }
  vec3 before(vec2 uv) {
    // Sharp sampling with five reads, so that repeated blending does not soften the picture.
    vec2 size = 1.0 / uTexel, at = uv * size, m = floor(at - 0.5) + 0.5, f = at - m;
    vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f)), w1 = 1.0 + f * f * (-2.5 + 1.5 * f), w2 = f * (0.5 + f * (2.0 - 1.5 * f)), w3 = f * f * (-0.5 + 0.5 * f), w12 = w1 + w2;
    vec2 t0 = (m - 1.0) * uTexel, t3 = (m + 2.0) * uTexel, t12 = (m + w2 / w12) * uTexel;
    vec4 c = vec4(texture2D(uBefore, vec2(t12.x, t0.y)).rgb, 1.0) * w12.x * w0.y + vec4(texture2D(uBefore, vec2(t0.x, t12.y)).rgb, 1.0) * w0.x * w12.y + vec4(texture2D(uBefore, t12).rgb, 1.0) * w12.x * w12.y
      + vec4(texture2D(uBefore, vec2(t3.x, t12.y)).rgb, 1.0) * w3.x * w12.y + vec4(texture2D(uBefore, vec2(t12.x, t3.y)).rgb, 1.0) * w12.x * w3.y;
    return max(c.rgb / c.a, 0.0);
  }
  void main() {
    vec4 now = texture2D(uNow, vUv); vec3 c = toY(squeeze(now.rgb)), mean = c, sq = c * c; float near = now.a;
    for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) {
      if (x == 0 && y == 0) continue;
      vec4 s = texture2D(uNow, vUv + vec2(x, y) * uTexel); vec3 q = toY(squeeze(s.rgb)); mean += q; sq += q * q; near = min(near, s.a);
    }
    mean /= 9.0; vec3 dev = sqrt(max(sq / 9.0 - mean * mean, 0.0)) * 1.25;
    vec3 ray = normalize(uToWorld * vec3((vUv * 2.0 - 1.0) * uTan, -1.0)), w = uEye + ray * near, l = (uInBike * vec4(w, 1.0)).xyz;
    if (abs(l.x) < 0.42 && l.y > 0.03 && l.y < 1.85 && abs(l.z) < 0.95) w = (uBikeStep * vec4(w, 1.0)).xyz;
    vec4 q = uWas * vec4(w, 1.0); vec2 uv = q.xy / q.w * 0.5 + 0.5; float keep = uKeep;
    if (q.w <= 0.0 || uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) keep = 0.0;
    if (keep > 0.0) {
      vec3 h = toY(squeeze(before(uv))), d = h - mean, r = abs(d) / max(dev, vec3(1e-4)); float out_ = max(r.x, max(r.y, r.z));
      if (out_ > 1.0) h = mean + d / out_;
      c = mix(c, h, keep);
    }
    gl_FragColor = vec4(min(release(max(fromY(c), 0.0)), vec3(80.0)), now.a);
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
  uniform sampler2D uColour, uOpen, uBounce, uNoise, uShore;
  uniform mat4 uProjection; uniform mat3 uToWorld; uniform vec3 uEye, uSun, uSunColour;
  uniform float uTime, uHaze, uShafts, uReflect, uHalf; uniform vec2 uTexel;

  /** Slopes of the water surface: long swell, wind waves and ripples, calmer near the shore. */
  vec2 waves(vec2 p, float calm, float dist) {
    vec2 a = (texture2D(uNoise, p * 0.0061 + uTime * vec2(0.0021, 0.0013)).rg - 0.5) * 0.9
           + (texture2D(uNoise, p.yx * 0.019 + uTime * vec2(-0.0042, 0.0058)).rg - 0.5) * 1.1;
    vec2 b = (texture2D(uNoise, p * vec2(0.034, 0.047) + uTime * vec2(0.011, 0.007)).gb - 0.5) * 1.1
           + (texture2D(uNoise, p.yx * vec2(0.071, 0.058) + uTime * vec2(-0.017, 0.012)).gb - 0.5) * 0.9;
    vec2 c = (texture2D(uNoise, p * 0.23 + uTime * vec2(0.045, -0.032)).gb - 0.5) * 0.7 + (texture2D(uNoise, p.yx * 0.41 + uTime * vec2(-0.05, 0.06)).gb - 0.5) * 0.5;
    return (a * 0.10 + b * 0.16 * (1.0 / (1.0 + dist * 0.004)) + c * 0.13 / (1.0 + dist * 0.03)) * calm;
  }

  /** Follow a reflected ray across the picture. Returns uv and how much to trust it. */
  vec3 trace(vec3 p, vec3 d) {
    float t = 0.4 + 0.02 * -p.z, last = 0.0, jit = 0.75 + 0.5 * ign(gl_FragCoord.xy);
    for (int i = 0; i < 26; i++) {
      vec3 q = p + d * t * jit; vec4 c = uProjection * vec4(q, 1.0); vec2 uv = c.xy / c.w * 0.5 + 0.5;
      if (c.w <= 0.0 || uv.x < 0.0 || uv.x > 1.0 || uv.y > 1.0 || uv.y < 0.0) break;
      float z = depthAt(uv), gap = -q.z - z;
      if (gap > 0.0 && gap < max(2.5, (t - last) * 2.2)) {
        float lo = last, hi = t;
        for (int k = 0; k < 5; k++) {
          float m = (lo + hi) * 0.5; q = p + d * m * jit; c = uProjection * vec4(q, 1.0); uv = c.xy / c.w * 0.5 + 0.5;
          if (-q.z > depthAt(uv)) hi = m; else lo = m;
        }
        vec2 e = smoothstep(vec2(0.0), vec2(0.08), uv) * smoothstep(vec2(1.0), vec2(0.92), uv);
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
      c = c * (1.0 - sunlit) * shade + c * sunlit * mix(mix(1.0, ao, 0.22), 1.0, bright * 0.5) * (1.0 - (1.0 - open.a) * step(0.02, 1.0 - own.a));
      c += texture2D(uBounce, vUv).rgb * tint * mix(0.40, 0.16, bright);
    }

    // Stone and sand stay dark where the waves have just been.
    if (!sky && dist < 400.0) { float wet = uEye.y + ray.y * dist; if (wet < 0.3) { vec3 at = uEye + ray * dist; c *= mix(0.66, 1.0, smoothstep(0.05, 0.13, wet + 0.09 * (texture2D(uNoise, at.xz * 0.23).b - 0.5))); } }
    float hit = ray.y < -0.0002 ? (0.02 - uEye.y) / ray.y : 1e9;
    if (hit < (sky ? 90000.0 : dist)) {
      vec3 w = uEye + ray * hit;
      vec2 m = w.xz / (2.0 * uHalf) + 0.5;
      float shore = (m.x < 0.0 || m.y < 0.0 || m.x > 1.0 || m.y > 1.0) ? 1.0 : texture2D(uShore, m).r;
      float calm = mix(0.35, 1.0, smoothstep(0.02, 0.6, shore));
      vec2 s = waves(w.xz, calm, hit);
      vec3 n = normalize(vec3(-s.x, 1.0, -s.y)), v = -ray;
      // At grazing angles only the wave faces turned towards us are seen.
      n = normalize(n + v * max(0.0, 0.02 - dot(n, v)));
      float facing = max(dot(n, v), 0.0), rough = 0.05 + 0.13 * smoothstep(20.0, 900.0, hit) * calm;
      float f = 0.02 + 0.98 * pow(1.0 - facing, 5.0) / (1.0 + rough * 5.0);
      vec3 r = reflect(-v, n); r.y = abs(r.y) + 0.004; r = normalize(r);
      vec3 mirror = skyAt(r, 1.5 + rough * 16.0);
      if (uReflect > 0.0) {
        vec3 p = viewAt(vUv, hit / len), flatN = normalize(vec3(-s.x * 0.45, 1.0, -s.y * 0.45));
        vec3 q = reflect(-v, flatN); q.y = abs(q.y);
        vec3 found = trace(p, normalize(q * uToWorld));
        if (found.z > 0.0) mirror = mix(mirror, min(textureLod(uColour, found.xy, 0.0).rgb, vec3(4.0)), found.z);
      }
      // Baltic water: dark, a little green, clear only for a metre or so.
      float deep = sky ? 60.0 : max(0.0, dist - hit);
      vec2 bend = vUv + s * 0.05 * min(1.0, deep) / (1.0 + hit * 0.1);
      if (depthAt(bend) * len < hit) bend = vUv;
      vec3 clear = exp(-deep * vec3(0.86, 0.54, 0.88)), up = skyAt(vec3(0.0, 1.0, 0.0), 6.0);
      vec3 body = vec3(0.032, 0.054, 0.043) * (up * 0.9 + uSunColour * max(uSun.y, 0.0) * 0.30);
      body *= 1.0 + 0.5 * smoothstep(0.35, 0.0, shore);
      vec3 water = mix(body, texture2D(uColour, bend).rgb * 0.62, clear);
      vec3 half_ = normalize(uSun + v); float nh = max(dot(n, half_), 0.0), a2 = pow(rough * 0.9 + 0.02, 2.0) * 0.5;
      float glint = min(a2 / pow(nh * nh * (a2 - 1.0) + 1.0, 2.0) * 0.08, 60.0) * (0.02 + 0.98 * pow(1.0 - max(dot(half_, v), 0.0), 5.0));
      water = mix(water, mirror, clamp(f, 0.0, 1.0)) + uSunColour * glint * smoothstep(0.0, 0.05, uSun.y);
      // A thin broken line of foam where the water meets the land.
      float foam = smoothstep(0.55, 0.05, deep) * smoothstep(0.030, 0.006, abs(deep * -ray.y - 0.012 - 0.012 * sin(uTime * 0.7 + w.x * 0.21 - w.z * 0.17))) * smoothstep(0.42, 0.62, texture2D(uNoise, w.xz * 0.35 + s * 0.4 + uTime * 0.01).b + 0.10 * sin(uTime * 0.9 + w.x * 0.3 + w.z * 0.2));
      water = mix(water, (up + uSunColour * 0.25) * 0.24, foam * 0.5);
      c = mix(c, water, smoothstep(0.0, 0.05, deep));
      dist = hit; sky = false;
    }

    // Haze thins out with height and takes its colour from the sky behind it.
    if (!sky) {
      float top = uEye.y + ray.y * dist, k = abs(top - uEye.y) < 0.5 ? exp(-uEye.y / 160.0) : (exp(-uEye.y / 160.0) - exp(-top / 160.0)) * 160.0 / (top - uEye.y);
      float haze = 1.0 - exp(-pow(uHaze * dist * k, 1.15));
      vec3 far = skyAt(normalize(vec3(ray.x, max(ray.y, 0.0) + 0.045, ray.z)), 6.0);
      c = mix(c, far, haze);
    }
    float toSun = pow(max(dot(ray, uSun), 0.0), 5.0);
    c += uSunColour * open.g * open.g * uShafts * 0.12 * toSun;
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

const FINISH = `varying vec2 vUv; uniform sampler2D uImage, uBloom; uniform vec2 uTexel; uniform float uTime, uExposure;
  #include <tonemapping_pars_fragment>
  vec3 film(vec3 c) {
    c = AgXToneMapping(c);
    // Richer colour and a firmer curve than plain AgX; at night eyes see less colour.
    float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
    c = max(mix(vec3(l), c, mix(1.20, 0.92, smoothstep(2.4, 4.2, uExposure))), 0.0);
    c *= 1.05 * pow(l + 1e-4, 0.09);
    vec3 g = pow(c, vec3(0.4545));
    g = mix(g, g * g * (3.0 - 2.0 * g), 0.42);
    // Cool shadows, warm highlights.
    float k = dot(g, vec3(0.333));
    return g * mix(vec3(0.982, 0.998, 1.022), vec3(1.004, 1.0, 0.992), smoothstep(0.1, 0.8, k));
  }
  void main() {
    vec3 c = texture2D(uImage, vUv).rgb;
    // Sharpen, but never past the neighbours' own range.
    vec3 a = texture2D(uImage, vUv + vec2(uTexel.x, 0.0)).rgb, b = texture2D(uImage, vUv - vec2(uTexel.x, 0.0)).rgb, d = texture2D(uImage, vUv + vec2(0.0, uTexel.y)).rgb, e = texture2D(uImage, vUv - vec2(0.0, uTexel.y)).rgb;
    c = clamp(c + (c * 4.0 - a - b - d - e) * 0.30, min(c, min(min(a, b), min(d, e))), max(c, max(max(a, b), max(d, e))));
    c = mix(c, texture2D(uBloom, vUv).rgb, 0.035);
    vec2 q = vUv - 0.5; c *= 1.0 - dot(q, q) * 0.42;
    c = film(c * uExposure);
    float n = fract(sin(dot(gl_FragCoord.xy + fract(uTime) * 61.0, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
    gl_FragColor = vec4(c + n * 0.013, 1.0);
  }`;

type Uniforms = Record<string, THREE.IUniform>;
const pass = (fragmentShader: string, uniforms: Uniforms) => {
  const m = new THREE.ShaderMaterial({ vertexShader: VERTEX, fragmentShader, uniforms, depthTest: false, depthWrite: false, toneMapped: false });
  return { quad: new FullScreenQuad(m), u: uniforms, m };
};
const target = (options: THREE.RenderTargetOptions = {}) => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false, ...options });

export interface PostQuality { samples: number; occlusion: boolean; reflections: boolean; bounce: boolean; steady: boolean }

export class Post {
  private scene = target({ depthBuffer: true, samples: 4 });
  private open = [target({ type: THREE.HalfFloatType }), target({ type: THREE.HalfFloatType })];
  private bounced = [target(), target()];
  private lit = target();
  private past = [target(), target()];
  private bloom = Array.from({ length: 6 }, () => target());
  private black = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
  private white = new THREE.DataTexture(new Uint8Array([255, 0, 0, 255]), 1, 1);
  private lens = { uFrame: { value: 0 }, uDepth: { value: null as THREE.Texture | null }, uClip: { value: new THREE.Vector3() }, uTan: { value: new THREE.Vector2() } };
  private occlusion = pass(OCCLUSION, { ...this.lens, uTexel: { value: new THREE.Vector2() }, uSunScreen: { value: new THREE.Vector3() }, uShafts: { value: 0 }, uDirect: { value: 1 }, uSunView: { value: new THREE.Vector3() }, uLens: { value: new THREE.Matrix4() } });
  private bounce = pass(BOUNCE, { ...this.lens, uTexel: { value: new THREE.Vector2() }, uColour: { value: null } });
  private spread = pass(SPREAD, { uImage: { value: null }, uStep: { value: new THREE.Vector2() } });
  private steady = pass(STEADY, { uExposure: { value: 1 }, uNow: { value: null }, uBefore: { value: null }, uTexel: { value: new THREE.Vector2() }, uTan: this.lens.uTan, uToWorld: { value: new THREE.Matrix3() }, uEye: { value: new THREE.Vector3() }, uWas: { value: new THREE.Matrix4() }, uInBike: { value: new THREE.Matrix4() }, uBikeStep: { value: new THREE.Matrix4() }, uKeep: { value: 0 } });
  private bikeWas = new THREE.Matrix4();
  private eyeWas = new THREE.Vector3();
  private fresh = true;
  private blur = pass(BLUR, { uImage: { value: null }, uStep: { value: new THREE.Vector2() } });
  private compose;
  private down = pass(DOWN, { uImage: { value: null }, uTexel: { value: new THREE.Vector2() }, uFirst: { value: 0 } });
  private up = pass(UP, { uImage: { value: null }, uTexel: { value: new THREE.Vector2() } });
  private finish = pass(FINISH, { uImage: { value: null }, uBloom: { value: null }, uTexel: { value: new THREE.Vector2() }, uTime: { value: 0 }, uExposure: { value: 1 }, toneMappingExposure: { value: 1 } });
  private quality: PostQuality = { samples: 4, occlusion: true, reflections: true, bounce: true, steady: true };
  private size = new THREE.Vector2();

  constructor(private renderer: THREE.WebGLRenderer, private sky: Sky, noise: THREE.Texture, shore: THREE.Texture, half: number) {
    this.white.needsUpdate = this.black.needsUpdate = true;
    this.up.m.blending = THREE.CustomBlending;
    this.up.m.blendSrc = THREE.OneFactor; this.up.m.blendDst = THREE.OneFactor;
    this.compose = pass(COMPOSE, {
      ...this.lens, uSky: { value: sky.panorama.texture }, uColour: { value: null }, uOpen: { value: null }, uBounce: { value: null }, uNoise: { value: noise }, uShore: { value: shore }, uHalf: { value: half },
      uProjection: { value: new THREE.Matrix4() }, uToWorld: { value: new THREE.Matrix3() }, uEye: { value: new THREE.Vector3() },
      uSun: { value: sky.dir }, uSunColour: { value: new THREE.Color() }, uTime: { value: 0 }, uHaze: { value: 0 }, uShafts: { value: 0 }, uReflect: { value: 1 }, uTexel: { value: new THREE.Vector2() },
    });
    this.attachDepth();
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
    this.quality = q;
    this.fresh = true;
  }

  /** In real pixels. */
  setSize(w: number, h: number) {
    if (this.size.x === w && this.size.y === h) return;
    this.size.set(w, h);
    this.scene.setSize(w, h); this.lit.setSize(w, h); this.carry(w, h);
    const hw = Math.ceil(w / 2), hh = Math.ceil(h / 2);
    [...this.open, ...this.bounced].forEach((t) => t.setSize(hw, hh));
    this.bloom.forEach((t, i) => t.setSize(Math.max(2, w >> (i + 1)), Math.max(2, h >> (i + 1))));
  }

  /** Take the blended picture along to a new size. Starting it afresh would flash the whole screen. */
  private carry(w: number, h: number) {
    const [spare, was] = this.past, r = this.renderer, auto = r.autoClear, to = r.getRenderTarget();
    spare.setSize(w, h);
    if (!this.fresh) { this.copy.u.uImage.value = was.texture; r.autoClear = false; this.run(this.copy, spare); r.autoClear = auto; r.setRenderTarget(to); }
    was.setSize(w, h); this.past.reverse();
  }
  private copy = pass(COPY, { uImage: { value: null } });

  private run(p: ReturnType<typeof pass>, to: THREE.WebGLRenderTarget | null) {
    this.renderer.setRenderTarget(to);
    p.quad.render(this.renderer);
  }

  render(scene: THREE.Scene, camera: THREE.PerspectiveCamera, time: number, bike: THREE.Object3D) {
    const { renderer: r, sky, size, quality: q } = this, { look } = sky;
    const clean = camera.projectionMatrix.clone();
    if (q.steady) {
      // Look from a slightly different place inside each pixel every frame.
      const f = this.lens.uFrame.value = (this.lens.uFrame.value + 1) % 32, halton = (i: number, b: number) => { let v = 0, k = 1; for (; i > 0; i = Math.floor(i / b)) { k /= b; v += k * (i % b); } return v - 0.5; };
      camera.projectionMatrix.elements[8] += (halton(f % 16 + 1, 2) * 2) / size.x; camera.projectionMatrix.elements[9] += (halton(f % 16 + 1, 3) * 2) / size.y;
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    }
    r.setRenderTarget(this.scene);
    r.render(scene, camera);
    camera.projectionMatrix.copy(clean); camera.projectionMatrixInverse.copy(clean).invert();
    // Each pass covers its whole target, so clearing between them would be wasted work.
    const auto = r.autoClear;
    r.autoClear = false;

    const tan = Math.tan((camera.fov * Math.PI) / 360);
    const n = camera.near, away = camera.far;
    if (this.renderer.capabilities.reversedDepthBuffer) this.lens.uClip.value.set(n * away, n, away - n); else this.lens.uClip.value.set(n * away, away, n - away);
    this.lens.uTan.value.set(tan * camera.aspect, tan);
    const sun = new THREE.Vector3().copy(sky.dir).multiplyScalar(1000).add(camera.position).project(camera);
    const ahead = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion).dot(sky.dir);
    const shafts = q.occlusion && ahead > 0.1 ? look.shafts : 0;

    if (q.occlusion) {
      const u = this.occlusion.u, [a, b] = this.open;
      u.uTexel.value.set(1 / size.x, 1 / size.y);
      u.uSunScreen.value.set(sun.x * 0.5 + 0.5, sun.y * 0.5 + 0.5, ahead);
      // Neither the sun nor the moon shines while one takes over from the other: no shadows of them then either.
      u.uShafts.value = shafts; u.uDirect.value = Math.min(1, look.power / 0.12); u.uLens.value.copy(camera.projectionMatrix); u.uSunView.value.copy(sky.dir).transformDirection(camera.matrixWorldInverse);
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

    const c = this.compose.u;
    c.uColour.value = this.scene.texture;
    c.uOpen.value = q.occlusion ? this.open[0].texture : this.white;
    c.uBounce.value = q.bounce ? this.bounced[0].texture : this.black;
    c.uProjection.value.copy(camera.projectionMatrix);
    c.uToWorld.value.setFromMatrix4(camera.matrixWorld);
    c.uEye.value.copy(camera.position);
    c.uSunColour.value.copy(sky.sun.color).multiplyScalar(look.power);
    c.uTime.value = time; c.uHaze.value = look.haze; c.uShafts.value = shafts; c.uReflect.value = q.reflections ? 1 : 0;
    this.run(this.compose, this.lit);

    let picture = this.lit;
    if (q.steady) {
      const u = this.steady.u, [now, was] = this.past, inBike = bike.matrixWorld.clone().invert();
      u.uNow.value = this.lit.texture; u.uBefore.value = was.texture; u.uTexel.value.set(1 / size.x, 1 / size.y);
      u.uToWorld.value.copy(c.uToWorld.value); u.uEye.value.copy(camera.position);
      u.uInBike.value.copy(inBike); u.uBikeStep.value.multiplyMatrices(this.bikeWas, inBike);
      u.uExposure.value = look.exposure;
      u.uKeep.value = this.fresh || this.eyeWas.distanceTo(camera.position) > 6 ? 0 : 0.89;
      this.run(this.steady, now);
      u.uWas.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      this.bikeWas.copy(bike.matrixWorld); this.eyeWas.copy(camera.position);
      this.past.reverse(); this.fresh = false;
      picture = now;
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

    const f = this.finish.u;
    f.uImage.value = picture.texture; f.uBloom.value = this.bloom[0].texture; f.uTexel.value.set(1 / size.x, 1 / size.y);
    f.uTime.value = time; f.uExposure.value = look.exposure;
    this.run(this.finish, null);
    r.autoClear = auto;
  }

  dispose() { [this.scene, this.lit, ...this.past, ...this.bounced, ...this.open, ...this.bloom].forEach((t) => t.dispose()); }
}

/** Distance to land in metres, 0 to 60, as 0 to 1, for shallow and sheltered water. */
export function shoreTexture(surface: Uint8Array, half: number, water: number): THREE.DataTexture {
  const step = 4, n = (2 * half) / step, d = new Float32Array(n * n).fill(1e6);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) if (surface[j * step * 2 * half + i * step] !== water) d[j * n + i] = 0;
  const near = (k: number, o: number, c: number) => { if (d[o] + c < d[k]) d[k] = d[o] + c; };
  for (let j = 1; j < n; j++) for (let i = 1; i < n - 1; i++) { const k = j * n + i; near(k, k - 1, 4); near(k, k - n, 4); near(k, k - n - 1, 5.66); near(k, k - n + 1, 5.66); }
  for (let j = n - 2; j >= 0; j--) for (let i = n - 2; i > 0; i--) { const k = j * n + i; near(k, k + 1, 4); near(k, k + n, 4); near(k, k + n + 1, 5.66); near(k, k + n - 1, 5.66); }
  const t = new THREE.DataTexture(Uint8Array.from(d, (v) => Math.min(255, (v / 60) * 255)), n, n, THREE.RedFormat);
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}
