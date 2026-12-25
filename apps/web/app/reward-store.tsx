'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { User } from '@krikbuzz/contracts';
import type { PracticeWallet } from './practice-history';
import {
  CheckoutDialog,
  OrderCard,
  type DeliveryAddress,
  type OrderReward,
  type RewardOrder,
} from './reward-orders';
import { request, rewardImageSrc } from './http';

const errorText = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

export function RewardStore({
  token,
  user,
  wallet,
  onWallet,
  onRefreshWallet,
  onSignIn,
}: {
  token: string;
  user: User | null;
  wallet: PracticeWallet | null;
  onWallet: (wallet: PracticeWallet, at?: number) => void;
  onRefreshWallet: () => void;
  onSignIn: () => void;
}) {
  const [tab, setTab] = useState<'products' | 'orders'>('products');
  const [products, setProducts] = useState<OrderReward[]>([]);
  const [orders, setOrders] = useState<RewardOrder[]>([]);
  const [selection, setSelection] = useState<OrderReward | null>(null);
  const [productError, setProductError] = useState('');
  const [orderError, setOrderError] = useState('');
  const [loadingProducts, setLoadingProducts] = useState(true);
  const [loadingOrders, setLoadingOrders] = useState(false);
  const [loadedOrders, setLoadedOrders] = useState(false);
  const [confirmed, setConfirmed] = useState<RewardOrder | null>(null);
  const mounted = useRef(true);
  const activeToken = useRef(token);
  const walletCallback = useRef(onWallet);
  walletCallback.current = onWallet;
  const orderRead = useRef(0);
  const productRead = useRef(0);
  const requestKeys = useRef<Record<string, string>>({});
  activeToken.current = token;
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      orderRead.current++;
      productRead.current++;
    };
  }, []);

  const loadProducts = useCallback(async () => {
    const read = ++productRead.current;
    setLoadingProducts(true);
    try {
      const result = await request<OrderReward[]>('/rewards');
      if (!mounted.current || read !== productRead.current) return;
      setProducts(result);
      setProductError('');
    } catch (e) {
      if (mounted.current && read === productRead.current) setProductError(errorText(e));
    } finally {
      if (mounted.current && read === productRead.current) setLoadingProducts(false);
    }
  }, []);
  const loadOrders = useCallback(
    async (background = false) => {
      if (!token) return;
      const read = ++orderRead.current;
      const current = () =>
        mounted.current && activeToken.current === token && read === orderRead.current;
      if (!background) setLoadingOrders(true);
      try {
        const result = await request<RewardOrder[]>('/rewards/orders', token);
        if (!current()) return;
        setOrders(result);
        setLoadedOrders(true);
        setOrderError('');
      } catch (e) {
        if (current()) setOrderError(errorText(e));
      } finally {
        if (current()) setLoadingOrders(false);
      }
    },
    [token],
  );
  useEffect(() => {
    void loadProducts();
  }, [loadProducts]);
  useEffect(() => {
    if (!token || !user) {
      setOrders([]);
      setLoadedOrders(false);
      setConfirmed(null);
      return;
    }
    void loadOrders();
    return () => {
      orderRead.current++;
    };
  }, [token, user?.id, loadOrders]);
  useEffect(() => {
    if (tab !== 'orders' || !token) return;
    let timer: ReturnType<typeof setTimeout>;
    let active = true;
    const poll = async () => {
      if (!document.hidden) await loadOrders(true);
      if (active) timer = setTimeout(poll, 15000);
    };
    timer = setTimeout(poll, 15000);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [tab, token, loadOrders]);

  // The identifier survives closing checkout or reloading this browser tab after
  // an uncertain network response. No phone or address is stored in the browser.
  function checkoutKey(reward: OrderReward) {
    const storageKey = 'kb:redemption:' + user?.id + ':' + reward.id;
    let key = requestKeys.current[storageKey];
    try {
      key = key || sessionStorage.getItem(storageKey) || '';
    } catch {}
    key = key || crypto.randomUUID();
    requestKeys.current[storageKey] = key;
    try {
      sessionStorage.setItem(storageKey, key);
    } catch {}
    return { storageKey, key };
  }
  async function confirm(delivery: DeliveryAddress) {
    if (!selection || !user || !token)
      throw new Error('Sign in before confirming your redemption.');
    const { key, storageKey } = checkoutKey(selection);
    const result = await request<RewardOrder & { wallet: PracticeWallet }>(
      '/rewards/redeem',
      token,
      'POST',
      {
        rewardId: selection.id,
        requestId: key,
        expectedCost: selection.cost,
        delivery,
      },
    );
    // After success, the next intentional redemption receives a new request ID.
    delete requestKeys.current[storageKey];
    try {
      sessionStorage.removeItem(storageKey);
    } catch {}
    // A successful order may complete after navigating away from this store.
    // Refresh the parent wallet independently of the component's visibility.
    if (mounted.current) walletCallback.current(result.wallet, Date.now());
    else onWallet(result.wallet, Date.now());
    onRefreshWallet();
    if (!mounted.current) return;
    orderRead.current++;
    setOrders((old) => [result, ...old.filter((o) => o.id !== result.id)]);
    setLoadedOrders(true);
    setConfirmed(result);
    setSelection(null);
    setTab('orders');
    void loadProducts();
    // The latest effect or polling refresh handles a token change while confirming.
    if (activeToken.current === token) void loadOrders(true);
  }
  return (
    <div className="order-section">
      <div className="section-head reward-store-heading">
        <h2>Cricket rewards</h2>
        <div className="reward-balance">
          <small>Available practice points</small>
          <strong className="accent">
            {user ? (wallet?.available.toLocaleString() ?? '—') : 'Sign in'}
          </strong>
        </div>
      </div>
      <div className="feature-tabs reward-store-tabs" aria-label="Reward store sections">
        <button
          className={tab === 'products' ? 'primary' : 'secondary'}
          aria-pressed={tab === 'products'}
          onClick={() => setTab('products')}
        >
          Products
        </button>
        <button
          className={tab === 'orders' ? 'primary' : 'secondary'}
          aria-pressed={tab === 'orders'}
          onClick={() => {
            setTab('orders');
            if (token) void loadOrders();
          }}
        >
          My orders{orders.length ? ' (' + orders.length + ')' : ''}
        </button>
      </div>
      {tab === 'products' ? (
        <>
          <div className="section-head">
            <p className="muted">
              Redeem products using the points earned from your predictions.
            </p>
            <button
              className="secondary"
              onClick={() => void loadProducts()}
              disabled={loadingProducts}
            >
              Refresh products
            </button>
          </div>
          {productError && (
            <p className="error" role="alert">
              {productError}
            </p>
          )}
          {loadingProducts && !products.length && (
            <p className="muted">Loading rewards…</p>
          )}
          {!loadingProducts && !productError && !products.length && (
            <section className="panel inner muted">No rewards are available yet.</section>
          )}
          <div className="reward-grid">
            {products.map((reward) => (
              <section key={reward.id} className="panel inner">
                <div className="rewardart">
                  {rewardImageSrc(reward.imageUrl) ? (
                    <img
                      src={rewardImageSrc(reward.imageUrl)}
                      alt={reward.name}
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      onError={(e) => {
                        e.currentTarget.style.display = 'none';
                      }}
                    />
                  ) : (
                    <span aria-hidden="true">◇</span>
                  )}
                </div>
                <small className="muted">{reward.category || 'Cricket'}</small>
                <h3>{reward.name}</h3>
                <p className="muted">{reward.description}</p>
                <div className="section-head">
                  <b className="accent">{reward.cost.toLocaleString()} pts</b>
                  <small>{reward.stock} in stock</small>
                </div>
                <button
                  className="primary wide"
                  disabled={
                    !reward.stock ||
                    (!!user && (!wallet || wallet.available < reward.cost))
                  }
                  onClick={() => (user ? setSelection(reward) : onSignIn())}
                >
                  {!reward.stock
                    ? 'Out of stock'
                    : !user
                      ? 'Sign in to redeem'
                      : !wallet
                        ? 'Checking points…'
                        : wallet.available < reward.cost
                          ? 'Insufficient points'
                          : 'Redeem'}
                </button>
              </section>
            ))}
          </div>
        </>
      ) : (
        <>
          <div className="section-head">
            <h2>My orders</h2>
            {user && (
              <button
                className="secondary"
                disabled={loadingOrders}
                onClick={() => void loadOrders()}
              >
                {loadingOrders ? 'Refreshing…' : 'Refresh orders'}
              </button>
            )}
          </div>
          {confirmed && (
            <div className="notice" role="status">
              <div>
                <b>Redemption confirmed!</b>
                <p>
                  {confirmed.reward.name} · {confirmed.cost.toLocaleString()} points
                  deducted. Track your delivery below.
                </p>
              </div>
              <button
                type="button"
                aria-label="Dismiss confirmation"
                onClick={() => setConfirmed(null)}
              >
                ×
              </button>
            </div>
          )}
          {!user ? (
            <section className="panel inner">
              <p>Sign in to see your orders.</p>
              <button className="primary" onClick={onSignIn}>
                Sign in
              </button>
            </section>
          ) : (
            <>
              {orderError && (
                <p className="error" role="alert">
                  {orderError}
                </p>
              )}
              {!loadedOrders && !orderError && (
                <p className="muted">Loading your orders…</p>
              )}
              {loadedOrders && !orders.length && (
                <section className="panel inner">
                  <p className="muted">No orders yet.</p>
                  <button className="secondary" onClick={() => setTab('products')}>
                    Browse rewards
                  </button>
                </section>
              )}
              {orders.map((order) => (
                <OrderCard order={order} key={order.id} />
              ))}
            </>
          )}
        </>
      )}
      {user && selection && (
        <CheckoutDialog
          key={selection.id}
          reward={selection}
          recipientName={user.name}
          balance={wallet?.available ?? null}
          onCancel={() => {
            setSelection(null);
            void loadProducts();
            void loadOrders(true);
          }}
          onConfirm={confirm}
        />
      )}
    </div>
  );
}
