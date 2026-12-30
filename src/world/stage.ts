// The one scene of the world as every picture draws it: with the sky behind it, for the eye, for what is seen through haze and for the mirror in the water.
import * as THREE from 'three';
import { gate } from './gate';
import type { Sky } from './sky';

export class Stage {
  private view = new THREE.Frustum(); private all = new THREE.Matrix4();
  constructor(private sky: Sky, readonly scene: THREE.Scene, headlight: THREE.SpotLight) { headlight.layers.enableAll(); sky.sun.layers.enableAll(); sky.live(scene); }
  /** Draw it as this camera sees it, into the target that is set. `sky`: with the sky behind. */
  draw(r: THREE.WebGLRenderer, camera: THREE.PerspectiveCamera, clear: boolean, sky = false) {
    const { scene } = this, auto = r.autoClear, { background } = scene; if (camera.matrixWorldAutoUpdate) camera.updateMatrixWorld();
    if (clear) r.clear(); r.autoClear = false; if (sky) r.render(this.sky.backdrop, camera);
    scene.background = null; gate.sees = this.view.setFromProjectionMatrix(this.all.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse.copy(camera.matrixWorld).invert()), camera.coordinateSystem, camera.reversedDepth);
    r.render(scene, camera); gate.sees = null; scene.background = background; r.autoClear = auto;
  }
}
