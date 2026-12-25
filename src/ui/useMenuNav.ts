// Moves focus between a menu's controls with the arrow keys or the Ride's arrow pad.
import { useEffect, useRef } from 'react';
import { useBike } from '../bike/BikeContext';

const FOCUSABLE = 'button:not(:disabled), input, select, summary, [tabindex="0"]';

export function useMenuNav(onBack?: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  const back = useRef(onBack);
  const { onPad } = useBike();
  useEffect(() => { back.current = onBack; }, [onBack]);

  useEffect(() => {
    const items = () => [...(ref.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? [])].filter((e) => e.checkVisibility());
    const move = (dx: number, dy: number) => {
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
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { if (back.current) { e.preventDefault(); back.current(); } return; }
      const d = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[e.key];
      const range = (e.target as HTMLElement).matches?.('input[type=range]');
      if (!d || (range && d[0])) return;
      e.preventDefault();
      move(d[0], d[1]);
    };
    window.addEventListener('keydown', key);
    const off = onPad((b, down) => {
      if (!down) return;
      if (b === 'up') move(0, -1); else if (b === 'down') move(0, 1); else if (b === 'left') move(-1, 0); else if (b === 'right') move(1, 0);
      else if (b === 'a') (document.activeElement as HTMLElement | null)?.click();
      else if (b === 'b') back.current?.();
    });
    ref.current?.querySelector<HTMLElement>('[data-first]')?.focus({ preventScroll: true });
    return () => { window.removeEventListener('keydown', key); off(); };
  }, [onPad]);
  return ref;
}
