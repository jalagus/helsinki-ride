// The area the player is in, drawn together with the neighbours that are loaded. Each has a scene of its own in its own metres; for a neighbour the camera is moved instead of the scene.
// All share one shadow map: the neighbours' suns are echoes of the sun, which read the rings of the real one and add what throws shadows on their side.
import * as THREE from 'three';
import { SunLight } from 'three/addons/lights/SunLight.js';
import { SunLightShadow } from 'three/addons/lights/SunLightShadow.js';
import type { AreaId } from './crossings';
import { drawing, farPart, through } from './seams';
import type { Sky } from './sky';
import type { SkyView } from './skyView';
import { type Inner, RINGS, type RingShadow, WideFrustum } from './sunShadow';

export interface Shown { scene: THREE.Scene; area: { id: AreaId }; at: readonly [number, number]; open: SkyView }
/** Seconds in which the far shore of one area turns into that of the next. */
const TURNS = 4;

class Echo extends SunLightShadow {
  private asking = false;
  constructor(private of: RingShadow) {
    super(); const s = this as unknown as Inner; s._viewportCount = RINGS; s._frameExtents.set(2, 2);
    s._cameras = Array.from({ length: RINGS }, () => new THREE.OrthographicCamera()); s._matrices = Array.from({ length: RINGS }, () => new THREE.Matrix4()); s._cascadeData = (of as unknown as Inner)._cascadeData; s._viewports = (of as unknown as Inner)._viewports;
    s._frustums = Array.from({ length: RINGS }, (_, i) => (i === RINGS - 1 ? new WideFrustum() : new THREE.Frustum())); this.camera.layers.enable(SHADE);
  }
  /** As the real one is now. `by` is what to add to a place there to have it here. */
  follow(by: THREE.Vector3) {
    const s = this as unknown as Inner, o = this.of as unknown as Inner, { bias, normalBias, radius, intensity, mapSize, map } = this.of; Object.assign(this, { bias, normalBias, radius, intensity, map }); this.mapSize.copy(mapSize); this.camera.far = this.of.camera.far;
    s._cameras.forEach((c, i) => {
      const q = o._cameras[i]; c.position.copy(q.position).add(by); c.quaternion.copy(q.quaternion); c.left = q.left; c.right = q.right; c.top = q.top; c.bottom = q.bottom; c.near = q.near; c.far = q.far; (c as unknown as { _reversedDepth: boolean })._reversedDepth = q.reversedDepth;
      c.updateProjectionMatrix(); c.updateMatrixWorld(); s._updateMatrix(c, s._matrices[i], s._frustums[i], s._viewports[i]);
    });
  }
  /** Three asks once how many rings to draw, then how many there are. */
  ask() { this.asking = true; }
  getViewportCount() { if (!this.asking) return RINGS; this.asking = false; return this.of.now.length; }
  getCamera(i = 0) { return (this as unknown as Inner)._cameras[this.of.now[i]]; }
  getFrustum(i = 0) { this.of.cutFor(this.getCamera(i), this.of.now[i]); return (this as unknown as Inner)._frustums[this.of.now[i]]; }
  getViewport(i: number) { return (this as unknown as Inner)._viewports[this.of.now[i]]; }
  updateMatrices() {}
}

/** Only lights are on this layer: a picture of it draws shadows and nothing else. */
const SHADE = 5;
interface Beside { land: Shown; by: THREE.Vector3; sun: SunLight; shadow: Echo; lamp: THREE.SpotLight; eye: THREE.PerspectiveCamera }

