/** What is kept of every point until it is lit, as `Kept` in lib/surface.wgsl: 32 bytes a point, which every machine has room for (four numbers in one of 32 bits cost half of what four bytes of colour do). */
export const matterTargets = (glow: GPUTextureFormat) => [['colour', 'rgba8unorm-srgb'], ['glow', glow], ['direction', 'r32uint'], ['matter', 'r32uint'], ['number', 'r32uint'], ['motion', 'rg16float']] as const satisfies readonly (readonly [string, GPUTextureFormat])[];
export const DEPTH: GPUTextureFormat = 'depth32float', LIT: GPUTextureFormat = 'rgba16float';
