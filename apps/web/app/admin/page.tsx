'use client';
import { useState, useEffect, useCallback, useRef } from 'react';
import type { User, MatchView, PlatformUpdate } from '@krikbuzz/contracts';
import { AdminExpansion } from '../features';
import { AdminQuiz, AdminSquads } from '../community-widgets';
import {
  CricketManagement,
  CricketOverview,
  cricketSections,
  type CricketSection,
  type CricketAdminScope,
} from '../cricket-admin';
import { AdminOrders, orderIsOpen, type RewardOrder } from '../reward-orders';
import { googleSignIn, signOut, useSession, completeAuthTiming } from '../supabase-auth';
import { request, uploadRewardImage, rewardImageSrc } from '../http';
type Reward = {
  id: string;
  name: string;
  description: string;
  cost: number;
  stock: number;
  active: boolean;
  category: string;
  imageUrl: string;
  version: number;
};
type Overview = {
  viewer: User;
  mode: string;
  users: (User & { suspended?: boolean })[];
  matches: MatchView[];
  predictions: number;
  rewards: Reward[];
  orders: RewardOrder[];
};
type Access = {
  email: string;
  subject: string;
  reason: string;
  role: string;
  emailAllowed: boolean;
  googleEmailVerified: boolean;
};
const emptyReward: Reward = {
  id: '',
  name: '',
  description: '',
  cost: 10,
  stock: 1,
  active: true,
  category: 'Cricket',
  imageUrl: '',
  version: 0,
};
const tabs = [
  'Overview',
  'Products',
  'Orders',
  'Platform updates',
  'Management',
  'Quiz questions',
  'Dream XI squads',
] as const;
type Tab = (typeof tabs)[number] | CricketSection;
const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));
function ProductImage({ reward }: { reward: Reward }) {
  const [error, setError] = useState(false);
  useEffect(() => setError(false), [reward.imageUrl]);
  return (
    <div className="admin-product-image">
      {rewardImageSrc(reward.imageUrl) && !error ? (
        <img
          src={rewardImageSrc(reward.imageUrl)}
          alt=""
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setError(true)}
        />
      ) : (
        <span>{reward.category || 'Cricket'}</span>
      )}
    </div>
  );
}
function ProductPhotoInput({ reward, busy }: { reward: Reward; busy: boolean }) {
  const [file, setFile] = useState<File | null>(null),
    [preview, setPreview] = useState(''),
    [failed, setFailed] = useState(false);
  useEffect(() => {
    setFailed(false);
    if (!file) {
      setPreview('');
      return;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  const src = file ? preview : rewardImageSrc(reward.imageUrl);
  return (
    <div className="product-photo-input">
      <div className="product-photo-preview">
        {src && !failed ? (
          <img src={src} alt="Product image preview" onError={() => setFailed(true)} />
        ) : (
          <span>No photo preview</span>
        )}
      </div>
      <div className="product-photo-fields">
        <label>
          Product photo
          <input
            name="image"
            type="file"
            accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
            disabled={busy}
            onChange={(e) => {
              setFile(e.target.files?.[0] || null);
            }}
          />
          <small>
            JPG, PNG or WebP · up to 10 MB · fitted to 640 × 640 WebP automatically
          </small>
        </label>
        {file && (
          <small
            role="status"
            className={file.size > 10 * 1024 * 1024 ? 'negative' : 'muted'}
          >
            {file.name} · {Math.ceil(file.size / 1024).toLocaleString()} KB
            {file.size > 10 * 1024 * 1024 ? ' · exceeds the upload limit' : ''}
          </small>
        )}
        <label>
          Existing image URL or uploaded image reference
          <input
            name="imageUrl"
            type="text"
            defaultValue={reward.imageUrl || ''}
            maxLength={2048}
            placeholder="https://…"
          />
          <small>
            Leave unchanged to keep the current photo. A selected file replaces it when
            saved.
          </small>
        </label>
      </div>
    </div>
  );
}
function UpdatePanel({ token }: { token: string }) {
  const [value, setValue] = useState<PlatformUpdate | null>(null),
    [message, setMessage] = useState(''),
    [failed, setFailed] = useState(false),
    [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    setMessage('');
    setFailed(false);
    try {
      setValue(await request<PlatformUpdate>('/admin/platform-update', token));
    } catch (e) {
      setFailed(true);
      setMessage(errorText(e));
    }
  }, [token]);
  useEffect(() => {
    void load();
  }, [load]);
  return (
    <section className="panel inner">
      <h2>Publish platform update</h2>
      <p className="muted">
        Share announcements, new feature release notes or maintenance information on the
        fan website. Publishing a notice does not deploy new code.
      </p>
      {message && (
        <p className={failed ? 'error' : 'notice'} role="status">
          {message}
        </p>
      )}
      {value ? (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (busy) return;
            const f = new FormData(e.currentTarget);
            setBusy(true);
            setMessage('');
            setFailed(false);
            try {
              const saved = await request<PlatformUpdate>(
                '/admin/platform-update',
                token,
                'PUT',
                {
                  title: f.get('title'),
                  message: f.get('message'),
                  active: f.get('active') === 'on',
                },
              );
              setValue(saved);
              setMessage(
                saved.active
                  ? 'Update published to the fan website.'
                  : 'Update saved and hidden.',
              );
            } catch (e) {
              setFailed(true);
              setMessage(errorText(e));
            } finally {
              setBusy(false);
            }
          }}
          key={value.updatedAt || 'new'}
        >
          <label>
            Update title
            <input
              name="title"
              required
              minLength={2}
              maxLength={100}
              defaultValue={value.title}
            />
          </label>
          <label>
            Release notes or announcement
            <textarea
              name="message"
              required
              maxLength={1500}
              defaultValue={value.message}
            />
          </label>
          <label className="check">
            <input type="checkbox" name="active" defaultChecked={value.active} /> Publish
            on the fan website
          </label>
          <button className="primary" disabled={busy}>
            {busy ? 'Saving…' : 'Save update'}
          </button>
          {value.updatedAt && (
            <small className="muted">
              Last saved {new Date(value.updatedAt).toLocaleString()}
            </small>
          )}
        </form>
      ) : (
        <button className="secondary" onClick={() => void load()}>
          Load platform settings
        </button>
      )}
    </section>
  );
}

