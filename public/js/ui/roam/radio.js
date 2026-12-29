// Radio stations: each is one of the generative moods in audio/music.js; "auto" follows the region you are in.
export const STATIONS = [
  { id: 'auto', name: 'Valmora Local' }, { id: 'alps', name: 'High Signal' }, { id: 'glacier', name: 'Blue Hour' }, { id: 'meadow', name: 'Cowbell Drive' },
  { id: 'coast', name: 'Salt Breeze' }, { id: 'city', name: 'Quayside Late' }, { id: 'canyon', name: 'Red Dust' }, { id: 'aurora', name: 'Northern Static' }, { id: 'volcano', name: 'Loud Rock' }, { id: 'off', name: 'Radio off' },
];
const RULES = [[/glaci|ice/i, 'glacier'], [/alp|peak|pass|high|summit/i, 'alps'], [/city|harbo?u?r|port|quay/i, 'city'], [/canyon|desert|dry|red/i, 'canyon'], [/coast|sea|beach|cliff/i, 'coast'], [/forest|pine|wood/i, 'fjord'], [/lake|town|old/i, 'blossom'], [/vine|farm|hill|meadow/i, 'meadow']];
export function stationMood(id, region) {
  if (id === 'off') return null;
  if (id !== 'auto') return id;
  const t = `${region?.id || ''} ${region?.name || ''}`;
  return RULES.find(([r]) => r.test(t))?.[1] || 'meadow';
}
