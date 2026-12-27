'use client';
import { useEffect, useState, useCallback, useRef, FormEvent } from 'react';
import { COMMUNITY_FEATURES, FAN_FEATURES, type FanFeature } from './navigation-model';
import { InningsExtras } from './match-centre';
import { MatchSummary } from './match-summary';
import type { Score, MatchView, User, BallEvent } from '@krikbuzz/contracts';
import { request as api } from './http';
import { ChatConversation } from './community-chat';
import { DreamXI } from './dream-xi';
import type { ChatRoom } from './chat-model';
import { PollComposer, PollCard, QuizPlayer, type PollStats } from './community-widgets';
import type { PracticeWallet } from './practice-history';
type Item = {
  id: string;
  kind: string;
  ownerId: string;
  ownerName: string;
  moderationStatus?: 'APPROVED' | 'PENDING' | 'REJECTED';
  body: { title: string; detail: string; teamName?: string; competition?: string };
  pollStats?: PollStats;
  memberCount?: number;
  capacity?: number;
  wallet?: PracticeWallet;
  createdAt: string;
};
type Count = { kind: string; value: string; _count: number };
type Profile = {
  bio: string;
  favoriteTeam: string;
  favoritePlayer: string;
  wickets: boolean;
  smart: boolean;
};
const blankProfile: Profile = {
  bio: '',
  favoriteTeam: '',
  favoritePlayer: '',
  wickets: true,
  smart: true,
};
function useAction() {
  const [message, setMessage] = useState(''),
    [loading, setLoading] = useState(false),
    [failed, setFailed] = useState(false);
  async function run(fn: () => Promise<void>) {
    setLoading(true);
    setMessage('');
    setFailed(false);
    try {
      await fn();
    } catch (e) {
      setFailed(true);
      setMessage(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }
  return { message, setMessage, loading, run, failed };
}
const communityTabs = COMMUNITY_FEATURES.map(
  ({ section, label }) => [section, label] as const,
);
const labels: Record<string, [string, string]> = {
  post: ['Post title', 'Your post'],
  short: ['Video caption', 'Direct HTTPS MP4/WebM link'],
  club: ['Club name', 'Team and club description'],
  room: ['Room name', 'Invitation code (8+ characters)'],
  debate: ['Debate topic', 'Your opening argument'],
  local: ['Activity name', 'Town, venue and date'],
  chat: ['Message', 'Optional detail'],
  dream: ['Team name', 'Eleven comma-separated players'],
  poll: ['Poll question', 'Choices separated by |'],
};
export function Community({
  token,
  user,
  initial = 'post',
  showTabs = true,
  onChatBack,
  wallet,
  onWallet,
  onWalletRefresh,
}: {
  token: string;
  user: User | null;
  initial?: string;
  showTabs?: boolean;
  onChatBack?: () => void;
  wallet?: PracticeWallet | null;
  onWallet?: (wallet: PracticeWallet) => void;
  onWalletRefresh?: () => void;
}) {
  const [kind, setKind] = useState(initial === 'chat' ? 'post' : initial),
    [items, setItems] = useState<Item[]>([]),
    [pending, setPending] = useState<Item[]>([]),
    [loadError, setLoadError] = useState(''),
    [initialLoading, setInitialLoading] = useState(true),
    [title, setTitle] = useState(''),
    [detail, setDetail] = useState(''),
    [search, setSearch] = useState(''),
    [chat, setChat] = useState<ChatRoom | null>(() =>
      initial === 'chat'
        ? { id: 'global', title: 'Global fan chat', kind: 'global' }
        : null,
    ),
    [inviteId, setInviteId] = useState(''),
    [code, setCode] = useState(''),
    [comments, setComments] = useState<{ item: Item; rows: Item[] } | null>(null),
    [comment, setComment] = useState(''),
    [counts, setCounts] = useState<Record<string, Count[]>>({}),
    [memberships, setMemberships] = useState<string[]>([]),
    [pollSelections, setPollSelections] = useState<Record<string, string[]>>({});
  const clubRequest = useRef('');
  const { message, setMessage, loading, run, failed } = useAction();
  const scope = [kind, token, chat?.id || '', search].join('|');
  const currentScope = useRef(scope);
  currentScope.current = scope;
  const requestNumber = useRef(0);
  const refresh = useCallback(async () => {
    if (chat) return;
    const number = ++requestNumber.current;
    const current = () =>
      currentScope.current === scope && requestNumber.current === number;
    try {
      const privateKind = ['following', 'room', 'dream'].includes(kind);
      if (privateKind && !token) {
        if (current()) {
          setItems([]);
          setPending([]);
          setLoadError('');
        }
        return;
      }
      const suffix = '?kind=' + kind;
      const [data, review, joined] = await Promise.all([
        api<Item[]>(
          '/community/' +
            (privateKind ? 'mine' : 'items') +
            suffix +
            (kind === 'local' ? '&search=' + encodeURIComponent(search) : ''),
          token,
        ),
        token
          ? api<Item[]>('/community/pending' + suffix, token).catch(() => [])
          : Promise.resolve([]),
        kind === 'club' && token
          ? api<string[]>('/community/memberships', token)
          : Promise.resolve([]),
      ]);
      const own =
        kind === 'poll' && token && data.length
          ? await api<Record<string, string[]>>(
              '/community/poll-selections?ids=' +
                encodeURIComponent(data.map((item) => item.id).join(',')),
              token,
            )
          : {};
      if (!current()) return;
      setItems(data);
      setPending(review);
      setMemberships(joined);
      setPollSelections(own);
      setLoadError('');
      if (['post', 'short', 'debate', 'following'].includes(kind)) {
        const entries = await Promise.all(
          data
            .slice(0, 15)
            .map(
              async (item) =>
                [
                  item.id,
                  await api<Count[]>('/community/counts?target=' + item.id).catch(
                    () => [],
                  ),
                ] as const,
            ),
        );
        if (current()) setCounts(Object.fromEntries(entries));
      }
    } catch (e) {
      if (current()) setLoadError(e instanceof Error ? e.message : String(e));
    } finally {
      if (current()) setInitialLoading(false);
    }
  }, [kind, chat, search, token, scope]);
  useEffect(() => {
    if (chat) return;
    setItems([]);
    setPending([]);
    setCounts({});
    setPollSelections({});
    setLoadError('');
    setInitialLoading(true);
    setComments(null);
    void refresh();
    const t = setInterval(
      refresh,
      ['club', 'local', 'poll'].includes(kind) ? 4000 : 12000,
    );
    return () => {
      clearInterval(t);
      requestNumber.current++;
    };
  }, [refresh, kind, chat]);
  function change(k: string) {
    setKind(k);
    setTitle('');
    setDetail('');
    setMessage('');
  }
  async function save(data: object) {
    let successful = false;
    await run(async () => {
      if (kind === 'club' && !clubRequest.current)
        clubRequest.current = crypto.randomUUID();
      const item = await api<Item>('/community/items', token, 'POST', {
        kind,
        ...data,
        ...(kind === 'club' ? { requestId: clubRequest.current } : {}),
      });
      if (item.wallet) {
        onWallet?.(item.wallet);
        onWalletRefresh?.();
      }
      if (kind === 'club') clubRequest.current = '';
      successful = true;
      if (currentScope.current !== scope) return;
      setTitle('');
      setDetail('');
      await refresh();
      setMessage(
        kind === 'club' ? 'Club created · 150 points spent' : 'Published successfully',
      );
    });
    if (!successful) throw new Error('Unable to publish');
  }
  async function create(e: FormEvent) {
    e.preventDefault();
    if (
      kind === 'club' &&
      !window.confirm(
        'Create this club for 150 practice points? The fee is not refundable.',
      )
    )
      return;
    await save({ title, detail }).catch(() => {});
  }
  function ownedActions(item: Item) {
    if (user?.id !== item.ownerId) return null;
    return (
      <div className="feature-tabs">
        {item.moderationStatus === 'PENDING' && (
          <button
            className="primary"
            disabled={loading}
            onClick={() => {
              if (
                item.kind === 'club' &&
                !window.confirm('Publish club for 150 practice points?')
              )
                return;
              void run(async () => {
                const updated = await api<Item>(
                  '/community/items/' + item.id + '/publish',
                  token,
                  'PUT',
                );
                if (updated.wallet) {
                  onWallet?.(updated.wallet);
                  onWalletRefresh?.();
                }
                await refresh();
                if (comments && item.kind === 'comment')
                  await viewComments(comments.item);
                setMessage('Published successfully');
              });
            }}
          >
            {item.kind === 'club' ? 'Publish club · 150 pts' : 'Publish now'}
          </button>
        )}
        <button
          className="secondary"
          disabled={loading}
          onClick={() => {
            if (
              !window.confirm(
                item.kind === 'club'
                  ? 'Delete this club and its chat? The creation fee is not refundable.'
                  : 'Delete this entry?',
              )
            )
              return;
            void run(async () => {
              await api('/community/items/' + item.id, token, 'DELETE');
              await refresh();
              if (comments && item.kind === 'comment') await viewComments(comments.item);
              else if (comments?.item.id === item.id) setComments(null);
              setMessage('Deleted');
            });
          }}
        >
          Delete
        </button>
      </div>
    );
  }
  async function act(action: string, target: string, value: string) {
    await run(async () => {
      await api('/community/action', token, 'POST', { kind: action, target, value });
      await refresh();
      setMessage(action === 'join' ? 'Joined successfully' : 'Saved');
    });
  }
  async function viewComments(item: Item) {
    await run(async () =>
      setComments({
        item,
        rows: [
          ...(await api<Item[]>('/community/items?kind=comment&parent=' + item.id)),
          ...(!token
            ? []
            : await api<Item[]>(
                '/community/pending?kind=comment&parent=' + item.id,
                token,
              ).catch(() => [])),
        ],
      }),
    );
  }
  if (chat)
    return (
      <ChatConversation
        key={chat.id + ':' + (user?.id || 'guest')}
        room={chat}
        token={token}
        user={user}
        onBack={() => (initial === 'chat' && onChatBack ? onChatBack() : setChat(null))}
      />
    );
  return (
    <div className="column">
      <section className="panel inner">
        {showTabs && initial === 'post' && (
          <div className="feature-tabs">
            {communityTabs.map(([k, l]) => (
              <button
                key={k}
                className={kind === k ? 'primary' : 'secondary'}
                onClick={() => {
                  if (k === 'chat') {
                    setChat({ id: 'global', title: 'Global fan chat', kind: 'global' });
                    return;
                  }
                  change(k);
                }}
              >
                {l}
              </button>
            ))}
          </div>
        )}
        <h2>
          {communityTabs.find((t) => t[0] === kind)?.[1] ||
            (kind === 'dream' && 'Dream XI') ||
            'Crowd decisions'}
        </h2>
        {kind === 'local' && (
          <label>
            Find by town or venue
            <input value={search} onChange={(e) => setSearch(e.target.value)} />
          </label>
        )}
        {kind === 'room' && user && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void act('join', inviteId, code);
            }}
          >
            <h3>Join a friend's room</h3>
            <label>
              Room ID
              <input
                value={inviteId}
                onChange={(e) => setInviteId(e.target.value)}
                required
              />
            </label>
            <label>
              Invitation code
              <input
                type="password"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                required
              />
            </label>
            <button className="secondary" disabled={loading}>
              Join room
            </button>
          </form>
        )}
        {user && kind === 'poll' && (
          <PollComposer key={token} onCreate={save} loading={loading} />
        )}
        {kind === 'dream' && (
          <p className="muted">
            Previously saved teams. New entries use the tournament-based Dream XI page.
          </p>
        )}
        {kind === 'club' && (
          <p className="muted">
            150 practice points to create a club · 20 members including the creator · Free
            to join if space is available
            {wallet ? ' · ' + wallet.available + ' pts available' : ''}
          </p>
        )}
        {user && !['following', 'poll', 'dream'].includes(kind) && (
          <form onSubmit={create}>
            <label>
              {labels[kind]?.[0] || 'Title'}
              <input
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                maxLength={2000}
              />
            </label>
            <label>
              {labels[kind]?.[1] || 'Details'}
              {kind === 'room' ? (
                <input
                  required
                  type="password"
                  value={detail}
                  onChange={(e) => setDetail(e.target.value)}
                />
              ) : (
                <textarea
                  value={detail}
                  onChange={(e) => setDetail(e.target.value)}
                  maxLength={2000}
                />
              )}
            </label>
            <button
              className="primary"
              disabled={
                loading || (kind === 'club' && !!wallet && wallet.available < 150)
              }
            >
              {kind === 'club' ? 'Create club · 150 pts' : 'Create'}
            </button>
          </form>
        )}
        {!user && <p className="muted">Sign in to participate.</p>}
        {message && (
          <p role={failed ? 'alert' : 'status'} className={failed ? 'error' : 'notice'}>
            {message}
          </p>
        )}
        {loadError && (
          <div className="error" role="alert">
            <span>{loadError}</span>
            <button type="button" onClick={() => void refresh()}>
              Retry
            </button>
          </div>
        )}
      </section>
      {pending.length > 0 && (
        <section className="panel inner">
          <h3>Your submissions</h3>
          {pending.map((item) => (
            <div className="listrow" key={item.id}>
              <div>
                <b>{item.body.title}</b>
                <small>{item.body.detail}</small>
              </div>
              <small>
                {item.moderationStatus === 'REJECTED'
                  ? 'Not approved'
                  : 'Previously saved privately · publish now'}
              </small>
              {ownedActions(item)}
            </div>
          ))}
        </section>
      )}
      {items.map((item) => (
        <article className="panel inner" key={item.id}>
          <div className="section-head">
            <small className="muted">
              {item.ownerName} · {new Date(item.createdAt).toLocaleString()}
            </small>
            {kind === 'room' && <small>Room ID: {item.id}</small>}
          </div>
          <h3>{item.body.title}</h3>
          {kind === 'short' ? (
            <video
              controls
              preload="metadata"
              src={item.body.detail}
              style={{ width: '100%', maxHeight: 400 }}
            />
          ) : kind === 'dream' ? (
            <div className="team-grid">
              {item.body.detail.split(',').map((x, i) => (
                <div key={i} className="listrow">
                  {i + 1}. {x.trim()}
                </div>
              ))}
            </div>
          ) : kind === 'poll' ? (
            <PollCard
              id={item.id}
              token={token}
              stats={item.pollStats}
              selected={pollSelections[item.id] ?? []}
              onRefresh={refresh}
            />
          ) : (
            <p className="muted">{item.body.detail}</p>
          )}
          {['post', 'following', 'short', 'debate'].includes(kind) && (
            <div className="feature-tabs">
              <button
                className="secondary"
                disabled={!user}
                onClick={() => void act('like', item.id, 'like')}
              >
                Like · {counts[item.id]?.find((c) => c.kind === 'like')?._count || 0}
              </button>
              <button className="secondary" onClick={() => void viewComments(item)}>
                Comments
              </button>
              <button
                className="secondary"
                disabled={!user || user.id === item.ownerId}
                onClick={() => void act('follow', item.ownerId, 'follow')}
              >
                Follow
              </button>
            </div>
          )}
          {kind === 'club' &&
            (() => {
              const member = user?.id === item.ownerId || memberships.includes(item.id);
              const size = item.memberCount ?? 1;
              const capacity = item.capacity ?? 20;
              return (
                <>
                  <div className="club-members">
                    <b>
                      {size}/{capacity} members
                    </b>
                    <span className="muted">
                      {size >= capacity
                        ? 'Club full'
                        : capacity - size + ' places available'}
                    </span>
                  </div>
                  <div className="meter">
                    <div
                      style={{ width: Math.min(100, (size / capacity) * 100) + '%' }}
                    />
                  </div>
                  <div className="feature-tabs">
                    {!member && (
                      <button
                        className="primary"
                        disabled={!user || loading || size >= capacity}
                        onClick={() => void act('join', item.id, 'join')}
                      >
                        {size >= capacity ? 'Club full' : 'Join club'}
                      </button>
                    )}
                    {member && (
                      <button
                        className="primary"
                        onClick={() => {
                          setChat({
                            id: item.id,
                            title: item.body.title,
                            kind: 'club',
                            memberCount: size,
                            capacity,
                          });
                        }}
                      >
                        Club chat
                      </button>
                    )}
                    {member && user?.id !== item.ownerId && (
                      <button
                        className="secondary"
                        disabled={loading}
                        onClick={() =>
                          void run(async () => {
                            await api(
                              '/community/clubs/' + item.id + '/membership',
                              token,
                              'DELETE',
                            );
                            await refresh();
                            setMessage('Left club');
                          })
                        }
                      >
                        Leave club
                      </button>
                    )}
                  </div>
                </>
              );
            })()}
          {kind === 'dream' && item.body.teamName && (
            <p className="muted">
              {item.body.teamName} · {item.body.competition}
            </p>
          )}
          {ownedActions(item)}
          {kind === 'room' && (
            <button
              className="secondary"
              onClick={() => {
                setChat({ id: item.id, title: item.body.title, kind: 'room' });
              }}
            >
              Open private chat
            </button>
          )}
        </article>
      ))}
      {initialLoading ? (
        <section className="panel inner muted">Loading community…</section>
      ) : (
        !items.length &&
        !loadError && (
          <section className="panel inner muted">No published entries yet.</section>
        )
      )}
      {comments && (
        <section className="panel inner">
          <div className="section-head">
            <h3>Comments on {comments.item.body.title}</h3>
            <button className="secondary" onClick={() => setComments(null)}>
              Close
            </button>
          </div>
          {comments.rows.map((c) => (
            <div className="listrow" key={c.id}>
              {c.ownerName}: {c.body.title}
              {c.moderationStatus === 'PENDING'
                ? ' · Awaiting review'
                : c.moderationStatus === 'REJECTED'
                  ? ' · Not approved'
                  : ''}
              {ownedActions(c)}
            </div>
          ))}
          {user && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void run(async () => {
                  const entry = await api<Item>('/community/items', token, 'POST', {
                    kind: 'comment',
                    title: comment,
                    parentId: comments.item.id,
                  });
                  setComment('');
                  await viewComments(comments.item);
                  setMessage(
                    entry.moderationStatus === 'PENDING'
                      ? 'Comment saved for review.'
                      : 'Comment published.',
                  );
                });
              }}
            >
              <input
                placeholder="Write a comment"
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                required
              />
              <button className="primary">Comment</button>
            </form>
          )}
        </section>
      )}
    </div>
  );
}
export function FanZone({
  token,
  user,
  match,
  score,
  initialTab = 'Stadium',
  showTabs = true,
}: {
  token: string;
  user: User | null;
  match: MatchView | null;
  score: Score | undefined;
  initialTab?: FanFeature;
  showTabs?: boolean;
}) {
  const [tab, setTab] = useState<FanFeature>(initialTab),
    [counts, setCounts] = useState<Count[]>([]),
    [trophies, setTrophies] = useState<any[]>([]),
    [scenario, setScenario] = useState({ runs: 12, balls: 6, target: 50, scored: 30 }),
    [stand, setStand] = useState('Home');
  const { message, setMessage, loading, run } = useAction();
  useEffect(() => {
    if (!match || tab !== 'Stadium') return;
    const refresh = () =>
      api<Count[]>('/community/counts?target=' + match.id)
        .then(setCounts)
        .catch(() => {});
    void refresh();
    const t = setInterval(refresh, 2500);
    return () => clearInterval(t);
  }, [match?.id, tab]);
  useEffect(() => {
    if (tab === 'Trophies' && token)
      void api<any[]>('/community/trophies', token)
        .then(setTrophies)
        .catch((e) => setMessage(String(e)));
  }, [tab, token, setMessage]);
  const reactions = ['Cheer', 'Six!', 'Wicket!', 'Applause'];
  const total = counts
    .filter((x) => x.kind === 'reaction')
    .reduce((a, b) => a + b._count, 0);
  return (
    <div className="column">
      {(showTabs || message) && (
        <section className="panel inner">
          {showTabs && (
            <div className="feature-tabs">
              {FAN_FEATURES.map(({ section: t, label }) => (
                <button
                  className={tab === t ? 'primary' : 'secondary'}
                  key={t}
                  onClick={() => {
                    setTab(t);
                    setMessage('');
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
          {message && <p className="notice">{message}</p>}
        </section>
      )}
      {tab === 'Stadium' && (
        <section className="panel inner">
          <h2>Virtual stadium</h2>
          <div className="stadium">
            <div className="stands">
              {Array.from({ length: 42 }, (_, i) => (
                <span key={i} className={i % 3 === 0 ? 'fan hot' : 'fan'}>
                  ●
                </span>
              ))}
            </div>
            <div className="pitch">
              <b>{score?.batting || 'Match'}</b>
              <h2>
                {score && score.scoreAvailable !== false
                  ? score.runs + '/' + score.wickets
                  : '—'}
              </h2>
              <small>{score?.commentary}</small>
            </div>
            <div className="stands">
              {Array.from({ length: 42 }, (_, i) => (
                <span className="fan" key={i}>
                  ●
                </span>
              ))}
            </div>
          </div>
          <div className="feature-tabs">
            {['Home', 'Away'].map((s) => (
              <button
                className={s === stand ? 'primary' : 'secondary'}
                key={s}
                onClick={() => setStand(s)}
              >
                {s} stand
              </button>
            ))}
          </div>
          <h3>Live fan reaction meter · {total} fans</h3>
          {reactions.map((r) => {
            const n =
              counts.find((c) => c.kind === 'reaction' && c.value === r)?._count || 0;
            return (
              <div className="listrow" key={r}>
                <button
                  disabled={!user || !match || loading}
                  className="secondary"
                  onClick={() =>
                    void run(async () => {
                      await api('/community/action', token, 'POST', {
                        kind: 'reaction',
                        target: match!.id,
                        value: r,
                      });
                      setCounts(await api('/community/counts?target=' + match!.id));
                    })
                  }
                >
                  {r}
                </button>
                <div className="meter">
                  <div style={{ width: (total ? (n / total) * 100 : 0) + '%' }} />
                </div>
                <b>{n}</b>
              </div>
            );
          })}
        </section>
      )}
      {tab === 'Polls' && (
        <Community key="poll" token={token} user={user} initial="poll" />
      )}
      {tab === 'Dream XI' && (
        <DreamXI key={user?.id || 'guest'} token={user ? token : ''} />
      )}
      {tab === 'Quiz' && <QuizPlayer key={user?.id || 'guest'} token={token} />}
      {tab === 'Trophies' && (
        <section className="panel inner">
          <h2>Digital trophy cabinet</h2>
          {!user ? (
            <p>Sign in to view achievements.</p>
          ) : (
            trophies.map((t) => (
              <div className="listrow" key={t.name}>
                <b>
                  {t.earned ? '🏆' : '🔒'} {t.name}
                </b>
                <span>{t.earned ? 'Earned' : 'Locked'}</span>
              </div>
            ))
          )}
        </section>
      )}
      {tab === 'What-if' && (
        <section className="panel inner">
          <h2>What-if chase simulator</h2>
          <p className="muted">
            Explore hypothetical runs over remaining legal deliveries.
          </p>
          <div className="scenario-grid">
            {Object.entries(scenario).map(([k, v]) => (
              <label key={k}>
                {k === 'runs'
                  ? 'Runs assumed'
                  : k === 'balls'
                    ? 'Balls remaining'
                    : k === 'target'
                      ? 'Target'
                      : 'Current runs'}
                <input
                  type="number"
                  min="0"
                  value={v}
                  onChange={(e) =>
                    setScenario({ ...scenario, [k]: Math.max(0, Number(e.target.value)) })
                  }
                />
              </label>
            ))}
          </div>
          <div className="stats">
            <div>
              <small>PROJECTED TOTAL</small>
              <strong>{scenario.scored + scenario.runs}</strong>
            </div>
            <div>
              <small>REQUIRED RATE</small>
              <strong>
                {scenario.balls
                  ? (
                      (Math.max(0, scenario.target - scenario.scored) / scenario.balls) *
                      6
                    ).toFixed(2)
                  : '—'}
              </strong>
            </div>
          </div>
          <p>
            {scenario.scored + scenario.runs >= scenario.target
              ? 'Target reached in this scenario.'
              : 'Short by ' +
                (scenario.target - scenario.scored - scenario.runs) +
                ' runs.'}
          </p>
        </section>
      )}
    </div>
  );
}
function DemoScorecard({ score }: { score: Score | undefined }) {
  if (!score) return <p className="muted">Waiting for score.</p>;
  if (score.scoreAvailable === false)
    return (
      <div className="scorecard">
        <p>Innings score not yet available.</p>
        {score.lineup?.map((p) => (
          <div className="listrow" key={p.id}>
            {p.name}
            <small>{p.team}</small>
          </div>
        ))}
      </div>
    );
  return (
    <div className="scorecard">
      <h3>
        {score.batting} · {score.runs}/{score.wickets}
      </h3>
      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              <th>Batter</th>
              <th>R</th>
              <th>B</th>
              <th>4s</th>
              <th>6s</th>
              <th>SR</th>
            </tr>
          </thead>
          <tbody>
            {score.batters
              ?.filter(
                (b, i) =>
                  b.balls || b.out || i === score.striker || i === score.nonStriker,
              )
              .map((b) => (
                <tr key={b.name}>
                  <td>
                    {b.name}
                    {b.out ? ' (out)' : ''}
                  </td>
                  <td>{b.runs}</td>
                  <td>{b.balls}</td>
                  <td>{b.fours}</td>
                  <td>{b.sixes}</td>
                  <td>{b.balls ? ((b.runs / b.balls) * 100).toFixed(1) : '0'}</td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>
      <p>
        Extras {score.extrasAvailable === false ? '—' : score.extras} · Current
        partnership {score.partnership ?? '—'}
      </p>
      <h3>Bowling</h3>
      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              <th>Bowler</th>
              <th>O</th>
              <th>R</th>
              <th>W</th>
              <th>Economy</th>
            </tr>
          </thead>
          <tbody>
            {score.bowlers
              ?.filter((b) => b.balls || b.runs)
              .map((b) => (
                <tr key={b.name}>
                  <td>{b.name}</td>
                  <td>
                    {Math.floor(b.balls / 6)}.{b.balls % 6}
                  </td>
                  <td>{b.runs}</td>
                  <td>{b.wickets}</td>
                  <td>{b.balls ? ((b.runs * 6) / b.balls).toFixed(2) : '—'}</td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>
      {score.lineage && (
        <>
          <h3>Innings overview</h3>
          {score.lineage.map((r) => (
            <div className="listrow" key={r.innings}>
              {r.team} · Innings {r.innings}
              <b>
                {r.runs}/{r.wickets} ({r.overs})
              </b>
            </div>
          ))}
        </>
      )}
      {score.lineup?.length ? (
        <>
          <h3>Playing XI</h3>
          {score.lineup.map((p) => (
            <div className="listrow" key={p.id}>
              {p.name}
              <small>
                {p.team}
                {p.role ? ' · ' + p.role : ''}
              </small>
            </div>
          ))}
        </>
      ) : null}
      <small className="muted">
        {score.source === 'sportmonks'
          ? 'Provider data. Missing fields are shown as unavailable.'
          : 'Fictional simulation players.'}
      </small>
    </div>
  );
}
const cell = (v: unknown) =>
  v === null || v === undefined || v === '' ? '—' : String(v);
const rateCell = (v: number | null) =>
  v === null || v === undefined ? '—' : v.toFixed(2);
export function Scorecard({ score }: { score: Score | undefined }) {
  const [selected, setSelected] = useState('');
  const details = score?.inningsDetails || [];
  const d = details.find((x) => x.key === selected) || details.at(-1);
  useEffect(() => setSelected(''), [score?.matchId]);
  if (!score) return <p className="muted inner">Waiting for match data.</p>;
  if (score.source !== 'sportmonks' && !details.length)
    return <DemoScorecard score={score} />;
  return (
    <div className="scorecard detailed-card">
      <div className="section-head">
        <h2>Full scorecard</h2>
        <small className="muted">
          {score.source === 'demo' ? 'Simulated scorecard' : 'Sportmonks'}
        </small>
      </div>
      {score.detailUpdatedAt && (
        <small className="muted">
          Scorecard updated {new Date(score.detailUpdatedAt).toLocaleString()}
        </small>
      )}
      {score.lineage?.length ? (
        <div className="innings-selector">
          {score.lineage.map((r, i) => {
            const detail = details.find(
              (x) => x.innings === r.innings && x.team === r.team,
            );
            return (
              <button
                key={i}
                className={
                  'innings-choice ' + (d?.key === detail?.key && detail ? 'selected' : '')
                }
                disabled={!detail}
                onClick={() => detail && setSelected(detail.key)}
              >
                <small>
                  Innings {r.innings} · {r.team}
                </small>
                <strong>
                  {r.runs}/{r.wickets} <small>({r.overs} ov)</small>
                </strong>
              </button>
            );
          })}
        </div>
      ) : null}
      {score.source !== 'demo' &&
        (score.detailState === 'pending' || !score.detailState) && (
          <p role="status" className="muted">
            Loading individual scorecard from the provider. Scores already received are
            shown above.
          </p>
        )}
      {score.detailMessage && (
        <p role="status" className="muted">
          {score.detailMessage}
        </p>
      )}
      {!d && score.detailState && score.detailState !== 'pending' && (
        <p className="muted">Detailed innings data is not available for this match.</p>
      )}
      {d && (
        <>
          <div className="section-head">
            <h3>
              {d.team} innings {d.innings}
            </h3>
            <strong>
              {d.runs}/{d.wickets} ({d.overs} ov)
            </strong>
          </div>
          <div className="score-metrics">
            {[
              ['Fours', d.fours],
              ['Sixes', d.sixes],
              ['Dot balls', d.dots],
              ['Wickets', d.wickets],
              ['Extras', d.extras],
            ].map(([label, value]) => (
              <div key={String(label)}>
                <small>{label}</small>
                <strong>{cell(value)}</strong>
              </div>
            ))}
          </div>
          {d.boundarySource === 'reported' && (
            <small className="muted">
              Boundary totals from reported batting records; coverage may be incomplete.
            </small>
          )}
          <h3>Batting · {d.team}</h3>
          {d.batters.length ? (
            <div className="table-scroll">
              <table className="player-table batting-table">
                <thead>
                  <tr>
                    <th>Batter</th>
                    <th>Runs</th>
                    <th>Balls</th>
                    <th>Dots</th>
                    <th>4s</th>
                    <th>6s</th>
                    <th>SR</th>
                  </tr>
                </thead>
                <tbody>
                  {d.batters.map((p, i) => (
                    <tr key={p.id + ':' + i}>
                      <td>
                        <b>{p.name}</b>
                        {p.dismissal && <small>{p.dismissal}</small>}
                      </td>
                      <td>
                        <b>{cell(p.runs)}</b>
                      </td>
                      <td>{cell(p.balls)}</td>
                      <td>{cell(p.dots)}</td>
                      <td>{cell(p.fours)}</td>
                      <td>{cell(p.sixes)}</td>
                      <td>{rateCell(p.strikeRate)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="muted">
              Individual batting records not supplied by the provider.
            </p>
          )}
          <div className="extras-summary">
            <b>Extras: {cell(d.extras)}</b>
            <small>
              Byes {cell(d.extrasBreakdown.byes)} · Leg byes{' '}
              {cell(d.extrasBreakdown.legByes)} · Wides {cell(d.extrasBreakdown.wides)} ·
              No-balls {cell(d.extrasBreakdown.noBalls)} · Penalty{' '}
              {cell(d.extrasBreakdown.penalty)}
            </small>
          </div>
          <h3>Bowling · {d.bowlingTeam}</h3>
          {d.bowlers.length ? (
            <div className="table-scroll">
              <table className="player-table bowling-table">
                <thead>
                  <tr>
                    <th>Bowler</th>
                    <th>Overs</th>
                    <th>M</th>
                    <th>Runs</th>
                    <th>Wkts</th>
                    <th>Dots</th>
                    <th>4s</th>
                    <th>6s</th>
                    <th>Wd</th>
                    <th>Nb</th>
                    <th>Econ</th>
                  </tr>
                </thead>
                <tbody>
                  {d.bowlers.map((p, i) => (
                    <tr key={p.id + ':' + i}>
                      <td>
                        <b>{p.name}</b>
                      </td>
                      <td>{cell(p.overs)}</td>
                      <td>{cell(p.maidens)}</td>
                      <td>{cell(p.runs)}</td>
                      <td>
                        <b>{cell(p.wickets)}</b>
                      </td>
                      <td>{cell(p.dots)}</td>
                      <td>{cell(p.fours)}</td>
                      <td>{cell(p.sixes)}</td>
                      <td>{cell(p.wides)}</td>
                      <td>{cell(p.noBalls)}</td>
                      <td>{rateCell(p.economy)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="muted">
              Individual bowling records not supplied by the provider.
            </p>
          )}
          <InningsExtras d={d} />
          <p className="muted score-note">
            — = unavailable, not zero. Dot = legal delivery with no team runs (including a
            scoreless wicket). Delivery feed:{' '}
            {d.ballCoverage === 'complete'
              ? 'legal-ball count reconciled'
              : d.ballCoverage === 'partial'
                ? 'partial, ball-derived totals withheld'
                : 'unavailable'}
            .
          </p>
        </>
      )}
      {score.lineup?.length ? (
        <>
          <h3>Playing XI</h3>
          {score.lineup.map((p, i) => (
            <div className="listrow" key={p.id + ':' + i}>
              {p.name}
              <small>
                {p.team}
                {p.role ? ' · ' + p.role : ''}
              </small>
            </div>
          ))}
        </>
      ) : null}
    </div>
  );
}
export function Analyst({
  token,
  match,
  score,
  events,
}: {
  token: string;
  match: MatchView | null;
  score: Score | undefined;
  events: BallEvent[];
}) {
  const [question, setQuestion] = useState(''),
    [answer, setAnswer] = useState(''),
    [source, setSource] = useState(''),
    [voice, setVoice] = useState(false),
    [p1, setP1] = useState(''),
    [p2, setP2] = useState('');
  const { message, loading, run } = useAction();
  const last = useRef(0);
  const speak = (text: string) => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(new SpeechSynthesisUtterance(text));
    }
  };
  useEffect(() => {
    const e = events.at(-1);
    if (voice && e && e.sequence !== last.current) {
      last.current = e.sequence;
      speak(e.score.commentary || '');
    }
  }, [voice, events]);
  function listen() {
    const C =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!C) {
      setSource('Voice recognition is unavailable in this browser.');
      return;
    }
    const r = new C();
    r.lang = 'en-IN';
    r.onresult = (e: any) => setQuestion(e.results[0][0].transcript);
    r.onerror = () => setSource('Microphone recognition failed.');
    r.start();
  }
  function ask(q: string) {
    setAnswer('');
    setSource('');
    if (!match && !/next match|upcoming match/i.test(q)) {
      setSource('Select a match first.');
      return;
    }
    void run(async () => {
      const r = await api('/community/analyst', token, 'POST', {
        matchId: match?.id,
        question: q,
      });
      setAnswer(r.answer);
      setSource(r.source);
    });
  }
  const detailed =
    score?.inningsDetails?.flatMap((i) =>
      i.batters.map((b) => ({ ...b, name: b.name + ' · Inn ' + i.innings })),
    ) || [];
  const players = detailed.length ? detailed : score?.batters || [];
  const compare = [
    players.find((p) => p.name === p1),
    players.find((p) => p.name === p2),
  ];
  return (
    <div className="column">
      <section className="panel inner">
        <h2>Cricket AI analyst</h2>
        <p className="muted">
          Uses available cricket data and your cricket preferences. An AI provider key is
          required for generative answers.
        </p>
        <div className="feature-tabs">
          {[
            'Next match',
            'Analyze this match',
            'Summarize the innings',
            'Explain the latest ball',
            'Personal cricket advice',
          ].map((q) => (
            <button
              disabled={!token || loading}
              key={q}
              className="secondary"
              onClick={() => ask(q)}
            >
              {q}
            </button>
          ))}
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            ask(question);
          }}
        >
          <label>
            Ask the match
            <input
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              required
            />
          </label>
          <div className="feature-tabs">
            <button type="button" className="secondary" onClick={listen}>
              🎙 Voice input
            </button>
            <button className="primary" disabled={!token || loading}>
              {loading ? 'Checking…' : 'Ask'}
            </button>
          </div>
        </form>
        {message && <p className="notice">{message}</p>}
        {source && <small>{source}</small>}
        {answer && (
          <>
            <p className="analyst-answer">{answer}</p>
            <button className="secondary" onClick={() => speak(answer)}>
              Read answer aloud
            </button>
          </>
        )}
        <label className="check">
          <input
            type="checkbox"
            checked={voice}
            onChange={(e) => setVoice(e.target.checked)}
          />{' '}
          Live voice commentary
        </label>
      </section>
      <section className="panel inner">
        <h2>Player comparison</h2>
        {!players.length && (
          <p className="muted">No batting records are available for this match yet.</p>
        )}
        <div className="scenario-grid">
          {[
            [p1, setP1],
            [p2, setP2],
          ].map(([v, set], i) => (
            <label key={i}>
              Player {i + 1}
              <select
                value={v as string}
                onChange={(e) => (set as (s: string) => void)(e.target.value)}
              >
                <option value="">Select player</option>
                {players.map((p) => (
                  <option key={p.name}>{p.name}</option>
                ))}
              </select>
            </label>
          ))}
        </div>
        <div className="stats">
          {compare.map((p, i) => (
            <div key={i}>
              <small>{p?.name || 'Select player'}</small>
              <strong>{p?.runs ?? '—'} runs</strong>
              <span>
                {p?.balls ?? '—'} balls · {p?.fours ?? '—'} fours · {p?.sixes ?? '—'}{' '}
                sixes
              </span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
export function ProfileEditor({ token }: { token: string }) {
  const [profile, setProfile] = useState<Profile>(blankProfile);
  const { message, setMessage, loading, run } = useAction();
  const [loadingProfile, setLoadingProfile] = useState(true);
  useEffect(() => {
    let active = true;
    setProfile(blankProfile);
    setMessage('');
    setLoadingProfile(!!token);
    if (token)
      void api<Profile | null>('/community/profile', token)
        .then((p) => {
          if (active) setProfile(p || blankProfile);
        })
        .catch((e) => {
          if (active) setMessage(e.message);
        })
        .finally(() => {
          if (active) setLoadingProfile(false);
        });
    return () => {
      active = false;
    };
  }, [token, setMessage]);
  return (
    <section className="panel inner">
      <h2>Cricket identity</h2>
      {loadingProfile ? (
        <p>Loading profile…</p>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void run(async () => {
              await api('/community/profile', token, 'PUT', profile);
              setMessage('Profile saved');
            });
          }}
        >
          <label>
            Bio
            <textarea
              value={profile.bio}
              onChange={(e) => setProfile({ ...profile, bio: e.target.value })}
            />
          </label>
          <label>
            Favorite team
            <input
              value={profile.favoriteTeam}
              onChange={(e) => setProfile({ ...profile, favoriteTeam: e.target.value })}
            />
          </label>
          <label>
            Favorite player
            <input
              value={profile.favoritePlayer}
              onChange={(e) => setProfile({ ...profile, favoritePlayer: e.target.value })}
            />
          </label>
          <label className="check">
            <input
              type="checkbox"
              checked={profile.wickets}
              onChange={(e) => setProfile({ ...profile, wickets: e.target.checked })}
            />{' '}
            Wicket alerts
          </label>
          <label className="check">
            <input
              type="checkbox"
              checked={profile.smart}
              onChange={(e) => setProfile({ ...profile, smart: e.target.checked })}
            />{' '}
            Personalized alerts
          </label>
          <button className="primary" disabled={loading}>
            Save preferences
          </button>
        </form>
      )}
      {message && <p className="notice">{message}</p>}
    </section>
  );
}
export function Notifications({
  token,
  matches,
}: {
  token: string;
  matches: MatchView[];
}) {
  const [items, setItems] = useState<any[]>([]),
    [reminders, setReminders] = useState<any[]>([]),
    [matchId, setMatchId] = useState(''),
    [kind, setKind] = useState('Match'),
    [due, setDue] = useState('');
  const { message, setMessage, loading, run } = useAction();
  const refresh = useCallback(async () => {
    if (!token) return;
    try {
      const [a, b] = await Promise.all([
        api<any[]>('/notifications', token),
        api<any[]>('/notifications/reminders', token),
      ]);
      setItems(a);
      setReminders(b);
    } catch (e) {
      setMessage(String(e));
    }
  }, [token, setMessage]);
  useEffect(() => {
    void refresh();
    const t = setInterval(refresh, 5000);
    return () => clearInterval(t);
  }, [refresh]);
  async function push(enable: boolean) {
    await run(async () => {
      if (!('serviceWorker' in navigator) || !('PushManager' in window))
        throw new Error('Push not supported in this browser');
      const reg = await navigator.serviceWorker.ready;
      const old = await reg.pushManager.getSubscription();
      if (!enable) {
        if (old) {
          await api('/notifications/unsubscribe', token, 'POST', {
            endpoint: old.endpoint,
          });
          await old.unsubscribe();
        }
        setMessage('Push disabled');
        return;
      }
      const { publicKey } = await api('/notifications/push-key', token);
      if (!publicKey)
        throw new Error('Configure VAPID keys on the server to enable browser push.');
      if ((await Notification.requestPermission()) !== 'granted')
        throw new Error('Notification permission denied');
      const raw = atob(
        publicKey
          .replace(/-/g, '+')
          .replace(/_/g, '/')
          .padEnd(Math.ceil(publicKey.length / 4) * 4, '='),
      );
      const key = Uint8Array.from(raw, (c) => c.charCodeAt(0));
      const sub =
        old ||
        (await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: key,
        }));
      await api('/notifications/subscribe', token, 'POST', sub.toJSON());
      setMessage('Browser push enabled');
    });
  }
  if (!token)
    return <section className="panel inner">Sign in to enable notifications.</section>;
  return (
    <div className="column">
      <ProfileEditor token={token} />
      <section className="panel inner">
        <h2>Match reminders</h2>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void run(async () => {
              await api('/notifications/reminders', token, 'POST', {
                matchId,
                kind,
                dueAt: new Date(due).toISOString(),
              });
              await refresh();
              setMessage('Reminder scheduled');
            });
          }}
        >
          <label>
            Match
            <select required value={matchId} onChange={(e) => setMatchId(e.target.value)}>
              <option value="">Select match</option>
              {matches.map((m) => (
                <option value={m.id} key={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Reminder
            <select value={kind} onChange={(e) => setKind(e.target.value)}>
              {['Match', 'Toss', 'Playing XI', 'Innings'].map((k) => (
                <option key={k}>{k}</option>
              ))}
            </select>
          </label>
          <label>
            Notify at
            <input
              type="datetime-local"
              required
              value={due}
              onChange={(e) => setDue(e.target.value)}
            />
          </label>
          <button className="primary" disabled={loading}>
            Save reminder
          </button>
        </form>
        {reminders.map((r) => (
          <div className="listrow" key={r.id}>
            <div>
              {r.kind} · {new Date(r.dueAt).toLocaleString()}
              <small>{r.sent ? 'Sent' : 'Scheduled'}</small>
            </div>
            {!r.sent && (
              <button
                className="secondary"
                onClick={() =>
                  void run(async () => {
                    await api('/notifications/reminders/' + r.id, token, 'DELETE');
                    await refresh();
                  })
                }
              >
                Cancel
              </button>
            )}
          </div>
        ))}
      </section>
      <section className="panel inner">
        <div className="section-head">
          <h2>Notification inbox</h2>
          <button
            className="secondary"
            onClick={() =>
              void run(async () => {
                await api('/notifications/read', token, 'PUT');
                await refresh();
              })
            }
          >
            Mark read
          </button>
        </div>
        <div className="feature-tabs">
          <button className="secondary" onClick={() => void push(true)}>
            Enable browser push
          </button>
          <button className="secondary" onClick={() => void push(false)}>
            Disable push
          </button>
        </div>
        {message && <p className="notice">{message}</p>}
        {items.map((n) => (
          <div className="listrow" key={n.id}>
            <div>
              <b>{n.title}</b>
              <small>
                {n.detail} · {new Date(n.createdAt).toLocaleString()}
              </small>
            </div>
            {!n.read && <span className="accent">New</span>}
          </div>
        ))}
        {!items.length && <p className="muted">No notifications yet.</p>}
      </section>
    </div>
  );
}
export function Schedule({
  matches,
  onSelect,
}: {
  matches: MatchView[];
  onSelect: (id: string) => void;
}) {
  const [filter, setFilter] = useState('Live'),
    [search, setSearch] = useState('');
  const category = (m: MatchView) =>
    m.score.status === 'LIVE'
      ? 'Live'
      : m.score.status === 'COMPLETE' || m.completedAt
        ? 'Past'
        : m.score.status === 'UPCOMING'
          ? 'Upcoming'
          : 'Other';
  const labels = ['Live', 'Upcoming', 'Past', 'Other', 'All'];
  const rows = matches
    .filter(
      (m) =>
        (filter === 'All' || category(m) === filter) &&
        [m.name, m.teamA, m.teamB, m.score.venue]
          .join(' ')
          .toLowerCase()
          .includes(search.toLowerCase()),
    )
    .sort((a, b) =>
      filter === 'Past'
        ? Date.parse(b.startsAt || '') - Date.parse(a.startsAt || '')
        : Date.parse(a.startsAt || '') - Date.parse(b.startsAt || ''),
    );
  return (
    <section className="panel inner">
      <h2>Matches and results</h2>
      <div className="feature-tabs">
        {labels.map((t) => (
          <button
            key={t}
            className={filter === t ? 'primary' : 'secondary'}
            onClick={() => setFilter(t)}
          >
            {t} (
            {t === 'All'
              ? matches.length
              : matches.filter((m) => category(m) === t).length}
            )
          </button>
        ))}
      </div>
      <label>
        Find a match
        <input
          type="search"
          placeholder="Team, series or venue"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </label>
      {!rows.length && (
        <p className="muted">No matching fixtures received from the cricket feed.</p>
      )}
      <div className="fixture-grid">
        {rows.map((m) => (
          <article key={m.id} className="fixture-summary">
            <div className="section-head">
              <small>
                {category(m)} · {m.name}
              </small>
              <small>{m.startsAt ? new Date(m.startsAt).toLocaleDateString() : ''}</small>
            </div>
            <MatchSummary match={m} compact />
            {m.score.venue && <small className="muted">{m.score.venue}</small>}
            <button className="secondary wide" onClick={() => onSelect(m.id)}>
              Match details
            </button>
          </article>
        ))}
      </div>
    </section>
  );
}
export function OverPredictions({
  token,
  match,
  score,
}: {
  token: string;
  match: MatchView | null;
  score: Score | undefined;
}) {
  const [rows, setRows] = useState<any[]>([]);
  const { message, setMessage, loading, run } = useAction();
  useEffect(() => {
    if (token)
      void api<any[]>('/predictions/overs', token)
        .then(setRows)
        .catch(() => {});
  }, [token, score?.sequence]);
  if (match?.source !== 'demo')
    return (
      <section className="panel inner">
        <h2>Next-over predictions</h2>
        <p className="muted">
          Entry is unavailable for real fixtures until a verified prediction cutoff is
          integrated.
        </p>
        {rows.slice(0, 15).map((p) => (
          <div className="listrow" key={p.id}>
            {p.matchId} · Over {p.over}
            <b>{p.points ?? 'Pending'}</b>
          </div>
        ))}
      </section>
    );
  return (
    <section className="panel inner">
      <h2>Predict the next over</h2>
      <p className="muted">
        Predict total runs before the first delivery of an over. +40 correct, zero points
        for incorrect.
      </p>
      <div className="feature-tabs">
        {[
          ['UNDER_6', '0–5'],
          ['6_TO_11', '6–11'],
          ['12_PLUS', '12+'],
        ].map(([value, label]) => (
          <button
            key={value}
            className="secondary"
            disabled={!token || !score || !match || loading}
            onClick={() =>
              void run(async () => {
                await api('/predictions/overs', token, 'POST', {
                  matchId: match!.id,
                  sequence: score!.sequence + 1,
                  outcome: value,
                });
                setMessage('Over prediction locked');
                setRows(await api('/predictions/overs', token));
              })
            }
          >
            {label}
          </button>
        ))}
      </div>
      {message && <p className="notice">{message}</p>}
      {rows.slice(0, 15).map((p) => (
        <div className="listrow" key={p.id}>
          <div>
            {p.matchId} · Innings {p.innings} over {p.over}
            <small>
              {p.outcome} · {p.actual || 'Pending'}
            </small>
          </div>
          <b>{p.points ?? 'Pending'}</b>
        </div>
      ))}
    </section>
  );
}
export function AdminExpansion({
  token,
  users,
  refresh,
  liveMode,
}: {
  token: string;
  users: (User & { suspended?: boolean })[];
  refresh: () => Promise<void>;
  liveMode: boolean;
}) {
  const [audit, setAudit] = useState<any[]>([]),
    [pred, setPred] = useState<any[]>([]),
    [content, setContent] = useState<Item[]>([]);
  const { message, setMessage, loading, run } = useAction();
  const load = useCallback(async () => {
    if (!token) return;
    try {
      const [a, p, c] = await Promise.all([
        api<any[]>('/admin/audit', token),
        api<any[]>('/admin/predictions', token),
        api<Item[]>('/admin/community', token),
      ]);
      setAudit(a);
      setPred(p);
      setContent(c);
    } catch (e) {
      setMessage(String(e));
    }
  }, [token, setMessage]);
  useEffect(() => {
    void load();
  }, [load]);
  return (
    <div className="column">
      {liveMode ? (
        <section className="panel inner">
          <h2>Real match management</h2>
          <p>
            Fixture schedule is synchronized from Sportmonks. API configuration is managed
            by the server.
          </p>
        </section>
      ) : (
        <section className="panel inner">
          <h2>Schedule simulator match</h2>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              void run(async () => {
                await api('/admin/matches', token, 'POST', {
                  name: f.get('name'),
                  teamA: f.get('teamA'),
                  teamB: f.get('teamB'),
                  startsAt: new Date(String(f.get('startsAt'))).toISOString(),
                });
                await refresh();
                await load();
                setMessage('Match scheduled');
              });
            }}
          >
            <label>
              Match name
              <input name="name" required />
            </label>
            <label>
              Team A<input name="teamA" required />
            </label>
            <label>
              Team B<input name="teamB" required />
            </label>
            <label>
              Start date
              <input name="startsAt" type="datetime-local" required />
            </label>
            <button className="primary" disabled={loading}>
              Schedule
            </button>
          </form>
          {message && <p className="notice">{message}</p>}
        </section>
      )}
      <section className="panel inner">
        <h2>User controls</h2>
        {users.map((u) => (
          <div className="listrow" key={u.id}>
            <b>
              {u.name} · {u.role}
            </b>
            <button
              className="secondary"
              disabled={loading || u.role === 'ADMIN'}
              onClick={() =>
                void run(async () => {
                  await api('/admin/users/' + u.id, token, 'PUT', {
                    suspended: !u.suspended,
                  });
                  await refresh();
                  await load();
                })
              }
            >
              {u.suspended ? 'Restore' : 'Suspend'}
            </button>
          </div>
        ))}
      </section>
      <section className="panel inner">
        <h2>Community moderation</h2>
        {message && (
          <p role="status" className="notice">
            {message}
          </p>
        )}
        {!content.length && <p className="muted">No community entries to review.</p>}
        {content.map((c) => (
          <div className="listrow" key={c.id}>
            <div className="grow">
              <b>
                {c.kind} · {c.ownerName} · {c.moderationStatus || 'APPROVED'}
              </b>
              <small>{c.body.title}</small>
              <p>{c.body.detail}</p>
            </div>
            <div className="feature-tabs">
              {c.moderationStatus === 'PENDING' &&
                (['APPROVED', 'REJECTED'] as const)
                  .filter((status) => c.kind !== 'club' || status === 'REJECTED')
                  .map((status) => (
                    <button
                      key={status}
                      className={status === 'APPROVED' ? 'primary' : 'secondary'}
                      disabled={loading}
                      onClick={() =>
                        void run(async () => {
                          await api(
                            '/admin/community/' + c.id + '/moderation',
                            token,
                            'PUT',
                            { status },
                          );
                          await load();
                          setMessage(
                            status === 'APPROVED'
                              ? 'Content published.'
                              : 'Content rejected.',
                          );
                        })
                      }
                    >
                      {status === 'APPROVED' ? 'Approve' : 'Reject'}
                    </button>
                  ))}
              <button
                className="secondary"
                disabled={loading}
                onClick={() =>
                  void run(async () => {
                    await api('/admin/community/' + c.id, token, 'DELETE');
                    await load();
                  })
                }
              >
                Remove
              </button>
            </div>
          </div>
        ))}
      </section>
      <section className="panel inner">
        <h2>Prediction review</h2>
        {pred.map((p) => (
          <div className="listrow" key={p.id}>
            <div>
              {p.matchId} · Event {p.sequence}
              <small>
                {p.outcome} → {p.actual || 'Pending'}
              </small>
            </div>
            <div>
              <b>{p.points ?? 'Pending'}</b>
              {p.actual !== 'VOID' && (
                <button
                  className="secondary"
                  disabled={loading}
                  onClick={() => {
                    if (
                      window.confirm(
                        'Void this prediction and reverse its awarded points?',
                      )
                    )
                      void run(async () => {
                        await api(
                          '/admin/predictions/' + p.market + '/' + p.id + '/void',
                          token,
                          'PUT',
                        );
                        await load();
                        await refresh();
                      });
                  }}
                >
                  Void
                </button>
              )}
            </div>
          </div>
        ))}
      </section>
      <section className="panel inner">
        <h2>Audit history</h2>
        {audit.map((a) => (
          <div className="listrow" key={a.id}>
            <div>
              {a.action}
              <small>
                {a.target} · {new Date(a.createdAt).toLocaleString()}
              </small>
            </div>
          </div>
        ))}
      </section>
    </div>
  );
}
