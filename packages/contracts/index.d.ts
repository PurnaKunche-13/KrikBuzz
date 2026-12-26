export type Outcome =
  | 'DOT'
  | 'ONE'
  | 'TWO'
  | 'THREE'
  | 'FOUR'
  | 'SIX'
  | 'WICKET'
  | 'WIDE'
  | 'NO_BALL'
  | 'UNKNOWN';
export type Score = {
  matchId: string;
  sequence: number;
  game: number;
  innings: number;
  runs: number;
  wickets: number;
  legalBalls: number;
  extras: number;
  target: number | null;
  status: 'LIVE' | 'COMPLETE' | 'UPCOMING' | 'UNKNOWN';
  batting: string;
  bowling: string;
  batters?: Batter[];
  bowlers?: Bowler[];
  striker?: number;
  nonStriker?: number;
  partnership?: number;
  partnershipBalls?: number;
  freeHit?: boolean;
  fallOfWickets?: {name:string; runs:number; wickets:number; over:string; dismissal:string}[];
  overRuns?: number;
  overDeliveries?: number;
  completedOver?: { game: number; innings: number; over: number; runs: number };
  lastBatter?: string;
  lastBowler?: string;
  source?: 'demo' | 'sportmonks';
  scoreAvailable?: boolean;
  sourceReceivedAt?: number;
  feedRevision?: number;
  recentChips?: string[];
  teamImages?: Record<string, string>;
  inningsDetails?: InningsDetail[];
  detailState?: 'pending' | 'available' | 'partial' | 'unavailable';
  detailUpdatedAt?: string;
  detailMessage?: string;
  extrasAvailable?: boolean;
  providerStatus?: string;
  note?: string;
  format?: string;
  venue?: string;
  toss?: string;
  lineage?: {
    team: string;
    innings: number;
    runs: number;
    wickets: number;
    overs: string;
  }[];
  lineup?: { id: string; name: string; team: string; role?: string }[];
  deliveryLabel?: string;
  deliveryOutcome?: string;
  historical?: boolean;
  lastOutcome?: Outcome;
  commentary?: string;
  nextBallAt?: string;
};
export type BallEvent = {
  id: string;
  matchId: string;
  sequence: number;
  outcome: Outcome;
  eventKind?: string;
  providerBallId?: string;
  score: Score;
  createdAt: string;
};
export type User = {
  id: string;
  email: string;
  name: string;
  role: 'FAN' | 'ADMIN';
  points: number;
};
export type MatchView = {
  id: string;
  name: string;
  source?: string;
  providerState?: string | null;
  lastSyncedAt?: string | null;
  teamA: string;
  teamB: string;
  paused: boolean;
  startsAt?: string | null;
  repeat?: boolean;
  completedAt?: string | null;
  score: Score;
  nextBallAt: string;
};
export type Batter = {
  name: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  out: boolean;
  dismissal?: string;
};
export type Bowler = { name: string; balls: number; runs: number; wickets: number; dots?: number; wides?: number; noBalls?: number; maidens?: number };

export type InningsBatter = {
  id: string;
  name: string;
  runs: number | null;
  balls: number | null;
  fours: number | null;
  sixes: number | null;
  dots: number | null;
  strikeRate: number | null;
  dismissal: string | null;
};
export type InningsBowler = {
  id: string;
  name: string;
  overs: string | null;
  maidens: number | null;
  runs: number | null;
  wickets: number | null;
  dots: number | null;
  fours: number | null;
  sixes: number | null;
  wides: number | null;
  noBalls: number | null;
  economy: number | null;
};
export type InningsDetail = {
  key: string;
  innings: number;
  team: string;
  bowlingTeam: string;
  runs: number;
  wickets: number;
  overs: string;
  fours: number | null;
  sixes: number | null;
  dots: number | null;
  extras: number | null;
  extrasBreakdown: {
    byes: number | null;
    legByes: number | null;
    wides: number | null;
    noBalls: number | null;
    penalty: number | null;
  };
  batters: InningsBatter[];
  bowlers: InningsBowler[];
  ballCoverage: 'complete' | 'partial' | 'unavailable';
  recordedDeliveries: number;
  overReports?: OverReport[];
  partnerships?: PartnershipReport[];
  powerplays?: PowerplayReport[];
  reportCoverage?: 'reconciled' | 'partial' | 'unavailable';
  boundarySource?: 'official' | 'delivery' | 'reported' | 'unavailable';
  fallOfWickets: { name: string; runs: number; overs: string | null }[];
};

export type OverDelivery = {
  id: string;
  label: string;
  outcome: string;
  kind: 'dot' | 'four' | 'six' | 'wicket' | 'extra' | 'run' | 'unknown';
  runs: number | null;
  batter: string;
  bowler: string;
};
export type OverReport = {
  over: number;
  deliveries: OverDelivery[];
  bowlers: string[];
  batters: string[];
  runs: number | null;
  wickets: number | null;
  fours: number;
  sixes: number;
  dots: number;
  legalBalls: number;
  score: number | null;
  scoreWickets: number | null;
  complete: boolean;
};
export type PartnershipReport = {
  players: string[];
  runs: number;
  balls: number;
  contributions: { name: string; runs: number; balls: number }[];
};
export type PowerplayReport = { name: string; range: string; runs: number | null };

// Authoritative provider snapshot. Delivery sequence is persisted independently.
export type FastScoreSnapshot = { matchId: string; receivedAt: number; match: MatchView };

export type GoogleScoreResult = {
  state: 'available' | 'disabled' | 'unmapped' | 'waiting' | 'limited' | 'unavailable';
  source: string;
  message?: string;
  refreshSeconds?: number;
  receivedAt?: number;
  teams?: { name: string; scores: string[]; imageUrl?: string }[];
  status?: string;
  summary?: string;
  startsAt?: string;
};

export type PlatformUpdate = {
  title: string;
  message: string;
  active: boolean;
  updatedAt?: string | null;
};
