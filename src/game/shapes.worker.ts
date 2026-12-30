// Sculpts the bodies on other cores while the page loads the map. Makes the same people in the same order as Game does:
// one worker the player on the bike and off it, one the others on bikes, and two those on foot: `tops` what covers the upper body and `people` the rest.
import { BikeModel } from './bikeModel';
import { cyclist, kit, passer, TOWNIES, townie } from './passers';
import { dress } from './person';
import { record } from './sculpt';

const WALKERS = 9, RIDERS = 5;
const done = record(() => {
  if (self.name === 'me') { new BikeModel(); for (const over of [true, false]) dress([kit('#ffffff')], over); }
  else if (self.name === 'riders') { let first: BikeModel | undefined; for (let k = 0, n = 0; k < RIDERS; k++) { if (townie(k)) continue; const b = new BikeModel(first, 2, cyclist(n++)); first ??= b; } }
  else dress([...Array.from({ length: WALKERS }, (_, k) => passer(k)[0]), ...TOWNIES], self.name === 'tops');
});
(self as unknown as { postMessage(m: unknown, move: Transferable[]): void }).postMessage(done, done.flatMap(([, s]) => [s.pos.buffer, s.nor.buffer, s.idx.buffer] as ArrayBuffer[]));
