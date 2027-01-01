// The parts of the renderer. A new one gets a line here; its stage says when it runs, and within a stage this order counts.
import { around } from './maps/around';
import { flow } from './maps/flow';
import { ground } from './maps/ground';
import { lamps } from './maps/lamps';
import { lawns } from './maps/lawns';
import { open } from './maps/open';
import { streets } from './maps/streets';
import { tracks } from './maps/tracks';
import { paint } from './passes/paint';
import { light } from './passes/simple';
import type { Go, Part } from './part';
import { bounce, finish, haze, hollow } from './picture/part';
import { steady } from './picture/steady';
import { blades, grass } from './plants/grass';
import { woods } from './plants/woods';
import { behind, sky } from './sky/part';
import { air } from './air/air';
import { veils } from './air/veils';
import { top } from './water/top';
import { sea, waves } from './water/water';

export const PARTS: readonly ((go: Go) => Part)[] = [sky, paint, around, streets, lawns, tracks, ground, lamps, open, flow, woods, grass, blades, light, waves, top, hollow, bounce, sea, behind, air, haze, veils, steady, finish];
