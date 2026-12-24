'use client';
import { useState } from 'react';
import type { MatchView } from '@krikbuzz/contracts';

export type TeamSummary = {
  name: string;
  imageUrl?: string;
  scores: { score: string; overs?: string; innings?: number }[];
  batting?: boolean;
  bowling?: boolean;
};
function Crest({ name, url }: { name: string; url?: string }) {
  const [failed, setFailed] = useState('');
  const initials = name
    .trim()
    .split(/\s+/)
    .map((s) => s[0])
    .slice(0, 3)
    .join('')
    .toUpperCase();
  const safe = url?.startsWith('https://') && failed !== url;
  return (
    <span className="match-crest">
      {safe ? (
        <img
          src={url}
          alt=""
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setFailed(url!)}
        />
      ) : (
        <span aria-hidden="true">{initials || '?'}</span>
      )}
    </span>
  );
}
export function getTeamSummaries(m: MatchView): [TeamSummary, TeamSummary] {
  const s = m.score;
  const teams = [m.teamA, m.teamB];
  const active =
    s.status === 'LIVE' &&
    !m.paused &&
    !(m.source === 'demo' && m.startsAt && Date.parse(m.startsAt) > Date.now()) &&
    !/break|stumps?|interrupted|^int\.?$|lunch|tea|dinner/i.test(
      s.providerStatus || m.providerState || '',
    );
  // Prefer explicit provider roles, infer only the opposing team when one role
  // is known. A missing score does not mean the bowling team has scored zero.
  const batting = active
    ? teams.includes(s.batting)
      ? s.batting
      : teams.includes(s.bowling)
        ? teams.find((n) => n !== s.bowling)
        : undefined
    : undefined;
  const bowling = active && batting ? teams.find((n) => n !== batting) : undefined;
  return teams.map((name) => {
    const rows = (s.lineage || [])
      .filter((i) => i.team === name)
      .sort((a, b) => a.innings - b.innings);
    // The headline is authoritative for the current innings. Do not render an
    // older lineage row while detailed scorecard data is catching up.
    if (
      s.scoreAvailable !== false &&
      s.batting === name &&
      s.status !== 'UPCOMING' &&
      !(m.source === 'demo' && m.startsAt && Date.parse(m.startsAt) > Date.now())
    ) {
      const overs = Math.floor(s.legalBalls / 6) + '.' + (s.legalBalls % 6);
      const i = rows.findIndex((r) => r.innings === s.innings),
        latest = {
          team: name,
          innings: s.innings,
          runs: s.runs,
          wickets: s.wickets,
          overs,
        };
      if (i < 0) rows.push(latest);
      else if (
        rows[i].runs !== s.runs ||
        rows[i].wickets !== s.wickets ||
        Number(rows[i].overs) !== Number(overs)
      )
        rows[i] = latest;
      rows.sort((a, b) => a.innings - b.innings);
    }
    return {
      name,
      imageUrl: s.teamImages?.[name],
      scores: rows.map((i) => ({
        score: i.runs + '/' + i.wickets,
        overs: i.overs,
        innings: i.innings,
      })),
      batting: batting === name,
      bowling: bowling === name,
    };
  }) as [TeamSummary, TeamSummary];
}
export function TwoTeamScore({
  teams,
  status,
  result,
  compact = false,
  upcoming = false,
}: {
  teams: TeamSummary[];
  status?: string;
  result?: string;
  compact?: boolean;
  upcoming?: boolean;
}) {
  return (
    <div className={'dual-score ' + (compact ? 'dual-compact' : '')}>
      <div className="dual-teams">
        {teams.map((t, i) => (
          <div
            key={i}
            className={'dual-team ' + (t.batting ? 'at-bat' : t.bowling ? 'at-bowl' : '')}
          >
            <div className="dual-team-name">
              <Crest name={t.name} url={t.imageUrl} />
              <strong>{t.name}</strong>
            </div>
            <div className="dual-innings">
              {t.scores.length ? (
                t.scores.map((s, j) => (
                  <div className="dual-innings-row" key={j}>
                    {t.scores.length > 1 && <small>Innings {s.innings ?? j + 1}</small>}
                    <b>{s.score}</b>
                    {s.overs !== undefined && (
                      <small className="dual-overs">{s.overs} ov</small>
                    )}
                  </div>
                ))
              ) : t.batting ? (
                <span className="dual-batting dual-empty">
                  <i /> Batting
                </span>
              ) : t.bowling ? (
                <span className="dual-bowling dual-empty">
                  <i /> Bowling
                </span>
              ) : (
                <span className="muted dual-empty">
                  {upcoming
                    ? 'Not started'
                    : status &&
                        /innings break|interrupted|stumps?|lunch|tea|dinner/i.test(status)
                      ? 'Awaiting play'
                      : 'Awaiting innings data'}
                </span>
              )}
            </div>
            {!!t.scores.length && t.batting && (
              <span className="dual-batting">
                <i /> Batting
              </span>
            )}
            {!!t.scores.length && t.bowling && (
              <span className="dual-bowling">
                <i /> Bowling
              </span>
            )}
          </div>
        ))}
      </div>
      {(result || status) && (
        <div className="dual-result">
          {result && <strong>{result}</strong>}
          {status && status !== result && <small>{status}</small>}
        </div>
      )}
    </div>
  );
}
export function MatchSummary({
  match,
  compact = false,
}: {
  match: MatchView;
  compact?: boolean;
}) {
  const s = match.score,
    upcoming =
      s.status === 'UPCOMING' ||
      !!(
        match.startsAt &&
        Date.parse(match.startsAt) > Date.now() &&
        match.source === 'demo'
      );
  const status = upcoming
    ? match.startsAt
      ? new Date(match.startsAt).toLocaleString()
      : 'Upcoming'
    : match.providerState ||
      s.providerStatus ||
      (s.status === 'COMPLETE'
        ? 'Completed'
        : s.status === 'LIVE'
          ? 'Live'
          : s.status === 'UNKNOWN'
            ? 'Status unavailable'
            : s.status);
  const detail = [
    status,
    s.format,
    s.target && s.status === 'LIVE' ? 'Target ' + s.target : null,
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <TwoTeamScore
      teams={getTeamSummaries(match)}
      status={detail}
      result={s.note}
      compact={compact}
      upcoming={upcoming}
    />
  );
}
