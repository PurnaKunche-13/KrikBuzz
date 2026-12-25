'use client';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { request, rewardImageSrc, uploadRewardImage } from './http';

export const categoryLabels = {
  INTERNATIONAL: 'International Cricket',
  FRANCHISE: 'Franchise Leagues',
  WOMEN: "Women's Cricket",
  DOMESTIC: 'Domestic Cricket',
} as const;
export type Category = keyof typeof categoryLabels;
export const formatLabels = {
  T20: 'T20',
  ODI: 'ODI',
  TEST: 'Test',
  T10: 'T10',
  HUNDRED: 'The Hundred',
} as const;
export const roleLabels = {
  BATTER: 'Batter',
  BOWLER: 'Bowler',
  ALL_ROUNDER: 'All-rounder',
  WICKETKEEPER: 'Wicketkeeper',
} as const;
export const availabilityLabels = {
  AVAILABLE: 'Available',
  INJURED: 'Injured',
  UNAVAILABLE: 'Unavailable',
} as const;
export const seasonStatusLabels = {
  UPCOMING: 'Upcoming',
  ACTIVE: 'Active',
  COMPLETED: 'Completed',
} as const;
export const eventStatusLabels = {
  DRAFT: 'Draft',
  PUBLISHED: 'Published',
  LOCKED: 'Locked',
  RESULTS: 'Results published',
  CANCELLED: 'Cancelled',
} as const;
export type Tournament = {
  id: string;
  name: string;
  shortName: string;
  category: Category;
  format: keyof typeof formatLabels;
  logoUrl: string;
  active: boolean;
  archivedAt: string | null;
  startDate: string | null;
  endDate: string | null;
};
export type Season = {
  id: string;
  tournamentId: string;
  tournament: Tournament;
  year: number;
  name: string;
  startDate: string;
  endDate: string;
  status: keyof typeof seasonStatusLabels;
};
export type Team = {
  id: string;
  name: string;
  shortName: string;
  country: string;
  logoUrl: string;
  archivedAt: string | null;
};
export type Player = {
  id: string;
  name: string;
  nationality: string;
  role: keyof typeof roleLabels;
  availability: keyof typeof availabilityLabels;
  photoUrl: string;
  archivedAt: string | null;
};
export type Participation = {
  id: string;
  seasonId: string;
  season: Season;
  teamId: string;
  team: Team;
  removedAt: string | null;
  _count?: { squad: number };
};
export type SquadMember = {
  id: string;
  participationId: string;
  participation: { id: string; team: Team };
  playerId: string;
  player: Player;
  joinedAt: string;
  removedAt: string | null;
};
export type DreamEvent = {
  id: string;
  seasonId: string;
  season: Season;
  name: string;
  description: string;
  status: keyof typeof eventStatusLabels;
  minPlayers: number;
  maxPlayers: number;
  maxPerTeam: number;
  requireCaptain: boolean;
  requireVice: boolean;
  deadline: string;
  publishedAt: string | null;
  teams: {
    participationId: string;
    participation: { id: string; team: Team; removedAt: string | null };
  }[];
  _count: { entries: number };
};
export type ChosenPlayer = {
  playerId: string;
  participationId: string;
  teamId: string;
  teamName: string;
  name: string;
  role: keyof typeof roleLabels;
  nationality: string;
  photoUrl: string;
};
export type DreamEntry = {
  id: string;
  eventId: string;
  user?: { id: string; name: string };
  event: Pick<DreamEvent, 'id' | 'name' | 'status' | 'deadline'>;
  snapshot: {
    eventName: string;
    tournamentName: string;
    seasonName: string;
    seasonYear: number;
    players: ChosenPlayer[];
    captainId: string | null;
    viceCaptainId: string | null;
  };
  awardPoints?: number | null;
  points: number | null;
  createdAt: string;
  updatedAt: string;
};
export type Page<T> = { items: T[]; total: number; page: number; size: number };
export const errorText = (error: unknown) =>
  error instanceof Error ? error.message : String(error);
