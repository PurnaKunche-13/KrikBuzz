'use client';
import { useEffect, useRef, useState } from 'react';
import { request } from './http';
import { type PracticePick, type PracticeWallet, signedPoints } from './practice-history';
import type { MatchView, Outcome } from '@krikbuzz/contracts';
const OPTIONS = [
  ['DOT', 'Dot', 'Dot ball', 10],
  ['ONE', '1', '1 run', 10],
  ['TWO', '2', '2 runs', 20],
  ['THREE', '3', '3 runs', 50],
  ['FOUR', '4', 'Four', 30],
  ['SIX', '6', 'Six', 40],
  ['WICKET', 'W', 'Wicket', 50],
  ['WIDE', 'Wd', 'Wide', 30],
  ['NO_BALL', 'Nb', 'No ball', 60],
] as const;
type Pick = PracticePick;
type State = {
  open: boolean;
  reason: string;
  key?: string;
  innings?: number;
  count?: number;
  rows: Pick[];
  points: number;
  wallet: PracticeWallet;
};
const label = (o: string | null) =>
  OPTIONS.find((x) => x[0] === o)?.[2] || o || 'Pending';
export function LivePractice({
  match,
  token,
  onSignIn,
  offline,
  onWallet,
  onConfirmed,
}: {
  match: MatchView;
  token: string;
  onSignIn: () => void;
  offline: boolean;
  onWallet?: (wallet: PracticeWallet, at?: number) => void;
  onConfirmed?: () => void;
}) {
  const [state, setState] = useState<State | null>(null),
    [choice, setChoice] = useState<Outcome | null>(null),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  const confirmed = useRef(false),
    scope = useRef(0),
    latestRequest = useRef(0);
  const path = '/predictions/practice/' + encodeURIComponent(match.id);
  async function load(epoch: number) {
    const n = ++latestRequest.current,
      started = Date.now();
    try {
      const data = await request<State>(path, token);
      if (scope.current === epoch && n === latestRequest.current) {
        setState(data);
        setError('');
        onWallet?.(data.wallet, started);
      }
    } catch (e) {
      if (scope.current === epoch && n === latestRequest.current) {
        setState((old) =>
          old ? { ...old, open: false, reason: 'Prediction feed unavailable' } : null,
        );
        setError(e instanceof Error ? e.message : 'Prediction feed unavailable');
      }
    }
  }
  useEffect(() => {
    const epoch = ++scope.current;
    setState(null);
    setChoice(null);
    setError('');
    setBusy(false);
    confirmed.current = false;
    if (!token) return;
    let timer: ReturnType<typeof setTimeout>;
    let ended = false;
    const tick = async () => {
      if (!document.hidden) await load(epoch);
      if (!ended) timer = setTimeout(tick, 6000 + Math.random() * 1000);
    };
    void tick();
    return () => {
      ended = true;
      clearTimeout(timer);
      scope.current++;
    };
  }, [match.id, token]);
  const priorSequence = useRef(match.score.sequence);
  useEffect(() => {
    const changed = priorSequence.current !== match.score.sequence;
    priorSequence.current = match.score.sequence;
    if (!token || !changed || offline) return;
    const epoch = scope.current;
    const timer = setTimeout(() => void load(epoch), 300);
    return () => clearTimeout(timer);
  }, [match.score.sequence, token, offline]);
  useEffect(() => setChoice(null), [state?.key, state?.innings]);
  const locked = state?.rows.find(
    (p) => p.innings === state.innings && p.anchorCount === state.count,
  );
  const selectable =
    !!token && !offline && match.score.status === 'LIVE' && !locked && !busy;
  const open = selectable && !!state?.open;
  async function submit() {
    if (!open || !choice || !state?.key || confirmed.current) return;
    confirmed.current = true;
    setBusy(true);
    setError('');
    const epoch = scope.current;
    const captured = state;
    try {
      const pick = await request<Pick>(path, token, 'POST', {
        key: captured.key,
        innings: captured.innings,
        count: captured.count,
        outcome: choice,
      });
      if (scope.current !== epoch) return;
      latestRequest.current++;
      setState((s) =>
        s ? { ...s, rows: [pick, ...s.rows.filter((p) => p.id !== pick.id)] } : s,
      );
      setChoice(null);
      onConfirmed?.();
      void load(epoch);
    } catch (e) {
      if (scope.current === epoch)
        setError(
          e instanceof Error
            ? e.message
            : 'Unable to confirm. Retry to recover the existing pick.',
        );
    } finally {
      if (scope.current === epoch) {
        confirmed.current = false;
        setBusy(false);
      }
    }
  }
  const score = match.score,
    ball = Math.floor(score.legalBalls / 6) + '.' + (score.legalBalls % 6);
  return (
    <section className="panel prediction third-prediction">
      <div className="section-head">
        <div>
          <p className="eyebrow">LIVE MATCH · PRACTICE</p>
          <h2>Predict the 3rd upcoming ball</h2>
        </div>
        <span className="points">{token ? (state?.points ?? '—') : 0} practice pts</span>
      </div>
      <div className="third-track">
        {['Current', 'Next', 'Second', 'Target'].map((s, i) => (
          <div key={s} className={i === 3 ? 'target' : ''}>
            <small>{s}</small>
            <strong>{i === 0 ? ball : '+' + i}</strong>
          </div>
        ))}
      </div>
      <p className="muted">
        Pick the third recorded delivery (including wides and no-balls). Practice points
        can be used in the Reward store. This feed cannot verify pre-delivery timing.
        Incorrect picks deduct up to 3 points, never below zero.
      </p>
      <p role="status" className="muted">
        {!token
          ? 'Sign in to predict.'
          : offline
            ? 'Reconnect to play.'
            : locked
              ? 'Locked: ' + label(locked.outcome)
              : busy
                ? 'Confirming…'
                : !state
                  ? error
                    ? 'Prediction window unavailable'
                    : 'Loading live prediction window…'
                  : state.open
                    ? 'Select an outcome and confirm.'
                    : state.reason +
                      ' — you can choose now and confirm when the window opens.'}
      </p>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <div className="outcome-grid v15-grid">
        {OPTIONS.map(([key, short, name, points]) => (
          <button
            key={key}
            disabled={!selectable}
            className={(locked?.outcome ?? choice) === key ? 'selected' : ''}
            aria-pressed={(locked?.outcome ?? choice) === key}
            onClick={() => setChoice(key)}
          >
            <strong>{short}</strong>
            <b>{name}</b>
            <small>+{points} pts</small>
          </button>
        ))}
      </div>
      {!token ? (
        <button className="secondary wide" onClick={onSignIn}>
          Sign in to predict
        </button>
      ) : (
        <button
          className="primary wide"
          disabled={!open || !choice}
          onClick={() => void submit()}
        >
          {locked
            ? 'Prediction locked'
            : busy
              ? 'Confirming…'
              : choice
                ? 'Confirm · +' +
                  OPTIONS.find((x) => x[0] === choice)?.[3] +
                  ' practice pts'
                : 'Select your prediction'}
        </button>
      )}
      {token && (
        <button
          className="secondary wide"
          disabled={busy}
          onClick={() => void load(scope.current)}
        >
          Refresh predictions
        </button>
      )}
      {state?.rows.length ? (
        <div aria-live="polite">
          {state.rows.slice(0, 6).map((p) => (
            <div key={p.id} className="listrow">
              <div>
                <b>{label(p.outcome)}</b>
                <small>
                  Innings {p.innings} · delivery #{p.anchorCount + 3}
                </small>
                <small>
                  {p.status === 'PENDING'
                    ? 'Waiting for result'
                    : p.status === 'VOID'
                      ? 'Voided'
                      : label(p.actual) +
                        (p.status === 'INCORRECT' && p.appliedPoints === 0
                          ? ' · no points deducted'
                          : '')}
                </small>
              </div>
              <span
                className={
                  p.status === 'CORRECT'
                    ? 'accent'
                    : (p.appliedPoints ?? 0) < 0
                      ? 'negative'
                      : ''
                }
              >
                {p.status === 'PENDING'
                  ? 'Locked'
                  : p.status === 'VOID'
                    ? 'Void'
                    : signedPoints(p.appliedPoints)}
              </span>
            </div>
          ))}
        </div>
      ) : null}
    </section>
  );
}
