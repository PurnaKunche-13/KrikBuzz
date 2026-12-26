export const cricketMode = () =>
  process.env.CRICKET_DATA_MODE === 'demo' ? 'demo' : 'real';
export const matchSource = () => (cricketMode() === 'demo' ? 'demo' : 'sportmonks');
// The evaluator match is available independently of external data configuration.
export const sourceFor = (id: string) => (id === 'demo' ? 'demo' : matchSource());
export const visibleMatches = () => ({
  OR: [{ source: matchSource() }, { id: 'demo', source: 'demo' }],
});
