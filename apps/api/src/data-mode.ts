export const cricketMode = () =>
  process.env.CRICKET_DATA_MODE === 'demo' ? 'demo' : 'real';
export const matchSource = () => (cricketMode() === 'demo' ? 'demo' : 'sportmonks');
