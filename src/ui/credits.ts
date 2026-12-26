// Whose data the maps are made of. The licences ask for these to be shown in the game, not only in the README: add every new source to both (`ui.test.ts` compares them).
export interface Credit { name: string; what: string; licence: 'CC BY 4.0' | 'ODbL'; link: string }
export const LICENCES = { 'CC BY 4.0': 'https://creativecommons.org/licenses/by/4.0/', ODbL: 'https://opendatacommons.org/licenses/odbl/' } as const;
export const CREDITS: Credit[] = [
  { name: 'City of Helsinki', what: 'Base map, registers of buildings, trees, streets, green areas and habitats, elevation model 2021. Aerial photos for measuring.', licence: 'CC BY 4.0', link: 'https://hri.fi/' },
  { name: 'City of Espoo', what: 'Base map, registers of streets, parks and buildings, city model. Aerial photos for measuring.', licence: 'CC BY 4.0', link: 'https://kartat.espoo.fi/' },
  { name: 'National Land Survey of Finland', what: 'Contains data from the elevation model 2 m, 12/2026.', licence: 'CC BY 4.0', link: 'https://www.maanmittauslaitos.fi/en' },
  { name: 'HSY', what: 'Helsinki region canopy cover dataset 2024.', licence: 'CC BY 4.0', link: 'https://www.hsy.fi/' },
  { name: 'Natural Resources Institute Finland (Luke)', what: 'Multi-source national forest inventory 2023, made with the topographic database of the National Land Survey of Finland.', licence: 'CC BY 4.0', link: 'https://kartta.luke.fi/' },
  { name: 'OpenStreetMap contributors', what: 'Streets, paths, buildings and places.', licence: 'ODbL', link: 'https://www.openstreetmap.org/copyright' },
];
