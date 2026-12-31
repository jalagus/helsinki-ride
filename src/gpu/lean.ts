// How large the largest pictures and lists are, by quality. Low and Medium run on machines where the card shares 8 GB with everything else, and draw fewer points: there the finest copy of a picture is left out where nobody could see it.
import type { Frame } from '../draw/frame';

/** `sky`: points round the whole sky; `surfaces`, `trees`, `leaves`: without their finest copy, `trees` only for which way their leaves face: with colours half as fine crowns turn into blobs, for on Low the pictures begin some 17 m off, where a tree is as high as they are or higher; `leaves` stands for the plates of signs, too; `bars`: those thinner than a point say how far off they are, or in motion the blending of frames wipes them out with the water behind: at few points that begins close by; `melts`: where a tree begins to change into its picture, as a share of the distance at which it has (1.04): on Low that is so near that trees along the road were always changing, and two layers of grain that pass by quickly are a smear; now it takes a metre of road; `lists`: bytes for corners written out, beyond which clusters are drawn one by one, which looks the same; `page`: bytes of one heap of shapes. */
export interface Lean { sky: number; surfaces: boolean; trees: boolean; leaves: boolean; bars: boolean; melts: number; lists: number; page: number }
const MB = 2 ** 20, FULL: Lean = { sky: 6144, surfaces: false, trees: false, leaves: false, bars: false, melts: 0.82, lists: Infinity, page: 256 * MB };
const BY: Record<Frame['quality'], Lean> = {
  low: { sky: 3072, surfaces: true, trees: true, leaves: true, bars: true, melts: 0.98, lists: 64 * MB, page: 64 * MB },
  medium: { sky: 4608, surfaces: true, trees: true, leaves: true, bars: true, melts: 0.82, lists: 128 * MB, page: 128 * MB }, high: FULL, ultra: FULL,
};
/** Seconds a quality must have held before pictures are made smaller for it: while the game looks for the right one, it goes through several. Larger ones are made at once. */
const HOLDS = 10;

export class Leaning {
  now: Lean; private want: Lean; private since = 0;
  /** `off`: with `?gpu=1&full` everything is as on High, to compare. `quality`: if it is known already. */
  constructor(private off = false, quality: Frame['quality'] = 'high') { this.now = this.want = off ? FULL : BY[quality]; }
  follow(quality: Frame['quality'], seconds: number) {
    const want = this.off ? FULL : BY[quality]; if (want !== this.want) { this.want = want; this.since = seconds; }
    if (want !== this.now && (want === FULL || seconds - this.since > HOLDS)) this.now = want;
  }
}
