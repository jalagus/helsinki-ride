// A place in the game that someone finds wrong: where it is, how it was looked at, and what they say about it. The picture is kept beside it.
export interface Spot {
  /** Also the name of its files: the time it was reported. */
  id: string;
  /** 'world', or for older reports the sheet in whose metres they are. */
  area: string; street: string | null; walking: boolean;
  /** Where the player is and faces, in metres (x east, z south, y up). */
  x: number; y: number; z: number; heading: number;
  /** The camera: `turn` as headings are, `tilt` upwards, both in radians; `fov` in degrees from top to bottom. */
  camera: { x: number; y: number; z: number; turn: number; tilt: number; fov: number };
  /** Where the middle of the picture meets the ground, if it does within 400 m. Something may stand in front of it. */
  ground: [number, number] | null;
  /** The same view for `tools/look.mjs`. */
  look: number[];
  hour: number; quality: string; screen: [number, number]; version: string;
  note?: string;
  /** What came of it, once someone has looked into it. */
  outcome?: 'fixed' | 'no fault'; answer?: string;
}
export const ID = /^\d{8}-\d{6}-\d{3}$/;
/** 20261227-221503-042 */
export const idOf = (t: Date) => { const s = t.toISOString().replace(/[-:]/g, ''); return `${s.slice(0, 8)}-${s.slice(9, 15)}-${s.slice(16, 19)}`; };
export const timeOf = (id: string) => new Date(id.replace(/^(\d{4})(\d\d)(\d\d)-(\d\d)(\d\d)(\d\d)-(\d{3})$/, '$1-$2-$3T$4:$5:$6.$7Z'));

interface V { x: number; y: number; z: number }
const REACH = 400, AIM = 20;
const cm = (v: number) => Math.round(v * 100) / 100, fine = (v: number) => Math.round(v * 10000) / 10000;

/** What the camera sees, from where it is and which way it looks (a direction of length 1). `ground` is the height of the ground at a place. */
export function viewOf(at: V, to: V, fov: number, hour: number, ground: (x: number, z: number) => number): Pick<Spot, 'camera' | 'ground' | 'look'> {
  let hit: Spot['ground'] = null;
  for (let d = 0.5; d < REACH; d += Math.max(0.25, d * 0.01)) { const x = at.x + to.x * d, z = at.z + to.z * d; if (at.y + to.y * d < ground(x, z)) { hit = [cm(x), cm(z)]; break; } }
  const x = at.x + to.x * AIM, z = at.z + to.z * AIM;
  return {
    camera: { x: cm(at.x), y: cm(at.y), z: cm(at.z), turn: fine(Math.atan2(to.x, to.z)), tilt: fine(Math.asin(Math.max(-1, Math.min(1, to.y)))), fov: cm(fov) }, ground: hit,
    look: [at.x, at.z, at.y - ground(at.x, at.z), x, z, at.y + to.y * AIM - ground(x, z), hour, fov].map(cm),
  };
}

/** A new issue on GitHub with everything but the picture, which no link can carry. */
export function issueOf(s: Spot): string {
  const title = `Spot: ${s.street ?? 'off the road'}${s.area === 'world' ? '' : `, ${s.area}`} (${Math.round(s.x)}, ${Math.round(s.z)})`;
  const body = `${s.note || 'What is wrong here?'}\n\n(Drop the picture ${s.id}.jpg here.)\n\n\`\`\`json\n${JSON.stringify(s, null, 1)}\n\`\`\`\n`;
  return `https://github.com/jalagus/helsinki-ride/issues/new?title=${encodeURIComponent(title)}&body=${encodeURIComponent(body)}`;
}
