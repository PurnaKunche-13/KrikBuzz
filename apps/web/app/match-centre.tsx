'use client';
import { useEffect, useState } from 'react';
import type { Score, InningsDetail } from '@krikbuzz/contracts';
const show = (n: unknown) => (n === null || n === undefined ? '—' : String(n));
export function BoundaryTotals({ score }: { score: Score }) {
  const ds = score.inningsDetails || [],
    lineage = score.lineage || [];
  if (!ds.length)
    return (
      <div className="boundary-total">
        <div>
          <small>FOURS</small>
          <b>—</b>
        </div>
        <div>
          <small>SIXES</small>
          <b>—</b>
        </div>
        <div>
          <small>DOTS</small>
          <b>—</b>
        </div>
      </div>
    );
  const total = (k: 'fours' | 'sixes' | 'dots') =>
    lineage.length === ds.length && ds.every((d) => d[k] !== null && d[k] !== undefined)
      ? ds.reduce((n, d) => n + (d[k] ?? 0), 0)
      : null;
  const reported = ds.some((d) => d.boundarySource === 'reported');
  return (
    <div className="boundary-box">
      <div className="section-head">
        <h3>Match totals</h3>
        <small>{reported ? 'Reported batting rows' : 'All available innings'}</small>
      </div>
      <div className="boundary-total">
        {(['fours', 'sixes', 'dots'] as const).map((k) => (
          <div key={k}>
            <small>{k === 'dots' ? 'DOT BALLS' : k.toUpperCase()}</small>
            <b>{show(total(k))}</b>
          </div>
        ))}
      </div>
      {ds.length > 1 && (
        <div className="boundary-teams">
          {ds.map((d) => (
            <div key={d.key}>
              <span>
                {d.team} · I{d.innings}
              </span>
              <b>{show(d.fours)} × 4</b>
              <b>{show(d.sixes)} × 6</b>
            </div>
          ))}
        </div>
      )}
      {reported && (
        <p className="muted tiny">
          Boundary counts from reported batting records; some records may be missing.
        </p>
      )}
    </div>
  );
}
function PartnershipList({ d }: { d: InningsDetail }) {
  const rows = d.partnerships || [],
    max = Math.max(1, ...rows.map((r) => r.runs));
  const intervals =
    d.fallOfWickets.length === d.wickets &&
    d.wickets > 0 &&
    d.fallOfWickets.every((w, i) => w.runs >= (d.fallOfWickets[i - 1]?.runs ?? 0))
      ? d.fallOfWickets.map((w, i) => ({
          label: 'Wicket ' + (i + 1),
          runs: w.runs - (d.fallOfWickets[i - 1]?.runs ?? 0),
          name: w.name,
        }))
      : [];
  return (
    <>
      <h3>Partnerships</h3>
      {rows.length ? (
        <div className="partnership-list">
          {rows.map((p, i) => (
            <article key={i} className="partnership-card">
              <div className="partner-title">
                <span>{p.players[0]}</span>
                <b>
                  {p.runs} <small>({p.balls} legal balls)</small>
                </b>
                <span>{p.players[1]}</span>
              </div>
              <div className="partner-bar">
                <span style={{ width: (p.runs / max) * 100 + '%' }} />
              </div>
              <div className="partner-contrib">
                {p.contributions.map((c, j) => (
                  <small key={j}>
                    {c.name}: {c.runs} runs · {c.balls} balls
                  </small>
                ))}
              </div>
            </article>
          ))}
        </div>
      ) : intervals.length ? (
        <>
          <p className="muted tiny">
            Runs between wickets from the official fall-of-wickets table. Exact batting
            pairs and individual contributions were not supplied.
          </p>
          <div className="fow-table">
            <div className="fow-header">
              <span>Dismissed batter</span>
              <span>Wicket</span>
              <span>Runs</span>
            </div>
            {intervals.map((p) => (
              <div key={p.label}>
                <span>{p.name}</span>
                <span>{p.label}</span>
                <b>{p.runs}</b>
              </div>
            ))}
            {d.runs >= d.fallOfWickets.at(-1)!.runs && (
              <div>
                <span>Since last wicket</span>
                <span>—</span>
                <b>{d.runs - d.fallOfWickets.at(-1)!.runs}</b>
              </div>
            )}
          </div>
        </>
      ) : (
        <p className="muted">
          Partnership breakdown is unavailable until the delivery feed contains both
          batter identities and reconciles to the innings.
        </p>
      )}
    </>
  );
}
export function InningsExtras({ d }: { d: InningsDetail }) {
  return (
    <>
      {d.fallOfWickets.length > 0 && (
        <>
          <h3>Fall of wickets</h3>
          <div className="fow-table">
            <div className="fow-header">
              <span>Batter</span>
              <span>Score</span>
              <span>Over</span>
            </div>
            {d.fallOfWickets.map((p, i) => (
              <div key={i}>
                <span>{p.name}</span>
                <b>
                  {p.runs}
                  {d.fallOfWickets.length === d.wickets ? '/' + (i + 1) : ''}
                </b>
                <span>{show(p.overs)}</span>
              </div>
            ))}
          </div>
        </>
      )}
      <h3>Powerplays</h3>
      {d.powerplays?.length ? (
        <div className="fow-table">
          <div className="fow-header">
            <span>Phase</span>
            <span>Overs</span>
            <span>Runs</span>
          </div>
          {d.powerplays.map((p) => (
            <div key={p.name}>
              <span>{p.name}</span>
              <span>{p.range}</span>
              <b>{show(p.runs)}</b>
            </div>
          ))}
        </div>
      ) : (
        <p className="muted">Powerplay ranges not supplied.</p>
      )}
      <PartnershipList d={d} />
    </>
  );
}
export function MatchReport({
  score,
  mode,
}: {
  score: Score | undefined;
  mode: 'Overs' | 'Partnerships' | 'Squads';
}) {
  const [key, setKey] = useState('');
  useEffect(() => setKey(''), [score?.matchId]);
  if (!score)
    return <div className="inner muted">Select a match to view its details.</div>;
  const ds = score.inningsDetails || [],
    d = ds.find((x) => x.key === key) || ds.at(-1);
  if (mode === 'Squads')
    return (
      <div className="detailed-card">
        <h2>Playing XI</h2>
        {score.lineup?.length ? (
          [...new Set(score.lineup.map((p) => p.team))].map((team) => (
            <section key={team}>
              <h3>{team}</h3>
              {score
                .lineup!.filter((p) => p.team === team)
                .map((p) => (
                  <div className="listrow" key={p.id}>
                    <b>{p.name}</b>
                    <small>{p.role || 'Player'}</small>
                  </div>
                ))}
            </section>
          ))
        ) : (
          <p className="muted">Playing XI not yet available from the provider.</p>
        )}
      </div>
    );
  return (
    <div className="detailed-card report-view">
      <div className="section-head">
        <h2>{mode === 'Overs' ? 'Over-by-over report' : 'Partnerships'}</h2>
      </div>
      {ds.length > 0 && (
        <div className="innings-selector">
          {ds.map((i) => (
            <button
              key={i.key}
              onClick={() => setKey(i.key)}
              className={'innings-choice ' + (i.key === d?.key ? 'selected' : '')}
            >
              <small>
                {i.team} · I{i.innings}
              </small>
              <strong>
                {i.runs}/{i.wickets}
                <small> ({i.overs} ov)</small>
              </strong>
            </button>
          ))}
        </div>
      )}
      {!d ? (
        <p className="muted">No detailed innings data has arrived yet.</p>
      ) : mode === 'Partnerships' ? (
        <PartnershipList d={d} />
      ) : (
        <>
          <div className="section-head">
            <h3>{d.team}</h3>
            <small>
              {d.reportCoverage === 'reconciled'
                ? 'Reconciled innings'
                : 'Partial delivery feed'}
            </small>
          </div>
          {!d.overReports?.length ? (
            <p className="muted">
              Over reports need ball-by-ball records. No such records were received for
              this innings yet.
            </p>
          ) : (
            <>
              <div className="over-legend">
                <span className="ball-chip four">4</span> Four{' '}
                <span className="ball-chip six">6</span> Six{' '}
                <span className="ball-chip wicket">W</span> Wicket{' '}
                <span className="ball-chip dot">•</span> Dot
              </div>
              <div className="over-list">
                {d.overReports.map((o) => (
                  <article className="over-card" key={o.over}>
                    <div className="over-card-head">
                      <div>
                        <b>Over {o.over}</b>
                        <small>
                          {o.score === null
                            ? 'Score unavailable'
                            : o.score + '/' + o.scoreWickets}
                        </small>
                      </div>
                      <div className="over-total">
                        <b>{show(o.runs)}</b>
                        <small>runs</small>
                      </div>
                    </div>
                    <div className="over-players">
                      {o.bowlers.join(' & ')} <span>to</span> {o.batters.join(' & ')}
                    </div>
                    <div className="over-balls">
                      {o.deliveries.map((b, i) => (
                        <span
                          key={b.id + ':' + i}
                          className={'ball-chip ' + b.kind}
                          title={b.bowler + ' to ' + b.batter + ': ' + b.outcome}
                          aria-label={b.outcome}
                        >
                          {b.label}
                        </span>
                      ))}
                    </div>
                    <div className="over-meta">
                      <span>
                        {o.fours} fours · {o.sixes} sixes · {o.dots} dots
                      </span>
                      <span>
                        {o.complete ? '6 legal balls' : o.legalBalls + ' legal balls'}
                      </span>
                    </div>
                  </article>
                ))}
              </div>
              <small className="muted">
                Newest overs first. Unavailable scores are not estimated; counts on
                partial reports describe recorded balls only.
              </small>
            </>
          )}
        </>
      )}
    </div>
  );
}
