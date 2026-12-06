import zones from './campaignZones.json' with {type: 'json'};

const zoneNames = new Map(Object.entries(zones).map(([id, name]) => [id.toLowerCase(), name.toLowerCase()]));

export function zoneMatches(expected: string, actual: string): boolean {
  const observed = actual.trim().toLowerCase();
  if (!observed) return false;
  return expected.split('|').some(option => {
    const alias = option.trim().toLowerCase();
    return alias === observed || zoneNames.get(alias) === observed || zoneNames.get(observed) === alias;
  });
}
