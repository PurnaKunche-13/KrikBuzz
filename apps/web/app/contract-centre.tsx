'use client';
import { useEffect, useRef, useState } from 'react';
import type { MatchView } from '@krikbuzz/contracts';
import { API, request } from './http';
type Chat = { id: string; name: string; text: string; createdAt: string };
export function ContractCentre({
  match,
  token,
  onSignIn,
  readOnly = false,
}: {
  match: MatchView;
  token: string;
  onSignIn: () => void;
  readOnly?: boolean;
}) {
  const [chat, setChat] = useState<Chat[]>([]),
    [text, setText] = useState(''),
    [question, setQuestion] = useState(''),
    [answer, setAnswer] = useState(''),
    [highlights, setHighlights] = useState<string[]>([]),
    [summarySource, setSummarySource] = useState(''),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(''),
    [loading, setLoading] = useState(true),
    [connected, setConnected] = useState(false);
  const seq = useRef(match.score.sequence),
    refreshRef = useRef<() => void>(() => {});
  const base = '/matches/' + match.id;
  const refresh = async () => {
    if (readOnly) return;
    try {
      const c = await request<Chat[]>(base + '/chat');
      setChat((old) => {
        const merged = new Map([...old, ...c].map((x) => [x.id, x]));
        return [...merged.values()]
          .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
          .slice(-50);
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  };
  refreshRef.current = () => void refresh();
  useEffect(() => {
    if (readOnly) {
      setConnected(false);
      setLoading(false);
      setError('');
      return;
    }
    let active = true,
      ws: WebSocket | undefined,
      retry: ReturnType<typeof setTimeout> | undefined,
      interval: ReturnType<typeof setInterval> | undefined;
    function connect() {
      if (!active || !API) return;
      const url = new URL(API === '/api' ? location.origin : API, location.origin);
      url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
      url.pathname = '/ws';
      url.search = '?matchId=' + encodeURIComponent(match.id) + '&since=' + seq.current;
      ws = new WebSocket(url);
      ws.onopen = () => {
        if (active) {
          setConnected(true);
          refreshRef.current();
        }
      };
      ws.onmessage = (e) => {
        if (!active) return;
        try {
          const v = JSON.parse(e.data);
          if (v.type === 'ball' && v.seq > seq.current) {
            seq.current = v.seq;
            if (
              v.score?.completedOver ||
              v.score?.overDeliveries === 1 ||
              v.score?.status === 'COMPLETE'
            )
              refreshRef.current();
          } else if (v.type === 'chat' && v.message) {
            setChat((old) =>
              old.some((x) => x.id === v.message.id)
                ? old
                : [...old, v.message].slice(-50),
            );
          }
        } catch {}
      };
      ws.onclose = () => {
        if (active) {
          setConnected(false);
          retry = setTimeout(connect, 1500 + Math.random() * 1000);
        }
      };
      ws.onerror = () => ws?.close();
    }
    connect();
    interval = setInterval(() => {
      if (!document.hidden) refreshRef.current();
    }, 10000);
    return () => {
      active = false;
      clearTimeout(retry);
      clearInterval(interval);
      ws?.close();
    };
  }, [match.id, readOnly]);
  useEffect(() => {
    setLoading(true);
    void refresh();
  }, [token, match.id, readOnly]);
  useEffect(() => {
    let active = true;
    if (!readOnly)
      void request<{ highlights: string[]; source: string }>(base + '/innings-summary')
        .then((r) => {
          if (active) {
            setHighlights(r.highlights);
            setSummarySource(r.source);
          }
        })
        .catch(() => {});
    return () => {
      active = false;
    };
  }, [match.id, match.score.completedOver?.innings, match.score.status, readOnly]);
  useEffect(() => {
    if (match.score.completedOver || match.score.overDeliveries === 1)
      refreshRef.current();
  }, [match.score.sequence]);
  async function action(key: string, work: () => Promise<void>) {
    if (busy) return;
    setBusy(key);
    setError('');
    try {
      await work();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy('');
    }
  }
  return (
    <div className="contract-centre">
      <section className="panel inner">
        <h3>
          Fan chat{' '}
          <small className="muted">
            {readOnly ? 'Read-only' : connected ? 'Live' : 'Reconnecting'}
          </small>
        </h3>
        <div className="contract-chat" aria-live="polite">
          {chat.length ? (
            chat.map((m) => (
              <p key={m.id}>
                <strong>{m.name}</strong> {m.text}
              </p>
            ))
          ) : (
            <p className="muted">
              {readOnly
                ? 'Chat resumes when the server reconnects.'
                : 'Start the conversation.'}
            </p>
          )}
        </div>
        {readOnly ? (
          <button className="secondary" disabled>
            Chat unavailable offline
          </button>
        ) : token ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void action('chat', async () => {
                const row = await request<Chat>(base + '/chat', token, 'POST', { text });
                setChat((old) =>
                  old.some((x) => x.id === row.id) ? old : [...old, row].slice(-50),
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
            <button disabled={!!busy || !text.trim()} className="primary">
              Send
            </button>
          </form>
        ) : (
          <button className="secondary" onClick={onSignIn}>
            Sign in to chat
          </button>
        )}
      </section>
      <section className="panel inner">
        <h3>Ask the match</h3>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (readOnly) {
              const score = match.score;
              const details = score.inningsDetails || [];
              const batters = details.length
                ? details.flatMap((d) => d.batters)
                : score.batters || [];
              const bowlers = details.length
                ? details.flatMap((d) => d.bowlers)
                : score.bowlers || [];
              const top = [...batters]
                .filter((p) => p.runs !== null && (p.balls ?? 0) > 0)
                .sort((a, b) => (b.runs ?? 0) - (a.runs ?? 0))[0];
              const bowler = [...bowlers]
                .filter((p) => p.wickets !== null)
                .sort((a, b) => (b.wickets ?? 0) - (a.wickets ?? 0))[0];
              const q = question.toLowerCase();
              const detail = details.at(-1);
              let answer = 'I cannot answer that from the displayed scorecard.';
              if (score.scoreAvailable !== false && score.status !== 'UPCOMING') {
                if (/top scorer|most runs|best batter/.test(q) && top) {
                  answer = top.name + ': ' + top.runs + ' runs.';
                } else if (/bowler|most wickets/.test(q) && bowler) {
                  answer = bowler.name + ': ' + bowler.wickets + ' wickets.';
                } else if (/six|four|dot/.test(q) && detail) {
                  answer =
                    'Current innings — fours: ' +
                    (detail.fours ?? '—') +
                    ', sixes: ' +
                    (detail.sixes ?? '—') +
                    ', dots: ' +
                    (detail.dots ?? '—') +
                    '.';
                } else if (/target|runs needed/.test(q) && score.target !== null) {
                  answer =
                    'Target: ' +
                    score.target +
                    '. Runs needed: ' +
                    Math.max(0, score.target - score.runs) +
                    '.';
                } else if (/score|wickets|overs|how many runs/.test(q)) {
                  answer =
                    score.batting +
                    ' ' +
                    score.runs +
                    '/' +
                    score.wickets +
                    ' (' +
                    Math.floor(score.legalBalls / 6) +
                    '.' +
                    (score.legalBalls % 6) +
                    ' overs).';
                }
              }
              setAnswer('Local scorecard (read-only): ' + answer);
              return;
            }
            void action('ask', async () => {
              const a = await request<{ answer: string }>(base + '/ask', token, 'POST', {
                question,
              });
              setAnswer(a.answer);
            });
          }}
        >
          <label>
            Your question
            <input
              placeholder="Who is the top scorer?"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              maxLength={500}
              required
            />
          </label>
          <button className="primary" disabled={!!busy || !question.trim()}>
            {busy === 'ask' ? 'Checking scorecard…' : 'Ask'}
          </button>
          <button
            type="button"
            className="secondary"
            onClick={() => {
              const Speech =
                (window as any).SpeechRecognition ||
                (window as any).webkitSpeechRecognition;
              if (!Speech) {
                setError(
                  'Voice input is not available in this browser. Type your question instead.',
                );
                return;
              }
              try {
                const r = new Speech();
                r.lang = 'en-IN';
                r.onresult = (e: any) => setQuestion(e.results[0][0].transcript);
                r.onerror = () =>
                  setError('Voice recognition failed. Check microphone permission.');
                r.start();
              } catch {
                setError('Microphone unavailable.');
              }
            }}
          >
            Voice question
          </button>
        </form>
        {answer && <p role="status">{answer}</p>}
      </section>
      {
        <section className="panel inner">
          <h3>Innings highlights</h3>
          <small className="muted">
            {readOnly
              ? 'Live innings summaries resume after reconnecting.'
              : summarySource || 'Waiting for a verified innings to finish.'}
          </small>
          <ul>{!readOnly && highlights.map((h, i) => <li key={i}>{h}</li>)}</ul>
        </section>
      }
      {error && (
        <p className="panel" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
