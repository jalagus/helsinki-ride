// What the game asks of whoever draws the picture. Knows neither WebGL nor WebGPU. It grows part by part with `src/gpu/`: only what is really used stands here. See docs/webgpu.md.
import type * as THREE from 'three';
import type { Fields, Frame } from './frame';

export type { Fields, Frame } from './frame';

export interface Drawing {
  readonly name: 'webgpu';
  /** Stands where the game expects WebGL's renderer: it draws nothing, and holds no graphics memory. */
  readonly instead: THREE.WebGLRenderer;
  /** Points of the picture as it is drawn, and as it is shown. */
  resize(w: number, h: number, outW: number, outH: number): void;
  frame(f: Frame): void;
  /** How full the memory for shapes is, 1 being all of it: far blocks go before it is. */
  full?(): number;
  /** Told of a part of the world before it is shown, whose shapes have been sent; it may be shown once this resolves. */
  ahead?(o: THREE.Object3D): Promise<void>;
  /** Is there no WebGL beside it? Then what only that reads need not be made. */ readonly alone?: boolean;
  /** Hears of the maps drawn or worked out from the world. */
  readonly fields?: Fields;
  /** Resolves when the card has drawn all it was given so far. */
  done(): Promise<unknown>;
  /** The card as it names itself, and whether it is only the processor that draws. */
  readonly card: { name: string; slow: boolean };
  /** Milliseconds by pass, where the card tells them, and what is held and drawn. */
  times(): Record<string, number>;
  /** Called when the graphics card has dropped everything. */
  onLost?: () => void;
  dispose(): void;
}
