// Runs components without a browser: just enough of a page for React to mount something that draws nothing.
import { act, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';

export function stage() {
  const doc = Object.assign(new EventTarget(), { nodeType: 9, visibilityState: 'visible', activeElement: null as unknown, documentElement: { toggleAttribute: () => false } });
  const box = Object.assign(new EventTarget(), { nodeType: 1, nodeName: 'DIV', tagName: 'DIV', namespaceURI: 'http://www.w3.org/1999/xhtml', ownerDocument: doc, textContent: '' });
  const win = Object.assign(new EventTarget(), { document: doc, HTMLIFrameElement: class {} });
  vi.stubGlobal('document', doc); vi.stubGlobal('window', win); vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const root = createRoot(box as unknown as Element);
  return { doc, win, show: (what: ReactNode) => act(async () => root.render(what)), end: () => act(async () => root.unmount()) };
}