export default function AdminPage() {
  const { token, ready, error: sessionError } = useSession();
  const [denied, setDenied] = useState(false),
    [access, setAccess] = useState<Access | null>(null),
    [authWork, setAuthWork] = useState<'login' | 'logout' | null>(null);
  const [admin, setAdmin] = useState<Overview | null>(null),
    [editing, setEditing] = useState<Reward | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [notice, setNotice] = useState(''),
    [checking, setChecking] = useState(false);
  const [tab, setTab] = useState<Tab>('Overview'),
    [search, setSearch] = useState(''),
    [filter, setFilter] = useState('All');
  const [cricketScope, setCricketScope] = useState<CricketAdminScope | undefined>();
  const [cricketVisit, setCricketVisit] = useState(0);
  function navigateCricket(section: CricketSection, scope?: CricketAdminScope) {
    setTab(section);
    setCricketScope(scope);
    setCricketVisit((value) => value + 1);
    setEditing(null);
    setNotice('');
    setError('');
  }
  const latestToken = useRef(token);
  latestToken.current = token;
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (editing) formRef.current?.scrollIntoView({ block: 'nearest', behavior: 'auto' });
  }, [editing]);
  const loadPage = useCallback(async () => {
    if (!token) return;
    setChecking(true);
    setError('');
    try {
      const data = await request<Overview>('/admin/overview', token);
      if (latestToken.current !== token) return;
      setAdmin(data);
      setDenied(false);
      setAccess(null);
      completeAuthTiming();
    } catch (e) {
      if (latestToken.current !== token) return;
      setAdmin(null);
      const forbidden = (e as any)?.status === 403;
      setDenied(forbidden);
      setError(errorText(e));
      if (forbidden)
        try {
          const detail = await request<Access>('/auth/admin-access', token);
          if (latestToken.current === token) setAccess(detail);
        } catch {
          if (latestToken.current === token) setAccess(null);
        }
    } finally {
      if (latestToken.current === token) setChecking(false);
    }
  }, [token]);
  useEffect(() => {
    setAdmin(null);
    setDenied(false);
    setAccess(null);
    setError('');
    setEditing(null);
    if (token) void loadPage();
  }, [token, loadPage]);
  function login() {
    if (authWork) return;
    setAuthWork('login');
    setError('');
    void googleSignIn('/admin').catch((e) => {
      setError(errorText(e));
      setAuthWork(null);
    });
  }
  function logout() {
    if (authWork) return;
    setAuthWork('logout');
    setError('');
    void signOut()
      .then(() => {
        latestToken.current = '';
        setAdmin(null);
        setAccess(null);
        setDenied(false);
      })
      .catch((e) => setError(errorText(e)))
      .finally(() => setAuthWork(null));
  }
  async function action(fn: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await fn();
    } catch (e) {
      setNotice('');
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  const liveMode = admin?.mode !== 'demo';
  const products =
    admin?.rewards.filter(
      (r) =>
        (filter === 'All' ||
          (filter === 'Active' && r.active) ||
          (filter === 'Inactive' && !r.active) ||
          (filter === 'Out of stock' && r.stock === 0)) &&
        [r.name, r.description, r.category]
          .join(' ')
          .toLowerCase()
          .includes(search.toLowerCase()),
    ) || [];
  return (
    <div className="admin-shell admin-v9">
      <header className="top">
        <div>
          <p className="eyebrow">KRIKBUZZ LIVE</p>
          <h1>Control centre</h1>
          {admin && <small className="muted">Administrator · {admin.viewer.email}</small>}
        </div>
        <div className="header-actions">
          <a className="secondary" href="/">
            Fan website
          </a>
          {token && (
            <button className="secondary" disabled={!!authWork} onClick={logout}>
              {authWork === 'logout' ? 'Signing out…' : 'Sign out'}
            </button>
          )}
        </div>
      </header>
      {notice && (
        <p className="notice" role="status">
          {notice}
        </p>
      )}
      {(error || sessionError) && (
        <p className="error" role="alert">
          {error || sessionError}
        </p>
      )}
      {!ready ? (
        <p>Checking session…</p>
      ) : !token ? (
        <section className="panel inner authbox">
          <h2>Administrator sign-in</h2>
          <p>Use your authorized Google account.</p>
          <button className="primary" disabled={!!authWork} onClick={login}>
            {authWork === 'login' ? 'Opening Google…' : 'Continue with Google'}
          </button>
        </section>
      ) : denied ? (
        <section className="panel inner access-panel">
          <h2>Administrator access required</h2>
          <p className="muted">
            Your Google session is signed in, but administration requires an account
            authorized by the server owner.
          </p>
          {access && (
            <div className="access-info">
              <small>Signed-in Google account</small>
              <b>{access.email}</b>
              <small>Access check</small>
              <strong>
                {access.reason === 'EMAIL_NOT_ALLOWED'
                  ? 'This email is not in the administrator allowlist.'
                  : access.reason === 'GOOGLE_EMAIL_NOT_VERIFIED'
                    ? 'The email is listed, but Google verification metadata was not confirmed.'
                    : 'Account configuration needs to be rechecked.'}
              </strong>
            </div>
          )}
          <h3>If this is your project</h3>
          <ol className="admin-steps">
            <li>
              Run <code>configure-admin.bat</code> in the extracted project folder.
            </li>
            <li>
              Enter your exact Google email shown above. The script saves your server
              allowlist and restarts the API.
            </li>
            {access?.reason === 'GOOGLE_EMAIL_NOT_VERIFIED' && (
              <li>
                Verify your own user in Supabase Authentication → Users, then enter that
                account’s exact UUID in the optional prompt. Never use a UUID supplied by
                someone else.
              </li>
            )}
            <li>Click Retry access after the API restarts.</li>
          </ol>
          <div className="actions">
            <button
              className="primary"
              disabled={checking}
              onClick={() => void loadPage()}
            >
              {checking ? 'Checking…' : 'Retry access'}
            </button>
            <button className="secondary" onClick={logout}>
              Use another account
            </button>
          </div>
        </section>
      ) : !admin ? (
        <div className="panel inner">
          {error ? (
            <button className="secondary" onClick={() => void loadPage()}>
              Retry verification
            </button>
          ) : (
            <div className="auth-progress" role="status">
              <span className="auth-spinner" />
              Verifying administrator access…
            </div>
          )}
        </div>
      ) : (
        <>
          <div className="admin-cricket-layout">
            <nav className="admin-nav admin-cricket-sidebar" aria-label="Admin sections">
              <div className="admin-nav-label">Platform management</div>
              {tabs.map((t) => (
                <button
                  key={t}
                  disabled={busy}
                  onClick={() => {
                    setTab(t);
                    setEditing(null);
                    setNotice('');
                    setError('');
                  }}
                  className={tab === t ? 'active' : ''}
                >
                  {t === 'Dream XI squads' ? 'Legacy Dream XI squads' : t}
                </button>
              ))}
              <div className="admin-nav-label">Cricket Management</div>
              {cricketSections.map((section) => (
                <button
                  key={section}
                  disabled={busy}
                  className={tab === section ? 'active' : ''}
                  aria-current={tab === section ? 'page' : undefined}
                  onClick={() => navigateCricket(section)}
                >
                  {section}
                </button>
              ))}
              <button
                className="secondary"
                disabled={checking || busy}
                onClick={() => void loadPage()}
              >
                {checking ? 'Refreshing…' : 'Refresh'}
              </button>
            </nav>
            <div className="admin-cricket-main">
              {tab === 'Overview' && (
                <>
                  <section className="admin-metrics">
                    {[
                      { label: 'Products', value: admin.rewards.length },
                      {
                        label: 'Active products',
                        value: admin.rewards.filter((r) => r.active).length,
                      },
                      {
                        label: 'Open orders (recent)',
                        value: admin.orders.filter(orderIsOpen).length,
                      },
                      { label: 'Users (recent)', value: admin.users.length },
                    ].map((x) => (
                      <div className="panel inner" key={x.label}>
                        <small>{x.label}</small>
                        <strong>{x.value}</strong>
                      </div>
                    ))}
                  </section>
                  <CricketOverview token={token} />
                  <section className="panel inner">
                    <h2>Manage the platform</h2>
                    <div className="admin-shortcuts">
                      {[
                        [
                          'Products',
                          'Add or update rewards, stock and fixed points prices.',
                        ],
                        ['Orders', 'View and fulfill point redemption orders.'],
                        ['Platform updates', 'Publish release notes and announcements.'],
                        [
                          'Quiz questions',
                          'Publish cricket questions to Fan zone → Quiz.',
                        ],
                        [
                          'Tournament Management',
                          'Manage tournaments, seasons and registered squads.',
                        ],
                        [
                          'Dream XI Management',
                          'Publish events, review submissions and award points.',
                        ],
                        [
                          'Dream XI squads',
                          'Manage older saved Dream XI roster records.',
                        ],
                        [
                          'Management',
                          'Manage user accounts, matches, predictions and moderation.',
                        ],
                      ].map(([t, d]) => (
                        <button
                          className="admin-shortcut"
                          key={t}
                          onClick={() => {
                            if (cricketSections.includes(t as CricketSection))
                              navigateCricket(t as CricketSection);
                            else setTab(t as Tab);
                          }}
                        >
                          <b>{t}</b>
                          <small>{d}</small>
                          <span aria-hidden="true">→</span>
                        </button>
                      ))}
                    </div>
                  </section>
                </>
              )}
              {tab === 'Products' && (
                <section className="panel inner">
                  <div className="section-head">
                    <div>
                      <h2>Reward products</h2>
                      <p className="muted">Fixed points prices. No cash payments.</p>
                    </div>
                    <button
                      className="primary"
                      disabled={busy}
                      onClick={() => setEditing({ ...emptyReward })}
                    >
                      + Add product
                    </button>
                  </div>
                  {editing && (
                    <form
                      ref={formRef}
                      className="product-form"
                      key={editing.id || 'new'}
                      onSubmit={(e) => {
                        e.preventDefault();
                        const d = new FormData(e.currentTarget);
                        const file = d.get('image');
                        const product = {
                          name: d.get('name'),
                          description: d.get('description'),
                          category: d.get('category'),
                          imageUrl: d.get('imageUrl'),
                          cost: Number(d.get('cost')),
                          stock: Number(d.get('stock')),
                          active: d.get('active') === 'on',
                        };
                        void action(async () => {
                          let imageDetails = '';
                          if (file instanceof File && file.size) {
                            if (file.size > 10 * 1024 * 1024)
                              throw new Error('Image must be 10 MB or smaller');
                            setNotice('Optimizing and uploading image…');
                            const photo = await uploadRewardImage(file, token);
                            product.imageUrl = photo.imageUrl;
                            imageDetails =
                              ' · ' +
                              photo.width +
                              ' × ' +
                              photo.height +
                              ' WebP · ' +
                              Math.ceil(photo.bytes / 1024) +
                              ' KB';
                            setNotice('Saving product…');
                          }
                          await request(
                            '/admin/rewards' + (editing.id ? '/' + editing.id : ''),
                            token,
                            editing.id ? 'PUT' : 'POST',
                            editing.id
                              ? { ...product, version: editing.version }
                              : product,
                          );
                          setEditing(null);
                          await loadPage();
                          setNotice('Product saved to the reward store.' + imageDetails);
                        });
                      }}
                    >
                      <h3>{editing.id ? 'Edit product' : 'New product'}</h3>
                      <label>
                        Product name
                        <input
                          name="name"
                          defaultValue={editing.name}
                          required
                          minLength={2}
                          maxLength={100}
                        />
                      </label>
                      <label>
                        Category
                        <input
                          name="category"
                          defaultValue={editing.category || 'Cricket'}
                          required
                          maxLength={60}
                        />
                      </label>
                      <label>
                        Description
                        <textarea
                          name="description"
                          defaultValue={editing.description}
                          maxLength={500}
                        />
                      </label>
                      <ProductPhotoInput reward={editing} busy={busy} />
                      <div className="admin-form-grid">
                        <label>
                          Fixed price in points
                          <input
                            name="cost"
                            type="number"
                            min="1"
                            max="1000000"
                            step="1"
                            defaultValue={editing.cost}
                            required
                          />
                        </label>
                        <label>
                          Available stock
                          <input
                            name="stock"
                            type="number"
                            min="0"
                            max="100000"
                            step="1"
                            defaultValue={editing.stock}
                            required
                          />
                        </label>
                      </div>
                      <label className="check">
                        <input
                          type="checkbox"
                          name="active"
                          defaultChecked={editing.active}
                        />{' '}
                        List in fan reward store
                      </label>
                      <div className="actions">
                        <button className="primary" disabled={busy}>
                          {busy ? 'Saving…' : 'Save product'}
                        </button>
                        <button
                          type="button"
                          className="secondary"
                          disabled={busy}
                          onClick={() => setEditing(null)}
                        >
                          Cancel
                        </button>
                      </div>
                    </form>
                  )}
                  <div className="admin-filter">
                    <label>
                      Search products
                      <input
                        type="search"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        placeholder="Name or category"
                      />
                    </label>
                    <label>
                      Status
                      <select value={filter} onChange={(e) => setFilter(e.target.value)}>
                        {['All', 'Active', 'Inactive', 'Out of stock'].map((x) => (
                          <option key={x}>{x}</option>
                        ))}
                      </select>
                    </label>
                  </div>
                  {!products.length && (
                    <p className="muted">No matching products. Add a product to begin.</p>
                  )}
                  <div className="admin-products">
                    {products.map((r) => (
                      <article className="admin-product" key={r.id}>
                        <ProductImage reward={r} />
                        <div className="admin-product-details">
                          <small>
                            {r.category || 'Cricket'} · {r.active ? 'Active' : 'Hidden'}
                          </small>
                          <h3>{r.name}</h3>
                          <p>{r.description}</p>
                          <div className="section-head">
                            <b className="accent">{r.cost.toLocaleString()} pts</b>
                            <span>{r.stock} in stock</span>
                          </div>
                          <button
                            className="secondary wide"
                            disabled={busy}
                            onClick={() =>
                              setEditing({
                                ...r,
                                category: r.category || 'Cricket',
                                imageUrl: r.imageUrl || '',
                              })
                            }
                          >
                            Edit product
                          </button>
                        </div>
                      </article>
                    ))}
                  </div>
                </section>
              )}
              {tab === 'Orders' && (
                <AdminOrders
                  orders={admin.orders}
                  token={token}
                  loading={checking}
                  onRefresh={() => void loadPage()}
                  onSaved={(updated) => {
                    if (latestToken.current !== token) return;
                    setAdmin((old) =>
                      old
                        ? {
                            ...old,
                            orders: old.orders.map((order) =>
                              order.id === updated.id ? updated : order,
                            ),
                          }
                        : old,
                    );
                    setNotice('Shipment updated. The customer can see the new status.');
                  }}
                />
              )}
              {tab === 'Platform updates' && <UpdatePanel token={token} />}
              {tab === 'Quiz questions' && <AdminQuiz token={token} />}
              {tab === 'Dream XI squads' && <AdminSquads token={token} />}
              {cricketSections.includes(tab as CricketSection) && (
                <CricketManagement
                  key={tab + ':' + cricketVisit}
                  token={token}
                  section={tab as CricketSection}
                  initial={cricketScope}
                  navigate={navigateCricket}
                />
              )}
              {tab === 'Management' && (
                <>
                  <section className="panel inner">
                    <h2>{liveMode ? 'Provider fixtures' : 'Simulators'}</h2>
                    {!admin.matches.length && (
                      <p className="muted">No fixtures available.</p>
                    )}
                    {admin.matches.map((m) => (
                      <div key={m.id} className="listrow">
                        <div>
                          <b>
                            {m.teamA} vs {m.teamB}
                          </b>
                          <small>{m.name}</small>
                        </div>
                        {m.id === 'demo' ? (
                          <button
                            className="secondary"
                            disabled={busy}
                            onClick={() =>
                              void action(async () => {
                                await request(
                                  '/matches/demo/simulate',
                                  token,
                                  'POST',
                                  {},
                                );
                                setNotice('Demo delivery committed');
                                await loadPage();
                              })
                            }
                          >
                            Simulate delivery
                          </button>
                        ) : m.source === 'sportmonks' ? (
                          <small>{m.providerState}</small>
                        ) : (
                          <button
                            className="secondary"
                            disabled={busy}
                            onClick={() =>
                              void action(async () => {
                                await request('/admin/matches/' + m.id, token, 'PUT', {
                                  paused: !m.paused,
                                });
                                await loadPage();
                                setNotice(
                                  m.paused ? 'Simulator resumed' : 'Simulator paused',
                                );
                              })
                            }
                          >
                            {m.paused ? 'Resume' : 'Pause'}
                          </button>
                        )}
                      </div>
                    ))}
                  </section>
                  <AdminExpansion
                    token={token}
                    users={admin.users}
                    refresh={loadPage}
                    liveMode={liveMode}
                  />
                </>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
