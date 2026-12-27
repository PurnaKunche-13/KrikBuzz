'use client';

import { useEffect, useState } from 'react';
import type { MatchView } from '@krikbuzz/contracts';
import { upcomingOver } from '@krikbuzz/contracts/simulation';
import { request } from './http';

type Bucket = '0-5' | '6-10' | '11+';
type Market = { game: number; innings: number; over: number; open: boolean };
type Pick = Market & {
  id: string;
  bucket: Bucket;
  actual: string | null;
  points: number | null;
};
type Rank = { rank: number; userId: string; name: string; points: number };
const buckets: Bucket[] = ['0-5', '6-10', '11+'];

export function DemoOverPrediction({
  match,
  token,
  offline,
  onSignIn,
}: {
  match: MatchView;
  token: string;
  offline: boolean;
  onSignIn: () => void;
}) {
  const [market, setMarket] = useState<Market | null>(null);
  const [picks, setPicks] = useState<Pick[]>([]);
  const [rank, setRank] = useState<Rank[]>([]);
  const [choice, setChoice] = useState<Bucket | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [revision, refresh] = useState(0);
  const path = '/matches/' + encodeURIComponent(match.id);

  useEffect(() => {
    setMarket(null);
    setPicks([]);
    setRank([]);
    setChoice(null);
    setError('');
  }, [match.id, token, offline]);

  useEffect(() => {
    if (offline) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    async function load() {
      try {
        const [data, leaders] = await Promise.all([
          token
            ? request<{ market: Market; predictions: Pick[] }>(
                path + '/predictions',
                token,
              )
            : Promise.resolve(null),
          request<Rank[]>(path + '/leaderboard'),
        ]);
        if (!active) return;
        setMarket(data?.market ?? null);
        setPicks(data?.predictions ?? []);
        setRank(leaders);
        setError('');
      } catch (e) {
        if (active) {
          setMarket(null);
          setError(e instanceof Error ? e.message : 'Prediction service unavailable.');
        }
      } finally {
        if (active) timer = setTimeout(load, 5000 + Math.random() * 2000);
      }
    }
    void load();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [
    path,
    token,
    offline,
    revision,
    match.score.game,
    match.score.innings,
    Math.floor(match.score.legalBalls / 6),
    match.score.overDeliveries === 1,
  ]);

  useEffect(() => setChoice(null), [market?.game, market?.innings, market?.over]);
  const target = upcomingOver(match.score);
  const currentMarket =
    market &&
    market.game === target.game &&
    market.innings === target.innings &&
    market.over === target.over
      ? market
      : null;
  const locked =
    target &&
    picks.find(
      (p) =>
        p.game === target.game && p.innings === target.innings && p.over === target.over,
    );
  const open = !!token && !offline && !!currentMarket?.open && !locked && !busy;
  async function submit() {
    if (!open || !market || !choice) return;
    setBusy(true);
    setError('');
    try {
      const p = await request<Pick>(path + '/predictions', token, 'POST', {
        game: market.game,
        innings: market.innings,
        over: market.over,
        bucket: choice,
      });
      setPicks((old) => [p, ...old.filter((v) => v.id !== p.id)]);
      setChoice(null);
      refresh((r) => r + 1);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Prediction could not be confirmed.');
      refresh((r) => r + 1);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel prediction third-prediction">
      <div className="section-head">
        <div>
          <p className="eyebrow">SIMULATED MATCH · OVER GAME</p>
          <h2>Predict the next over</h2>
        </div>
      </div>
      <p className="muted">
        Predict total runs in the next full over. Exact: +10 ranking points; neighbouring
        range: +3; otherwise: 0. These match-ranking points cannot be redeemed in the
        reward store.
      </p>
      <div className="feature-tabs">
        <span className="simtag">
          Game {target.game} · Innings {target.innings} · Over {target.over}
        </span>
      </div>
      <div className="outcome-grid">
        {buckets.map((bucket) => (
          <button
            key={bucket}
            type="button"
            className={choice === bucket || locked?.bucket === bucket ? 'selected' : ''}
            disabled={!open}
            aria-pressed={choice === bucket || locked?.bucket === bucket}
            onClick={() => setChoice(bucket)}
          >
            <strong>{bucket}</strong>
            <small>Runs</small>
          </button>
        ))}
      </div>
      {offline ? (
        <p className="muted" role="status">
          Read-only score preview. Predictions are unavailable until the server
          reconnects.
        </p>
      ) : !token ? (
        <button className="secondary wide" onClick={onSignIn}>
          Sign in to predict
        </button>
      ) : locked ? (
        <p role="status">
          Prediction confirmed: {locked.bucket} runs. Cannot be changed.
        </p>
      ) : (
        <button
          className="primary wide"
          disabled={!open || !choice}
          onClick={() => void submit()}
        >
          {busy
            ? 'Confirming…'
            : currentMarket?.open
              ? 'Confirm prediction'
              : 'Waiting for next over'}
        </button>
      )}
      {error && (
        <p role="alert" className="muted">
          {error}
        </p>
      )}
      <details>
        <summary>My over predictions</summary>
        {!picks.length && (
          <p className="muted">
            {offline ? 'History unavailable offline.' : 'No predictions yet.'}
          </p>
        )}
        {picks.map((p) => (
          <p key={p.id}>
            Game {p.game} · innings {p.innings} · over {p.over}: {p.bucket} runs ·{' '}
            {p.actual === 'VOID'
              ? 'Void — over not played'
              : p.points === null
                ? 'Pending'
                : '+' + p.points + ' pts'}
          </p>
        ))}
      </details>
      <details>
        <summary>Simulator leaderboard</summary>
        {!rank.length && (
          <p className="muted">
            {offline ? 'Rankings unavailable offline.' : 'No settled rankings yet.'}
          </p>
        )}
        {rank.map((r) => (
          <p key={r.userId}>
            #{r.rank} {r.name} · {r.points} pts
          </p>
        ))}
      </details>
    </section>
  );
}
