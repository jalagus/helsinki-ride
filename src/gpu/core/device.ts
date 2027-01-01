// The graphics card: what it offers, chosen once at start and nowhere else. The floor is what WebGPU promises on every machine (default limits, no
// optional feature); more is used only where it is offered. `?gpu=1&floor` starts with the floor on any machine, `&without=float32-filterable,maxBufferSize`
// without single features, or with single limits as low as the standard allows: cards lack them one by one, too. `node tools/weak.mjs` goes through them all.
import { record } from './recorder';

/** Used where a machine has them. Each has a way without it. */
const WISHES = ['timestamp-query', 'indirect-first-instance', 'rg11b10ufloat-renderable', 'float32-filterable', 'shader-f16', 'subgroups'] as const;
type Wish = typeof WISHES[number];
/** The limits worth more than the floor, and the most that is any use. */
const MORE = { maxBufferSize: 2 ** 31, maxStorageBufferBindingSize: 2 ** 31 - 4, maxColorAttachmentBytesPerSample: 64, maxSampledTexturesPerShaderStage: 32, maxStorageBuffersPerShaderStage: 10 } as const;

export interface Card {
  device: GPUDevice; name: string; floor: boolean; has: ReadonlySet<Wish>; format: GPUTextureFormat;
  /** Drawn by the processor alone. */ slow: boolean;
  /** Bytes of one heap of shapes: what one binding may hold. */ heap: number;
  /** Is there room for motion as a picture of its own among the colour targets (40 bytes a sample)? Else it is worked out from depth. */ wide: boolean;
  /** For light that has no upper end. */ glow: GPUTextureFormat;
  /** Only in dev: the last orders, for when the card is lost (`recorder.ts`). */ last?: (now?: number) => string;
}

/** The card, or a reason why there is none. */
export async function openCard(floor: boolean, without: readonly string[] = []): Promise<Card | string> {
  if (!navigator.gpu) return 'this browser has no WebGPU';
  const lesser = without.includes('core-features-and-limits'), adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance', ...(lesser && { featureLevel: 'compatibility' }) });
  if (!adapter) return (await navigator.gpu.requestAdapter({ featureLevel: 'compatibility' })) ? 'this graphics card has only the compatibility level of WebGPU, which is not tried yet' : 'WebGPU finds no graphics card';
  const has = new Set<Wish>(floor ? [] : WISHES.filter((w) => adapter.features.has(w) && !without.includes(w))), requiredLimits: Record<string, number> = {};
  if (!floor) for (const [k, most] of Object.entries(MORE)) if (!without.includes(k)) requiredLimits[k] = Math.min(most, adapter.limits[k as keyof typeof MORE]);
  let device: GPUDevice; try { device = await adapter.requestDevice({ requiredFeatures: [...has] as GPUFeatureName[], requiredLimits }); } catch (e) { return `the graphics card refuses: ${(e as Error).message}`; }
  const { info } = adapter, last = import.meta.env.DEV && !new URLSearchParams(location.search).has('unrecorded') ? record(device) : undefined;
  // The same fault comes with every frame: each is told once.
  const told = new Set<string>(); device.addEventListener('uncapturederror', (e) => { const { message } = (e as GPUUncapturedErrorEvent).error; if (told.size > 30 || told.has(message)) return; told.add(message); console.error(`Shader Error: ${message}`); });
  const l = device.limits; return {
    device, last, name: [info.vendor, info.architecture, info.description].filter(Boolean).join(' '), floor, slow: info.isFallbackAdapter, has, format: navigator.gpu.getPreferredCanvasFormat(),
    heap: Math.min(l.maxStorageBufferBindingSize, l.maxBufferSize), wide: l.maxColorAttachmentBytesPerSample >= 40, glow: has.has('rg11b10ufloat-renderable') ? 'rg11b10ufloat' : 'rgba16float',
  };
}