export const day = (value?: string | null) => (value ? value.slice(0, 10) : '');
export function dateLabel(value?: string | null) {
  return value
    ? new Date(value).toLocaleDateString(undefined, {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        timeZone: 'UTC',
      })
    : 'Not set';
}
export function timeLabel(value: string) {
  return new Date(value).toLocaleString();
}
export function localDateTime(value: string) {
  const date = new Date(value);
  return new Date(+date - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}
export function query(path: string, values: Record<string, string | number | undefined>) {
  if (!path) return '';
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) {
    if (value !== undefined && value !== '') params.set(key, String(value));
  }
  return path + (params.size ? (path.includes('?') ? '&' : '?') + params.toString() : '');
}
export function useRemote<T>(path: string, token = '', revision = 0, live = false) {
  const [state, setState] = useState<{
    key: string;
    data: T | null;
    error: string;
    loading: boolean;
  }>({ key: '', data: null, error: '', loading: true });
  const [retry, setRetry] = useState(0);
  const key = path + '|' + token;
  useEffect(() => {
    if (!path) return;
    let disposed = false;
    let running = false;
    const load = async () => {
      if (running || disposed) return;
      running = true;
      try {
        const data = await request<T>(path, token);
        if (!disposed) setState({ key, data, error: '', loading: false });
      } catch (error) {
        if (!disposed)
          setState((old) => ({
            key,
            data: old.key === key ? old.data : null,
            error: errorText(error),
            loading: false,
          }));
      } finally {
        running = false;
      }
    };
    setState((old) => ({
      key,
      data: old.key === key ? old.data : null,
      error: '',
      loading: true,
    }));
    void load();
    const timer = live ? window.setInterval(() => void load(), 12000) : undefined;
    const focus = () => {
      if (live) void load();
    };
    window.addEventListener('focus', focus);
    return () => {
      disposed = true;
      if (timer !== undefined) window.clearInterval(timer);
      window.removeEventListener('focus', focus);
    };
  }, [path, key, token, revision, retry, live]);
  return {
    data: path && state.key === key ? state.data : null,
    error: path && state.key === key ? state.error : '',
    loading: !!path && (state.key !== key || state.loading),
    refresh: () => setRetry((v) => v + 1),
  };
}
export function useSearch() {
  const [search, setSearch] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setQ(search.trim());
      setPage(1);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [search]);
  return { search, setSearch, q, page, setPage };
}
export function PageButtons({
  data,
  onPage,
}: {
  data: Page<unknown> | null;
  onPage: (page: number) => void;
}) {
  if (!data || (data.total <= data.size && data.page === 1)) return null;
  const pages = Math.max(1, Math.ceil(data.total / data.size));
  return (
    <div className="cricket-pagination">
      <button
        className="secondary"
        type="button"
        disabled={data.page <= 1}
        onClick={() => onPage(data.page - 1)}
      >
        Previous
      </button>
      <small>
        Page {data.page} of {pages} · {data.total} records
      </small>
      <button
        className="secondary"
        type="button"
        disabled={data.page >= pages}
        onClick={() => onPage(data.page + 1)}
      >
        Next
      </button>
    </div>
  );
}
export function RemoteState({
  state,
  empty,
  children,
}: {
  state: { loading: boolean; error: string; refresh: () => void };
  empty?: boolean;
  children?: ReactNode;
}) {
  return (
    <>
      {state.loading && (
        <p role="status" className="muted">
          Loading cricket data…
        </p>
      )}
      {state.error && (
        <div role="alert" className="error cricket-error">
          {state.error}
          <button type="button" className="secondary" onClick={state.refresh}>
            Retry
          </button>
        </div>
      )}
      {!state.loading && !state.error && empty && (
        <p className="muted cricket-empty">No matching records.</p>
      )}
      {children}
    </>
  );
}
export function Logo({
  url,
  label,
  photo = false,
}: {
  url?: string | null;
  label: string;
  photo?: boolean;
}) {
  const [failed, fail] = useState(false);
  useEffect(() => fail(false), [url]);
  const src = rewardImageSrc(url);
  return (
    <span className={'cricket-logo' + (photo ? ' cricket-photo' : '')}>
      {src && !failed ? (
        <img
          alt={label}
          src={src}
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => fail(true)}
        />
      ) : photo ? (
        <svg viewBox="0 0 24 24" width="25" height="25" fill="currentColor" role="img" aria-label="Player photograph unavailable">
          <circle cx="12" cy="8" r="4" />
          <path d="M4 22v-3a8 8 0 0 1 16 0v3z" />
        </svg>
      ) : (
        <span aria-hidden="true">
          {label
            .trim()
            .split(/\s+/)
            .slice(0, 2)
            .map((part) => part[0])
            .join('')
            .toUpperCase()}
        </span>
      )}
    </span>
  );
}
export function SelectOptions({
  label,
  values,
  value,
  onChange,
  empty = false,
}: {
  label: string;
  values: Record<string, string>;
  value: string;
  onChange: (value: string) => void;
  empty?: boolean;
}) {
  return (
    <label>
      {label}
      <select value={value} onChange={(event) => onChange(event.target.value)}>
        {empty && <option value="">All {label.toLowerCase()}</option>}
        {Object.entries(values).map(([key, name]) => (
          <option key={key} value={key}>
            {name}
          </option>
        ))}
      </select>
    </label>
  );
}
export function RemotePicker<T extends { id: string }>({
  path,
  token = '',
  revision = 0,
  value,
  label,
  onChange,
  name,
  group,
  selectedLabel,
  live = false,
  image,
}: {
  path: string;
  token?: string;
  revision?: number;
  value: string;
  label: string;
  onChange: (id: string, record?: T) => void;
  name: (row: T) => string;
  group?: (row: T) => string;
  selectedLabel?: string;
  live?: boolean;
  image?: (row: T) => string;
}) {
  const search = useSearch();
  useEffect(() => {
    search.setPage(1);
    search.setSearch('');
  }, [path]);
  const remote = useRemote<Page<T>>(
    query(path, { q: search.q, page: search.page, size: 50 }),
    token,
    revision,
    live,
  );
  const rows = remote.data?.items ?? [];
  const current = rows.find((row) => row.id === value);
  const groups = useMemo(() => {
    const map = new Map<string, T[]>();
    for (const row of rows) {
      const label = group ? group(row) : '';
      map.set(label, [...(map.get(label) || []), row]);
    }
    return [...map];
  }, [rows, group]);
  const option = (row: T) => (
    <option value={row.id} key={row.id}>
      {name(row)}
    </option>
  );
  return (
    <div className="cricket-picker">
      <label>
        {label}
        <input
          type="search"
          aria-label={'Search ' + label.toLowerCase()}
          placeholder={'Search ' + label.toLowerCase()}
          value={search.search}
          disabled={!path}
          onChange={(event) => search.setSearch(event.target.value)}
        />
        <select
          aria-label={label}
          value={value}
          disabled={!path}
          onChange={(event) => {
            const id = event.target.value;
            onChange(
              id,
              rows.find((row) => row.id === id),
            );
          }}
        >
          <option value="">Select {label.toLowerCase()}</option>
          {value && !current && (
            <option value={value}>{selectedLabel || 'Current selection'}</option>
          )}
          {groups.map(([title, items]) =>
            title ? (
              <optgroup key={title} label={title}>
                {items.map(option)}
              </optgroup>
            ) : (
              items.map(option)
            ),
          )}
        </select>
      </label>
      {current && image && (
        <div className="cricket-inline">
          <Logo url={image(current)} label={name(current)} />
          <small>{name(current)}</small>
        </div>
      )}
      <RemoteState state={remote} empty={!!path && rows.length === 0} />
      <PageButtons data={remote.data} onPage={search.setPage} />
    </div>
  );
}
export function TournamentPicker(
  props: Omit<
    Parameters<typeof RemotePicker<Tournament>>[0],
    'label' | 'name' | 'group' | 'image'
  > & { category?: string },
) {
  return (
    <RemotePicker<Tournament>
      {...props}
      path={query(props.path, { category: props.category })}
      label="Tournament"
      name={(row) =>
        row.name + (row.archivedAt ? ' (archived)' : !row.active ? ' (inactive)' : '')
      }
      group={(row) => categoryLabels[row.category]}
      image={(row) => row.logoUrl}
    />
  );
}
export function SeasonPicker(
  props: Omit<Parameters<typeof RemotePicker<Season>>[0], 'label' | 'name'>,
) {
  return (
    <RemotePicker<Season>
      {...props}
      label="Season"
      name={(row) => row.name + ' · ' + row.year + ' · ' + seasonStatusLabels[row.status]}
    />
  );
}
export function PhotoField({
  value,
  onChange,
  label,
  token,
  disabled,
  onBusy,
}: {
  value: string;
  onChange: (value: string) => void;
  label: string;
  token: string;
  disabled?: boolean;
  onBusy?: (busy: boolean) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  return (
    <div className="cricket-photo-field">
      <Logo url={value} label={label} />
      <label>
        {label} URL
        <input
          value={value}
          maxLength={2048}
          placeholder="https://… or upload"
          disabled={disabled || busy}
          onChange={(event) => onChange(event.target.value)}
        />
      </label>
      <label>
        Upload {label.toLowerCase()}
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          disabled={disabled || busy}
          onChange={async (event) => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (!file) return;
            setBusy(true);
            onBusy?.(true);
            setError('');
            try {
              const uploaded = await uploadRewardImage(file, token);
              if (alive.current) onChange(uploaded.imageUrl);
            } catch (error) {
              if (alive.current) setError(errorText(error));
            } finally {
              if (alive.current) {
                setBusy(false);
                onBusy?.(false);
              }
            }
          }}
        />
      </label>
      {busy && <small role="status">Uploading… wait before saving.</small>}
      {error && (
        <small role="alert" className="negative">
          {error}
        </small>
      )}
    </div>
  );
}
export function CricketTheme({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem('kb-cricket-theme');
      if (saved === 'light' || saved === 'dark') setTheme(saved);
    } catch {
      // Theme still works when browser storage is blocked.
    }
  }, []);
  return (
    <div className="cricket-module" data-cricket-theme={theme}>
      <div className="cricket-theme-row">
        <button
          type="button"
          className="secondary"
          onClick={() => {
            const next = theme === 'dark' ? 'light' : 'dark';
            setTheme(next);
            try {
              window.localStorage.setItem('kb-cricket-theme', next);
            } catch {
              /* Keep the current session theme. */
            }
          }}
        >
          {theme === 'dark' ? 'Light mode' : 'Dark mode'}
        </button>
      </div>
      {children}
    </div>
  );
}
export function useMutation(token: string) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [revision, setRevision] = useState(0);
  const inFlight = useRef(false);
  const run = useCallback(
    async (work: () => Promise<unknown>, success: string, after?: () => void) => {
      if (inFlight.current) return false;
      inFlight.current = true;
      setBusy(true);
      setError('');
      setNotice('');
      try {
        await work();
        setRevision((value) => value + 1);
        setNotice(success);
        after?.();
        return true;
      } catch (error) {
        setError(errorText(error));
        return false;
      } finally {
        inFlight.current = false;
        setBusy(false);
      }
    },
    [],
  );
  const send = useCallback(
    (path: string, method: string, body: unknown, success: string, after?: () => void) =>
      run(() => request('/admin/cricket/' + path, token, method, body), success, after),
    [run, token],
  );
  return { busy, error, notice, revision, run, send };
}
export type Mutation = ReturnType<typeof useMutation>;
export function Feedback({ mutation }: { mutation: Mutation }) {
  return (
    <>
      {mutation.error && (
        <p role="alert" className="error">
          {mutation.error}
        </p>
      )}
      {mutation.notice && (
        <p role="status" className="notice">
          {mutation.notice}
        </p>
      )}
    </>
  );
}
export function Status({ status }: { status: string }) {
  return (
    <span
      className={
        'cricket-status cricket-status-' + status.toLowerCase().replace(/[^a-z]/g, '-')
      }
    >
      {status.replaceAll('_', ' ')}
    </span>
  );
}
export function Table({ headers, children }: { headers: string[]; children: ReactNode }) {
  return (
    <div className="cricket-table-scroll">
      <table className="cricket-table">
        <thead>
          <tr>
            {headers.map((header) => (
              <th key={header} scope="col">
                {header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}
export function EntryPlayers({ entry }: { entry: DreamEntry }) {
  return (
    <div className="cricket-entry-players">
      {entry.snapshot.players.map((player) => (
        <div key={player.playerId} className="cricket-inline">
          <Logo url={player.photoUrl} label={player.name} photo />
          <span>
            <b>{player.name}</b>{' '}
            <small>
              {player.teamName}
              {player.playerId === entry.snapshot.captainId
                ? ' · C'
                : player.playerId === entry.snapshot.viceCaptainId
                  ? ' · VC'
                  : ''}
            </small>
          </span>
        </div>
      ))}
    </div>
  );
}

export function usePlayerFilters() {
  const [nationality, setNationality] = useState('');
  const [role, setRole] = useState('');
  return { nationality, role, setNationality, setRole };
}

export function PlayerFilters({ filters }: { filters: ReturnType<typeof usePlayerFilters> }) {
  return (
    <div className="cricket-filter-grid">
      <label>
        Nationality
        <input type="search" placeholder="All nationalities (e.g. India)" maxLength={150}
          value={filters.nationality} onChange={(e) => filters.setNationality(e.target.value)} />
      </label>
      <SelectOptions label="Role" values={roleLabels} value={filters.role}
        onChange={filters.setRole} empty />
      <button type="button" className="secondary" onClick={() => {
        filters.setNationality('');
        filters.setRole('');
      }}>Reset player filters</button>
    </div>
  );
}
