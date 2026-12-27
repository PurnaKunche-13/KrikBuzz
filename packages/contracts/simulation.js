const OUTCOMES = [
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
const BALL_INTERVAL = 3000;
// Short two-over demonstration innings; no external provider.
const MAX_BALLS = 12;
const demoTeams = {
  'Mumbai Mariners': [
    'Aarav Deshmukh',
    'Neel Patil',
    'Rohan Mehta',
    'Kabir Shah',
    'Dev Kulkarni',
    'Vikram Rao',
    'Ishaan Joshi',
    'Arjun Naik',
    'Kunal More',
    'Sahil Bhat',
    'Yash Thakur',
  ],
  'Chennai Kingsmen': [
    'Aditya Raman',
    'Karthik Iyer',
    'Varun Rajan',
    'Sanjay Pillai',
    'Nikhil Menon',
    'Manav Krishnan',
    'Surya Prakash',
    'Akash Kumar',
    'Ravi Shankar',
    'Hari Narayan',
    'Vijay Bala',
  ],
  'Vizag Waves': [
    'Teja Reddy',
    'Sai Varma',
    'Anirudh Rao',
    'Rakesh Naidu',
    'Vamsi Krishna',
    'Naveen Babu',
    'Abhay Das',
    'Tarun Chowdary',
    'Rahul Gopal',
    'Kiran Murthy',
    'Vivek Sagar',
  ],
  'Kochi Falcons': [
    'Arun Nair',
    'Nivin Thomas',
    'Joel Mathew',
    'Rishi George',
    'Akhil Joseph',
    'Amit Suresh',
    'Nithin Raj',
    'Sreehari Das',
    'Ajay Kumar',
    'Aravind Bose',
    'Roshan Paul',
  ],
};
function roster(team) {
  return (
    demoTeams[team] || Array.from({ length: 11 }, (_, i) => team + ' Player ' + (i + 1))
  );
}
function lineup(a, b) {
  return [a, b].flatMap((team) =>
    roster(team).map((name, i) => ({
      id: team + ':' + i,
      name,
      team,
      role:
        i === 4 ? 'Wicketkeeper' : i < 4 ? 'Batter' : i < 6 ? 'All-rounder' : 'Bowler',
    })),
  );
}
function statFields(batting, bowling) {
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
function initialScore(matchId, batting, bowling, game = 1, sequence = 0) {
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
    source: 'demo',
    scoreAvailable: true,
    format: '2-over exhibition',
    venue: 'Krikbuzz Virtual Stadium',
    toss: batting + ' elected to bat (simulated)',
    lineup: lineup(batting, bowling),
    inningsDetails: [],
    batting,
    bowling,
    ...statFields(batting, bowling),
  };
}
function overs(balls) {
  return Math.floor(balls / 6) + '.' + (balls % 6);
}
function drawOutcome(random = Math.random) {
  const weights = [28, 28, 12, 3, 13, 7, 5, 3, 1];
  let x = random() * 100;
  for (let i = 0; i < weights.length; i++) {
    x -= weights[i];
    if (x < 0) return OUTCOMES[i];
  }
  return 'DOT';
}
function advance(prev, outcome, teamA, teamB) {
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
  const runs = {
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
  const descriptions = {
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
  s.source = 'demo';
  s.format = '2-over exhibition';
  s.scoreAvailable = true;
  s.venue = 'Krikbuzz Virtual Stadium';
  s.lineup = s.lineup || lineup(teamA, teamB);
  delete s.completedOver;
  const batters = s.batters.map((b) => ({ ...b })),
    bowlers = s.bowlers.map((b) => ({ ...b }));
  let striker = s.striker ?? 0,
    nonStriker = s.nonStriker ?? 1;
  const priorBatters = [batters[striker].name, batters[nonStriker].name];
  const priorLegal = s.legalBalls;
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
    (s.runs >= s.target || s.legalBalls >= MAX_BALLS || s.wickets === 10)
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
      ? s.runs >= s.target
        ? teamB + ' won by ' + (10 - s.wickets) + ' wickets'
        : s.runs === s.target - 1
          ? 'Match tied'
          : teamA + ' won by ' + (s.target - 1 - s.runs) + ' runs'
      : undefined;
  const inningsDetails = updateInningsDetails(
    { ...s, striker, nonStriker },
    batters,
    bowlers,
    outcome,
    run,
    priorLegal,
    priorBatters,
    extra,
    inningsEnded,
    seq,
  );
  return {
    ...s,
    inningsDetails,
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
const BALL_REWARDS = {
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
function predictionPoints(predicted, actual) {
  return predicted === actual ? (BALL_REWARDS[predicted] ?? 0) : 0;
}

function overOutcome(runs) {
  return runs < 6 ? 'UNDER_6' : runs < 12 ? '6_TO_11' : '12_PLUS';
}

// Incremental reports are stored with each durable score, never guessed from final totals.
function updateInningsDetails(
  s,
  batters,
  bowlers,
  outcome,
  run,
  priorLegal,
  pair,
  extra,
  ended,
  seq,
) {
  const key = String(s.game) + ':' + s.innings;
  const existing = (s.inningsDetails || []).find((d) => d.key === key);
  const partial = existing
    ? existing.ballCoverage !== 'complete'
    : priorLegal > 0 || s.runs > run;
  const reports = (existing?.overReports || []).map((o) => ({
    ...o,
    deliveries: [...o.deliveries],
    bowlers: [...o.bowlers],
    batters: [...o.batters],
  }));
  const over = Math.floor(priorLegal / 6) + 1;
  let report = reports.find((r) => r.over === over);
  if (!report) {
    report = {
      over,
      deliveries: [],
      bowlers: [],
      batters: [],
      runs: 0,
      wickets: 0,
      fours: 0,
      sixes: 0,
      dots: 0,
      legalBalls: 0,
      score: null,
      scoreWickets: null,
      complete: false,
    };
    reports.push(report);
  }
  const labels = {
    DOT: '•',
    ONE: '1',
    TWO: '2',
    THREE: '3',
    FOUR: '4',
    SIX: '6',
    WICKET: 'W',
    WIDE: 'Wd',
    NO_BALL: 'Nb',
    UNKNOWN: '?',
  };
  const kind = extra
    ? 'extra'
    : outcome === 'WICKET'
      ? 'wicket'
      : outcome === 'FOUR'
        ? 'four'
        : outcome === 'SIX'
          ? 'six'
          : outcome === 'DOT'
            ? 'dot'
            : 'run';
  report.deliveries.push({
    id: String(seq),
    label: labels[outcome],
    outcome,
    kind,
    runs: run,
    batter: s.lastBatter,
    bowler: s.lastBowler,
  });
  report.bowlers = [...new Set([...report.bowlers, s.lastBowler])];
  report.batters = [...new Set([...report.batters, ...pair])];
  report.runs += run;
  report.wickets += Number(outcome === 'WICKET');
  report.fours += Number(outcome === 'FOUR');
  report.sixes += Number(outcome === 'SIX');
  report.dots += Number(outcome === 'DOT' || outcome === 'WICKET');
  report.legalBalls += Number(!extra);
  report.score = s.runs;
  report.scoreWickets = s.wickets;
  report.complete = ended || (!extra && s.legalBalls % 6 === 0);
  const deliveries = reports.flatMap((o) => o.deliveries);
  const count = (rows, value) =>
    rows.filter((d) => d.outcome === value || (value === 'DOT' && d.outcome === 'WICKET'))
      .length;
  const partnerships = (existing?.partnerships || []).map((p) => ({
    ...p,
    players: [...p.players],
    contributions: p.contributions.map((x) => ({ ...x })),
  }));
  let partnership = partnerships.at(-1);
  if (!partnership || !pair.every((name) => partnership.players.includes(name))) {
    partnership = {
      players: pair,
      runs: 0,
      balls: 0,
      contributions: pair.map((name) => ({ name, runs: 0, balls: 0 })),
    };
    partnerships.push(partnership);
  }
  partnership.runs += run;
  partnership.balls += Number(!extra);
  const contribution = partnership.contributions.find((p) => p.name === s.lastBatter);
  if (contribution && !extra) {
    contribution.runs += run;
    contribution.balls++;
  }
  const fallOfWickets = [...(existing?.fallOfWickets || [])];
  if (outcome === 'WICKET')
    fallOfWickets.push({ name: s.lastBatter, runs: s.runs, overs: overs(s.legalBalls) });
  const detail = {
    key,
    innings: s.innings,
    team: s.batting,
    bowlingTeam: s.bowling,
    runs: s.runs,
    wickets: s.wickets,
    overs: overs(s.legalBalls),
    extras: s.extras,
    fours: batters.reduce((n, b) => n + b.fours, 0),
    sixes: batters.reduce((n, b) => n + b.sixes, 0),
    dots: partial ? null : count(deliveries, 'DOT'),
    extrasBreakdown: {
      byes: 0,
      legByes: 0,
      wides: partial ? null : count(deliveries, 'WIDE'),
      noBalls: partial ? null : count(deliveries, 'NO_BALL'),
      penalty: 0,
    },
    batters: batters
      .filter(
        (b, i) =>
          b.balls ||
          b.out ||
          pair.includes(b.name) ||
          i === s.striker ||
          i === s.nonStriker,
      )
      .map((b) => ({
        id: b.name,
        name: b.name,
        runs: b.runs,
        balls: b.balls,
        fours: b.fours,
        sixes: b.sixes,
        dots: partial
          ? null
          : count(
              deliveries.filter((d) => d.batter === b.name),
              'DOT',
            ),
        strikeRate: b.balls ? (b.runs * 100) / b.balls : 0,
        dismissal: b.out ? 'Out' : 'Not out',
      })),
    bowlers: bowlers
      .filter((b) => b.balls || b.runs)
      .map((b) => {
        const rows = deliveries.filter((d) => d.bowler === b.name);
        return {
          id: b.name,
          name: b.name,
          overs: overs(b.balls),
          runs: b.runs,
          wickets: b.wickets,
          maidens: partial
            ? null
            : reports.filter(
                (r) =>
                  r.complete &&
                  r.legalBalls === 6 &&
                  r.runs === 0 &&
                  r.bowlers.length === 1 &&
                  r.bowlers[0] === b.name,
              ).length,
          dots: partial ? null : count(rows, 'DOT'),
          fours: partial ? null : count(rows, 'FOUR'),
          sixes: partial ? null : count(rows, 'SIX'),
          wides: partial ? null : count(rows, 'WIDE'),
          noBalls: partial ? null : count(rows, 'NO_BALL'),
          economy: b.balls ? (b.runs * 6) / b.balls : null,
        };
      }),
    ballCoverage: partial ? 'partial' : 'complete',
    recordedDeliveries: deliveries.length,
    reportCoverage: partial ? 'partial' : 'reconciled',
    boundarySource: partial ? 'reported' : 'delivery',
    overReports: reports.sort((a, b) => b.over - a.over),
    partnerships,
    fallOfWickets,
  };
  return [...(s.inningsDetails || []).filter((d) => d.key !== key), detail].sort(
    (a, b) => a.innings - b.innings,
  );
}
function nextOver(s) {
  let game = s.game,
    innings = s.innings,
    balls = s.legalBalls,
    deliveries = s.overDeliveries ?? balls % 6;
  if (s.status === 'COMPLETE') {
    game++;
    innings = 1;
    balls = 0;
    deliveries = 0;
  } else if (innings === 1 && (balls >= MAX_BALLS || s.wickets >= 10)) {
    innings = 2;
    balls = 0;
    deliveries = 0;
  }
  return {
    game,
    innings,
    over: Math.floor(balls / 6) + 1,
    open: balls % 6 === 0 && deliveries === 0,
  };
}

// A full next over may be booked during the current over. The legacy evaluator
// still uses nextOver() for locking the immediate/current over before delivery 1.
function upcomingOver(s) {
  const target = nextOver(s);
  if (target.open) return target;
  if (target.over < MAX_BALLS / 6)
    return { ...target, over: target.over + 1, open: true };
  return {
    game: target.innings === 1 ? target.game : target.game + 1,
    innings: target.innings === 1 ? 2 : 1,
    over: 1,
    open: true,
  };
}

const DEMO_ID = 'demo';
const DEMO_TEAMS = ['Mumbai Mariners', 'Chennai Kingsmen'];
function demoPreview() {
  const [a, b] = DEMO_TEAMS;
  let score = initialScore(DEMO_ID, a, b);
  const events = [];
  // Deliberately fixed sample, not a feed or a prediction event.
  for (const outcome of [
    'ONE',
    'FOUR',
    'DOT',
    'TWO',
    'WIDE',
    'SIX',
    'DOT',
    'WICKET',
    'ONE',
  ]) {
    score = advance(score, outcome, a, b);
    events.push({
      id: 'preview-' + score.sequence,
      matchId: DEMO_ID,
      sequence: score.sequence,
      outcome,
      score,
      createdAt: '2020-01-01T00:00:00.000Z',
    });
  }
  return {
    match: {
      id: DEMO_ID,
      name: 'Always-live demo (simulation)',
      source: 'demo',
      providerState: 'Static simulation preview',
      teamA: a,
      teamB: b,
      paused: false,
      repeat: true,
      score,
      nextBallAt: '',
    },
    events,
  };
}
module.exports = {
  OUTCOMES,
  BALL_INTERVAL,
  MAX_BALLS,
  roster,
  initialScore,
  overs,
  drawOutcome,
  advance,
  BALL_REWARDS,
  predictionPoints,
  overOutcome,
  DEMO_ID,
  DEMO_TEAMS,
  demoPreview,
  nextOver,
  upcomingOver,
};
