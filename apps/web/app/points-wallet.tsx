'use client';
import { useEffect, useState } from 'react';
import { request } from './http';
type Wallet = {
  available: number;
  lifetime: number;
  today: number;
  weekly: number;
  redeemed: number;
  prediction: number;
  bonus: number;
  accuracy: number | null;
  history: { id: string; kind: string; delta: number; createdAt: string }[];
};
export function PointsWallet({ token, revision }: { token: string; revision?: string }) {
  const [wallet, setWallet] = useState<Wallet | null>(null),
    [error, setError] = useState(''),
    [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    setWallet(null);
    setError('');
    if (token)
      request<Wallet>('/predictions/wallet', token)
        .then((v) => {
          if (active) setWallet(v);
        })
        .catch((e) => {
          if (active) setError(String(e));
        });
    return () => {
      active = false;
    };
  }, [token, retry, revision]);
  return (
    <section className="panel inner">
      <h2>Redeemable points wallet</h2>
      <p className="muted">
        Reward-store points only · practice points are tracked separately · earnings
        periods in UTC
      </p>
      {!token ? (
        <p>Sign in to view your wallet.</p>
      ) : error ? (
        <>
          <p role="alert">{error}</p>
          <button onClick={() => setRetry((x) => x + 1)}>Retry</button>
        </>
      ) : !wallet ? (
        <p>Loading wallet…</p>
      ) : (
        <>
          <div className="stats">
            {Object.entries({
              Available: wallet.available,
              'Lifetime credits': wallet.lifetime,
              Today: wallet.today,
              Weekly: wallet.weekly,
              'Prediction credits': wallet.prediction,
              'Bonus credits': wallet.bonus,
              'Order costs': wallet.redeemed,
              'Ball accuracy':
                wallet.accuracy === null ? '—' : wallet.accuracy.toFixed(1) + '%',
            }).map(([k, v]) => (
              <div key={k}>
                <small>{k}</small>
                <strong>{v}</strong>
              </div>
            ))}
          </div>
          <button className="secondary" onClick={() => setRetry((x) => x + 1)}>
            Refresh wallet
          </button>
          <h3>Recent transactions</h3>
          {wallet.history.length ? (
            wallet.history.map((t) => (
              <div className="listrow" key={t.id}>
                <div>
                  {t.kind}
                  <small>{new Date(t.createdAt).toLocaleString()}</small>
                </div>
                <b>
                  {t.delta > 0 ? '+' : ''}
                  {t.delta}
                </b>
              </div>
            ))
          ) : (
            <p>No transactions yet.</p>
          )}
        </>
      )}
    </section>
  );
}
