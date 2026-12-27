// Kinds of surface and material the facade shader in buildings.ts knows. `timber` is bare grey wood; its grain runs along the second wall coordinate.
export const STYLE = { plain: 0, home: 1, work: 2, shop: 3, roof: 4, tile: 5, balcony: 6, metal: 7, glazed: 8, sheet: 9, timber: 10 };
/** `cast` is bare concrete from the sixties, marked by its boards; the fourth wall coordinate is the height of the edge that rain runs down from (`pane` and `beam` in shapes.ts give it). */
export const TEXTURE = { plaster: 0, brick: 1, concrete: 2, wood: 3, metal: 4, stone: 2, glass: 4, render: 5, pebble: 6, rock: 7, copper: 4, glassy: 8, cast: 10 } as Record<string, number>;
