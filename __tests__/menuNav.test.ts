// Moving through a menu with the buttons on the handlebar, over stand-ins for its controls.
import { createElement, useLayoutEffect } from 'react';
import { afterEach, beforeEach, vi } from 'vitest';
import type { PadButton } from '../src/ble/zwiftController';
import { useMenuNav } from '../src/ui/useMenuNav';
import { stage } from './stage';

const pads = new Set<(b: PadButton, down: boolean) => void>();
vi.mock('../src/bike/BikeContext', () => { const bike = { onPad: (f: (b: PadButton, down: boolean) => void) => { pads.add(f); return () => { pads.delete(f); }; } }; return { useBike: () => bike }; });

let page: ReturnType<typeof stage>;
class Control extends EventTarget {
  value = 70; clicks = 0;
  constructor(public name: string, private x: number, private y: number, private slider = false) { super(); }
  matches() { return this.slider; }
  checkVisibility() { return true; }
  closest() { return null; }
  scrollIntoView() {}
  click() { this.clicks++; }
  focus() { page.doc.activeElement = this; }
  getBoundingClientRect() { return { left: this.x, right: this.x + 100, top: this.y, bottom: this.y + 30, width: 100, height: 30 }; }
  stepUp() { this.value = Math.min(100, this.value + 5); }
  stepDown() { this.value = Math.max(0, this.value - 5); }
}
const back = vi.fn(), top = new Control('top', 0, 0), sound = new Control('sound', 0, 50, true), night = new Control('night', 200, 50), all = [top, sound, night];
const menu = { querySelectorAll: () => all, querySelector: () => top, contains: (e: unknown) => all.includes(e as Control) } as unknown as HTMLDivElement;
function Menu() { const navRef = useMenuNav(back); useLayoutEffect(() => { navRef.current = menu; }, [navRef]); return null; }
const pad = (b: PadButton, ms = 50) => { pads.forEach((f) => f(b, true)); vi.advanceTimersByTime(ms); pads.forEach((f) => f(b, false)); };
const focus = () => (page.doc.activeElement as Control).name;

beforeEach(async () => { vi.useFakeTimers(); sound.value = 70; page = stage(); await page.show(createElement(Menu)); });
afterEach(async () => { await page.end(); vi.useRealTimers(); vi.unstubAllGlobals(); });

it('starts on the first button, moves, presses and goes back', () => {
  expect(focus()).toBe('top'); pad('down'); expect(focus()).toBe('sound'); pad('up'); expect(focus()).toBe('top');
  pad('a'); expect(top.clicks).toBe(1); pad('b'); expect(back).toHaveBeenCalledTimes(1);
});

it('moves a slider sideways, tells React, and keeps the focus on it', () => {
  const heard = vi.fn(); sound.addEventListener('input', heard); pad('down');
  pad('right'); expect(sound.value).toBe(75); pad('left'); pad('left'); expect(sound.value).toBe(65); expect(heard).toHaveBeenCalledTimes(3); expect(focus()).toBe('sound');
  pad('right', 700); expect(sound.value).toBeGreaterThan(80); const v = sound.value; vi.advanceTimersByTime(2000); expect(sound.value).toBe(v); // runs on while held, and only then
});

it('stops a held slider when the menu closes', async () => { pad('down'); pads.forEach((f) => f('left', true)); await page.end(); vi.advanceTimersByTime(3000); expect(sound.value).toBe(65); expect(pads.size).toBe(0); });
