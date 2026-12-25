'use client';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
} from 'react';
import { io } from 'socket.io-client';
import { API, request as api } from './http';
import {
  chatDay,
  mergeChatRows,
  replaceLatestChat,
  type ChatMessage,
  type ChatPage,
  type ChatRoom,
} from './chat-model';

type ChatUser = { id: string; name: string };
type ScrollIntent = 'end' | { height: number; top: number } | null;
function initials(name: string) {
  return (
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((word) => word[0]?.toUpperCase())
      .join('') || 'K'
  );
}
function errorText(e: unknown) {
  return e instanceof Error ? e.message : String(e);
}
function denied(e: unknown) {
  const status = (e as { status?: number })?.status;
  return status === 401 || status === 403 || status === 404;
}
export function ChatTimeline({
  messages,
  userId,
  onDelete,
  busy,
}: {
  messages: ChatMessage[];
  userId: string;
  onDelete: (id: string) => void;
  busy: boolean;
}) {
  return (
    <>
      {messages.map((message, index) => {
        const mine = message.ownerId === userId;
        const previous = messages[index - 1];
        const newDay =
          !previous || chatDay(previous.createdAt) !== chatDay(message.createdAt);
        const newSender = mine || newDay || previous?.ownerId !== message.ownerId;
        return (
          <div className="chat-message-group" key={message.id}>
            {newDay && (
              <div className="chat-day">
                <span>{chatDay(message.createdAt)}</span>
              </div>
            )}
            <div className={'chat-line ' + (mine ? 'chat-line-mine' : 'chat-line-other')}>
              {!mine && (
                <span
                  className={'chat-person ' + (!newSender ? 'chat-person-spacer' : '')}
                  aria-hidden="true"
                >
                  {newSender ? initials(message.ownerName) : ''}
                </span>
              )}
              <div
                className={
                  'chat-bubble ' + (mine ? 'chat-bubble-mine' : 'chat-bubble-other')
                }
              >
                {!mine && newSender && (
                  <strong className="chat-sender">{message.ownerName}</strong>
                )}
                <p>
                  {message.body.title}
                  {message.body.detail ? '\n' + message.body.detail : ''}
                </p>
                <div className="chat-message-meta">
                  {mine && (
                    <button
                      type="button"
                      className="chat-delete"
                      disabled={busy}
                      aria-label="Delete your message"
                      onClick={() => onDelete(message.id)}
                    >
                      Delete
                    </button>
                  )}
                  <time dateTime={message.createdAt}>
                    {new Date(message.createdAt).toLocaleTimeString(undefined, {
                      hour: 'numeric',
                      minute: '2-digit',
                    })}
                  </time>
                  {mine && (
                    <span className="chat-sent" aria-label="Sent">
                      ✓
                    </span>
                  )}
                </div>
              </div>
            </div>
          </div>
        );
      })}
    </>
  );
}
export function ChatComposer({
  draft,
  onChange,
  onSend,
  disabled,
  sending,
}: {
  draft: string;
  onChange: (value: string) => void;
  onSend: () => void;
  disabled: boolean;
  sending: boolean;
}) {
  function submit(e: FormEvent) {
    e.preventDefault();
    if (!disabled && !sending && draft.trim()) onSend();
  }
  return (
    <form className="chat-composer" onSubmit={submit}>
      <textarea
        aria-label="Message"
        placeholder="Write a message…"
        value={draft}
        rows={1}
        maxLength={2000}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            if (!disabled && !sending && draft.trim()) onSend();
          }
        }}
      />
      <button
        type="submit"
        className="primary chat-send"
        disabled={disabled || sending || !draft.trim()}
      >
        {sending ? 'Sending…' : 'Send'}
      </button>
    </form>
  );
}
export function ChatConversation({
  room: initialRoom,
  token,
  user,
  onBack,
}: {
  room: ChatRoom;
  token: string;
  user: ChatUser | null;
  onBack: () => void;
}) {
  const [room, setRoom] = useState(initialRoom);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [pending, setPending] = useState<ChatMessage[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sending, setSending] = useState(false);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState('');
  const [actionError, setActionError] = useState('');
  const [accessLost, setAccessLost] = useState(false);
  const [live, setLive] = useState(false);
  const [awayFromLatest, setAwayFromLatest] = useState(false);
  const historyRef = useRef<HTMLDivElement>(null);
  const scrollIntent = useRef<ScrollIntent>(null);
  const loadedEarlier = useRef(false);
  const initialLoad = useRef(true);
  const readLock = useRef<symbol | null>(null);
  const queued = useRef(false);
  const queuedOlder = useRef<string | null>(null);
  const mutation = useRef(0);
  const mutating = useRef<symbol | null>(null);
  const requestKey = useRef<{ text: string; id: string } | null>(null);
  const mounted = useRef(false);
  const scope = initialRoom.id + '|' + (user?.id || '') + '|' + token;
  const currentScope = useRef(scope);
  currentScope.current = scope;
  const isCurrent = () => mounted.current && currentScope.current === scope;
  const path = '/community/chat/' + encodeURIComponent(initialRoom.id);
  const nearEnd = () => {
    const el = historyRef.current;
    return !el || el.scrollHeight - el.clientHeight - el.scrollTop < 100;
  };
  const jumpLatest = () => {
    const el = historyRef.current;
    if (el) el.scrollTop = el.scrollHeight;
    setAwayFromLatest(false);
  };
  const markError = (e: unknown, action = false, checkAccess = true) => {
    if (!isCurrent()) return;
    if (checkAccess && denied(e)) {
      setAccessLost(true);
      setMessages([]);
      setPending([]);
      setCursor(null);
      setLive(false);
      loadedEarlier.current = false;
      queuedOlder.current = null;
      initialLoad.current = true;
    }
    if (action) setActionError(errorText(e));
    else setError(errorText(e));
  };
  const read = useCallback(
    async (before?: string): Promise<void> => {
      if (!token || !user || !isCurrent()) return;
      if (readLock.current) {
        if (!before) queued.current = true;
        else {
          queuedOlder.current = before;
          setLoadingOlder(true);
        }
        return;
      }
      const lock = Symbol();
      readLock.current = lock;
      if (before) setLoadingOlder(true);
      const version = mutation.current;
      try {
        const page = await api<ChatPage>(
          path + (before ? '?before=' + encodeURIComponent(before) : ''),
          token,
        );
        if (!isCurrent() || readLock.current !== lock) return;
        if (version !== mutation.current) {
          queued.current = true;
          return;
        }
        setRoom(page.room);
        setAccessLost(false);
        if (before) {
          const el = historyRef.current;
          if (el) scrollIntent.current = { height: el.scrollHeight, top: el.scrollTop };
          loadedEarlier.current = true;
          setMessages((old) => mergeChatRows(page.rows, old));
          setCursor(page.nextCursor);
        } else {
          if (initialLoad.current || nearEnd()) scrollIntent.current = 'end';
          setMessages((old) => replaceLatestChat(old, page.rows, !!page.nextCursor));
          setPending(page.pending);
          if (!loadedEarlier.current || !page.nextCursor) setCursor(page.nextCursor);
          initialLoad.current = false;
        }
        setError('');
      } catch (e) {
        markError(e);
      } finally {
        if (readLock.current === lock) {
          readLock.current = null;
          if (isCurrent()) {
            setLoading(false);
            setLoadingOlder(false);
            if (queuedOlder.current) {
              const older = queuedOlder.current;
              queuedOlder.current = null;
              void read(older);
            } else if (queued.current) {
              queued.current = false;
              void read();
            }
          }
        }
      }
    },
    [scope, path, token, user?.id],
  );
  useEffect(() => {
    mounted.current = true;
    currentScope.current = scope;
    readLock.current = null;
    queued.current = false;
    queuedOlder.current = null;
    mutating.current = null;
    setSending(false);
    setBusy(false);
    setLive(false);
    setActionError('');
    if (!token || !user) {
      setLoading(false);
      setMessages([]);
      setPending([]);
      return () => {
        mounted.current = false;
      };
    }
    void read();
    const timer = setInterval(() => void read(), 4000);
    const focus = () => void read();
    window.addEventListener('focus', focus);
    let socket: ReturnType<typeof io> | null = null;
    if (API) {
      socket = io(API === '/api' ? window.location.origin : API, {
        transports: ['websocket', 'polling'],
        tryAllTransports: true,
      });
      socket.on('connect', () => {
        socket?.emit(
          'watch-chat',
          { room: initialRoom.id, token },
          (r: { ok?: boolean }) => {
            if (isCurrent()) {
              setLive(r?.ok === true);
              void read();
            }
          },
        );
      });
      socket.on('disconnect', () => {
        if (isCurrent()) setLive(false);
      });
      socket.on('chat-changed', () => void read());
    }
    return () => {
      mounted.current = false;
      readLock.current = null;
      queued.current = false;
      queuedOlder.current = null;
      mutating.current = null;
      clearInterval(timer);
      window.removeEventListener('focus', focus);
      socket?.disconnect();
    };
  }, [scope, read]);
  useLayoutEffect(() => {
    const el = historyRef.current;
    if (!el || !scrollIntent.current) return;
    if (scrollIntent.current === 'end') {
      el.scrollTop = el.scrollHeight;
      setAwayFromLatest(false);
    } else {
      el.scrollTop =
        scrollIntent.current.top + el.scrollHeight - scrollIntent.current.height;
    }
    scrollIntent.current = null;
  }, [messages, pending]);
  async function send() {
    const text = draft.trim();
    if (!text || !token || !user || accessLost || loading || mutating.current) return;
    const lock = Symbol();
    mutating.current = lock;
    setSending(true);
    setActionError('');
    try {
      if (!requestKey.current || requestKey.current.text !== text)
        requestKey.current = { text, id: crypto.randomUUID() };
      const result = await api<ChatMessage>('/community/items', token, 'POST', {
        kind: 'chat',
        title: text,
        parentId: initialRoom.id,
        requestId: requestKey.current.id,
      });
      if (!isCurrent()) return;
      mutation.current++;
      scrollIntent.current = 'end';
      setMessages((old) => mergeChatRows(old, [result]));
      setDraft((old) => (old.trim() === text ? '' : old));
      requestKey.current = null;
      void read();
    } catch (e) {
      markError(e, true);
    } finally {
      if (mutating.current === lock) {
        mutating.current = null;
        if (isCurrent()) setSending(false);
      }
    }
  }
  async function manage(id: string, action: 'delete' | 'publish') {
    if (mutating.current || accessLost) return;
    if (action === 'delete' && !window.confirm('Delete this message?')) return;
    const lock = Symbol();
    mutating.current = lock;
    setBusy(true);
    setActionError('');
    try {
      await api(
        '/community/items/' +
          encodeURIComponent(id) +
          (action === 'publish' ? '/publish' : ''),
        token,
        action === 'publish' ? 'PUT' : 'DELETE',
      );
      if (!isCurrent()) return;
      mutation.current++;
      if (action === 'delete') setMessages((old) => old.filter((m) => m.id !== id));
      setPending((old) => old.filter((m) => m.id !== id));
      void read();
    } catch (e) {
      // A message may have already been deleted; refresh membership and
      // history rather than treating a stale message ID as a closed room.
      markError(e, true, false);
      void read();
    } finally {
      if (mutating.current === lock) {
        mutating.current = null;
        if (isCurrent()) setBusy(false);
      }
    }
  }
  const memberText =
    room.memberCount != null
      ? room.memberCount + (room.capacity ? '/' + room.capacity : '') + ' members'
      : room.kind === 'global'
        ? 'Open to signed-in fans'
        : 'Members only';
  return (
    <section className="panel chat-screen" aria-label={room.title + ' conversation'}>
      <header className="chat-header">
        <button
          type="button"
          className="chat-back"
          aria-label="Back to community"
          onClick={onBack}
        >
          ←
        </button>
        <div className="chat-room-avatar" aria-hidden="true">
          {initials(room.title)}
        </div>
        <div className="chat-room-heading">
          <h2>{room.title}</h2>
          <small>
            {memberText}
            {room.kind === 'club' ? ' · Private club chat' : ''}
          </small>
        </div>
        {token && user && !accessLost && (
          <span className={'chat-connection ' + (live ? 'chat-connection-live' : '')}>
            {live ? 'Live' : 'Auto-refresh'}
          </span>
        )}
      </header>
      <div
        className="chat-history"
        ref={historyRef}
        role="log"
        aria-label="Conversation messages"
        onScroll={() => setAwayFromLatest(!nearEnd())}
      >
        {!token || !user ? (
          <div className="chat-empty">
            <b>Sign in to chat</b>
            <p>Join the conversation with your cricket account.</p>
          </div>
        ) : accessLost ? (
          <div className="chat-empty">
            <b>Chat unavailable</b>
            <p>{error || actionError || 'Join the club to view its messages.'}</p>
            <button className="secondary" onClick={onBack}>
              Back to community
            </button>
          </div>
        ) : (
          <>
            {cursor && (
              <button
                type="button"
                className="chat-load-older secondary"
                disabled={loadingOlder}
                onClick={() => void read(cursor)}
              >
                {loadingOlder ? 'Loading…' : 'Load earlier messages'}
              </button>
            )}
            {loading && !messages.length ? (
              <div className="chat-empty">
                <p>Loading conversation…</p>
              </div>
            ) : !messages.length ? (
              <div className="chat-empty">
                <div className="chat-empty-avatar" aria-hidden="true">
                  {initials(room.title)}
                </div>
                <b>Start the conversation</b>
                <p>Say hello to the cricket fans in {room.title}.</p>
              </div>
            ) : (
              <ChatTimeline
                messages={messages}
                userId={user.id}
                onDelete={(id) => void manage(id, 'delete')}
                busy={busy || sending}
              />
            )}
            {pending.length > 0 && (
              <details className="chat-pending">
                <summary>
                  {pending.length} unpublished{' '}
                  {pending.length === 1 ? 'message' : 'messages'}
                </summary>
                {pending.map((m) => (
                  <div className="chat-pending-row" key={m.id}>
                    <p>{m.body.title}</p>
                    <small>
                      {m.moderationStatus === 'REJECTED'
                        ? 'Not approved'
                        : 'Saved privately'}
                    </small>
                    <div className="feature-tabs">
                      {m.moderationStatus === 'PENDING' && (
                        <button
                          type="button"
                          className="secondary"
                          disabled={busy || sending}
                          onClick={() => void manage(m.id, 'publish')}
                        >
                          Publish now
                        </button>
                      )}
                      <button
                        type="button"
                        className="secondary"
                        disabled={busy || sending}
                        onClick={() => void manage(m.id, 'delete')}
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                ))}
              </details>
            )}
          </>
        )}
      </div>
      {awayFromLatest && !accessLost && messages.length > 0 && (
        <button className="chat-latest secondary" type="button" onClick={jumpLatest}>
          ↓ Latest messages
        </button>
      )}
      {error && !accessLost && (
        <div className="chat-error error" role="alert">
          <span>{error}</span>
          <button type="button" className="secondary" onClick={() => void read()}>
            Retry
          </button>
        </div>
      )}
      {actionError && !accessLost && (
        <div className="chat-error error" role="alert">
          <span>{actionError}</span>
          <button type="button" className="secondary" onClick={() => setActionError('')}>
            Dismiss
          </button>
        </div>
      )}
      <ChatComposer
        draft={draft}
        onChange={setDraft}
        onSend={() => void send()}
        disabled={!user || !token || accessLost || loading || busy}
        sending={sending}
      />
    </section>
  );
}
