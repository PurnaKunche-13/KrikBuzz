'use client';
import { rewardImageSrc } from './http';
import { LivePractice } from './live-practice';
import {
  PracticeHistory,
  PracticeWalletPanel,
  type PracticeSummary,
  type PracticeWallet,
} from './practice-history';
import { useState, useEffect, useRef, useCallback } from 'react';
import { googleSignIn, signOut, useSession, completeAuthTiming } from './supabase-auth';
import { BoundaryTotals, MatchReport } from './match-centre';
import { mergeFast, mergePersisted, detailsBehind } from './live-score-state';
import { API, configError, request } from './http';
import { PointsWallet } from './points-wallet';
import { EmailLogin } from './email-login';
import { ContractCentre } from './contract-centre';
import { MatchSummary } from './match-summary';
import { io } from 'socket.io-client';
import {
  Community,
  FanZone,
  Scorecard,
  Analyst,
  ProfileEditor,
  Notifications,
  Schedule,
  OverPredictions,
} from './features';
import type {
  BallEvent,
  MatchView,
  Score,
  User,
  Outcome,
  FastScoreSnapshot,
  PlatformUpdate,
} from '@krikbuzz/contracts';

type Reward = {
  id: string;
  name: string;
  description: string;
  cost: number;
  stock: number;
  active: boolean;
  category?: string;
  imageUrl?: string;
};
type Prediction = {
  id: string;
  matchId: string;
  sequence: number;
  outcome: string;
  actual?: string;
  points?: number | null;
};
type Order = {
  id: string;
  reward: Reward;
  cost: number;
  status: string;
  user?: { name: string };
};
type Overview = {
  users: User[];
  matches: MatchView[];
  predictions: number;
  rewards: Reward[];
  orders: Order[];
};
const outcomes: { key: Outcome; label: string }[] = [
  { key: 'DOT', label: 'Dot' },
  { key: 'ONE', label: '1' },
  { key: 'TWO', label: '2' },
  { key: 'THREE', label: '3' },
  { key: 'FOUR', label: '4' },
  { key: 'SIX', label: '6' },
  { key: 'WICKET', label: 'W' },
  { key: 'WIDE', label: 'Wd' },
  { key: 'NO_BALL', label: 'Nb' },
];
const ballRewards: Partial<Record<Outcome, number>> = {
  DOT: 10,
  ONE: 10,
  TWO: 20,
  THREE: 50,
  FOUR: 30,
  SIX: 40,
  WICKET: 50,
  WIDE: 30,
  NO_BALL: 60,
};
const ballLabels: Partial<Record<Outcome, string>> = {
  DOT: 'Dot ball',
  ONE: '1 run',
  TWO: '2 runs',
  THREE: '3 runs',
  FOUR: 'Four',
  SIX: 'Six',
  WICKET: 'Wicket',
  WIDE: 'Wide',
  NO_BALL: 'No ball',
};
const over = (n: number) => Math.floor(n / 6) + '.' + (n % 6);
const nav = [
  'Live matches',
  'Schedule',
  'Predictions',
  'Leaderboard',
  'Reward store',
  'Community',
  'Fan zone',
  'AI analyst',
  'Notifications',
  'Profile',
];
const subnav: Record<string, string[][]> = {
  Community: [['post','Social feed'], ['following','Following'], ['short','Cricket shorts'], ['club','Fan clubs'], ['room','Friend rooms'], ['debate','Debate arena'], ['chat','Fan chat'], ['local','Local cricket finder']],
  'Fan zone': [['Stadium','Virtual stadium & reactions'], ['Polls','Polls'], ['Dream XI','Dream XI'], ['Quiz','Daily cricket quiz'], ['Trophies','Trophies'], ['What-if','What-if simulator']],
};
const err = (e: unknown) => (e instanceof Error ? e.message : String(e));
const fmt = (s: string) => s.replaceAll('_', ' ').toLowerCase();
const cacheKey = (id: string) => 'kb:public:' + id;
export default function Home() {
  const [choice, setChoice] = useState<Outcome | null>(null);
  const [moreOpen, setMoreOpen] = useState(false);
  const [section, setSection] = useState('');
  const [expanded, setExpanded] = useState<Record<string, boolean>>({'Community': true, 'Fan zone': true});
  const [page, setPage] = useState('Live matches'),
    [matches, setMatches] = useState<MatchView[]>([]),
    [id, setId] = useState(''),
    [match, setMatch] = useState<MatchView | null>(null),
    [events, setEvents] = useState<BallEvent[]>([]),
    [connected, setConnected] = useState(false),
    [deliveryTransport, setDeliveryTransport] = useState(''),
    [offline, setOffline] = useState(false),
    [now, setNow] = useState(0),
    [tab, setTab] = useState('Scorecard');
  const socketRef = useRef<ReturnType<typeof io> | null>(null);
  const listRef = useRef(false);
  useEffect(() => {
    listRef.current = page === 'Schedule' || !id;
    const client = socketRef.current;
    if (client?.connected)
      client.emit(listRef.current ? 'score-list' : 'leave-score-list');
  }, [page, id]);
  const { token, ready, error: sessionError } = useSession();
  const [authWork, setAuthWork] = useState<'login' | 'logout' | null>(null),
    [authTiming, setAuthTiming] = useState<{
      totalMs: number;
      callbackToProfileMs: number;
    } | null>(null);
  const [profileError, setProfileError] = useState('');
  const [user, setUser] = useState<User | null>(null),
    [notice, setNotice] = useState(''),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  const [pred, setPred] = useState<Prediction[]>([]),
    [rank, setRank] = useState<User[]>([]),
    [rewards, setRewards] = useState<Reward[]>([]),
    [orders, setOrders] = useState<Order[]>([]),
    [admin, setAdmin] = useState<Overview | null>(null),
    [editing, setEditing] = useState<Reward | null>(null);
  const [platformUpdate, setPlatformUpdate] = useState<PlatformUpdate | null>(null);
  useEffect(() => {
    let active = true;
    const load = () =>
      request<PlatformUpdate>('/platform/update')
        .then((v) => {
          if (active) setPlatformUpdate(v);
        })
        .catch(() => {});
    void load();
    const t = setInterval(
      () => {
        if (!document.hidden) void load();
      },
      180000 + Math.random() * 60000,
    );
    return () => {
      active = false;
      clearInterval(t);
    };
  }, []);
  const [pushMs, setPushMs] = useState<number | null>(null);
  const [provider, setProvider] = useState<{
    mode: string;
    provider: string;
    configured: boolean;
    health: string;
    lastSuccess: string | null;
    pollMs: number;
    configuredPollMs?: number;
    perFixturePollMs?: number;
    fallbackLane?: 'discovery' | 'fixture' | null;
    liveSource?: 'livescores' | 'fixtures-fallback' | null;
    liveCount?: number | null;
    lastScheduleSuccess?: string | null;
    liveFallbackReason?: string | null;
    discoveryError?: string | null;
    liveDiscoveryComplete?: boolean;
    deliveryError?: string | null;
    pushMatches?: string[];
    message: string | null;
    providerFetchMs?: number | null;
    dispatchMs?: number | null;
    pendingPersistence?: number;
    callsLastHour?: number;
    hourlyBudget?: number;
    backgroundError?: string | null;
    persistenceError?: string | null;
    detailError?: string | null;
  } | null>(null);
  const liveMode = provider?.mode !== 'demo';
  const [practiceSummary, setPracticeSummary] = useState<{
      token: string;
      data: PracticeSummary;
    } | null>(null),
    [practiceBalance, setPracticeBalance] = useState<{
      token: string;
      wallet: PracticeWallet;
      at: number;
    } | null>(null);
  const [practicePage, setPracticePage] = useState(1),
    [practiceRefresh, refreshPractice] = useState(0),
    [practiceError, setPracticeError] = useState('');
  const wallet = practiceBalance?.token === token ? practiceBalance.wallet : null;
  const summary =
    practiceSummary?.token === token && practiceSummary.data.page === practicePage
      ? practiceSummary.data
      : null;
  const onPracticeWallet = useCallback(
    (wallet: PracticeWallet, at = Date.now()) => {
      if (!token) return;
      setPracticeBalance((old) =>
        old?.token === token && old.at > at ? old : { token, wallet, at },
      );
    },
    [token],
  );
  const onPracticeConfirmed = useCallback(() => refreshPractice((n) => n + 1), []);
  useEffect(() => {
    setPracticePage(1);
    setPracticeError('');
    if (!token) {
      setPracticeSummary(null);
      setPracticeBalance(null);
    }
  }, [token]);
  useEffect(() => {
    if (!token || !user) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    const fetchSummary = async () => {
      if (!document.hidden)
        try {
          const started = Date.now();
          const data = await request<PracticeSummary>(
            '/predictions/practice-summary?page=' + practicePage,
            token,
          );
          if (active) {
            setPracticeSummary({ token, data });
            onPracticeWallet(data.wallet, started);
            setPracticeError('');
          }
        } catch (e) {
          if (active) setPracticeError(err(e));
        }
      if (active)
        timer = setTimeout(
          fetchSummary,
          (['Predictions', 'Profile'].includes(page) ? 7000 : 18000) +
            Math.random() * 1000,
        );
    };
    void fetchSummary();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [token, user?.id, practicePage, practiceRefresh, page, onPracticeWallet]);

  const [aiText, setAiText] = useState<Record<string, string>>({});
  useEffect(() => {
    if (!id || page !== 'Live matches' || !['Commentary', 'Replay'].includes(tab)) return;
    const refresh = () =>
      request<{ eventId: string; text: string }[]>('/ai-commentary/' + id)
        .then((rows) =>
          setAiText(Object.fromEntries(rows.map((r) => [r.eventId, r.text]))),
        )
        .catch(() => {});
    void refresh();
    const t = setInterval(
      () => {
        if (!document.hidden) void refresh();
      },
      15000 + Math.random() * 5000,
    );
    return () => clearInterval(t);
  }, [id, page, tab]);
  const cursor = useRef(0),
    snapshot = useRef<MatchView | null>(null),
    history = useRef<BallEvent[]>([]),
    lastError = useRef(''),
    redeemKeys = useRef<Record<string, string>>({});
  const notify = (message: string) => {
    setError('');
    setNotice(message);
  };
  const fail = (e: unknown) => {
    setNotice('');
    setError(err(e));
  };
  useEffect(() => {
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), liveMode ? 1000 : 100);
    if ('serviceWorker' in navigator && process.env.NODE_ENV === 'production')
      navigator.serviceWorker.register('/sw.js').catch(() => {});
    return () => clearInterval(timer);
  }, [liveMode]);
  const [feedError, setFeedError] = useState(''),
    [fixtureError, setFixtureError] = useState(''),
    [attempt, retry] = useState(0);
  const [detailIssue, setDetailIssue] = useState('');
  const [socketError, setSocketError] = useState(false);
  const warning =
    feedError ||
    fixtureError ||
    detailIssue ||
    provider?.message ||
    (provider?.discoveryError && provider.health === 'connected'
      ? 'Fixture discovery is temporarily limited. Verified known-match scores continue refreshing.'
      : '') ||
    provider?.persistenceError ||
    provider?.backgroundError ||
    (provider?.health === 'unconfigured'
      ? 'Cricket provider access is missing. Check the feed worker.'
      : provider?.health === 'degraded'
        ? 'Live feed is stale or temporarily unavailable.'
        : socketError
          ? 'Live connection interrupted. Scores will refresh over HTTP while reconnecting.'
          : '');
  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    if (!attempt)
      try {
        const cached = localStorage.getItem('kb:real-matches');
        if (cached) {
          const rows: MatchView[] = JSON.parse(cached);
          if (Array.isArray(rows)) {
            setMatches(rows);
            setId(rows[0]?.id || '');
          }
        }
      } catch {}
    if (!API) {
      setFeedError(configError);
      return;
    }
    const load = async () => {
      let slow = false;
      const health = request<NonNullable<typeof provider>>('/cricket-data/status')
        .then((status) => {
          if (!status?.health) throw Error('Unexpected feed status response.');
          if (!active) return;
          setProvider(status);
          setFeedError('');
          slow = status.health === 'connected' || status.health === 'demo';
          return status;
        })
        .catch((e) => {
          if (active) setFeedError('Feed status unavailable. ' + err(e));
        });
      const fixtures = request<MatchView[]>('/matches?compact=1')
        .then((rows) => {
          if (!Array.isArray(rows)) throw Error('Unexpected schedule response.');
          if (!active) return;
          setFixtureError('');
          const sorted = [...rows].sort((a, b) => {
            const rank = (m: MatchView) =>
              m.score.status === 'LIVE' ? 0 : m.score.status === 'UPCOMING' ? 1 : 2;
            return (
              rank(a) - rank(b) || (a.id==='demo'?1:0)-(b.id==='demo'?1:0) ||
              (Date.parse(a.startsAt || '') || 0) - (Date.parse(b.startsAt || '') || 0)
            );
          });
          setMatches((old) => {
            const prior = new Map(old.map((m) => [m.id, m]));
            return sorted.map((m) => mergePersisted(prior.get(m.id) ?? null, m));
          });
          setId((old) => (sorted.some((m) => m.id === old) ? old : sorted[0]?.id || ''));
          if (sorted.length)
            try {
              localStorage.setItem('kb:real-matches', JSON.stringify(sorted));
            } catch {}
          return sorted.length;
        })
        .catch((e) => {
          if (active) setFixtureError('Schedule unavailable. ' + err(e));
        });
      const [, count] = await Promise.all([health, fixtures]);
      if (active)
        timer = setTimeout(
          refresh,
          slow && count && socketRef.current?.connected
            ? 45000 + Math.random() * 15000
            : 8000 + Math.random() * 4000,
        );
    };
    function refresh() {
      if (document.hidden) timer = setTimeout(refresh, 10000);
      else void load();
    }
    void load();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [attempt]);
  useEffect(() => {
    if (!API) return;
    setDetailIssue('');
    let active = true,
      loading = false,
      initialized = false;
    cursor.current = 0;
    setPushMs(null);
    snapshot.current = null;
    history.current = [];
    setMatch(null);
    setEvents([]);
    setConnected(false);
    setDeliveryTransport('');
    setOffline(false);
    lastError.current = '';
    let offset: number | null = null,
      best = Infinity;
    try {
      const c = JSON.parse(localStorage.getItem(cacheKey(id)) || 'null');
      if (c?.match) {
        snapshot.current = c.match;
        history.current = c.events || [];
        cursor.current = c.events?.at(-1)?.sequence ?? c.match.score.sequence;
        setMatch(c.match);
        setEvents(history.current);
        setOffline(true);
        initialized = true;
      }
    } catch {}
    let saveTimer: ReturnType<typeof setTimeout> | undefined;
    const save = () => {
      if (!active || !snapshot.current) return;
      setMatch({ ...snapshot.current });
      setEvents([...history.current]);
      if (!saveTimer)
        saveTimer = setTimeout(() => {
          saveTimer = undefined;
          if (active)
            try {
              localStorage.setItem(
                cacheKey(id),
                JSON.stringify({ match: snapshot.current, events: history.current }),
              );
            } catch {}
        }, 250);
    };
    let repair: ReturnType<typeof setTimeout> | undefined;
    function scheduleRepair() {
      if (repair || document.hidden) return;
      repair = setTimeout(
        () => {
          repair = undefined;
          if (!active || document.hidden) return;
          if (loading) scheduleRepair();
          else void sync();
        },
        200 + Math.random() * 1100,
      );
    }
    function apply(event: BallEvent) {
      if (!active || event.matchId !== id || event.sequence <= cursor.current) return;
      if (event.sequence !== cursor.current + 1 || !snapshot.current) {
        scheduleRepair();
        return;
      }
      cursor.current = event.sequence;
      history.current = [...history.current, event].slice(-100);
      if (snapshot.current.source === 'sportmonks') {
        if (!loading) {
          save();
          scheduleRepair();
        }
      } else {
        snapshot.current = {
          ...snapshot.current,
          score: event.score,
          nextBallAt: event.score.nextBallAt || snapshot.current.nextBallAt,
        };
        save();
      }
    }
    function applyFast(p: FastScoreSnapshot, live: boolean) {
      if (!active || p.matchId !== id) return;
      const next = mergeFast(snapshot.current, p);
      if (!next || next === snapshot.current) return;
      snapshot.current = next;
      setMatch(next);
      setOffline(false);
      if (live && offset !== null) {
        const ms = Math.round(Date.now() + offset - p.receivedAt);
        setPushMs(ms >= 0 ? ms : null);
      }
    }
    async function sync() {
      if (!id || !active || loading) return;
      loading = true;
      try {
        const m = await request<MatchView>('/matches/' + id);
        if (!active) return;
        if (!initialized) {
          snapshot.current = mergePersisted(snapshot.current, m);
          setMatch(snapshot.current);
          const tail = await request<BallEvent[]>('/matches/' + id + '/events?tail=1');
          if (!active) return;
          const latest = tail.at(-1);
          if (m.source !== 'sportmonks' && latest && latest.sequence > m.score.sequence)
            snapshot.current = { ...m, score: latest.score };
          cursor.current = latest?.sequence ?? m.score.sequence;
          history.current = tail;
          initialized = true;
          save();
        } else {
          snapshot.current =
            m.source === 'sportmonks'
              ? mergePersisted(snapshot.current, m)
              : {
                  ...snapshot.current!,
                  paused: m.paused,
                  startsAt: m.startsAt,
                  completedAt: m.completedAt,
                  nextBallAt: m.nextBallAt,
                };
          let more = m.score.sequence > cursor.current;
          while (more && active) {
            const batch = await request<BallEvent[]>(
              '/matches/' + id + '/events?after=' + cursor.current,
            );
            if (!active) return;
            for (const ev of batch) apply(ev);
            if (batch.length && batch.at(-1)!.sequence > cursor.current)
              throw Error('Missing delivery. Retrying replay.');
            more = batch.length === 200;
          }
          save();
        }
        if (active) {
          setDetailIssue('');
          setOffline(false);
          lastError.current = '';
        }
      } catch (e) {
        if (active) {
          if (!socket.connected) setOffline(true);
          lastError.current = err(e);
          setDetailIssue('Scorecard refresh failed. ' + err(e));
        }
      } finally {
        loading = false;
      }
    }
    const socket = io(API === '/api' ? window.location.origin : API, {
      transports: ['websocket', 'polling'],
      tryAllTransports: true,
      reconnection: true,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 15000,
      randomizationFactor: 0.75,
    });
    socketRef.current = socket;
    function calibrate() {
      if (!socket.connected) return;
      const start = Date.now();
      socket.timeout(3000).emit('clock', (err: unknown, time: number) => {
        const end = Date.now();
        if (!err && active && end - start < best) {
          best = end - start;
          offset = time - (start + end) / 2;
        }
      });
    }
    let watchTimer: ReturnType<typeof setTimeout> | undefined;
    const watch = () => {
      if (!active) return;
      setConnected(true);
      setSocketError(false);
      if (listRef.current) socket.emit('score-list');
      calibrate();
      if (!id) return;
      socket
        .timeout(5000)
        .emit(
          'watch',
          { matchId: id },
          (error: unknown, ack?: { ok?: boolean; snapshot?: FastScoreSnapshot }) => {
            if (!active) return;
            if (error || !ack?.ok) {
              setSocketError(true);
              if (!watchTimer)
                watchTimer = setTimeout(
                  () => {
                    watchTimer = undefined;
                    if (active && socket.connected) watch();
                  },
                  2000 + Math.random() * 3000,
                );
              return;
            }
            setSocketError(false);
            if (ack.snapshot) applyFast(ack.snapshot, false);
            void sync();
          },
        );
    };
    socket.on('connect_error', () => {
      if (active) setSocketError(true);
    });
    socket.on('connect', () => {
      if (!active) return;
      setSocketError(false);
      const engine = socket.io.engine;
      setDeliveryTransport(engine.transport.name);
      engine.once('upgrade', () => {
        if (active) setDeliveryTransport(engine.transport.name);
      });
      watch();
    });
    socket.on('disconnect', () => {
      if (active) {
        setConnected(false);
        setSocketError(true);
      }
    });
    socket.on('ball', apply);
    socket.on('score-update', (p: FastScoreSnapshot) => {
      if (!active) return;
      applyFast(p, true);
      setMatches((old) => {
        const i = old.findIndex((m) => m.id === p.matchId);
        if (i < 0) return [p.match, ...old];
        const next = old.slice();
        next[i] = mergeFast(old[i], p) ?? old[i];
        return next;
      });
      if (!id) setId(p.matchId);
    });
    const clockTimer = setInterval(
      () => {
        best = Infinity;
        calibrate();
      },
      90000 + Math.random() * 30000,
    );
    const resume = () => {
      if (document.visibilityState === 'visible') {
        if (socket.connected) watch();
        else socket.connect();
        void sync();
      }
    };
    document.addEventListener('visibilitychange', resume);
    let fastBusy = false;
    async function syncHeadline() {
      if (!active || fastBusy || !/^sm-\d+$/.test(id)) return;
      fastBusy = true;
      try {
        const data = await request<{ snapshot: FastScoreSnapshot | null }>(
          '/matches/' + id + '/headline',
        );
        if (active && data.snapshot) applyFast(data.snapshot, false);
      } catch {
      } finally {
        fastBusy = false;
      }
    }
    void sync();
    void syncHeadline();
    let last = Date.now(),
      lastHeadline = 0;
    const interval = 35000 + Math.random() * 20000,
      offlineInterval = 2500 + Math.random() * 1000;
    const t = setInterval(() => {
      if (document.hidden) return;
      const now = Date.now();
      if (
        (!socket.connected || lastError.current) &&
        now - lastHeadline >= offlineInterval
      ) {
        lastHeadline = now;
        void syncHeadline();
      }
      if (now - last >= (socket.connected ? interval : 5000 + Math.random() * 1500)) {
        last = now;
        void sync();
      }
    }, 500);
    return () => {
      active = false;
      socketRef.current = null;
      clearTimeout(watchTimer);
      clearTimeout(repair);
      clearInterval(t);
      clearInterval(clockTimer);
      clearTimeout(saveTimer);
      document.removeEventListener('visibilitychange', resume);
      socket.disconnect();
    };
  }, [id]);
  const latestToken = useRef(token);
  latestToken.current = token;
  const refreshing = useRef<{ token: string; promise: Promise<void> } | null>(null);
  const refresh = useCallback(() => {
    if (!token) return Promise.resolve();
    if (refreshing.current?.token === token) return refreshing.current.promise;
    const task = (async () => {
      let verified = false;
      setProfileError('');
      try {
        const u = await request<User>('/auth/me', token);
        if (latestToken.current !== token) return;
        verified = true;
        setUser(u);
        const timing = completeAuthTiming();
        if (timing) setAuthTiming(timing);
        // The profile becomes usable immediately; history then loads independently.
        const p = await request<Prediction[]>('/predictions', token);
        if (latestToken.current === token) setPred(p);
      } catch (e) {
        if (latestToken.current === token) {
          if (!verified) {
            setUser(null);
            setProfileError(err(e));
          }
          setError(err(e));
        }
      }
    })().finally(() => {
      if (refreshing.current?.promise === task) refreshing.current = null;
    });
    refreshing.current = { token, promise: task };
    return task;
  }, [token]);
  useEffect(() => {
    if (token) void refresh();
    else {
      setProfileError('');
      setUser(null);
      setPred([]);
      setOrders([]);
      setAuthTiming(null);
    }
  }, [refresh, token]);
  useEffect(() => {
    if (!token) return;
    const t = setInterval(
      () => {
        if (document.visibilityState === 'visible') void refresh();
      },
      120000 + Math.random() * 60000,
    );
    return () => clearInterval(t);
  }, [token, refresh]);
  // Real fixtures do not accept reward-bearing predictions yet. Avoid authentication requests on every live update.
  useEffect(() => {
    if (
      token &&
      !liveMode &&
      pred.some(
        (p) =>
          p.matchId === id &&
          p.points == null &&
          p.sequence <= (match?.score.sequence ?? 0),
      )
    )
      void refresh();
  }, [token, liveMode, id, match?.score.sequence, refresh]);
  const loadPage = useCallback(async () => {
    try {
      if (page === 'Leaderboard') setRank(await request<User[]>('/leaderboard'));
      if (page === 'Reward store') {
        setRewards(await request<Reward[]>('/rewards'));
        if (token) setOrders(await request<Order[]>('/rewards/orders', token));
      }
    } catch (e) {
      setError(err(e));
    }
  }, [page, token, user?.role]);
  useEffect(() => {
    void loadPage();
  }, [loadPage]);
  function go(p: string, child = '') {
    setSection(child);
    if (child) setExpanded(old => ({...old, [p]: true}));
    setMoreOpen(false);
    setPage(p);
    setNotice('');
    setError('');
  }
  async function action(fn: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await fn();
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  }
  function login() {
    if (authWork) return;
    setAuthWork('login');
    setError('');
    void googleSignIn('/').catch((e) => {
      setError(err(e));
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
        setUser(null);
        setPred([]);
        setOrders([]);
        setAuthTiming(null);
        go('Live matches');
      })
      .catch((e) => setError(err(e)))
      .finally(() => setAuthWork(null));
  }
  const score = match?.score;
  const secs = match
    ? Math.max(0, (new Date(match.nextBallAt).getTime() - now) / 1000)
    : 0;
  useEffect(() => setChoice(null), [id, score?.sequence]);
  const currentPrediction = pred.find(
    (p) => p.matchId === id && p.sequence === (score?.sequence || 0) + 1,
  );
  const canPredict =
    !liveMode &&
    match?.source === 'demo' &&
    !!user &&
    !!score &&
    !!match &&
    !offline &&
    !match.paused &&
    !match.completedAt &&
    (!match.startsAt || Date.parse(match.startsAt) <= now) &&
    secs > 0 &&
    !currentPrediction &&
    !busy;
  function predict(outcome: Outcome) {
    if (!score) return;
    void action(async () => {
      const p = await request<Prediction>('/predictions', token, 'POST', {
        matchId: id,
        sequence: score.sequence + 1,
        outcome,
      });
      setPred((old) => [p, ...old]);
      notify('Prediction locked for event #' + p.sequence);
    });
  }
  const [thirdChoice, setThirdChoice] = useState<Outcome | null>(null);
  const thirdTarget = (score?.sequence ?? 0) + 3;
  useEffect(() => setThirdChoice(null), [id, thirdTarget]);
  const thirdLocked = pred.find((p) => p.matchId === id && p.sequence === thirdTarget);
  const thirdPending = pred.filter(
    (p) => p.matchId === id && p.points == null && p.sequence > (score?.sequence ?? 0),
  );
  const thirdEnabled =
    !liveMode &&
    match?.source === 'demo' &&
    !!user &&
    !!score &&
    !!match &&
    !offline &&
    !match.paused &&
    !match.completedAt &&
    (!match.startsAt || Date.parse(match.startsAt) <= now) &&
    secs > 0 &&
    !thirdLocked &&
    !busy;
  const thirdCard = match &&
    score &&
    score.status === 'LIVE' &&
    !match.completedAt &&
    (!match.startsAt || Date.parse(match.startsAt) <= now) && (
      <section className="panel prediction third-prediction">
        <div className="section-head">
          <div>
            <p className="eyebrow">
              {liveMode ? 'LIVE PREDICTIONS' : 'SIMULATOR PREDICTIONS'}
            </p>
            <h2>Predict the 3rd upcoming ball</h2>
          </div>
          <span className="points">
            {user?.points ?? 0} {liveMode ? 'redeemable pts' : 'pts'}
          </span>
        </div>
        <div className="third-track">
          {[0, 1, 2, 3].map((n) => (
            <div key={n} className={n === 3 ? 'target' : ''}>
              <small>{['Current', 'Next', 'Second', 'Target'][n]}</small>
              <strong>
                {n === 0
                  ? over(score.legalBalls)
                  : liveMode
                    ? '+' + n
                    : '#' + (score.sequence + n)}
              </strong>
            </div>
          ))}
        </div>
        <p className="muted">
          {liveMode
            ? 'Entries closed: the provider does not supply a verified pre-delivery cutoff.'
            : thirdLocked
              ? 'Prediction locked: ' + fmt(thirdLocked.outcome)
              : !user
                ? 'Sign in to predict.'
                : 'Predict the third delivery event, including wides and no balls.'}
        </p>
        <div className="outcome-grid v15-grid">
          {outcomes.map((o) => (
            <button
              key={o.key}
              disabled={!thirdEnabled}
              className={
                (thirdLocked?.outcome ?? thirdChoice) === o.key ? 'selected' : ''
              }
              aria-pressed={(thirdLocked?.outcome ?? thirdChoice) === o.key}
              onClick={() => setThirdChoice(o.key)}
            >
              <strong>{o.label}</strong>
              <b>{ballLabels[o.key]}</b>
              <small>+{ballRewards[o.key]} pts</small>
            </button>
          ))}
        </div>
        {!user ? (
          <button className="secondary wide" onClick={() => go('Profile')}>
            Sign in to predict
          </button>
        ) : (
          <button
            className="primary wide"
            disabled={!thirdEnabled || !thirdChoice}
            onClick={() => {
              if (!thirdChoice) return;
              void action(async () => {
                const p = await request<Prediction>('/predictions', token, 'POST', {
                  matchId: id,
                  sequence: thirdTarget,
                  outcome: thirdChoice,
                  ahead: 3,
                });
                setPred((old) => [p, ...old]);
                notify('Prediction locked for event #' + p.sequence);
              });
            }}
          >
            {thirdLocked
              ? 'Prediction locked'
              : thirdChoice
                ? 'Confirm · +' + ballRewards[thirdChoice] + ' pts'
                : 'Select your prediction'}
          </button>
        )}
        {thirdPending.map((p) => (
          <small key={p.id} className="muted">
            Locked event #{p.sequence}: {fmt(p.outcome)}
          </small>
        ))}
        {!liveMode && (
          <small className="muted">
            {thirdLocked ? 'Waiting for result' : secs.toFixed(1) + 's to confirm'}
          </small>
        )}
      </section>
    );
  const predictionCard = (
    <section className={'panel prediction' + (liveMode && match?.source === 'sportmonks' ? ' real-next-ball-card' : '')}>
      <div className="section-head">
        <div>
          <p className="eyebrow">{liveMode ? 'REAL CRICKET' : 'SIMULATOR'}</p>
          <h2>Predict the next ball</h2>
        </div>
        <span className="points">
          {user?.points ?? 0} {liveMode ? 'redeemable pts' : 'pts'}
        </span>
      </div>
      <p className="muted">
        {liveMode
          ? 'Entries closed: a verified pre-delivery cutoff is not available.'
          : currentPrediction
            ? 'Locked: ' + fmt(currentPrediction.outcome)
            : !user
              ? 'Sign in to play.'
              : offline
                ? 'Reconnect to predict.'
                : 'Select an outcome and confirm before the deadline.'}
      </p>
      <div className="outcome-grid v15-grid">
        {outcomes.map((o) => (
          <button
            key={o.key}
            className={(currentPrediction?.outcome ?? choice) === o.key ? 'selected' : ''}
            disabled={!canPredict}
            aria-pressed={(currentPrediction?.outcome ?? choice) === o.key}
            onClick={() => setChoice(o.key)}
          >
            <b>{ballLabels[o.key]}</b>
            <small>+{ballRewards[o.key]} pts</small>
          </button>
        ))}
      </div>
      {!liveMode && (
        <>
          <div className="progress">
            <div style={{ width: (Math.min(3, secs) / 3) * 100 + '%' }} />
          </div>
          <small className="muted">
            {currentPrediction ? 'Waiting for result' : secs.toFixed(1) + 's remaining'}
          </small>
          <button
            className="primary wide"
            disabled={!canPredict || !choice}
            onClick={() => {
              if (choice) predict(choice);
            }}
          >
            Confirm {choice ? ' · +' + ballRewards[choice] + ' pts' : ''}
          </button>
        </>
      )}
      {!user && (
        <button className="secondary wide" onClick={() => go('Profile')}>
          Sign in to play
        </button>
      )}
    </section>
  );

  return (
    <div className={page === 'Live matches' ? 'shell live-match-shell' : 'shell'}>
      <aside className="sidebar">
        <div className="brand">
          <span className="logo">
            K<span>•</span>
          </span>
          <div>
            <strong>
              KRIKBUZZ<span className="accent"> LIVE</span>
            </strong>
            <small>THE CRICKET CLUB</small>
          </div>
        </div>
        <div className="navlabel">MATCH DAY</div>
        <nav className="sidebar-menu" aria-label="All features">
        {nav.map((p, i) => (
          <div key={p} className="nav-group">
            <div className="nav-parent">
              <button className={'nav ' + (page === p ? 'active' : '')} onClick={() => go(p, subnav[p]?.[0][0] || '')}>
                <span className="navicon">{['◉','▦','⌁','▥','◇','◎','✦','✧','◌','○'][i]}</span>{p}
              </button>
              {subnav[p] && <button className="nav-toggle" aria-label={`${expanded[p] ? 'Collapse' : 'Expand'} ${p}`} aria-expanded={!!expanded[p]} onClick={() => setExpanded(old => ({...old,[p]: !old[p]}))}>{expanded[p] ? '⌄' : '›'}</button>}
            </div>
            {subnav[p] && expanded[p] && <div className="nav-children">
              {subnav[p].map(([key,label]) => <button key={key} className={'nav nav-child ' + (page === p && (section || subnav[p][0][0]) === key ? 'active' : '')} onClick={() => go(p,key)}>{label}</button>)}
            </div>}
          </div>
        ))}
        </nav>
        {user?.role === 'ADMIN' && (
          <a className="nav" href="/admin">
            ⚙ Admin dashboard
          </a>
        )}
        <div className="sidebar-foot">
          <div className="statusdot" />
          <span>
            Development release
            <br />
            <small>v0.16.1 · {liveMode ? 'Real cricket' : 'Simulator'}</small>
          </span>
        </div>
      </aside>
      <main>
        <header className="top">
          <div>
            <span className="mobile-brand">KRIKBUZZ LIVE</span>
            <p className="eyebrow">CRICKET NEVER STOPS</p>
            <h1>{page}</h1>
          </div>
          <div className="header-actions">
            <span
              className={
                'livebadge ' +
                (connected && !offline && (!liveMode || match?.source==='demo' || provider?.health === 'connected')
                  ? ''
                  : 'dim')
              }
            >
              <i />
              {feedError || fixtureError
                ? 'API unavailable'
                : offline
                  ? 'Offline cache'
                  : socketError
                    ? 'Reconnecting'
                    : match?.source==='demo'
                      ? connected?'Demo connected':'Reconnecting'
                    : liveMode
                      ? provider?.health === 'connected'
                        ? connected
                          ? provider.liveSource === 'fixtures-fallback'
                            ? 'Fixture feed connected'
                            : 'Feed connected'
                          : 'Connecting socket'
                        : provider?.health === 'unconfigured'
                          ? 'API key needed'
                          : provider?.health === 'degraded'
                            ? 'Feed unavailable'
                            : 'Connecting feed'
                      : connected
                        ? 'Demo connected'
                        : 'Reconnecting'}
            </span>
            {user ? (
              <button className="account" onClick={() => go('Profile')}>
                <b>
                  {liveMode
                    ? wallet
                      ? wallet.available + ' practice pts'
                      : 'Practice pts …'
                    : user.points + ' pts'}
                </b>
                <span className="avatar">{user.name[0].toUpperCase()}</span>
              </button>
            ) : (
              <button className="primary" onClick={() => go('Profile')}>
                {token
                  ? profileError
                    ? 'Retry account'
                    : 'Checking account…'
                  : 'Sign in'}
              </button>
            )}
          </div>
        </header>
        {warning && (
          <section role="alert" className="error">
            <span>{warning}</span>
            <button
              type="button"
              onClick={() => {
                if (!API) window.location.reload();
                else {
                  retry((v) => v + 1);
                  socketRef.current?.connect();
                }
              }}
            >
              Retry
            </button>
          </section>
        )}
        {platformUpdate?.active && (
          <section className="platform-update">
            <h3>{platformUpdate.title}</h3>
            <p>{platformUpdate.message}</p>
          </section>
        )}
        {notice && (
          <div role="status" className="notice">
            {notice}
            <button onClick={() => setNotice('')}>×</button>
          </div>
        )}
        {error && (
          <div role="alert" className="error">
            {error}
            <button onClick={() => setError('')}>×</button>
          </div>
        )}
        {page === 'Live matches' && (
          <>
            <div className="intro">
              <div>
                <p className="eyebrow">{liveMode ? 'REAL CRICKET' : 'SIMULATOR MODE'}</p>
                <h2>Every ball. Every moment.</h2>
                <p>
                  {liveMode
                    ? feedError || fixtureError
                      ? 'Unable to load current cricket data. Check the connection message above.'
                      : provider?.health === 'unconfigured'
                        ? 'Set SPORTMONKS_API_TOKEN in the server .env to connect real cricket data.'
                        : provider?.health === 'degraded'
                          ? 'Cricket provider unavailable. Any shown scores are previously fetched data.'
                          : provider?.lastSuccess
                            ? (provider.liveSource === 'fixtures-fallback'
                                ? provider.discoveryError
                                  ? 'Known fixtures only · '
                                  : 'Sportmonks fixtures fallback · '
                                : 'Data supplied by Sportmonks · ') +
                              (provider.liveCount === 0
                                ? 'No live matches reported · '
                                : '') +
                              'Last feed sync ' +
                              new Date(provider.lastSuccess).toLocaleTimeString()
                            : 'Waiting for the first cricket data sync.'
                    : 'Simulated practice matches. No official live scores.'}
                </p>
              </div>
              <span className="simtag">{liveMode ? 'SPORTMONKS' : 'SIMULATION'}</span>
            </div>
            <div className="match-strip">
              {(matches.length ? matches : match ? [match] : []).map((m) => (
                <button
                  className={'match-chip ' + (id === m.id ? 'active' : '')}
                  key={m.id}
                  onClick={() => setId(m.id)}
                >
                  <small>
                    {m.name} ·{' '}
                    {m.source === 'sportmonks'
                      ? m.providerState || m.score.status
                      : m.paused
                        ? 'PAUSED'
                        : 'DEMO'}
                  </small>
                  <strong>
                    {m.teamA} <span>vs</span> {m.teamB}
                  </strong>
                  {m.score.status === 'LIVE' && m.score.scoreAvailable !== false && (
                    <small className="accent">
                      {m.score.batting} {m.score.runs}/{m.score.wickets} (
                      {over(m.score.legalBalls)})
                    </small>
                  )}
                </button>
              ))}
            </div>
            <div className="live-match-layout">
              <section className="score panel live-match-score">
                <div className="section-head">
                  <div>
                    <p className="eyebrow">{match?.name || 'Cricket data'}</p>
                    <h2>
                      {match?.teamA || 'Awaiting match'} <span className="muted">vs</span>{' '}
                      {match?.teamB || '…'}
                    </h2>
                  </div>
                  <span className="livebadge">
                    <i />
                    {match?.source === 'sportmonks'
                      ? match.providerState || score?.status
                      : match?.paused
                        ? 'Paused'
                        : match?.startsAt && Date.parse(match.startsAt) > now
                          ? 'Upcoming'
                          : score?.status === 'COMPLETE'
                            ? 'Complete'
                            : match
                              ? 'Demo live'
                              : 'Waiting'}
                  </span>
                </div>
                {liveMode && match?.source === 'sportmonks' && (
                  <details className="feed-timing">
                    <summary>
                      {connected
                        ? deliveryTransport === 'polling'
                          ? 'HTTP polling'
                          : 'WebSocket'
                        : 'Reconnecting'}{' '}
                      ·{' '}
                      {provider?.pushMatches?.includes(id)
                        ? 'Push configured'
                        : 'Polling'}{' '}
                      ·{' '}
                      {match.lastSyncedAt
                        ? 'Snapshot ' + new Date(match.lastSyncedAt).toLocaleTimeString()
                        : 'Waiting for score'}
                    </summary>
                    <p>
                      Server → browser {pushMs === null ? '—' : pushMs + ' ms'} · excludes
                      provider publication time, polling wait and screen rendering.{' '}
                      {provider?.pushMatches?.includes(id)
                        ? ''
                        : 'Poll ' +
                          (provider?.pollMs ?? '—') +
                          ' ms' +
                          (provider?.fallbackLane === 'fixture'
                            ? ' · Direct fixture refresh'
                            : '') +
                          (provider?.perFixturePollMs &&
                          provider?.perFixturePollMs !== provider?.pollMs
                            ? ' · Per fixture ~' + provider.perFixturePollMs + ' ms'
                            : '') +
                          ' · Last API fetch ' +
                          (provider?.providerFetchMs ?? '—') +
                          ' ms · Requests this hour ' +
                          (provider?.callsLastHour ?? '—') +
                          '/' +
                          (provider?.hourlyBudget ?? '—') +
                          '. ' +
                          (provider?.detailError || '') +
                          (provider?.deliveryError ? ' · ' + provider.deliveryError : '')}
                    </p>
                  </details>
                )}
                {detailsBehind(score) && (
                  <p className="muted tiny">
                    Detailed scorecard and boundary totals are catching up; the headline
                    is newer.
                  </p>
                )}
                {match && <MatchSummary match={match} />}
                <div className="match-meta">
                  {score?.venue && <span>{score.venue}</span>}
                  {score?.toss && <span>{score.toss}</span>}
                </div>
                {score && score.scoreAvailable !== false ? (
                  <>
                    <div className="stats">
                      <div>
                        <small>
                          {score.batting
                            ? 'RUN RATE · ' +
                              score.batting
                                .split(' ')
                                .map((w) => w[0])
                                .slice(0, 3)
                                .join('')
                            : 'RUN RATE'}
                        </small>
                        <strong>
                          {score.legalBalls
                            ? ((score.runs * 6) / score.legalBalls).toFixed(2)
                            : '0.00'}
                        </strong>
                      </div>
                      <div>
                        <small>EXTRAS</small>
                        <strong>
                          {score.extrasAvailable === false ? '—' : score.extras}
                        </strong>
                      </div>
                      <div>
                        <small>WICKETS</small>
                        <strong>{score.wickets}</strong>
                      </div>
                    </div>
                    {score.source === 'sportmonks' && (
                      <>
                        <BoundaryTotals score={score} />
                        <div className="feature-tabs">
                          <button
                            className="secondary"
                            onClick={() => setTab('Scorecard')}
                          >
                            Full player scorecard
                          </button>
                        </div>
                      </>
                    )}
                    <div className="timeline smallballs">
                      {score.recentChips?.length
                        ? score.recentChips.map((v, i) => (
                            <span
                              key={i}
                              className={
                                v.startsWith('W') && !v.startsWith('Wd')
                                  ? 'wicket'
                                  : v === '4' || v === '6'
                                    ? 'boundary'
                                    : ''
                              }
                            >
                              {v}
                            </span>
                          ))
                        : events.slice(-8).map((ev) => (
                            <span
                              key={ev.id}
                              className={
                                ev.outcome === 'WICKET'
                                  ? 'wicket'
                                  : ev.outcome === 'FOUR' || ev.outcome === 'SIX'
                                    ? 'boundary'
                                    : ''
                              }
                            >
                              {outcomes.find((o) => o.key === ev.outcome)?.label ||
                                ev.outcome}
                            </span>
                          ))}
                    </div>
                    {score.source === 'sportmonks' && score.commentary && (
                      <p className="latest-delivery">{score.commentary}</p>
                    )}
                  </>
                ) : (
                  <p className="muted">
                    No innings score available from the selected source.
                  </p>
                )}
              </section>
              <div className="live-match-side">
                <div className="live-match-pickers">
                  {match && <ContractCentre key={match.id} match={match} token={user?token:''} onSignIn={()=>go('Profile')}/>}
                  {!liveMode && match?.id!=='demo' && predictionCard}
                  {liveMode && match?.source === 'sportmonks' ? (
                    <LivePractice
                      key={match.id}
                      match={match}
                      token={user ? token : ''}
                      onSignIn={() => go('Profile')}
                      offline={offline}
                      onWallet={onPracticeWallet}
                      onConfirmed={onPracticeConfirmed}
                    />
                  ) : match?.id!=='demo' ? (
                    thirdCard
                  ) : null}
                  {liveMode && match?.source==='sportmonks' && predictionCard}
                </div>
                <div className="live-match-extras">
                  <section className="panel inner">
                    <p className="eyebrow">MATCH ROOM</p>
                    <h3>Stay in the game</h3>
                    <p className="muted">
                      Live updates continue while you switch sections. Missed deliveries
                      are recovered from the event log.
                    </p>
                    <button className="secondary wide" onClick={() => go('Predictions')}>
                      View my predictions
                    </button>
                    <button className="secondary wide" onClick={() => go('Leaderboard')}>
                      View leaderboard
                    </button>
                  </section>
                  <section className="panel inner">
                    <p className="eyebrow">COMMUNITY</p>
                    <h3>Meet other fans.</h3>
                    <p className="muted">
                      Explore cricket discussions, clubs, shorts and fan games.
                    </p>
                    <button className="secondary wide" onClick={() => go('Community')}>
                      Explore community
                    </button>
                  </section>
                </div>
              </div>
              <section className="panel live-match-details">
                <div className="tabs">
                  {[
                    'Scorecard',
                    'Overs',
                    'Commentary',
                    'Partnerships',
                    'Squads',
                    'Replay',
                  ].map((t) => (
                    <button
                      className={t === tab ? 'active' : ''}
                      key={t}
                      onClick={() => setTab(t)}
                    >
                      {t}
                    </button>
                  ))}
                </div>
                {tab === 'Scorecard' ? (
                  <Scorecard score={score} />
                ) : tab === 'Overs' || tab === 'Partnerships' || tab === 'Squads' ? (
                  <MatchReport score={score} mode={tab} />
                ) : (
                  <>
                    <div className="section-head inner">
                      <h3>
                        {tab === 'Replay' ? 'Recent delivery history' : 'Ball-by-ball'}
                      </h3>
                      <small className="muted">Latest {events.length} events</small>
                    </div>
                    {events.length === 0 && (
                      <p className="muted inner">
                        {score?.source === 'sportmonks'
                          ? 'No delivery records received for this fixture yet.'
                          : 'Waiting for the first ball.'}
                      </p>
                    )}
                    {[...events]
                      .reverse()
                      .slice(0, tab === 'Replay' ? 100 : 20)
                      .map((ev) => (
                        <article key={ev.id} className="comment">
                          <span className="eventnum">
                            #{ev.sequence}
                            <small>
                              {ev.score.deliveryLabel || over(ev.score.legalBalls)}
                            </small>
                          </span>
                          <span
                            className={
                              'ball ' +
                              (ev.outcome === 'WICKET'
                                ? 'wicket'
                                : ev.outcome === 'FOUR' || ev.outcome === 'SIX'
                                  ? 'boundary'
                                  : '')
                            }
                          >
                            {outcomes.find((o) => o.key === ev.outcome)?.label || '—'}
                          </span>
                          <div>
                            <strong>{aiText[ev.id] || ev.score.commentary}</strong>
                            {aiText[ev.id] && <small>AI commentary</small>}
                            <small>
                              {ev.score.source === 'sportmonks'
                                ? 'Innings ' +
                                  ev.score.innings +
                                  ' · ' +
                                  (ev.eventKind === 'CORRECTION'
                                    ? 'Provider correction'
                                    : ev.score.deliveryOutcome || 'Delivery')
                                : ev.score.batting +
                                  ' · ' +
                                  ev.score.runs +
                                  '/' +
                                  ev.score.wickets +
                                  ' · game ' +
                                  ev.score.game +
                                  ', innings ' +
                                  ev.score.innings}
                            </small>
                          </div>
                        </article>
                      ))}
                  </>
                )}
              </section>
            </div>
          </>
        )}
        {page === 'Predictions' && (
          <>
            {user && (
              <PracticeWalletPanel
                wallet={wallet}
                error={practiceError}
                onRefresh={onPracticeConfirmed}
              />
            )}
            <div className="dashboard">
              <div className="column">
                {user && (
                  <PracticeHistory
                    summary={summary}
                    error={practiceError}
                    page={practicePage}
                    onPage={setPracticePage}
                    onRefresh={onPracticeConfirmed}
                  />
                )}
                <section className="panel inner">
                  <h2>
                    {liveMode ? 'Redeemable prediction history' : 'My prediction history'}
                  </h2>
                  {!user ? (
                    <p className="muted">Sign in to see your history.</p>
                  ) : pred.length ? (
                    pred.map((p) => (
                      <div key={p.id} className="listrow">
                        <div>
                          <b>
                            {p.matchId} · Event #{p.sequence}
                          </b>
                          <small>
                            {fmt(p.outcome)} ·{' '}
                            {p.actual ? 'Actual: ' + fmt(p.actual) : 'Pending'}
                          </small>
                        </div>
                        <strong
                          className={
                            (p.points ?? 0) > 0
                              ? 'accent'
                              : p.points != null && p.points <= 0
                                ? 'negative'
                                : ''
                          }
                        >
                          {p.points == null
                            ? 'Pending'
                            : p.points > 0
                              ? '+' + p.points
                              : p.points}
                        </strong>
                      </div>
                    ))
                  ) : (
                    <p className="muted">No predictions yet.</p>
                  )}
                </section>
              </div>
              {liveMode && match?.source === 'sportmonks' ? (
                <LivePractice
                  key={match.id}
                  match={match}
                  token={user ? token : ''}
                  onSignIn={() => go('Profile')}
                  offline={offline}
                  onWallet={onPracticeWallet}
                  onConfirmed={onPracticeConfirmed}
                />
              ) : (
                predictionCard
              )}
            </div>
          </>
        )}
        {page === 'Leaderboard' && (
          <section className="panel inner">
            <div className="section-head">
              <h2>Fan rankings</h2>
              <div className="feature-tabs">
                <button
                  className="secondary"
                  onClick={() =>
                    void request<User[]>('/leaderboard?mode=prediction').then(setRank)
                  }
                >
                  Prediction points
                </button>
                <button
                  className="secondary"
                  onClick={() =>
                    void request<User[]>('/leaderboard?mode=quiz').then(setRank)
                  }
                >
                  Quiz wins
                </button>
              </div>
            </div>
            {rank.length ? (
              rank.map((u, i) => (
                <div className="listrow" key={u.id}>
                  <span className="rank">#{i + 1}</span>
                  <strong className="grow">{u.name}</strong>
                  <b className="accent">{u.points} pts</b>
                </div>
              ))
            ) : (
              <p className="muted">No fans yet.</p>
            )}
          </section>
        )}
        {page === 'Reward store' && (
          <>
            <div className="section-head">
              <h2>Redeem cricket rewards</h2>
              <b className="accent">{user?.points ?? 0} redeemable pts available</b>
            </div>
            <p className="muted">
              Points only. Reward inventory is configured by the administrator; physical
              fulfillment is manual.
            </p>
            <div className="reward-grid">
              {rewards.map((r) => (
                <section key={r.id} className="panel inner">
                  <div className="rewardart">
                    {rewardImageSrc(r.imageUrl) ? (
                      <img
                        src={rewardImageSrc(r.imageUrl)}
                        alt={r.name}
                        loading="lazy"
                        referrerPolicy="no-referrer"
                        onError={(e) => {
                          e.currentTarget.style.display = 'none';
                        }}
                      />
                    ) : r.name.toLowerCase().includes('jersey') ? (
                      '♧'
                    ) : (
                      '◇'
                    )}
                  </div>
                  <small className="muted">{r.category || 'Cricket'}</small>
                  <h3>{r.name}</h3>
                  <p className="muted">{r.description}</p>
                  <div className="section-head">
                    <b className="accent">{r.cost} pts</b>
                    <small>{r.stock} in stock</small>
                  </div>
                  <button
                    className="primary wide"
                    disabled={!user || user.points < r.cost || !r.stock || busy}
                    onClick={() =>
                      void action(async () => {
                        const key =
                          redeemKeys.current[r.id] ||
                          (redeemKeys.current[r.id] = crypto.randomUUID());
                        await request('/rewards/redeem', token, 'POST', {
                          rewardId: r.id,
                          requestId: key,
                        });
                        delete redeemKeys.current[r.id];
                        await refresh();
                        await loadPage();
                        notify('Reward redeemed. Order created.');
                      })
                    }
                  >
                    Redeem
                  </button>
                </section>
              ))}
            </div>
            <section className="panel inner">
              <h2>My orders</h2>
              {orders.length ? (
                orders.map((o) => (
                  <div className="listrow" key={o.id}>
                    <b>{o.reward.name}</b>
                    <span>
                      {o.cost} pts · {o.status}
                    </span>
                  </div>
                ))
              ) : (
                <p className="muted">No orders yet.</p>
              )}
            </section>
          </>
        )}
        {page === 'Community' && <Community key={section || 'post'} initial={section || 'post'} hideTabs token={token} user={user} />}
        {page === 'Fan zone' && (
          <FanZone key={section || 'Stadium'} initial={section || 'Stadium'} hideTabs token={token} user={user} match={match} score={score} />
        )}
        {page === 'AI analyst' && (
          <Analyst token={token} match={match} score={score} events={events} />
        )}
        {page === 'Notifications' && <Notifications token={token} matches={matches} />}
        {page === 'Schedule' && (
          <Schedule
            matches={matches}
            onSelect={(m) => {
              setId(m);
              go('Live matches');
            }}
          />
        )}
        {page === 'Predictions' && (
          <OverPredictions token={token} match={match} score={score} />
        )}
        {page === 'Profile' && user && (
          <PracticeWalletPanel
            wallet={wallet}
            error={practiceError}
            onRefresh={onPracticeConfirmed}
          />
        )}
        {page === 'Profile' && (
          <section className="panel inner authbox">
            {user ? (
              <>
                <div className="profilehead">
                  <span className="avatar big">{user.name[0].toUpperCase()}</span>
                  <div>
                    <h2>{user.name}</h2>
                    <p className="muted">
                      {user.email} · {user.role}
                    </p>
                  </div>
                </div>
                <div className="stats">
                  <div>
                    <small>PRACTICE POINTS</small>
                    <strong>{wallet?.available ?? '—'}</strong>
                  </div>
                  <div>
                    <small>REDEEMABLE POINTS</small>
                    <strong>{user.points}</strong>
                  </div>
                  <div>
                    <small>LIVE PICKS</small>
                    <strong>{summary?.count ?? '—'}</strong>
                  </div>
                </div>
                <button className="secondary" disabled={!!authWork} onClick={logout}>
                  {authWork === 'logout' ? 'Signing out…' : 'Sign out'}
                </button>
                {authTiming && (
                  <small className="muted">
                    Last sign-in: {(authTiming.totalMs / 1000).toFixed(2)}s · secure
                    profile after token exchange:{' '}
                    {(authTiming.callbackToProfileMs / 1000).toFixed(2)}s
                  </small>
                )}
              </>
            ) : (
              <>
                <h2>Join Krikbuzz Live</h2>
                <p className="muted">Sign in with Google or email and password.</p>
                {sessionError && <p role="alert">{sessionError}</p>}
                {token ? (
                  <>
                    {profileError ? (
                      <p role="alert">Account verification failed: {profileError}</p>
                    ) : (
                      <div className="auth-progress" role="status">
                        <span className="auth-spinner" />
                        Verifying your account…
                      </div>
                    )}
                    <button
                      className="secondary"
                      disabled={!!authWork}
                      onClick={() => void logout()}
                    >
                      Cancel / sign out
                    </button>
                    <button
                      className="secondary"
                      disabled={!!authWork}
                      onClick={() => void refresh()}
                    >
                      Retry profile
                    </button>
                  </>
                ) : (
                  <>
                  <EmailLogin/>
                  <button
                    className="secondary wide"
                    disabled={!ready || !!authWork}
                    onClick={login}
                  >
                    {authWork === 'login'
                      ? 'Opening Google…'
                      : !ready
                        ? 'Checking session…'
                        : 'Continue with Google'}
                  </button>
                  </>
                )}
              </>
            )}
          </section>
        )}
        {(page === 'Predictions' || (page === 'Profile' && user)) && (
          <PointsWallet
            token={token}
            revision={pred.map((p) => p.id + ':' + p.points).join(',')}
          />
        )}
        {page === 'Profile' && user && <ProfileEditor token={token} />}
        <nav className="mobile-bottom" aria-label="Main navigation">
          {[
            ['Live matches', '◉', 'Matches'],
            ['Schedule', '▦', 'Schedule'],
            ['Community', '◎', 'Social'],
            ['Reward store', '◇', 'Rewards'],
          ].map(([p, icon, label]) => (
            <button key={p} className={page === p ? 'active' : ''} onClick={() => p === 'Community' ? setMoreOpen(v => !v) : go(p)}>
              <span>{icon}</span>
              {label}
            </button>
          ))}
          <button
            aria-expanded={moreOpen}
            className={moreOpen ? 'active' : ''}
            onClick={() => setMoreOpen((v) => !v)}
          >
            <span>☰</span>More
          </button>
        </nav>
        {moreOpen && (
          <div className="mobile-more" role="dialog" aria-label="More sections">
            <div className="section-head">
              <h3>Explore Krikbuzz</h3>
              <button className="secondary" onClick={() => setMoreOpen(false)}>
                Close
              </button>
            </div>
            {nav
              .filter(
                (p) =>
                  !['Live matches', 'Schedule', 'Reward store'].includes(p),
              )
              .map((p) => (
                <div key={p} className="mobile-nav-group">
                  <button className="secondary" onClick={() => go(p, subnav[p]?.[0][0] || '')}>{p}</button>
                  {subnav[p]?.map(([key,label]) => <button key={key} className={'secondary mobile-nav-child ' + (page === p && section === key ? 'active' : '')} onClick={() => go(p,key)}>{label}</button>)}
                </div>
              ))}
            {user?.role === 'ADMIN' && (
              <a className="secondary" href="/admin">
                Admin dashboard
              </a>
            )}
          </div>
        )}
        <footer>
          Krikbuzz Live · Development build ·{' '}
          {liveMode ? 'Sportmonks cricket data' : 'Simulator mode'}
        </footer>
      </main>
    </div>
  );
}
