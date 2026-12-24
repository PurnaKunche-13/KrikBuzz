// Normalizes official provider data without substituting zero for absent statistics.
import { classifyDelivery, buildReports } from './match-reports';
import type { InningsDetail, InningsBatter, InningsBowler } from '@krikbuzz/contracts';
type Obj = Record<string, any>;
const obj = (x: any): Obj => (x?.data && !Array.isArray(x.data) ? x.data : x || {});
const arr = (x: any): Obj[] =>
  Array.isArray(x) ? x : Array.isArray(x?.data) ? x.data : [];
const num = (x: any): number | null =>
  x !== null && x !== undefined && x !== '' && Number.isFinite(Number(x))
    ? Number(x)
    : null;
const id = (x: any) => (x == null ? '' : String(x));
const innings = (x: any) => {
  const v = Number(String(x ?? '').replace(/^S/i, ''));
  return Number.isInteger(v) && v > 0 ? v : null;
};
const oversBalls = (x: any) => {
  if (num(x) === null) return null;
  const [o, b = '0'] = String(x).split('.');
  return Number(b) <= 5 ? Number(o) * 6 + Number(b) : null;
};
const sum = (xs: (number | null)[]) =>
  xs.length && xs.every((x) => x !== null)
    ? xs.reduce<number>((a, b) => a + (b ?? 0), 0)
    : null;
