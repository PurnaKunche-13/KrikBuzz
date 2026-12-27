import type { MatchView } from './index';
export const FRESH_MS: number;
export function isFreshLive(match: MatchView | null | undefined, now?: number): boolean;
export function preferredMatch(
  rows: MatchView[],
  current: string,
  now?: number,
): MatchView | undefined;
