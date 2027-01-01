// What is known about the last orders when the card is lost.
import { record } from '../src/gpu/core/recorder';

it('names the orders that had not ended, and only the last that had', async () => {
  const ends: [() => void, () => void][] = []; let t = 0;
  const device = { createCommandEncoder: () => ({ beginComputePass: () => ({}), beginRenderPass: () => ({}), finish: () => ({}) }), queue: { submit: () => {}, onSubmittedWorkDone: () => new Promise<void>((ok, no) => ends.push([ok, no])) } } as unknown as GPUDevice;
  const tell = record(device, () => t), order = (at: number, ...names: string[]) => { t = at; const e = device.createCommandEncoder({ label: 'frame' }); for (const n of names) if (n[0] === '*') e.beginComputePass({ label: n.slice(1) }); else e.beginRenderPass({ label: n, colorAttachments: [] }); device.queue.submit([e.finish()]); };
  const end = async (i: number, at: number, well = true) => { t = at; ends[i][well ? 0 : 1](); await new Promise((r) => setTimeout(r)); };
  order(0, 'one'); order(10, 'two'); order(20, 'three'); await end(0, 30); await end(1, 31); await end(2, 32); order(900, '*sky view', 'matter'); order(950, '*choose'); await end(4, 1000, false);
  const said = tell(1000); expect(said).not.toContain('[one]'); expect(said).toContain('given 980, ended 968: frame[three]'); expect(said).toContain('given 100, never ended: frame[*sky view matter]'); expect(said).toContain('given 50, failed: frame[*choose]');
  // However many follow, the first that never ended is still told.
  order(1100, 'stuck'); for (let i = 0; i < 200; i++) order(1101 + i, 'later'); const after = tell(1400); expect(after).toContain('given 300, never ended: frame[stuck]'); expect(after).toMatch(/and \d+ more$/);
});
