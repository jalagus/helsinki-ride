// Light thrown back by walls, ground and trees, in a block of points that goes with the viewer: when to work it out, as `Bounce` in src/world/bounce.ts, and where it lies.
import * as THREE from 'three';
import { FLOW, LEVELS, STEP as GRID } from '../../world/skyView';
import { program } from '../core/shader';
import type { Go, Part } from '../part';
import { skyOf } from '../sky/part';
import { lampsOf } from './lamps';
import { openOf } from './open';

/** How many points the block moves by at a time; parts each height is worked out in; frames a new one takes to fade in; bytes between two sets of numbers, and how many sets a frame may need. */
const HOP = 8, PARTS = 4, FADES = 10, STEP = 256, SETS = 24, GAIN = 2.2;

export class FlowBlock { /** Red, green and blue, six heights each. */ block!: GPUTexture; /** `Open` in lib/open.wgsl. */ numbers!: GPUBuffer }
const made = new WeakMap<Go, FlowBlock>();
export function flowOf(go: Go): FlowBlock {
  let f = made.get(go); if (f) return f; made.set(go, f = new FlowBlock()); f.numbers = go.device.createBuffer({ label: 'open', size: 48, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }); f.block = block(go.device); return f;
}
const block = (device: GPUDevice) => device.createTexture({ label: 'thrown light', size: [FLOW, FLOW, LEVELS.length * 3], dimension: '3d', format: 'rgba16float', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.STORAGE_BINDING });

export function flow(go: Go): Part {
  const { device } = go, o = openOf(go), f = flowOf(go), sky = skyOf(go), module = program(device, 'maps/flow.wgsl'), raw = block(device), sets = device.createBuffer({ label: 'thrown light', size: STEP * SETS, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }), run: Record<string, GPUComputePipeline> = {}; let spare = block(device);
  const ready = Promise.all(['trace', 'blend'].map((entryPoint) => device.createComputePipelineAsync({ label: entryPoint, layout: 'auto', compute: { module, entryPoint } }).then((p) => { run[entryPoint] = p; })));
  const at = new THREE.Vector2(1e9, 0), to = new THREE.Vector2(1e9, 0), sunWas = new THREE.Vector3(), eye = new THREE.Vector3(), light = [0, 0, 0]; let fresh = true, part = -1, fade = FADES, again = 0, power = -1, bright = -1, windows = 0, lampOn = -1, map = 0, version = 0, used = 0;
  const aim = (x: number, z: number) => { const { look, sun } = go.f; to.set(x, z); sunWas.copy(sun); power = look.power; bright = look.ambient * look.sky; look.sun.forEach((v, i) => { light[i] = v * look.power; }); lampOn = look.lamps; windows = 0.05 * look.windows * look.lamps; };
  /** Each pass of a frame has numbers of its own, for all of them are sent before the first one runs. */
  const numbers = (level: number, first: number, share: number) => {
    const s = o.square!, d = new ArrayBuffer(112), n = new Float32Array(d), i = new Int32Array(d), k = used++ * STEP;
    n.set([...s.mid, s.half, LEVELS[level], ...o.mid, o.half, 0, at.x, at.y, to.x, to.y, sunWas.x, sunWas.y, sunWas.z, windows, ...light, share]); i[7] = level; i[20] = fresh ? 0 : Math.round((to.x - at.x) / GRID); i[21] = fresh ? 0 : Math.round((to.y - at.y) / GRID); i[22] = first; n[23] = fresh ? 1 : 0; const lit = lampsOf(go); n.set([...lit.mid, lit.half, lampOn], 24);
    device.queue.writeBuffer(sets, k, d); return { buffer: sets, offset: k, size: 112 };
  };
  const look = (level: number, first = 0, rows = FLOW) => {
    const s = o.square!, pipe = run.trace, own = numbers(level, first, 1), all: [number, GPUBindingResource][] = [[0, own], [1, go.smooth], [2, go.view(o.top)], [3, go.view(s.wood)], [4, go.view(s.land)], [5, go.view(s.ground)], [6, go.view(o.walls)], [7, go.view(o.view, { dimension: '2d-array' })], [8, go.view(f.block)], [9, go.view(raw)], [10, { buffer: sky.numbers }], [13, sky.by], [14, sky.shine], [16, go.view(lampsOf(go).map)]];
    go.frames.compute('thrown light', (p) => { p.setPipeline(pipe); p.setBindGroup(0, device.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: all.map(([binding, resource]) => ({ binding, resource })) })); p.dispatchWorkgroups(FLOW / 8, rows / 8); });
  };
  const show = (share: number) => {
    const pipe = run.blend, own = numbers(0, 0, share); go.frames.compute('thrown light', (p) => { p.setPipeline(pipe); p.setBindGroup(0, device.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: [{ binding: 0, resource: own }, { binding: 8, resource: go.view(f.block) }, { binding: 9, resource: go.view(spare) }, { binding: 15, resource: go.view(raw) }] })); p.dispatchWorkgroups(FLOW / 8, FLOW / 8, LEVELS.length); });
    [f.block, spare] = [spare, f.block]; at.copy(to); fresh = false;
  };
  return {
    name: 'flow', stage: 'fields', ready,
    run() {
      const { f: now } = go, { look: l } = now, on = now.quality !== 'low' && o.on; used = 0;
      if (on) {
        now.camera.getWorldPosition(eye); if (version !== o.version) { version = o.version; again = 2; } if (map !== lampsOf(go).version) { map = lampsOf(go).version; again = 2; }
        const hop = HOP * GRID, x = Math.round(eye.x / hop) * hop, z = Math.round(eye.z / hop) * hop, moved = Math.max(Math.abs(eye.x - to.x), Math.abs(eye.z - to.y)) > hop * 0.7, turned = sunWas.angleTo(now.sun);
        const lights = turned > 0.012 || Math.abs(l.power - power) > 0.04 * (power + 0.3) || Math.abs(l.ambient * l.sky - bright) > 0.04 * (bright + 0.01) || Math.abs(l.lamps - lampOn) > 0.06;
        if (fresh || Math.max(Math.abs(x - at.x), Math.abs(z - at.y)) > FLOW * GRID * 0.3 || (lights && turned > 0.2)) {
          aim(x, z); for (let k = 0; k < 3; k++) { for (let i = 0; i < LEVELS.length; i++) look(i); show(1); } part = -1; fade = FADES; again = 0;
        } else {
          if (part < 0 && fade >= FADES && (moved || lights || again > 0)) { again = moved || lights ? 2 : again - 1; aim(x, z); part = 0; }
          if (part >= 0) { look(Math.floor(part / PARTS), ((part % PARTS) * FLOW) / PARTS, FLOW / PARTS); if (++part >= LEVELS.length * PARTS) { part = -1; fade = 0; } } else if (fade < FADES) { show(1 / (FADES - fade)); fade++; }
        }
      }
      device.queue.writeBuffer(f.numbers, 0, new Float32Array([...o.mid, o.half, o.on ? 1 : 0, at.x, at.y, on && !fresh ? 1 : 0, GAIN, ...sky.above.ground.map((v) => v * sky.above.look.ambient), 0]));
    },
    dispose() { for (const t of [raw, spare, f.block]) t.destroy(); sets.destroy(); f.numbers.destroy(); made.delete(go); },
  };
}
