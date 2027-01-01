// What a material is, by name: the one thing the world's builders tell whoever draws them. Knows neither WebGL nor WebGPU. See docs/webgpu.md, "Kinds".
import type * as THREE from 'three';

/** One kind is one way of shading. A kind has rows, which differ in numbers only. `bark` is a branch of `leaf`: a tree is one mesh with both. */
export const KINDS = ['plain', 'ground', 'facade', 'prop', 'leaf', 'bark', 'treePicture', 'grass', 'reed', 'cloth', 'skin', 'hair', 'bird', 'carPaint', 'carPart', 'tram', 'sign', 'mat', 'platform', 'roughLand', 'roughHouse', 'farShore', 'rail', 'decal', 'glass', 'water', 'wire', 'cone', 'halo',
  'roughTree', 'flower', 'hedge', 'person', 'figure', 'signal', 'boat', 'sky', 'unseen'] as const;
export type Kind = typeof KINDS[number];

/** What the bits of `flags` mean, by kind. A kind that is not here has none. */
export const FLAG = {
  /** `light`: its colour times that of the instance is light itself, unlit and past the film curve's reach; `night`: `own` is light it gives, times the street lamps (`Look.lamps`); `film`: a thin film on it shimmers. */
  plain: { light: 1, night: 2, film: 4 },
  /** `world`: heights are the world's, so no splashes from the ground up; `afloat`: rises and rolls with the water; `bars`, `veil`: the two halves of a thin thing, see `thinMeshes`; `home`: not drawn within `live.uEye` of a bicycle's place. */
  prop: { world: 1, afloat: 2, bars: 4, veil: 8, home: 16 },
  rail: { bars: 4, veil: 8 }, // as for props: `thinMeshes` marks both
  /** `fine`: the finer model, seen near by; `twigs`: leaves whose places come from the table. */
  leaf: { fine: 1, twigs: 2 },
  bird: { gull: 1 },
  /** `rolls`: wheels turn, plates have letters, lamps are lit (`aRoll`); `painted`: colours of paint and saddle from the instance; `worn`: weathered metal of monuments. */
  carPart: { rolls: 1, painted: 2, worn: 4 },
  tram: { end: 1, pane: 2 },
  /** `plate`: cut out, bare aluminium behind, held back at night; `lit`: shines by `aGlow` times the street lamps; `on`: always lit. */
  sign: { plate: 1, lit: 2, on: 4 },
  decal: { instanced: 1 },
  /** Tinted by the colour of its corners, and what it mirrors is added, not blended. */
  glass: { tinted: 1 },
  figure: { passenger: 1 },
  /** Set by whoever draws, for someone whose head only casts a shadow: the player on foot. */
  person: { headless: 1 },
} as const;
/** What `layer` picks where one kind has several patterns. */
export const LAYER = {
  mat: { line: 0, turf: 1, dyed: 2, rubber: 3, pitch: 4 }, platform: { paving: 0, concrete: 1, wood: 2, poolside: 3 }, decal: { contact: 0, ruts: 1 },
  water: { pond: 0, pool: 1, brook: 2, tiled: 3 }, wire: { welded: 0, net: 1, orange: 2 }, roughLand: { map: 0, beyond: 1, bridge: 2 }, cloth: { jersey: 0, bib: 1, tape: 2, sock: 3, shoe: 4, bottle: 5 },
} as const;

/** What differs within a kind. `own` holds numbers only that kind knows; what they are stands in docs/webgpu.md, "Kinds". */
export interface Row {
  colour?: string; rough?: number; metal?: number; layer?: number; flags?: number; own?: number[];
  /** Numbers and pictures that others change while the game runs: the holders themselves, to be read for each picture. */
  live?: Record<string, { readonly value: unknown }>;
  /** A picture it paints with that is not the material's `map`. */ picture?: THREE.Texture | null;
  /** Its colour or glow changes while the game runs: ask `kindOf` again for each picture. */
  moves?: boolean;
}
/** A row with what the material itself says: read when asked, so never out of step with it. */
export interface Full extends Row {
  colour: string; rough: number; metal: number; flags: number;
  /** Light it gives, linear. */ glow: [number, number, number];
  /** Clear varnish and its roughness; nap of cloth. */ coat: [number, number]; sheen: number;
  /** 1 unless it is glass or water. */ alpha: number; /** Both sides of its faces are seen. */ both: boolean;
  /** Its own picture, if it has one. */ picture: THREE.Texture | null;
}

/** Say what a material is, once, where it is made. Copies of it (`clone`) stay what it was. Colour, roughness, metal, glow and varnish need no telling. */
export function named<M extends THREE.Material>(m: M, kind: Kind, row: Row = {}): M { m.userData.kind = kind; m.userData.row = row; return m; }
/** The same material with more flags, for who changes one made elsewhere. */
export function flagged<M extends THREE.Material>(m: M, flags: number, live?: Row['live']): M { const { row } = m.userData as { row?: Row }; m.userData.row = { ...row, flags: (row?.flags ?? 0) | flags, ...(live && { live: { ...row?.live, ...live } }) }; return m; }

export function kindOf(m: THREE.Material): { kind: Kind; row: Full } | null {
  const { kind, row } = m.userData as { kind?: Kind; row?: Row }; if (!kind) return null;
  const { color, roughness = 1, metalness = 0, emissive, emissiveIntensity = 1, clearcoat = 0, clearcoatRoughness = 0, sheen = 0, map } = m as Partial<THREE.MeshPhysicalMaterial>;
  return { kind, row: { colour: color ? `#${color.getHexString()}` : '#ffffff', rough: roughness, metal: metalness, flags: 0, glow: emissive ? [emissive.r * emissiveIntensity, emissive.g * emissiveIntensity, emissive.b * emissiveIntensity] : [0, 0, 0], coat: [clearcoat, clearcoatRoughness], sheen, alpha: m.transparent ? m.opacity : 1, both: m.side === 2, picture: map ?? null, ...row } };
}
