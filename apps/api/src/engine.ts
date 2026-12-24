import type { Outcome, Score, Batter, Bowler } from '@krikbuzz/contracts';
export const OUTCOMES = [
  'DOT',
  'ONE',
  'TWO',
  'THREE',
  'FOUR',
  'SIX',
  'WICKET',
  'WIDE',
  'NO_BALL',
] as const;
export const BALL_INTERVAL = 3000;
// Short two-over demonstration innings; no external provider.
export const MAX_BALLS = 12;
export function roster(team: string) {
  return Array.from({ length: 11 }, (_, i) => team + ' Player ' + (i + 1));
}
function statFields(batting: string, bowling: string) {
  return {
    batters: roster(batting).map((name) => ({
      name,
      runs: 0,
      balls: 0,
      fours: 0,
      sixes: 0,
      out: false,
    })),
    bowlers: roster(bowling)
      .slice(6)
      .map((name) => ({ name, balls: 0, runs: 0, wickets: 0 })),
    striker: 0,
    nonStriker: 1,
    partnership: 0,
    overRuns: 0,
    overDeliveries: 0,
  };
}
export function initialScore(
  matchId: string,
  batting: string,
  bowling: string,
  game = 1,
  sequence = 0,
): Score {
  return {
    matchId,
    sequence,
    game,
    innings: 1,
    runs: 0,
    wickets: 0,
    legalBalls: 0,
    extras: 0,
    target: null,
    status: 'LIVE',
    batting,
    bowling,
    ...statFields(batting, bowling),
  };
}
export function overs(balls: number) {
  return Math.floor(balls / 6) + '.' + (balls % 6);
}
export function drawOutcome(random = Math.random): Outcome {
  const weights = [28, 28, 12, 3, 13, 7, 5, 3, 1];
  let x = random() * 100;
  for (let i = 0; i < weights.length; i++) {
    x -= weights[i];
    if (x < 0) return OUTCOMES[i];
  }
  return 'DOT';
}
export function advance(
  prev: Score,
  outcome: Outcome,
  teamA: string,
  teamB: string,
): Score {
  let s = { ...prev };
  const seq = prev.sequence + 1;
  if (s.status === 'COMPLETE')
    s = initialScore(s.matchId, teamA, teamB, s.game + 1, prev.sequence);
  else if (s.innings === 1 && (s.legalBalls >= MAX_BALLS || s.wickets === 10)) {
    s = {
      ...s,
      lineage: [
        {
          team: s.batting,
          innings: 1,
          runs: s.runs,
          wickets: s.wickets,
          overs: overs(s.legalBalls),
        },
      ],
      innings: 2,
      runs: 0,
      wickets: 0,
      legalBalls: 0,
      extras: 0,
      target: s.runs + 1,
      batting: teamB,
      bowling: teamA,
      ...statFields(teamB, teamA),
    };
  }
  const runs: Record<Outcome, number> = {
    DOT: 0,
    ONE: 1,
    TWO: 2,
    THREE: 3,
    FOUR: 4,
    SIX: 6,
    WICKET: 0,
    WIDE: 1,
    NO_BALL: 1,
    UNKNOWN: 0,
  };
  const descriptions: Record<Outcome, string> = {
    DOT: 'Dot ball. No run.',
    ONE: 'A quick single.',
    TWO: 'Two runs taken.',
    THREE: 'Good running, three!',
    FOUR: 'FOUR! Races to the boundary.',
    SIX: 'SIX! Cleared the ropes.',
    WICKET: 'WICKET! Another batter departs.',
    WIDE: 'Wide ball. One extra.',
    NO_BALL: 'No-ball. One extra.',
    UNKNOWN: 'Outcome unavailable.',
  };
  // Upgrade old score snapshots without modifying persisted historical events.
  if (!s.batters || !s.bowlers)
    s = {
      ...s,
      ...statFields(s.batting, s.bowling),
      striker: Math.min(s.wickets, 9),
      nonStriker: Math.min(s.wickets + 1, 10),
    };
  delete s.completedOver;
  const batters = s.batters!.map((b) => ({ ...b })),
    bowlers = s.bowlers!.map((b) => ({ ...b }));
  let striker = s.striker ?? 0,
    nonStriker = s.nonStriker ?? 1;
  const batter = batters[striker],
    bowler = bowlers[Math.floor(s.legalBalls / 6) % bowlers.length];
  const extra = outcome === 'WIDE' || outcome === 'NO_BALL',
    run = runs[outcome];
  if (!extra) {
    batter.balls++;
    bowler.balls++;
    batter.runs += run;
    if (outcome === 'FOUR') batter.fours++;
    if (outcome === 'SIX') batter.sixes++;
  }
  bowler.runs += run;
  s.lastBatter = batter.name;
  s.lastBowler = bowler.name;
  s.overRuns = (s.overRuns || 0) + run;
  s.overDeliveries = (s.overDeliveries || 0) + 1;
  s.partnership = (s.partnership || 0) + run;
  if (outcome === 'WICKET') {
    batter.out = true;
    bowler.wickets++;
    striker = Math.min(s.wickets + 2, 10);
    s.partnership = 0;
  } else if (!extra && run % 2 === 1) [striker, nonStriker] = [nonStriker, striker];
  s.runs += run;
  if (outcome === 'WIDE' || outcome === 'NO_BALL') s.extras++;
  else s.legalBalls++;
  if (outcome === 'WICKET') s.wickets++;
  if (
    s.innings === 2 &&
    (s.runs >= s.target! || s.legalBalls >= MAX_BALLS || s.wickets === 10)
  )
    s.status = 'COMPLETE';
  const inningsEnded =
    s.status === 'COMPLETE' || s.legalBalls >= MAX_BALLS || s.wickets === 10;
  if ((!extra && s.legalBalls % 6 === 0) || inningsEnded) {
    s.completedOver = {
      game: s.game,
      innings: s.innings,
      over: Math.max(
        1,
        Math.ceil(s.legalBalls / 6) + (extra && s.legalBalls % 6 === 0 ? 1 : 0),
      ),
      runs: s.overRuns || 0,
    };
    s.overRuns = 0;
    s.overDeliveries = 0;
    [striker, nonStriker] = [nonStriker, striker];
  }
  const lineage = [
    ...(s.lineage || []).filter((i) => i.innings !== s.innings),
    {
      team: s.batting,
      innings: s.innings,
      runs: s.runs,
      wickets: s.wickets,
      overs: overs(s.legalBalls),
    },
  ];
  const note =
    s.status === 'COMPLETE'
      ? s.runs >= s.target!
        ? teamB + ' won by ' + (10 - s.wickets) + ' wickets'
        : s.runs === s.target! - 1
          ? 'Match tied'
          : teamA + ' won by ' + (s.target! - 1 - s.runs) + ' runs'
      : undefined;
  return {
    ...s,
    lineage,
    note,
    batters,
    bowlers,
    striker,
    nonStriker,
    sequence: seq,
    lastOutcome: outcome,
    commentary: batter.name + ' faces ' + bowler.name + '. ' + descriptions[outcome],
  };
}
export const BALL_REWARDS: Partial<Record<Outcome, number>> = {
  DOT: 10,
  ONE: 10,
  TWO: 20,
  THREE: 50,
  FOUR: 30,
  SIX: 40,
  WICKET: 50,
  WIDE: 30,
  NO_BALL: 60,
};
export function predictionPoints(predicted: Outcome, actual: Outcome) {
  return predicted === actual ? (BALL_REWARDS[predicted] ?? 0) : 0;
}

export function overOutcome(runs: number) {
  return runs < 6 ? 'UNDER_6' : runs < 12 ? '6_TO_11' : '12_PLUS';
}
