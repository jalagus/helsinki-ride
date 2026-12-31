// Which renderer draws.
import { which } from '../src/draw/which';

const fine = { failed: false, lost: 0 };
it('goes by the address, and by the standard where that says nothing', () => {
  expect(which('', fine, 'webgl')).toBe('webgl'); expect(which('?gpu=1&floor', fine, 'webgl')).toBe('webgpu');
  expect(which('', fine, 'webgpu')).toBe('webgpu'); expect(which('?webgl', fine, 'webgpu')).toBe('webgl'); expect(which('?floor', fine, 'webgpu')).toBe('webgpu'); expect(which('?gpu=1&webgl&floor', fine, 'webgl')).toBe('webgpu'); // both, for tools/kinds.mjs
});
it('leaves WebGPU alone once it could not start or lost the card twice, whatever the address asks', () => {
  for (const asked of ['', '?gpu=1']) { expect(which(asked, { failed: true, lost: 0 }, 'webgpu')).toBe('webgl'); expect(which(asked, { failed: false, lost: 2 }, 'webgpu')).toBe('webgl'); }
  expect(which('?gpu=1', { failed: false, lost: 1 }, 'webgl')).toBe('webgpu');
});