const flag = (x: any) => x === true || x === 1 || x === '1' || x === 'true';
export function detailedScorecard(f: Obj, teamA: string, teamB: string): InningsDetail[] {
  const team = (t: any) =>
    id(t) === id(f.localteam_id)
      ? teamA
      : id(t) === id(f.visitorteam_id)
        ? teamB
        : 'Unknown team';
  const players = arr(f.lineup),
    bats = arr(f.batting),
    bowls = arr(f.bowling),
    boards = arr(f.scoreboards),
    balls = arr(f.balls);
  const runs = arr(f.runs)
    .filter(
      (r) => num(r.score) !== null && num(r.wickets) !== null && num(r.overs) !== null,
    )
    .sort((a, b) => (innings(a.inning) ?? 0) - (innings(b.inning) ?? 0));
  const name = (p: Obj) =>
    String(
      obj(p.player).fullname ||
        players.find((x) => id(x.id) === id(p.player_id))?.fullname ||
        'Player ' + id(p.player_id),
    );
  // Explicit innings IDs first; missing scoreboard can be inferred ONLY by a unique innings for the matching side.
  const matchRow = (row: Obj, r: Obj, bowling = false) => {
    const i = innings(row.scoreboard ?? row.inning),
      ri = innings(r.inning);
    const expected = bowling
      ? id(r.team_id) === id(f.localteam_id)
        ? id(f.visitorteam_id)
        : id(f.localteam_id)
      : id(r.team_id);
    if (id(row.team_id) && id(row.team_id) !== expected) return false;
    if (i !== null && ri !== null) return i === ri;
    return (
      runs.filter((q) =>
        bowling ? id(q.team_id) !== expected : id(q.team_id) === expected,
      ).length === 1 &&
      (!!id(row.team_id) || runs.length === 1)
    );
  };
  return runs.map((r, index) => {
    const ri = innings(r.inning) ?? index + 1,
      bat = bats.filter((b) => matchRow(b, r)),
      bowl = bowls.filter((b) => matchRow(b, r, true));
    const seen = new Set<string>();
    const deliveries = balls.filter((b) => {
      if (
        !id(b.id) ||
        seen.has(id(b.id)) ||
        !(innings(b.scoreboard ?? b.inning) !== null
          ? innings(b.scoreboard ?? b.inning) === ri
          : matchRow(b, r))
      )
        return false;
      seen.add(id(b.id));
      return true;
    });
    const recognized = deliveries.map(classifyDelivery);
    const reports = buildReports(deliveries, r, name);
    const expected = oversBalls(r.overs),
      legal = recognized.filter((x) => x.legal).length;
    // Never extrapolate from a partial event feed. Reconcile the recorded legal balls to the innings overs.
    const coverage =
      deliveries.length === 0
        ? 'unavailable'
        : expected !== null &&
            legal === expected &&
            reports.reportCoverage === 'reconciled' &&
            recognized.every((x) => x.known && id(x.b.batsman_id) && id(x.b.bowler_id))
          ? 'complete'
          : 'partial';
    const count = (filter: (x: (typeof recognized)[number]) => boolean) =>
      coverage === 'complete' ? recognized.filter(filter).length : null;
    const batt: InningsBatter[] = bat.map((p) => {
      const rr = num(p.score),
        bb = num(p.ball);
      return {
        id: id(p.player_id),
        name: name(p),
        runs: rr,
        balls: bb,
        fours: num(p.four_x),
        sixes: num(p.six_x),
        dots: count((x) => x.dot && id(x.b.batsman_id) === id(p.player_id)),
        strikeRate:
          num(p.rate) ?? (bb !== null && bb > 0 && rr !== null ? (rr * 100) / bb : null),
        dismissal:
          obj(p.result).name ||
          obj(p.score).name ||
          (num(p.fow_score) !== null && (num(p.fow_balls) ?? 0) > 0 ? 'Dismissed' : null),
      };
    });
    const bowlers: InningsBowler[] = bowl.map((p) => {
      const b = oversBalls(p.overs),
        rr = num(p.runs);
      return {
        id: id(p.player_id),
        name: name(p),
        overs: num(p.overs) !== null ? String(p.overs) : null,
        maidens: num(p.medians ?? p.maidens),
        runs: rr,
        wickets: num(p.wickets),
        dots: count((x) => x.dot && id(x.b.bowler_id) === id(p.player_id)),
        fours: count((x) => x.four && id(x.b.bowler_id) === id(p.player_id)),
        sixes: count((x) => x.six && id(x.b.bowler_id) === id(p.player_id)),
        wides: num(p.wide ?? p.wides),
        noBalls: num(p.noball ?? p.no_balls),
        economy:
          num(p.rate) ?? (b !== null && b > 0 && rr !== null ? (rr * 6) / b : null),
      };
    });
    const extra = boards.find(
        (p) => String(p.type).toLowerCase() === 'extra' && matchRow(p, r),
      ),
      breakdown = {
        byes: num(extra?.bye ?? extra?.bye_runs ?? extra?.byes),
        legByes: num(extra?.leg_bye),
        wides: num(extra?.wide ?? extra?.wide_runs ?? extra?.wides),
        noBalls: num(extra?.noball_runs),
        penalty: num(extra?.penalty ?? extra?.penalty_runs),
      };
    const batTotal = sum(batt.map((p) => p.runs)),
      extraTotal =
        sum(Object.values(breakdown)) ??
        (num(extra?.total) === 0 && batTotal !== null && batTotal !== num(r.score)
          ? null
          : num(extra?.total)) ??
        (batTotal !== null &&
        batTotal <= num(r.score)! &&
        batt.some((p) => p.balls !== null) &&
        sum(batt.map((p) => p.balls)) === expected
          ? num(r.score)! - batTotal
          : null);
    // Boundary totals from batter rows only if batting runs reconcile to the innings total after extras.
    const reconciled =
      batTotal !== null && extraTotal !== null && batTotal + extraTotal === num(r.score);
    const b4 = sum(batt.map((p) => p.fours)),
      b6 = sum(batt.map((p) => p.sixes));
    const source =
      reconciled && b4 !== null && b6 !== null
        ? 'official'
        : coverage === 'complete'
          ? 'delivery'
          : b4 !== null && b6 !== null
            ? 'reported'
            : 'unavailable';
    return {
      ...reports,
      boundarySource: source,
      key: ri + ':' + id(r.team_id),
      innings: ri,
      team: team(r.team_id),
      bowlingTeam: id(r.team_id) === id(f.localteam_id) ? teamB : teamA,
      runs: num(r.score)!,
      wickets: num(r.wickets)!,
      overs: String(r.overs),
      fours: reconciled ? (b4 ?? count((x) => x.four)) : (count((x) => x.four) ?? b4),
      sixes: reconciled ? (b6 ?? count((x) => x.six)) : (count((x) => x.six) ?? b6),
      dots: count((x) => x.dot),
      extras: extraTotal,
      extrasBreakdown: breakdown,
      batters: batt,
      bowlers,
      ballCoverage: coverage,
      recordedDeliveries: deliveries.length,
      fallOfWickets: bat
        .filter((p) => num(p.fow_score) !== null && (num(p.fow_balls) ?? 0) > 0)
        .map((p) => ({
          name: name(p),
          runs: num(p.fow_score)!,
          overs: id(p.fow_balls) || null,
        }))
        .sort((a, b) => Number(a.overs) - Number(b.overs)),
    };
  });
}
