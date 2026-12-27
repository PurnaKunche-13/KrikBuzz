export const cricketMode = () =>
  process.env.CRICKET_DATA_MODE === 'demo' ? 'demo' : 'real';
export const matchSource = () => (cricketMode() === 'demo' ? 'demo' : 'sportmonks');

// Real mode retains the single authoritative simulator for fallback and replay.
// Additional admin-created simulator fixtures remain in the explicit demo mode.
export const matchVisibility = () =>
  cricketMode() === 'demo'
    ? { source: 'demo' }
    : { OR: [{ source: 'sportmonks' }, { id: 'demo', source: 'demo' }] };

export function visibleMatch(match: { id: string; source: string }) {
  return cricketMode() === 'demo'
    ? match.source === 'demo'
    : match.source === 'sportmonks' || (match.source === 'demo' && match.id === 'demo');
}
