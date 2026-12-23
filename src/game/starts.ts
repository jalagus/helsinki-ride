// Places to start from: game coordinates and the compass bearing to set off in.
export const STARTS = [
  { id: 'metro', name: 'Lauttasaari metro', x: 41, z: -245, heading: 90 },
  { id: 'bridge', name: 'Lauttasaaren silta', x: 780, z: -480, heading: 75 },
  { id: 'katajaharju', name: 'Katajaharju', x: -1170, z: -950, heading: 0 },
  { id: 'myllykallio', name: 'Myllykallio', x: 330, z: -640, heading: 120 },
  { id: 'beach', name: 'Kasinonranta beach', x: -420, z: 290, heading: 90 },
  { id: 'vattuniemi', name: 'Vattuniemi', x: 340, z: 620, heading: 180 },
  { id: 'sarkiniemi', name: 'Särkiniemi', x: 140, z: 1050, heading: 0 },
  { id: 'marina', name: 'Heikkilänaukio harbour', x: 400, z: 120, heading: 180 },
] as const;
