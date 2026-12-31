// Shaders are WGSL in files of their own, joined by lines like `#include "lib/view.wgsl"`. Each file is taken once, however often it is asked for. `#unless moved "lib/unmoved.wgsl"` takes a file only if the program itself has no `fn moved(`: so a kind may leave out what most do alike.

const files = import.meta.glob('../**/*.wgsl', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
/** All files, by their path within `src/gpu/`. */
export const SOURCES: Readonly<Record<string, string>> = Object.fromEntries(Object.entries(files).map(([k, v]) => [k.replace(/^\.\.\//, ''), v]));
/** Those that are programs by themselves, not pieces for others. */
export const PROGRAMS = Object.keys(SOURCES).filter((k) => !k.startsWith('lib/') && /@(compute|vertex|fragment)\b|#include "lib\/kind\.wgsl"/.test(SOURCES[k]));

/** The whole text of a program. `lines` tells for each line where it comes from. */
export function joined(name: string, from: Readonly<Record<string, string>> = SOURCES): { code: string; lines: string[] } {
  const seen = new Set<string>(), out: string[] = [], lines: string[] = [];
  const take = (file: string, by: string) => {
    if (seen.has(file)) return; seen.add(file); const text = from[file]; if (text === undefined) throw new Error(`${by} wants ${file}, which is not there`);
    text.split('\n').forEach((l, i) => { const m = /^\s*#(?:include|unless\s+(\w+))\s+"([^"]+)"/.exec(l); if (m) { if (!m[1] || !from[name]?.includes(`fn ${m[1]}(`)) take(m[2], file); } else { out.push(l); lines.push(`${file}:${i + 1}`); } });
  };
  take(name, 'someone'); return { code: out.join('\n'), lines };
}

/** A program on the card. What the compiler finds goes to the console with the line it means, beginning with "Shader Error", on which tools/look.mjs fails. */
export function program(device: GPUDevice, name: string): GPUShaderModule {
  const { code, lines } = joined(name), m = device.createShaderModule({ label: name, code });
  void m.getCompilationInfo().then(({ messages }) => { for (const { type, lineNum, message } of messages) if (type === 'error') console.error(`Shader Error: ${lines[lineNum - 1] ?? name}: ${message}\n${code.split('\n')[lineNum - 1] ?? ''}`); });
  return m;
}
