'use client';
import { useEffect, useRef, useState } from 'react';
import type { BallEvent, MatchView } from '@krikbuzz/contracts';
import { API, request } from './http';
import { Scorecard } from './features';

type Pick = {
  id: string;
  game: number;
  innings: number;
  over: number;
  bucket: string;
  actual: string | null;
  points: number | null;
};
type Market = {
  game: number;
  innings: number;
  over: number;
  open: boolean;
  deadline: string | null;
  serverTime: number;
};
type Ranking = { rank: number; name: string; userId: string; points: number };
type Chat = { id: string; name: string; text: string };
type Summary = { highlights: string[]; source: string };
const base = '/matches/demo';
const cache = 'kb:demo-score-v1';
const overs = (balls: number) => Math.floor(balls / 6) + '.' + (balls % 6);
const message = (e: unknown) => (e instanceof Error ? e.message : String(e));
export function DemoCentre({
  token,
  onSignIn,
  userId,
}: {
  token: string;
  onSignIn: () => void;
  userId?: string;
}) {
  const [match, setMatch] = useState<MatchView | null>(null),
    [balls, setBalls] = useState<BallEvent[]>([]),
    [state, setState] = useState('Connecting'),
    [error, setError] = useState(''),
    [retry, setRetry] = useState(0),
    [ai, setAI] = useState<Record<string, string>>({}),
    [market, setMarket] = useState<Market | null>(null),
    [picks, setPicks] = useState<Pick[]>([]),
    [ranks, setRanks] = useState<Ranking[]>([]),
    [chat, setChat] = useState<Chat[]>([]),
    [summary, setSummary] = useState<Summary | null>(null),
    [text, setText] = useState(''),
    [question, setQuestion] = useState(''),
    [answer, setAnswer] = useState(''),
    [busy, setBusy] = useState(''),
    [actionError, setActionError] = useState(''),
    [remaining, setRemaining] = useState(0);
  const offset = useRef(0),
    auth = useRef(token),
    session = useRef(0),
    marketRequest = useRef(0);
  auth.current = token;
  const refreshMarket = async () => {
    const captured = auth.current,
      serial = ++marketRequest.current;
    if (!captured) return;
    try {
      const started = Date.now();
      const d = await request<{ market: Market; predictions: Pick[] }>(
        base + '/predictions',
        captured,
      );
      if (captured !== auth.current || serial !== marketRequest.current) return;
      offset.current = d.market.serverTime - (started + Date.now()) / 2;
      setMarket(d.market);
      setPicks(d.predictions);
    } catch (e) {
      if (captured === auth.current && serial === marketRequest.current) {
        setMarket(null);
        setActionError(message(e));
      }
    }
  };
  const refreshRef = useRef(refreshMarket);
  refreshRef.current = refreshMarket;
  useEffect(() => {
    setMarket(null);
    setPicks([]);
    void refreshRef.current();
  }, [token]);
  useEffect(() => {
    const timer = setInterval(
      () =>
        setRemaining(
          market?.deadline
            ? Math.max(0, Date.parse(market.deadline) - Date.now() - offset.current)
            : 0,
        ),
      100,
    );
    return () => clearInterval(timer);
  }, [market]);
  useEffect(() => {
    let active = true,
      socket: WebSocket | undefined,
      reconnect: ReturnType<typeof setTimeout> | undefined,
      save: ReturnType<typeof setTimeout> | undefined;
    let replayComplete = false;
    let snapshot: MatchView | null = null,
      events: BallEvent[] = [],
      cursor = 0,
      attempt = 0,
      latest = Date.now();
    const epoch = ++session.current;
    const alive = () => active && session.current === epoch;
    function applyCache() {
      if (!alive() || !snapshot) return;
      setMatch(snapshot);
      setBalls(events);
      if (!save)
        save = setTimeout(() => {
          save = undefined;
          try {
            localStorage.setItem(
              cache,
              JSON.stringify({ match: snapshot, balls: events }),
            );
          } catch {}
        }, 250);
    }
    try {
      const saved = JSON.parse(localStorage.getItem(cache) || 'null');
      if (saved?.match?.id === 'demo' && Array.isArray(saved.balls)) {
        snapshot = saved.match;
        events = saved.balls;
        cursor = events.at(-1)?.sequence ?? snapshot!.score.sequence;
        applyCache();
        setState('Offline / cached');
      }
    } catch {}
    function publicState() {
      const mergeChat = (rows: Chat[]) =>
        setChat((old) =>
          Array.from(new Map([...old, ...rows].map((x) => [x.id, x])).values()).slice(
            -50,
          ),
        );
      void request<Chat[]>(base + '/chat')
        .then((x) => {
          if (alive()) mergeChat(x);
        })
        .catch(() => {});
      void request<Ranking[]>(base + '/leaderboard')
        .then((x) => {
          if (alive()) setRanks(x);
        })
        .catch(() => {});
      void request<Summary>(base + '/innings-summary')
        .then((x) => {
          if (alive()) setSummary(x);
        })
        .catch(() => {});
      void request<{ eventId: string; text: string }[]>('/ai-commentary/demo')
        .then((x) => {
          if (alive())
            setAI((old) => ({
              ...old,
              ...Object.fromEntries(x.map((y) => [y.eventId, y.text])),
            }));
        })
        .catch(() => {});
      void refreshRef.current();
    }
    function connect() {
      if (!alive() || !API || !snapshot) return;
      replayComplete = false;
      setState('Reconnecting');
      const url = new URL(API === '/api' ? location.origin : API, location.origin);
      url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
      url.pathname = '/ws';
      url.search = '?matchId=demo&since=' + cursor;
      socket = new WebSocket(url);
      socket.onopen = () => {
        if (alive()) {
          attempt = 0;
          latest = Date.now();
          setState('Connected · replaying if needed');
          setError('');
          publicState();
        }
      };
      socket.onmessage = (e) => {
        if (!alive()) return;
        try {
          const v = JSON.parse(e.data);
          if (v.type === 'ball') {
            if (v.seq <= cursor) return;
            if (v.seq !== cursor + 1) {
              socket?.close();
              return;
            }
            cursor = v.seq;
            latest = Date.now();
            snapshot = {
              ...snapshot!,
              score: v.score,
              nextBallAt: v.score.nextBallAt || snapshot!.nextBallAt,
            };
            events = [...events, v].slice(-100);
            applyCache();
            setState(
              replayComplete ? 'Live · simulation' : 'Replaying missed deliveries',
            );
            setError('');
            if (v.score.completedOver || v.score.overDeliveries === 1)
              void refreshRef.current();
          } else if (v.type === 'replay_complete') {
            replayComplete = true;
            latest = Date.now();
            setState('Live · simulation');
          } else if (v.type === 'chat' && v.message)
            setChat((old) =>
              old.some((x) => x.id === v.message.id)
                ? old
                : [...old, v.message].slice(-50),
            );
          else if (v.type === 'leaderboard_updated') {
            void request<Ranking[]>(base + '/leaderboard')
              .then((x) => {
                if (alive()) setRanks(x);
              })
              .catch(() => {});
            void refreshRef.current();
          } else if (v.type === 'commentary')
            setAI((old) => ({ ...old, [v.eventId]: v.text }));
          else if (v.type === 'innings_summary') setSummary(v);
        } catch {
          socket?.close();
        }
      };
      socket.onerror = () => socket?.close();
      socket.onclose = (event) => {
        if (event.code === 1008) {
          snapshot = null;
          events = [];
          cursor = 0;
          try {
            localStorage.removeItem(cache);
          } catch {}
        }
        if (alive()) {
          setState(
            navigator.onLine
              ? 'Reconnecting · last known score'
              : 'Offline · last known score',
          );
          reconnect = setTimeout(
            boot,
            Math.min(15000, 600 * 2 ** Math.min(attempt++, 5)) + Math.random() * 500,
          );
        }
      };
    }
    async function boot() {
      if (!alive()) return;
      try {
        if (!snapshot) {
          const m = await request<MatchView>(base);
          const tail = await request<BallEvent[]>(base + '/events?tail=1');
          if (!alive()) return;
          const last = tail.at(-1);
          snapshot =
            last && last.sequence >= m.score.sequence ? { ...m, score: last.score } : m;
          cursor = last?.sequence ?? m.score.sequence;
          events = tail;
          applyCache();
        }
        connect();
      } catch (e) {
        if (alive()) {
          setError(message(e));
          setState('Unavailable · retrying');
          reconnect = setTimeout(
            boot,
            Math.min(15000, 1000 * 2 ** Math.min(attempt++, 4)) + Math.random() * 500,
          );
        }
      }
    }
    void boot();
    const check = setInterval(() => {
      if (!alive()) return;
      if (!navigator.onLine) setState('Offline · last known score');
      else if (socket?.readyState === WebSocket.OPEN && Date.now() - latest > 7500) {
        setState('Stale · reconnecting');
        socket.close();
      }
    }, 2000);
    const repair = setInterval(() => {
      if (alive() && socket?.readyState === WebSocket.OPEN && !document.hidden)
        publicState();
    }, 15000);
    return () => {
      active = false;
      clearTimeout(reconnect);
      clearTimeout(save);
      clearInterval(check);
      clearInterval(repair);
      socket?.close();
    };
  }, [retry]);
  async function action(key: string, work: () => Promise<void>) {
    if (busy) return;
    setBusy(key);
    setActionError('');
    try {
      await work();
    } catch (e) {
      setActionError(message(e));
    } finally {
      setBusy('');
    }
  }
  async function ask(q: string) {
    await action('ask', async () => {
      const a = await request<{ answer: string; source?: string }>(
        base + '/ask',
        '',
        'POST',
        { question: q },
      );
      setAnswer(a.answer + (a.source ? ' · ' + a.source : ''));
    });
  }
  const s = match?.score,
    current = picks.find(
      (p) =>
        p.game === market?.game && p.innings === market.innings && p.over === market.over,
    );
  return (
    <div className="demo-centre">
      <section className="panel inner">
        <div className="section-head">
          <div>
            <p className="eyebrow">ALWAYS-LIVE DEMO · NOT A REAL MATCH</p>
            <h2>{match ? match.teamA + ' vs ' + match.teamB : 'Live match centre'}</h2>
          </div>
          <span className="livebadge" role="status">
            {state}
          </span>
        </div>
        {error && (
          <p role="alert">
            {error}{' '}
            <button className="secondary" onClick={() => setRetry((n) => n + 1)}>
              Retry
            </button>
          </p>
        )}
        {s ? (
          <>
            <p className="muted">
              Match cycle {s.game} · Innings {s.innings} · {s.status}
            </p>
            <h2 className="demo-score" aria-live="polite">
              {s.batting} {s.runs}/{s.wickets} <small>({overs(s.legalBalls)} ov)</small>
            </h2>
            <p>
              Bowling: {s.bowling} · Run rate{' '}
              {s.legalBalls ? ((s.runs * 6) / s.legalBalls).toFixed(2) : '0.00'} · Extras{' '}
              {s.extras}
            </p>
            {s.target !== null && s.target !== undefined && (
              <p>
                Target {s.target} · Need {Math.max(0, s.target - s.runs)} from{' '}
                {Math.max(0, 120 - s.legalBalls)} legal balls{' '}
                {s.legalBalls < 120
                  ? ' · Required rate ' +
                    ((Math.max(0, s.target - s.runs) * 6) / (120 - s.legalBalls)).toFixed(
                      2,
                    )
                  : ''}
              </p>
            )}
            {s.note && <p role="status">{s.note}</p>}
            <p>{s.commentary}</p>
            <div className="demo-current"><span>Striker: {s.batters?.[s.striker ?? 0]?.name ?? '—'}</span><span>Non-striker: {s.batters?.[s.nonStriker ?? 1]?.name ?? '—'}</span><span>Last bowler: {s.lastBowler ?? '—'}</span><span>Partnership: {s.partnership ?? 0} ({s.partnershipBalls ?? '—'} balls)</span></div>
            <div className="timeline smallballs">
              {balls.slice(-8).map((b) => (
                <span key={b.id}>{({DOT:'0',ONE:'1',TWO:'2',THREE:'3',FOUR:'4',SIX:'6',WICKET:'W',WIDE:'WD',NO_BALL:'NB'} as Record<string,string>)[b.outcome] ?? b.outcome}</span>
              ))}
            </div>
          </>
        ) : (
          <div role="status" className="muted">
            <div aria-hidden="true" className="demo-skeleton">
              <span />
              <span />
              <span />
            </div>
            Loading the latest scorecard…
          </div>
        )}
      </section>
      <div className="demo-side-stack"><section className="panel inner" id="demo-predictions">
        <h3>Predict the next over</h3>
        {!token ? (
          <button className="primary" onClick={onSignIn}>
            Sign in to predict
          </button>
        ) : (
          <>
            <p>
              {market
                ? 'Innings ' +
                  market.innings +
                  ' · Over ' +
                  market.over +
                  ' · ' +
                  (current
                    ? 'Prediction locked'
                    : market.open && (!market.deadline || remaining > 0)
                      ? market.deadline
                        ? 'Open · ' + Math.ceil(remaining / 1000) + 's left'
                        : 'Open until this over starts'
                      : 'Locked until next over')
                : 'Checking prediction window…'}
            </p>
            <div className="demo-picks">
              {['0-5', '6-10', '11+'].map((bucket) => (
                <button
                  key={bucket}
                  className={current?.bucket === bucket ? 'primary' : 'secondary'}
                  aria-pressed={current?.bucket === bucket}
                  disabled={
                    !!busy ||
                    !market?.open ||
                    (!!market.deadline && remaining <= 0) ||
                    !!current ||
                    !state.startsWith('Live')
                  }
                  onClick={() =>
                    void action('predict', async () => {
                      await request(base + '/predictions', token, 'POST', {
                        innings: market!.innings,
                        over: market!.over,
                        bucket,
                      });
                      await refreshMarket();
                    })
                  }
                >
                  {bucket} runs <small>10 pts exact · 3 adjacent</small>
                </button>
              ))}
            </div>
            <h4>My recent predictions</h4>
            {picks.length ? (
              picks.slice(0, 10).map((p) => (
                <p key={p.id}>
                  Cycle {p.game} · I{p.innings} O{p.over} · {p.bucket} →{' '}
                  {p.actual ?? 'Pending'} ·{' '}
                  {p.points === null ? 'Locked' : p.points + ' pts'}
                </p>
              ))
            ) : (
              <p className="muted">No predictions yet.</p>
            )}
          </>
        )}
        {actionError && <p role="alert">{actionError}</p>}
      </section>
      <section className="panel inner" id="demo-leaderboard">
        <h3>Match leaderboard</h3>
        {ranks.length ? (
          ranks.map((r) => (
            <p key={r.userId} className={r.userId === userId ? 'accent' : ''}>
              #{r.rank} · {r.name} · {r.points} pts
            </p>
          ))
        ) : (
          <p className="muted">Rankings appear after an over settles.</p>
        )}
      </section>
      </div>
      <div className="demo-main-stack">
      <section className="panel inner">
        <h3>Player scorecard</h3>
        {s ? <Scorecard score={s} /> : <p>Waiting for delivery data.</p>}
        {!!s?.fallOfWickets?.length && <><h3>Fall of wickets</h3>{s.fallOfWickets.map(w => <p key={w.wickets}>{w.runs}/{w.wickets} — {w.name}, {w.over} overs · {w.dismissal}</p>)}</>}
      </section>
      <section className="panel inner">
        <h3>Ball-by-ball commentary</h3>
        {balls.length ? (
          balls
            .slice(-30)
            .reverse()
            .map((b) => (
              <article className="comment demo-comment" key={b.id}>
                <span className="eventnum">
                  #{b.sequence}
                  <small>{overs(b.score.legalBalls)}</small>
                </span>
                <div className="demo-comment-copy">
                  <span className={"demo-outcome outcome-" + b.outcome.toLowerCase()}>{({DOT:'0',ONE:'1',TWO:'2',THREE:'3',FOUR:'4',SIX:'6',WICKET:'W',WIDE:'WD',NO_BALL:'NB'} as Record<string,string>)[b.outcome] ?? b.outcome}</span>
                  <strong>{ai[b.id] ?? b.score.commentary ?? b.outcome}</strong>
                  <small>
                    {ai[b.id]
                      ? 'AI-selected verified commentary'
                      : 'Factual commentary · AI pending/unavailable'}{' '}
                    · innings {b.score.innings}
                  </small>
                </div>
              </article>
            ))
        ) : (
          <p className="muted">Waiting for the first delivery.</p>
        )}
      </section>
      </div>
      <section className="panel inner">
        <h3>Fan chat</h3>
        <div className="contract-chat" aria-live="polite">
          {chat.length ? (
            chat.map((c) => (
              <p key={c.id}>
                <strong>{c.name}</strong> {c.text}
              </p>
            ))
          ) : (
            <p className="muted">No messages yet.</p>
          )}
        </div>
        {token ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void action('chat', async () => {
                const c = await request<Chat>(base + '/chat', token, 'POST', { text });
                setChat((old) =>
                  old.some((x) => x.id === c.id) ? old : [...old, c].slice(-50),
                );
                setText('');
              });
            }}
          >
            <label>
              Message
              <input
                value={text}
                onChange={(e) => setText(e.target.value)}
                maxLength={500}
                required
              />
            </label>
            <button className="primary" disabled={!!busy || !text.trim()}>
              Send
            </button>
          </form>
        ) : (
          <button className="secondary" onClick={onSignIn}>
            Sign in to chat
          </button>
        )}
        {actionError && <p role="alert">{actionError}</p>}
      </section>
      <section className="panel inner">
        <h3>Ask the match</h3>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void ask(question);
          }}
        >
          <label>
            Question
            <input
              required
              value={question}
              maxLength={500}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Who is the top scorer?"
            />
          </label>
          <button className="primary" disabled={!!busy || !question.trim()}>
            Ask
          </button>
          <button
            type="button"
            className="secondary"
            disabled={!!busy}
            onClick={() => {
              const Speech =
                (window as any).SpeechRecognition ||
                (window as any).webkitSpeechRecognition;
              if (!Speech) {
                setActionError('Voice is unavailable. Type your question instead.');
                return;
              }
              try {
                const r = new Speech();
                r.lang = 'en-IN';
                r.onresult = (e: any) => {
                  const q = e.results[0][0].transcript;
                  setQuestion(q);
                  void ask(q);
                };
                r.onerror = () =>
                  setActionError(
                    'Microphone permission or recognition failed. Type instead.',
                  );
                r.start();
              } catch {
                setActionError('Microphone unavailable.');
              }
            }}
          >
            Voice question
          </button>
        </form>
        {answer && <p role="status">{answer}</p>}
        {actionError && <p role="alert">{actionError}</p>}
      </section>
      <section className="panel inner">
        <h3>Innings summary</h3>
        {summary?.highlights.length ? (
          <>
            <p className="muted">{summary.source}</p>
            <ul>
              {summary.highlights.map((h, i) => (
                <li key={i}>{h}</li>
              ))}
            </ul>
          </>
        ) : (
          <p className="muted">Highlights appear when an innings ends.</p>
        )}
      </section>
    </div>
  );
}
