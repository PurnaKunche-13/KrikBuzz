'use client';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { request as api } from './http';

type Roster = {
  id: string;
  category: string;
  competition: string;
  teamName: string;
  players: string[];
  source: string;
};
export type PollStats = {
  allowMultiple: boolean;
  voterCount: number;
  options: { label: string; count: number }[];
};
export function OptionInputs({
  options,
  onChange,
}: {
  options: string[];
  onChange: (a: string[]) => void;
}) {
  return (
    <div className="poll-compose-options">
      {options.map((option, i) => (
        <div className="poll-option-input" key={i}>
          <input
            aria-label={'Option ' + (i + 1)}
            placeholder={'Option ' + (i + 1)}
            value={option}
            required
            maxLength={128}
            onChange={(e) =>
              onChange(options.map((x, j) => (j === i ? e.target.value : x)))
            }
          />
          <button
            type="button"
            className="secondary"
            disabled={options.length <= 2}
            aria-label={'Remove option ' + (i + 1)}
            onClick={() => onChange(options.filter((_, j) => i !== j))}
          >
            Remove
          </button>
        </div>
      ))}
      <button
        type="button"
        className="secondary"
        disabled={options.length >= 10}
        onClick={() => onChange([...options, ''])}
      >
        + Add option
      </button>
    </div>
  );
}
export function PollComposer({
  onCreate,
  loading,
}: {
  onCreate: (data: object) => Promise<void>;
  loading: boolean;
}) {
  const [title, setTitle] = useState('');
  const [options, setOptions] = useState(['', '']);
  const [allowMultiple, setAllowMultiple] = useState(false);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void onCreate({ title, options, allowMultiple })
          .then(() => {
            setTitle('');
            setOptions(['', '']);
            setAllowMultiple(false);
          })
          .catch(() => {});
      }}
    >
      <label>
        Poll question
        <input
          value={title}
          required
          maxLength={500}
          onChange={(e) => setTitle(e.target.value)}
        />
      </label>
      <OptionInputs options={options} onChange={setOptions} />
      <label className="poll-toggle">
        <input
          type="checkbox"
          checked={allowMultiple}
          onChange={(e) => setAllowMultiple(e.target.checked)}
        />{' '}
        Allow multiple answers
      </label>
      <button
        className="primary"
        disabled={
          loading ||
          new Set(options.map((x) => x.trim().toLowerCase()).filter(Boolean)).size !==
            options.length
        }
      >
        Create poll
      </button>
    </form>
  );
}
export function PollCard({
  id,
  token,
  stats,
  selected,
  onRefresh,
}: {
  id: string;
  token: string;
  stats?: PollStats;
  selected: string[];
  onRefresh: () => Promise<void>;
}) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function cast(label: string) {
    if (!stats || busy) return;
    const choices = selected.includes(label)
      ? selected.filter((x) => x !== label)
      : stats.allowMultiple
        ? [...selected, label]
        : [label];
    setBusy(true);
    setError('');
    try {
      await api('/community/polls/' + id + '/vote', token, 'PUT', { choices });
      await onRefresh();
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="poll-card">
      {stats ? (
        <>
          <small className="muted">
            {stats.allowMultiple ? 'Choose one or more options' : 'Choose one option'} ·{' '}
            {stats.voterCount} {stats.voterCount === 1 ? 'voter' : 'voters'}
          </small>
          {stats.options.map(({ label, count }) => {
            const percentage = stats.voterCount
              ? Math.round((count / stats.voterCount) * 100)
              : 0;
            const chosen = selected.includes(label);
            return (
              <button
                key={label}
                type="button"
                role={stats.allowMultiple ? 'checkbox' : 'radio'}
                aria-checked={chosen}
                disabled={!token || busy}
                className={'poll-choice ' + (chosen ? 'poll-chosen' : '')}
                onClick={() => void cast(label)}
              >
                <span
                  className={'poll-indicator ' + (stats.allowMultiple ? 'square' : '')}
                >
                  {chosen ? '✓' : ''}
                </span>
                <span className="poll-result">
                  <span className="poll-result-label">
                    <b>{label}</b>
                    <small>
                      {count} · {percentage}%
                    </small>
                  </span>
                  <span className="poll-track">
                    <span style={{ width: percentage + '%' }} />
                  </span>
                </span>
              </button>
            );
          })}
          {!token && <small className="muted">Sign in to vote.</small>}
        </>
      ) : (
        <p className="muted">Loading poll…</p>
      )}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
    </div>
  );
}
export function DreamComposer({
  onCreate,
  loading,
}: {
  onCreate: (data: object) => Promise<void>;
  loading: boolean;
}) {
  const [rosters, setRosters] = useState<Roster[]>([]);
  const [category, setCategory] = useState('NATIONAL');
  const [id, setId] = useState('');
  const [players, setPlayers] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let mounted = true;
    api<Roster[]>('/community/rosters')
      .then((r) => {
        if (mounted) {
          setRosters(r);
          setReady(true);
        }
      })
      .catch((e) => {
        if (mounted) {
          setError(String(e));
          setReady(true);
        }
      });
    return () => {
      mounted = false;
    };
  }, []);
  const roster = rosters.find((r) => r.id === id && r.category === category);
  const available = rosters.filter((r) => r.category === category);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (roster && players.length === 11)
          void onCreate({ title: roster.teamName + ' Dream XI', rosterId: id, players })
            .then(() => setPlayers([]))
            .catch(() => {});
      }}
    >
      <div className="dream-selects">
        <label>
          Competition type
          <select
            value={category}
            onChange={(e) => {
              setCategory(e.target.value);
              setId('');
              setPlayers([]);
            }}
          >
            <option value="NATIONAL">National / international</option>
            <option value="IPL">IPL</option>
            <option value="OTHER">Other leagues</option>
          </select>
        </label>
        <label>
          Team
          <select
            required
            value={id}
            onChange={(e) => {
              setId(e.target.value);
              setPlayers([]);
            }}
          >
            <option value="">Select a team</option>
            {available.map((r) => (
              <option key={r.id} value={r.id}>
                {r.teamName} · {r.competition}
              </option>
            ))}
          </select>
        </label>
      </div>
      {error && <p className="error">{error}</p>}
      {ready && !error && !available.length && (
        <p className="muted">
          No team squads available. An admin can add squads, or they will appear when
          verified feed lineups are available.
        </p>
      )}
      {roster && (
        <>
          <div className="section-head">
            <b>{players.length}/11 selected</b>
            <small className="muted">{roster.source}</small>
          </div>
          <div className="dream-player-grid">
            {roster.players.map((name) => {
              const checked = players.includes(name);
              return (
                <label
                  className={'dream-player ' + (checked ? 'selected' : '')}
                  key={name}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={!checked && players.length >= 11}
                    onChange={() =>
                      setPlayers((old) =>
                        checked ? old.filter((x) => x !== name) : [...old, name],
                      )
                    }
                  />
                  {name}
                </label>
              );
            })}
          </div>
        </>
      )}
      <button className="primary" disabled={loading || !roster || players.length !== 11}>
        Save Dream XI
      </button>
    </form>
  );
}
type Quiz = { id: string | null; q: string; options: string[] };
export function QuizPlayer({ token }: { token: string }) {
  const [quiz, setQuiz] = useState<Quiz | null>(null);
  const [result, setResult] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let disposed = false;
    let reading = false;
    const refresh = async () => {
      if (reading) return;
      reading = true;
      try {
        const q = await api<Quiz>('/community/quiz');
        const answer =
          q.id && token
            ? await api<{ result: string | null }>(
                '/community/quiz/mine?id=' + q.id,
                token,
              )
            : { result: null };
        if (!disposed) {
          setQuiz(q);
          setResult(answer.result);
          setError('');
        }
      } catch (e) {
        if (!disposed) setError(String(e));
      } finally {
        reading = false;
      }
    };
    if (!busy) void refresh();
    const id = setInterval(() => {
      if (!busy) void refresh();
    }, 3000);
    const focus = () => {
      if (!busy) void refresh();
    };
    window.addEventListener('focus', focus);
    return () => {
      disposed = true;
      clearInterval(id);
      window.removeEventListener('focus', focus);
    };
  }, [token, busy]);
  return (
    <section className="panel inner">
      <h2>Cricket quiz</h2>
      {!quiz ? (
        <p className="muted">Loading quiz…</p>
      ) : !quiz.id ? (
        <p className="muted">No quiz is published right now.</p>
      ) : (
        <>
          <h3>{quiz.q}</h3>
          <div className="column">
            {quiz.options.map((o) => (
              <button
                key={o}
                className="secondary"
                disabled={!token || busy || !!result}
                onClick={() => {
                  setBusy(true);
                  setError('');
                  void api<{ value: string }>('/community/action', token, 'POST', {
                    kind: 'quiz',
                    target: quiz.id,
                    value: o,
                  })
                    .then((r) => setResult(r.value))
                    .catch((e) => setError(String(e)))
                    .finally(() => setBusy(false));
                }}
              >
                {o}
              </button>
            ))}
          </div>
          {result && (
            <p className="notice">
              {result === 'correct'
                ? 'Correct answer!'
                : 'Incorrect answer. Wait for the next quiz.'}
            </p>
          )}
          {!token && <p className="muted">Sign in to answer.</p>}
        </>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
type AdminQuestion = {
  id: string;
  q: string;
  options: string[];
  active: boolean;
  correctOption: string;
  createdAt?: string;
};
function useAdminRecords<T>(path: string, token: string) {
  const [records, setRecords] = useState<T[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [failed, setFailed] = useState(false);
  const scope = useRef(token + '|' + path);
  scope.current = token + '|' + path;
  const active = useRef(false);
  const actionLock = useRef(false);
  const current = token + '|' + path;
  const load = useCallback(async () => {
    setLoading(true);
    try {
      const rows = await api<T[]>(path, token);
      if (active.current && scope.current === current) setRecords(rows);
    } finally {
      if (active.current && scope.current === current) setLoading(false);
    }
  }, [path, token, current]);
  const refresh = useCallback(async () => {
    setFailed(false);
    setMessage('');
    try {
      await load();
    } catch (e) {
      if (active.current && scope.current === current) {
        setFailed(true);
        setMessage(String(e));
      }
    }
  }, [load, current]);
  useEffect(() => {
    active.current = true;
    actionLock.current = false;
    setBusy(false);
    setRecords([]);
    void refresh();
    return () => {
      active.current = false;
    };
  }, [refresh]);
  async function run(fn: () => Promise<unknown>, success: string) {
    if (actionLock.current) return;
    actionLock.current = true;
    setBusy(true);
    setFailed(false);
    setMessage('');
    try {
      await fn();
      if (!active.current || scope.current !== current) return;
      await load();
      if (active.current && scope.current === current) setMessage(success);
    } catch (e) {
      if (active.current && scope.current === current) {
        setFailed(true);
        setMessage(String(e));
      }
    } finally {
      if (active.current && scope.current === current) {
        actionLock.current = false;
        setBusy(false);
      }
    }
  }
  return { records, loading, busy, message, failed, refresh, run };
}
function AdminFeedback({ message, failed }: { message: string; failed: boolean }) {
  return message ? (
    <p role={failed ? 'alert' : 'status'} className={failed ? 'error' : 'notice'}>
      {message}
    </p>
  ) : null;
}
export function AdminQuiz({ token }: { token: string }) {
  const {
    records: questions,
    loading,
    busy,
    message,
    failed,
    refresh,
    run,
  } = useAdminRecords<AdminQuestion>('/admin/quiz', token);
  const [q, setQ] = useState('');
  const [options, setOptions] = useState(['', '', '', '']);
  const [correct, setCorrect] = useState('');
  const active = questions.find((question) => question.active);
  const archive = questions.filter((question) => !question.active);
  const valid = Boolean(
    q.trim() &&
      correct &&
      options.every((option) => option.trim()) &&
      new Set(options.map((option) => option.trim().toLowerCase())).size ===
        options.length,
  );
  function publish(e: FormEvent) {
    e.preventDefault();
    if (!valid) return;
    void run(async () => {
      await api('/admin/quiz', token, 'POST', { q, options, correctOption: correct });
      setQ('');
      setOptions(['', '', '', '']);
      setCorrect('');
    }, 'Quiz published. It will appear in Fan zone → Quiz.');
  }
  function remove(question: AdminQuestion) {
    if (
      window.confirm(
        question.active
          ? 'Delete the currently published question? The user quiz will be empty until another is published.'
          : 'Delete this previous question?',
      )
    )
      void run(
        () => api('/admin/quiz/' + question.id, token, 'DELETE'),
        'Question deleted.',
      );
  }
  return (
    <div className="column">
      <section className="panel inner">
        <div className="section-head">
          <div>
            <h2>Quiz management</h2>
            <p className="muted">
              Publish a question directly to the users’ quiz section.
            </p>
          </div>
          <button
            type="button"
            className="secondary"
            disabled={loading || busy}
            onClick={() => void refresh()}
          >
            {loading ? 'Refreshing…' : 'Refresh'}
          </button>
        </div>
        <AdminFeedback message={message} failed={failed} />
        <div className="quiz-current">
          <div className="section-head">
            <b>Currently published</b>
            {active && <span className="livebadge">Active</span>}
          </div>
          {loading && !active ? (
            <p className="muted">Loading quiz…</p>
          ) : active ? (
            <>
              <h3>{active.q}</h3>
              <div>
                {active.options.map((option) => (
                  <div className="quiz-choice-preview" key={option}>
                    <span>{option}</span>
                    {option === active.correctOption && <b>Correct answer</b>}
                  </div>
                ))}
              </div>
              <button
                className="secondary"
                type="button"
                disabled={busy}
                onClick={() => remove(active)}
              >
                Delete active question
              </button>
            </>
          ) : (
            <p className="muted">No question is currently published.</p>
          )}
        </div>
      </section>
      <section className="panel inner">
        <h2>Publish a quiz question</h2>
        <p className="muted">
          A new question replaces the current one. Previous questions remain listed until
          you delete them. Past answer results are retained.
        </p>
        <form onSubmit={publish}>
          <label>
            Question
            <input
              required
              value={q}
              maxLength={500}
              placeholder="Enter a cricket question"
              onChange={(e) => setQ(e.target.value)}
            />
          </label>
          <OptionInputs
            options={options}
            onChange={(a) => {
              setOptions(a);
              setCorrect('');
            }}
          />
          <label>
            Correct answer
            <select required value={correct} onChange={(e) => setCorrect(e.target.value)}>
              <option value="">Choose correct answer</option>
              {options
                .filter((option) => option.trim())
                .map((option, i) => (
                  <option key={i} value={option}>
                    {option}
                  </option>
                ))}
            </select>
          </label>
          <button className="primary" disabled={busy || !valid}>
            {busy ? 'Publishing…' : 'Publish question'}
          </button>
        </form>
      </section>
      <section className="panel inner">
        <h2>Previous questions</h2>
        {!archive.length && !loading && (
          <p className="muted">No previous questions yet.</p>
        )}
        <div className="quiz-archive">
          {archive.map((question) => (
            <article className="quiz-archive-card" key={question.id}>
              <div className="grow">
                <b>{question.q}</b>
                <small className="muted">Correct answer: {question.correctOption}</small>
              </div>
              <button
                className="secondary"
                type="button"
                disabled={busy}
                onClick={() =>
                  void run(
                    () => api('/admin/quiz/' + question.id + '/publish', token, 'PUT'),
                    'Question republished.',
                  )
                }
              >
                Publish again
              </button>
              <button
                className="secondary"
                type="button"
                disabled={busy}
                onClick={() => remove(question)}
              >
                Delete
              </button>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}
export function AdminSquads({ token }: { token: string }) {
  const {
    records: rosters,
    loading,
    busy,
    message,
    failed,
    refresh,
    run,
  } = useAdminRecords<Roster>('/admin/rosters', token);
  const [category, setCategory] = useState('NATIONAL');
  const [league, setLeague] = useState('');
  const [team, setTeam] = useState('');
  const [players, setPlayers] = useState('');
  return (
    <div className="column">
      <AdminFeedback message={message} failed={failed} />
      <section className="panel inner">
        <div className="section-head">
          <h2>Dream XI team squads</h2>
          <button
            type="button"
            className="secondary"
            disabled={loading || busy}
            onClick={() => void refresh()}
          >
            {loading ? 'Refreshing…' : 'Refresh'}
          </button>
        </div>
        <p className="muted">
          Add or update verified players for a particular team. These squads take priority
          over available feed lineups.
        </p>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void run(
              () =>
                api('/admin/rosters', token, 'POST', {
                  category,
                  competition:
                    category === 'NATIONAL'
                      ? 'International'
                      : category === 'IPL'
                        ? 'IPL'
                        : league,
                  teamName: team,
                  players: players
                    .split('\n')
                    .map((p) => p.trim())
                    .filter(Boolean),
                }),
              'Squad saved.',
            );
          }}
        >
          <label>
            Competition type
            <select value={category} onChange={(e) => setCategory(e.target.value)}>
              <option value="NATIONAL">National</option>
              <option value="IPL">IPL</option>
              <option value="OTHER">Other league</option>
            </select>
          </label>
          {category === 'OTHER' && (
            <label>
              League
              <input
                required
                value={league}
                onChange={(e) => setLeague(e.target.value)}
              />
            </label>
          )}
          <label>
            Team name
            <input required value={team} onChange={(e) => setTeam(e.target.value)} />
          </label>
          <label>
            Squad players (one verified player per line)
            <textarea
              required
              rows={8}
              value={players}
              onChange={(e) => setPlayers(e.target.value)}
            />
          </label>
          <button className="primary" disabled={busy}>
            Save squad
          </button>
        </form>
        {rosters.map((r) => (
          <div className="listrow" key={r.id}>
            <div className="grow">
              <b>{r.teamName}</b>
              <small>
                {r.competition} · {r.players.length} players
              </small>
            </div>
            <button
              className="secondary"
              onClick={() => {
                setCategory(r.category);
                setLeague(r.competition);
                setTeam(r.teamName);
                setPlayers(r.players.join('\n'));
              }}
            >
              Edit
            </button>
            <button
              className="secondary"
              disabled={busy}
              onClick={() => {
                if (window.confirm('Remove this squad?'))
                  void run(
                    () => api('/admin/rosters/' + r.id, token, 'DELETE'),
                    'Squad removed.',
                  );
              }}
            >
              Delete
            </button>
          </div>
        ))}
      </section>
    </div>
  );
}
