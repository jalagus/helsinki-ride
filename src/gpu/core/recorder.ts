// What the card was doing when it was lost: the last orders handed over, by name. Only in dev, for the search in "The card hangs" (docs/webgpu.md).

interface Order { what: string; at: number; done: number; failed: boolean }
const KEPT = 40;

/** Listens to all that is handed to the card. The answer tells the last of it, with times before `now` in milliseconds: an order that ended in the last moments before the loss, or never, is the one to look at. */
export function record(device: GPUDevice, clock = () => performance.now()): (now?: number) => string {
  const orders: Order[] = [], inside = new WeakMap<object, string>(), from = clock(); let many = 0;
  const begin = device.createCommandEncoder.bind(device), submit = device.queue.submit.bind(device.queue);
  device.createCommandEncoder = (d) => {
    const e = begin(d), names: string[] = [], compute = e.beginComputePass.bind(e), draw = e.beginRenderPass.bind(e), finish = e.finish.bind(e);
    e.beginComputePass = (p) => { names.push(`*${p?.label || '?'}`); return compute(p); }; e.beginRenderPass = (p) => { names.push(p.label || '?'); return draw(p); };
    e.finish = (f) => { const b = finish(f); inside.set(b, `${d?.label || 'unnamed'}[${names.join(' ')}]`); return b; }; return e;
  };
  device.queue.submit = (l) => {
    const all = [...l]; submit(all); many++; const o: Order = { what: all.map((b) => inside.get(b) ?? '?').join(' + '), at: clock(), done: 0, failed: false }; orders.push(o); while (orders.length > KEPT && orders[0].done && !orders[0].failed) orders.shift(); // one that has not ended stays, for the oldest of those is where the card stopped
    device.queue.onSubmittedWorkDone().then(() => { o.done = clock(); }, () => { o.done = clock(); o.failed = true; });
  };
  return (now = clock()) => {
    const ago = (t: number) => `${(now - t).toFixed(0)}`, late = orders.filter((o) => !o.done || o.failed || now - o.done < 50), before = orders.filter((o) => !late.includes(o)).slice(-2);
    return [`${((now - from) / 1000).toFixed(1)} s and ${many} orders after the start; * is compute, times in ms before the loss`, ...[...before, ...late.slice(0, 24)].map((o) => `given ${ago(o.at)}, ${o.failed ? 'failed' : o.done ? `ended ${ago(o.done)}` : 'never ended'}: ${o.what}`), ...(late.length > 24 ? [`and ${late.length - 24} more`] : [])].join('\n');
  };
}
