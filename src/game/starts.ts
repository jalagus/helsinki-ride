// Places to start from: game coordinates and the compass bearing to set off in. Where there is a `walk`, the menu shows someone on foot there.
export const STARTS = [
  { id: 'metro', name: 'Lauttasaari metro', about: 'Streets and shops', x: 41, z: -245, heading: 90 },
  { id: 'bridge', name: 'Lauttasaaren silta', about: 'The bridge to the city', x: 780, z: -480, heading: 75 },
  { id: 'katajaharju', name: 'Katajaharju', about: 'Quiet north-west', x: -1170, z: -950, heading: 0 },
  { id: 'kotkavuori', name: 'Kotkavuori', about: 'Up to the bare rock', x: 330, z: -640, heading: 120 },
  { id: 'beach', name: 'Kasinonranta', about: 'Beach and sea views', path: true, x: -420, z: 290, heading: 270,
    walk: { way: [[-417, 257], [-428, 252], [-440, 246.6], [-452, 243], [-466, 241.4], [-480, 241.2], [-493, 241], [-505, 243]], bike: [-446, 236, -1.9] } },
  { id: 'vattuniemi', name: 'Vattuniemi', about: 'Southern city blocks', x: 340, z: 620, heading: 180 },
  { id: 'sarkiniemi', name: 'Särkiniemi', about: 'The southern tip', x: 140, z: 1050, heading: 0 },
  { id: 'marina', name: 'Heikkilänaukio', about: 'Boats and harbour', x: 400, z: 120, heading: 180 },
] as const;
