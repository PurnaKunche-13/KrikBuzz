// A penalty consumes only the available balance; it never creates debt.
export const WRONG_PREDICTION_PENALTY = 3;
export function clampedDelta(balance: number, nominal: number) {
  if (nominal >= 0) return nominal;
  const spend = Math.min(Math.max(0, balance), -nominal);
  return spend === 0 ? 0 : -spend;
}
