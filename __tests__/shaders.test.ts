// Every shader of src/gpu, joined and compiled by a real browser with the bare floor of WebGPU: neither types nor other tests see a fault in WGSL.
import { existsSync } from 'node:fs';
import { joined, PROGRAMS, SOURCES } from '../src/gpu/core/shader';
import { LOOK, THING } from '../src/gpu/adapter';
import { matterTargets } from '../src/gpu/matter';
import { FRAME } from '../src/gpu/part';
import { ask, chrome } from './browser';

describe('shaders of the new graphics', () => {
  it('join their pieces, each once', () => {
    const { code, lines } = joined('a', { a: '#include "b"\n#include "c"\nmine', b: '#include "c"\nb', c: 'c' }); expect(code).toBe('c\nb\nmine'); expect(lines).toEqual(['c:1', 'b:2', 'a:3']);
    expect(() => joined('a', { a: '#include "gone"' })).toThrow('gone'); for (const p of PROGRAMS) expect(joined(p).code.length).toBeGreaterThan(0);
  });
  it('count the numbers of a frame, a thing and a look as the page does, and say so once', () => {
    const SIZE: Record<string, number> = { f32: 1, u32: 1, vec2f: 2, vec3f: 3, vec4f: 4, mat4x4f: 16 }, all = Object.values(SOURCES).join('\n').replace(/\/\/.*|\/\*[^]*?\*\//g, '');
    const numbers = (name: string) => [...all.matchAll(new RegExp(`struct ${name} \\{([^}]*)\\}`, 'g'))].map(([, body]) => [...body.matchAll(/:\s*(?:array<(\w+),\s*(\d+)>|(\w+))/g)].reduce((n, [, of, many, one]) => n + (of ? SIZE[of] * Number(many) : SIZE[one]), 0));
    expect([numbers('Frame'), numbers('Thing'), numbers('Look')]).toEqual([[FRAME], [THING], [LOOK]]);
  });
  /** Loops without a fixed end, or whose counter is set elsewhere than in their head: a card that never comes back takes the whole screen with it. */
  const endless = (code: string) => {
    const text = code.replace(/\/\/.*|\/\*[^]*?\*\//g, ''), wrong = [...text.matchAll(/\b(while|loop)\b/g)].map((m) => m[1]), split = (t: string, by: string) => { const out = ['']; let deep = 0; for (const c of t) { deep += c === '(' ? 1 : c === ')' ? -1 : 0; if (c === by && !deep) out.push(''); else out[out.length - 1] += c; } return out.map((x) => x.trim()); };
    /** Where the bracket that opens at `from` is closed. */ const closed = (from: number) => { let deep = 0, i = from; do { deep += '({'.includes(text[i]) ? 1 : ')}'.includes(text[i]) ? -1 : 0; i++; } while (deep && i < text.length); return i; };
    const fixed = (t: string): boolean => /^-?\d+(\.\d*)?[uif]?$/.test(t) || /^[A-Z][A-Z_\d]*$/.test(t) || /^u32\([A-Z]+\.[xyz]\)$/.test(t) || (/^min\(.*\)$/.test(t) && split(t.slice(4, -1), ',').some(fixed));
    for (const m of text.matchAll(/\bfor \(/g)) {
      const from = m.index + 4, to = closed(from), head = text.slice(from + 1, to - 1), [first, until, step] = split(head, ';'), name = /^var (\w+) = -?[\d.]+u?$/.exec(first)?.[1], body = text.slice(to, text[to + 1] === '{' ? closed(to + 1) : text.indexOf(';', to));
      const up = step === `${name}++` || step === `${name} += 1.0`, end = until.split('&&').some((u) => { const c = /^(\w+) (<=?|>=?) (.*)$/.exec(u.trim()); return c?.[1] === name && c![2].startsWith(up ? '<' : '>') && fixed(c![3]); });
      if (!name || !(up || step === `${name}--`) || !end || new RegExp(`(?<![.\\w])${name}\\s*([-+*/]?=(?!=)|\\+\\+|--)`).test(body)) wrong.push(head);
    } return wrong;
  };
  it('end every loop after a fixed number of rounds', () => {
    for (const bad of ['for (var i = 0; i < how.many; i++) { }', 'for (var i = 0; i < 4; i++) { i = 0; }', 'for (var i = 0; i > 4; i++) { }', 'for (var i = 0; i < max(n, 4); i++) { }', 'loop { }', 'while (a) { }']) expect(endless(bad)).toHaveLength(1);
    for (const good of ['for (var i = 0; i < min(i32(a.b), MANY); i++) { x += i; }', 'for (var i = 2; i >= 0; i--) { s.i = 1; }', 'for (var i = 0; i < 9 && near; i++) { if (i == 0) { continue; } }']) expect(endless(good)).toEqual([]);
    expect(Object.entries(SOURCES).flatMap(([name, code]) => endless(code).map((l) => `${name}: ${l}`))).toEqual([]);
  });
  it.skipIf(!existsSync(chrome))('compile', async () => {
    const all = Object.fromEntries(PROGRAMS.map((p) => [p, joined(p, SOURCES).code]));
    const found = await ask(`(async () => { const a = await navigator.gpu?.requestAdapter(); if (!a) return null; const d = await a.requestDevice(), out = []; for (const [n, code] of Object.entries(${JSON.stringify(all)})) { const { messages } = await d.createShaderModule({ code }).getCompilationInfo(); for (const m of messages) if (m.type === 'error') out.push([n, m.lineNum, m.message]); } return out; })()`) as [string, number, string][] | null;
    if (!found) { console.warn('No graphics card for WebGPU here: the shaders were not compiled.'); return; } expect(found.map(([n, l, m]) => `${joined(n).lines[l - 1]}: ${m}`)).toEqual([]);
  }, 60_000);
  it.skipIf(!existsSync(chrome))('write no more for a point than every machine takes', async () => {
    const all = (['rg11b10ufloat', 'rgba16float'] as const).map((glow) => matterTargets(glow).map(([, format]) => format));
    const found = await ask(`(async () => { const a = await navigator.gpu?.requestAdapter(); if (!a) return null; const d = await a.requestDevice({ requiredFeatures: a.features.has('rg11b10ufloat-renderable') ? ['rg11b10ufloat-renderable'] : [] }), out = []; for (const f of ${JSON.stringify(all)}) { if (f.includes('rg11b10ufloat') && !d.features.has('rg11b10ufloat-renderable')) continue; const module = d.createShaderModule({ code: 'struct O {' + f.map((x, i) => '@location(' + i + ') a' + i + ': ' + (x.endsWith('uint') ? 'u32' : 'vec4f') + ',').join('') + '} @vertex fn v() -> @builtin(position) vec4f { return vec4f(0); } @fragment fn f() -> O { var o: O; return o; }' }); d.pushErrorScope('validation'); d.createRenderPipeline({ layout: 'auto', vertex: { module }, fragment: { module, targets: f.map((format) => ({ format })) } }); const e = await d.popErrorScope(); if (e) out.push(e.message); } return [d.limits.maxColorAttachmentBytesPerSample, out]; })()`) as [number, string[]] | null;
    if (found) expect(found).toEqual([32, []]);
  }, 60_000);
});
