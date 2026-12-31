// The table of reflection beside the one Three carries.
import { DataUtils, type DataTexture } from 'three';
// @ts-expect-error: Three gives no types for it
import { getDFGLUT } from 'three/src/renderers/shaders/DFGLUTData.js';
import { GLOSS, glossTable } from '../src/gpu/gloss';

it('mirrors as much as Three', () => {
  const three = (getDFGLUT as () => DataTexture)().image.data as unknown as Uint16Array, own = glossTable(); expect(three.length).toBe(own.length); let most = 0;
  for (let i = 0; i < own.length; i++) most = Math.max(most, Math.abs(own[i] - DataUtils.fromHalfFloat(three[i]))); expect(most).toBeLessThan(0.015); expect(GLOSS).toBe(16);
});