export class Company {
  private beside: Beside[] = []; private here!: Shown; private nothing = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false }); private dark = new THREE.PerspectiveCamera(); private back = new THREE.Matrix4();
  constructor(private sky: Sky, private headlight: THREE.SpotLight) { headlight.layers.enableAll(); sky.sun.layers.enableAll(); sky.sun.shadow.camera.layers.enable(SHADE); this.dark.layers.set(SHADE); this.dark.matrixWorldAutoUpdate = false; }

  /** Who is loaded. What goes along with the player has to be moved into the scene of `here` by whoever calls. */
  set(here: Shown, others: readonly Shown[]) {
    for (const b of this.beside) if (!others.includes(b.land)) { b.land.scene.remove(b.sun, b.lamp, b.lamp.target); b.sun.dispose(); }
    // Each area has a far shore of its own. Within its square it is always seen, for nobody else has anything there; outside only that of the area the player is in, and at a crossing one turns into the other slowly.
    if (this.here && this.here !== here) { this.part = this.last === here ? 1 - this.part : 0; this.last = this.here; }
    if (this.last && !others.includes(this.last)) this.last = null;
    this.here = here; this.sky.live(here.scene);
    this.beside = others.map((land) => {
      const by = new THREE.Vector3(here.at[0] - land.at[0], 0, here.at[1] - land.at[1]), was = this.beside.find((b) => b.land === land); if (was) { was.by.copy(by); return was; }
      const sun = new SunLight(), shadow = new Echo(this.sky.sun.shadow as RingShadow), lamp = new THREE.SpotLight(); sun.shadow = shadow; sun.castShadow = true; sun.layers.enableAll(); lamp.layers.enableAll();
      const eye = new THREE.PerspectiveCamera(); eye.matrixAutoUpdate = eye.matrixWorldAutoUpdate = false; land.scene.add(sun, lamp, lamp.target); return { land, by, sun, shadow, lamp, eye };
    });
  }
  /** The area just left, while its far shore is still seen, and how far that of this area has come in. */
  private last: Shown | null = null; private part = 1; private picture = 0;
  update(dt: number) { this.picture = (this.picture + 1) % 64; if (this.last && (this.part = Math.min(1, this.part + dt / TURNS)) >= 1) this.last = null; }
  get others() { return this.beside; }

  private eyeOf(b: Beside, c: THREE.PerspectiveCamera) {
    const e = b.eye; e.near = c.near; e.far = c.far; e.fov = c.fov; e.aspect = c.aspect; e.layers.mask = c.layers.mask; (e as unknown as { _reversedDepth: boolean })._reversedDepth = c.reversedDepth; e.projectionMatrix.copy(c.projectionMatrix); e.projectionMatrixInverse.copy(c.projectionMatrixInverse);
    e.matrixWorld.copy(c.matrixWorld); const m = e.matrixWorld.elements; m[12] += b.by.x; m[14] += b.by.z; e.matrixWorldInverse.copy(e.matrixWorld).invert(); e.position.setFromMatrixPosition(e.matrixWorld); return e;
  }

  /** Before a frame: light the neighbours as this area is lit, and draw what throws shadows in all of them into the one map. */
  shade(r: THREE.WebGLRenderer) {
    if (!this.beside.length) return; const { sun } = this.sky, to = r.getRenderTarget(), clear = r.clear, auto = r.autoClear, last = this.here.open.uniforms, ids = this.beside.map((b) => b.land.area.id);
    r.autoClear = false; r.setRenderTarget(this.nothing); drawing(this.here.area.id, ids); r.render(this.here.scene, this.dark);
    for (const b of this.beside) {
      const { land: { scene, open }, by } = b; scene.environment = this.here.scene.environment; scene.environmentIntensity = this.here.scene.environmentIntensity;
      b.sun.position.copy(sun.position); b.sun.color.copy(sun.color); b.sun.intensity = sun.intensity; b.shadow.follow(by); b.shadow.ask();
      const l = b.lamp, h = this.headlight; l.color.copy(h.color); l.intensity = h.intensity; l.distance = h.distance; l.angle = h.angle; l.penumbra = h.penumbra; l.decay = h.decay; l.position.copy(h.position).add(by); l.target.position.copy(h.target.position).add(by);
      open.uniforms.uLastView.value.copy(last.uLastView.value).multiply(this.back.makeTranslation(-by.x, 0, -by.z)); open.uniforms.uLastEye.value.copy(last.uLastEye.value).add(by);
      // Theirs is added to what is there.
      drawing(b.land.area.id, [this.here.area.id, ...ids.filter((id) => id !== b.land.area.id)]); r.clear = () => {}; try { r.render(scene, this.dark); } finally { r.clear = clear; }
    }
    r.setRenderTarget(to); r.autoClear = auto;
  }

  /** Draw all areas as this camera sees them, into the target that is set. `sky`: with the sky behind them. */
  draw(r: THREE.WebGLRenderer, camera: THREE.PerspectiveCamera, clear: boolean, sky = false) {
    const { here, beside } = this, auto = r.autoClear, shade = r.shadowMap.autoUpdate, to = r.getRenderTarget()!, { width: w, height: h } = to, ids = beside.map((b) => b.land.area.id); if (camera.matrixWorldAutoUpdate) camera.updateMatrixWorld();
    if (clear) r.clear(); r.autoClear = false; if (sky) r.render(this.sky.backdrop, camera);
    if (beside.length) r.shadowMap.autoUpdate = false;
    const one = (scene: THREE.Scene, eye: THREE.PerspectiveCamera) => { const { background, matrixWorldAutoUpdate: moves } = scene; through(eye, 0, 0, w, h, r.capabilities.reversedDepthBuffer); scene.background = null; if (beside.length) scene.matrixWorldAutoUpdate = false; r.render(scene, eye); scene.matrixWorldAutoUpdate = moves; scene.background = background; };
    for (const b of beside) { drawing(b.land.area.id, [here.area.id, ...ids.filter((id) => id !== b.land.area.id)]); if (b.land === this.last) farPart(this.part, 1, this.picture); else farPart(0, 0); one(b.land.scene, this.eyeOf(b, camera)); farPart(); }
    drawing(here.area.id, ids); if (this.last) farPart(0, this.part, this.picture); one(here.scene, camera); farPart();
    r.shadowMap.autoUpdate = shade; r.autoClear = auto;
  }
  dispose() { this.nothing.dispose(); }
}
