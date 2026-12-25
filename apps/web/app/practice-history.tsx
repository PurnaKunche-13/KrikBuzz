'use client';
export type PracticeWallet = {
  available: number;
  redeemed: number;
  clubSpent?: number;
  correctionOffset: number;
  earned: number;
  deducted: number;
  correct: number;
  incorrect: number;
  voided: number;
  settled: number;
};
export type PracticePick = {
  id: string;
  matchId: string;
  matchName?: string;
  innings: number;
  anchorCount: number;
  anchorKey: string;
  outcome: string;
  actual: string | null;
  status: string;
  points: number | null;
  appliedPoints: number | null;
  nominalPoints: number | null;
  balanceAfter: number | null;
  createdAt: string;
  settledAt: string | null;
};
export type PracticeSummary = {
  wallet: PracticeWallet;
  rows: PracticePick[];
  count: number;
  page: number;
  pageSize: number;
};
const names: Record<string, string> = {
  DOT: 'Dot ball',
  ONE: '1 run',
  TWO: '2 runs',
  THREE: '3 runs',
  FOUR: 'Four',
  SIX: 'Six',
  WICKET: 'Wicket',
  WIDE: 'Wide',
  NO_BALL: 'No ball',
  VOID: 'Void',
};
export const practiceLabel = (value: string | null) =>
  value ? names[value] || value : 'Pending';
export const signedPoints = (n: number | null) =>
  n === null ? 'Pending' : n > 0 ? '+' + n + ' pts' : n + ' pts';
export function PracticeWalletPanel({
  wallet,
  error,
  onRefresh,
}: {
  wallet: PracticeWallet | null;
  error: string;
  onRefresh: () => void;
}) {
  const accuracy =
    wallet && wallet.correct + wallet.incorrect
      ? Math.round((100 * wallet.correct) / (wallet.correct + wallet.incorrect)) + '%'
      : '—';
  return (
    <section className="panel inner">
      <div className="section-head">
        <h2>My practice points</h2>
        <button className="secondary" onClick={onRefresh}>
          Refresh
        </button>
      </div>
      <p className="muted">Use your live-match practice points in the Reward store.</p>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {!wallet ? (
        <p className="muted">Loading practice balance…</p>
      ) : (
        <>
          <div className="stats">
            <div>
              <small>AVAILABLE</small>
              <strong className="accent">{wallet.available.toLocaleString()}</strong>
            </div>
            <div>
              <small>EARNED</small>
              <strong>+{wallet.earned.toLocaleString()}</strong>
            </div>
            <div>
              <small>DEDUCTED</small>
              <strong>{wallet.deducted ? -wallet.deducted : 0}</strong>
            </div>
            <div>
              <small>REDEEMED</small>
              <strong>{wallet.redeemed.toLocaleString()}</strong>
            </div>
            <div>
              <small>CLUB CREATION</small>
              <strong>{(wallet.clubSpent ?? 0).toLocaleString()}</strong>
            </div>
            <div>
              <small>ACCURACY</small>
              <strong>{accuracy}</strong>
            </div>
          </div>
          {wallet.correctionOffset > 0 && (
            <p className="muted">
              A corrected result adjusted previously spent points. The next{' '}
              {wallet.correctionOffset} earned points offset the adjustment; your
              available balance stays at zero until then.
            </p>
          )}
          <p className="muted">
            Incorrect predictions deduct up to 3 available points. Your balance cannot go
            below zero.
          </p>
        </>
      )}
    </section>
  );
}
export function PracticeHistory({
  summary,
  error,
  page,
  onPage,
  onRefresh,
}: {
  summary: PracticeSummary | null;
  error: string;
  page: number;
  onPage: (p: number) => void;
  onRefresh: () => void;
}) {
  return (
    <section className="panel inner">
      <div className="section-head">
        <div>
          <h2>Live match prediction history</h2>
          <p className="muted">Practice points · all matches</p>
        </div>
        <button className="secondary" onClick={onRefresh}>
          Refresh
        </button>
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {!summary ? (
        <p className="muted">Loading predictions…</p>
      ) : !summary.rows.length ? (
        <p className="muted">No live match predictions yet.</p>
      ) : (
        <div aria-live="polite">
          {summary.rows.map((p) => (
            <article className="listrow" key={p.id}>
              <div>
                <b>{p.matchName || p.matchId}</b>
                <small>
                  Innings {p.innings} · delivery #{p.anchorCount + 3} ·{' '}
                  {new Date(p.createdAt).toLocaleString()}
                </small>
                <small>
                  Your pick: {practiceLabel(p.outcome)} · Actual:{' '}
                  {practiceLabel(p.actual)}
                </small>
                <small>
                  {p.status === 'INCORRECT' && p.appliedPoints === 0
                    ? 'Incorrect · no points deducted'
                    : p.status === 'INCORRECT' && p.appliedPoints !== p.nominalPoints
                      ? 'Incorrect · limited to balance'
                      : p.status === 'CORRECT'
                        ? 'Correct'
                        : p.status === 'VOID'
                          ? 'Voided'
                          : 'Pending'}
                </small>
              </div>
              <div className="practice-history-points">
                <strong
                  className={
                    p.appliedPoints && p.appliedPoints > 0
                      ? 'accent'
                      : p.appliedPoints && p.appliedPoints < 0
                        ? 'negative'
                        : ''
                  }
                >
                  {p.status === 'VOID' ? 'Void' : signedPoints(p.appliedPoints)}
                </strong>
                {p.balanceAfter !== null && <small>Balance: {p.balanceAfter}</small>}
              </div>
            </article>
          ))}
        </div>
      )}
      {summary && summary.count > summary.pageSize && (
        <div className="section-head">
          <button
            className="secondary"
            disabled={page <= 1}
            onClick={() => onPage(page - 1)}
          >
            Previous
          </button>
          <small>
            Page {page} / {Math.ceil(summary.count / summary.pageSize)}
          </small>
          <button
            className="secondary"
            disabled={page * summary.pageSize >= summary.count}
            onClick={() => onPage(page + 1)}
          >
            Next
          </button>
        </div>
      )}
    </section>
  );
}
