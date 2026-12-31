// Moves focus between a menu's controls with the arrow keys or the Ride's arrow pad.
import { useEffect, useRef } from 'react';
import { useBike } from '../bike/BikeContext';

const FOCUSABLE = 'button:not(:disabled), input, select, summary, [tabindex="0"]';

/** Bluetooth buttons are no keys to the browser, so after a click it would not show the focus they move. `styles.css` shows it while this mark is on the page. */
const mark = (on: boolean) => document.documentElement.toggleAttribute('data-nav', on);

const isRange = (e: Element | null): e is HTMLInputElement => !!e?.matches?.('input[type=range]');
/** There, left and right move between the letters. */
const isText = (e: Element | null) => !!e?.matches?.('input[type=text]');
/** What an arrow key does to a slider. The event tells React. */
const nudge = (e: HTMLInputElement, by: number) => { if (by > 0) e.stepUp(); else e.stepDown(); e.dispatchEvent(new Event('input', { bubbles: true })); };
const HOLD_MS = 400, EACH_MS = 60; // a slider runs on while the button is held

export function useMenuNav(onBack?: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  const back = useRef(onBack);
  const { onPad } = useBike();
  useEffect(() => { back.current = onBack; }, [onBack]);

  useEffect(() => {
    const items = () => [...(ref.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? [])].filter((e) => e.checkVisibility({ visibilityProperty: true }));
    const move = (dx: number, dy: number) => {
      mark(true);
      const all = items(), now = document.activeElement as HTMLElement | null;
      if (!now || !all.includes(now)) { all[0]?.focus(); return; }
      // Nearest control in that direction, judged by where things are on screen.
      const a = now.getBoundingClientRect(), cx = a.left + a.width / 2, cy = a.top + a.height / 2;
      let best: HTMLElement | null = null, score = Infinity;
      for (const el of all) {
        if (el === now) continue;
        const b = el.getBoundingClientRect(), x = b.left + b.width / 2 - cx, y = b.top + b.height / 2 - cy;
        const along = x * dx + y * dy;
        if (along < 4) continue;
        // Sideways it is the gap between them that counts; how far apart they start only settles a tie.
        const gap = dx ? Math.max(0, b.top - a.bottom, a.top - b.bottom) : Math.max(0, b.left - a.right, a.left - b.right), s = along + gap * 2 + Math.abs(dx ? b.top - a.top : b.left - a.left) * 0.2;
        if (s < score) { score = s; best = el; }
      }
      if (best) { best.focus(); best.scrollIntoView({ block: 'nearest' }); }
      else if (dy) now.closest('.panel')?.scrollBy({ top: dy * 140 }); // nothing more to choose, but maybe more to read
    };
    // The map moves by itself with arrows and pad while it is chosen: only going back is left to the menu.
    const steered = () => (document.activeElement as HTMLElement | null)?.dataset?.steered !== undefined;
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { if (back.current) { e.preventDefault(); back.current(); } return; }
      const d = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[e.key];
      if (!d || steered() || ((isRange(e.target as Element) || isText(e.target as Element)) && d[0])) return;
      e.preventDefault();
      move(d[0], d[1]);
    };
    const pointed = (e: PointerEvent) => { if (e.type === 'pointerdown' || e.movementX || e.movementY) mark(false); };
    window.addEventListener('keydown', key); window.addEventListener('pointerdown', pointed); window.addEventListener('pointermove', pointed);
    let held: ReturnType<typeof setTimeout> | undefined;
    const slide = (e: HTMLInputElement, by: number, wait: number) => { nudge(e, by); held = setTimeout(() => { if (document.activeElement === e) slide(e, by, EACH_MS); }, wait); };
    const off = onPad((b, down) => {
      if (b === 'left' || b === 'right') clearTimeout(held);
      if (!down) return;
      const now = document.activeElement; if (steered() && b !== 'b') { mark(true); return; }
      if ((b === 'left' || b === 'right') && isRange(now) && ref.current?.contains(now)) { mark(true); slide(now, b === 'right' ? 1 : -1, HOLD_MS); }
      else if (b === 'up') move(0, -1); else if (b === 'down') move(0, 1); else if (b === 'left') move(-1, 0); else if (b === 'right') move(1, 0);
      else if (b === 'a') (document.activeElement as HTMLElement | null)?.click();
      else if (b === 'b') back.current?.();
    });
    ref.current?.querySelector<HTMLElement>('[data-first]')?.focus({ preventScroll: true });
    return () => { window.removeEventListener('keydown', key); window.removeEventListener('pointerdown', pointed); window.removeEventListener('pointermove', pointed); clearTimeout(held); off(); };
  }, [onPad]);
  return ref;
}
