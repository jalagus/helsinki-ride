// A tree changes from close model to model to picture as one: never a trunk whose leaves have gone already.
import { readFileSync } from 'node:fs';
import { grow } from '../src/world/crowns';
import { VARIANTS } from '../src/world/treeModels';

const source = readFileSync(new URL('../src/world/plants.ts', import.meta.url), 'utf8');
const number = (what: RegExp) => { const m = source.match(what); if (!m) throw new Error(`plants.ts no longer has ${what}`); return m.slice(1).map(Number); };

describe('trees that change with distance', () => {
  const kinds = VARIANTS.filter(([k]) => ['pine', 'spruce', 'birch', 'alder', 'leaf', 'apple'].includes(k)).flatMap(([k, n]) => Array.from({ length: n }, (_, i) => [k, i] as const));
  it.each(kinds)('%s %i has wood and leaves in one shape, the leaves up to its top', (kind, variant) => {
    const t = grow(kind, variant), crown = Math.max(...t.places.map((q) => q.p.y + q.y.y * q.s)); let top = 0;
    for (const g of [t.mid, t.wood]) { const soft = g.getAttribute('aSoft'), p = g.getAttribute('position'); let wood = 0; for (let i = 0; i < p.count; i++) if (soft.getX(i) < 0.5) { wood++; top = Math.max(top, p.getY(i)); } expect(wood).toBeGreaterThan(50); }
    expect(t.places.length).toBeGreaterThan(400); expect(crown).toBeGreaterThan(top * 0.95);
  });
  it('decides by the place of the tree alone how much of each look is shown', () => {
    // `at` is where the tree stands: the same for every corner of it, wood or leaf.
    expect(source).toMatch(/vec3 at = instanceMatrix\[3\]\.xyz/);
    for (const f of ['ownWay', 'shades', 'asPicture', 'asFine']) { const body = source.match(new RegExp(`float ${f}\\(vec3 at\\) \\{([^}]*)\\}`))?.[1]; expect(body, f).toBeTruthy(); expect(body).not.toMatch(/position|aSoft|vSoft|transformed|uv/i); }
    for (const [, how] of source.matchAll(/vShare = ([^;]+);/g)) expect(how.replace('SHARE', '')).not.toMatch(/position|aSoft|vSoft|transformed/);
  });
  it('fetches models further out than the last of them has become a picture', () => {
    const [low, spread] = number(/ownWay\(vec3 at\) \{ return ([\d.]+) \+ ([\d.]+)/), [from, to] = number(/asPicture\(vec3 at\).*?smoothstep\(s \* ([\d.]+), s \* ([\d.]+)/), [held, spare] = number(/\? swap \* ([\d.]+) \+ ([\d.]+) : 0/), [step] = number(/distanceTo\(eye\) > ([\d.]+)/);
    expect((low + spread) * to).toBeLessThanOrEqual(held); expect(spare).toBeGreaterThan(step);
    // And squares of pictures are drawn before the first tree in them turns into one.
    const [a, b] = number(/Math\.min\(swap \* ([\d.]+), shade \* [\d.]+\) \* ([\d.]+) - 57/); expect(a * b).toBeLessThanOrEqual(from * low + 1e-9);
  });
});
