// Grows some of the trees; see treesAhead.ts.
import { grow } from './crowns';
import type { Kind } from './treeModels';
import { flat, type TreeJob, type TreePart } from './treesAhead';

const page = self as unknown as { onmessage: ((e: MessageEvent<TreeJob>) => void) | null; postMessage(m: TreePart, move: Transferable[]): void };
page.onmessage = ({ data }) => {
  for (const [name, variant] of data) { const tree = flat(grow(name as Kind, variant)); page.postMessage({ name: `${name} ${variant}`, tree }, [tree.table.buffer as ArrayBuffer, ...[tree.mid, tree.wood].flatMap((g) => [...g.at.map((a) => a[1].buffer as ArrayBuffer), g.index!.buffer as ArrayBuffer])]); }
};
