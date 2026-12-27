import type { BallEvent, MatchView, Outcome, Score } from './index';
export const OUTCOMES: readonly [
  'DOT',
  'ONE',
  'TWO',
  'THREE',
  'FOUR',
  'SIX',
  'WICKET',
  'WIDE',
  'NO_BALL',
];
export const BALL_INTERVAL: number;
export const MAX_BALLS: number;
export const DEMO_ID: 'demo';
export const DEMO_TEAMS: readonly [string, string];
export function roster(team: string): string[];
export function initialScore(
  matchId: string,
  batting: string,
  bowling: string,
  game?: number,
  sequence?: number,
): Score;
export function overs(balls: number): string;
export function drawOutcome(random?: () => number): Outcome;
export function advance(
  prev: Score,
  outcome: Outcome,
  teamA: string,
  teamB: string,
): Score;
export const BALL_REWARDS: Partial<Record<Outcome, number>>;
export function predictionPoints(predicted: Outcome, actual: Outcome): number;
export function overOutcome(runs: number): 'UNDER_6' | '6_TO_11' | '12_PLUS';
export function demoPreview(): { match: MatchView; events: BallEvent[] };

export type OverMarket = { game: number; innings: number; over: number; open: boolean };
export function nextOver(score: Score): OverMarket;
export function upcomingOver(score: Score): OverMarket;
