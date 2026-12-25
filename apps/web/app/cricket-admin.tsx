'use client';
import { useEffect, useState, type ReactNode } from 'react';
import { request } from './http';
import { parsePlayerCsv } from './cricket-csv';
import {
  CricketTheme,
  PlayerFilters,
  usePlayerFilters,
  TournamentPicker,
  SeasonPicker,
  RemotePicker,
  SelectOptions,
  RemoteState,
  PageButtons,
  Logo,
  PhotoField,
  Status,
  Feedback,
  Table,
  EntryPlayers,
  useMutation,
  useRemote,
  useSearch,
  query,
  day,
  dateLabel,
  timeLabel,
  localDateTime,
  errorText,
  categoryLabels,
  formatLabels,
  roleLabels,
  availabilityLabels,
  seasonStatusLabels,
  eventStatusLabels,
  type Category,
  type Tournament,
  type Season,
  type Team,
  type Player,
  type Participation,
  type SquadMember,
  type DreamEvent,
  type DreamEntry,
  type Page,
  type Mutation,
} from './cricket-ui';

export const cricketSections = [
  'Tournament Management',
  'Season Management',
  'Team Management',
  'Player Management',
  'Squad Management',
  'Dream XI Management',
] as const;
export type CricketSection = (typeof cricketSections)[number];
const base = '/admin/cricket/';
const confirm = (message: string) => window.confirm(message);
type Scope = {
  category: string;
  tournamentId: string;
  tournamentName: string;
  seasonId: string;
  seasonName: string;
  participationId: string;
  teamName: string;
};
const blankScope: Scope = {
  category: '',
  tournamentId: '',
  tournamentName: '',
  seasonId: '',
  seasonName: '',
  participationId: '',
  teamName: '',
};
function scopeFromSeason(season: Season): Scope {
  return {
    ...blankScope,
    category: season.tournament.category,
    tournamentId: season.tournamentId,
    tournamentName: season.tournament.name,
    seasonId: season.id,
    seasonName: season.name,
  };
}
export function scopeFromParticipation(row: Participation): Scope {
  return {
    ...scopeFromSeason(row.season),
    participationId: row.id,
    teamName: row.team.name,
  };
}
type Nav = (section: CricketSection, scope?: Scope) => void;
export type CricketAdminScope = Scope;

function TextField({
  label,
  value,
  onChange,
  type = 'text',
  required = true,
  max = 150,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  type?: string;
  required?: boolean;
  max?: number;
}) {
  return (
    <label>
      {label}
      <input
        type={type}
        value={value}
        required={required}
        maxLength={max}
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  );
}
function NumberField({
  label,
  value,
  onChange,
  min = 1,
  max = 11,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
}) {
  return (
    <label>
      {label}
      <input
        required
        type="number"
        min={min}
        max={max}
        value={Number.isNaN(value) ? '' : value}
        onChange={(e) => onChange(e.target.valueAsNumber)}
      />
    </label>
  );
}
function Actions({ children }: { children: ReactNode }) {
  return <div className="cricket-actions">{children}</div>;
}
function Btn({
  children,
  onClick,
  disabled = false,
  danger = false,
}: {
  children: ReactNode;
  onClick: () => void;
  disabled?: boolean;
  danger?: boolean;
}) {
  return (
    <button
      type="button"
      className={'secondary' + (danger ? ' cricket-danger' : '')}
      disabled={disabled}
      onClick={onClick}
    >
      {children}
    </button>
  );
}
function SaveBar({
  busy,
  editing,
  onCancel,
  label = 'Save',
}: {
  busy: boolean;
  editing?: boolean;
  onCancel?: () => void;
  label?: string;
}) {
  return (
    <Actions>
      <button className="primary" disabled={busy} type="submit">
        {busy ? 'Working…' : label}
      </button>
      {editing && onCancel && (
        <Btn onClick={onCancel} disabled={busy}>
          Cancel edit
        </Btn>
      )}
    </Actions>
  );
}
function useAdminList<T>(
  resource: string,
  token: string,
  revision: number,
  filters: Record<string, string | undefined> = {},
  enabled = true,
) {
  const search = useSearch();
  const filterKey = JSON.stringify(filters);
  useEffect(() => {
    search.setPage(1);
  }, [filterKey]);
  const remote = useRemote<Page<T>>(
    enabled
      ? query(base + resource, { ...filters, page: search.page, size: 20, q: search.q })
      : '',
    token,
    revision,
  );
  return { ...search, ...remote, rows: remote.data?.items || [] };
}
function ListSearch({
  value,
  onChange,
  label = 'Search records',
}: {
  value: string;
  onChange: (value: string) => void;
  label?: string;
}) {
  return (
    <label>
      {label}
      <input
        type="search"
        value={value}
        placeholder={label}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  );
}
function ListEnd({
  list,
}: {
  list: {
    data: Page<unknown> | null;
    loading: boolean;
    error: string;
    refresh: () => void;
    setPage: (page: number) => void;
  };
}) {
  return (
    <>
      <RemoteState state={list} empty={!list.data?.items.length} />
      <PageButtons data={list.data} onPage={list.setPage} />
    </>
  );
}
function ScopeInputs({
  token,
  scope,
  setScope,
  revision,
  includeTeam = false,
}: {
  token: string;
  scope: Scope;
  setScope: (scope: Scope) => void;
  revision: number;
  includeTeam?: boolean;
}) {
  return (
    <div className="cricket-form-grid">
      <SelectOptions
        label="Category"
        values={categoryLabels}
        empty
        value={scope.category}
        onChange={(category) => setScope({ ...blankScope, category })}
      />
      <TournamentPicker
        path={base + 'tournaments'}
        category={scope.category}
        token={token}
        revision={revision}
        value={scope.tournamentId}
        selectedLabel={scope.tournamentName}
        onChange={(id, row) =>
          setScope({
            ...blankScope,
            category: row?.category ?? scope.category,
            tournamentId: id,
            tournamentName: row?.name ?? '',
          })
        }
      />
      <SeasonPicker
        path={
          scope.tournamentId
            ? query(base + 'seasons', { tournamentId: scope.tournamentId })
            : ''
        }
        token={token}
        revision={revision}
        value={scope.seasonId}
        selectedLabel={scope.seasonName}
        onChange={(id, row) =>
          setScope({
            ...scope,
            seasonId: id,
            seasonName: row?.name ?? '',
            participationId: '',
            teamName: '',
          })
        }
      />
      {includeTeam && (
        <RemotePicker<Participation>
          path={
            scope.seasonId
              ? query(base + 'participations', { seasonId: scope.seasonId })
              : ''
          }
          token={token}
          revision={revision}
          label="Team"
          value={scope.participationId}
          selectedLabel={scope.teamName}
          name={(row) => row.team.name}
          image={(row) => row.team.logoUrl}
          onChange={(id, row) =>
            setScope({ ...scope, participationId: id, teamName: row?.team.name ?? '' })
          }
        />
      )}
    </div>
  );
}
export function CricketOverview({ token }: { token: string }) {
  const data = useRemote<{
    totalTournaments: number;
    activeTournaments: number;
    upcomingSeasons: number;
    teams: number;
    players: number;
    publishedEvents: number;
    submissions: number;
  }>(base + 'overview', token, 0, true);
  const labels = [
    ['totalTournaments', 'Total tournaments'],
    ['activeTournaments', 'Active tournaments'],
    ['upcomingSeasons', 'Upcoming seasons'],
    ['teams', 'Registered teams'],
    ['players', 'Registered players'],
    ['publishedEvents', 'Published Dream XI events'],
    ['submissions', 'User submissions'],
  ] as const;
  return (
    <section className="panel inner cricket-overview">
      <div className="section-head">
        <h2>Cricket management overview</h2>
        <Btn onClick={data.refresh}>Refresh</Btn>
      </div>
      <RemoteState state={data} />
      <div className="admin-metrics">
        {labels.map(([key, label]) => (
          <div className="panel inner" key={key}>
            <small>{label}</small>
            <strong>{data.data ? data.data[key].toLocaleString() : '—'}</strong>
          </div>
        ))}
      </div>
    </section>
  );
}

const blankTournament = {
  name: '',
  shortName: '',
  category: 'INTERNATIONAL' as Category,
  format: 'T20' as Tournament['format'],
  logoUrl: '',
  active: true,
  startDate: '',
  endDate: '',
};
function TournamentManagement({ token, navigate }: { token: string; navigate: Nav }) {
  const mutation = useMutation(token);
  const [editing, setEditing] = useState<Tournament | null>(null);
  const [form, setForm] = useState(blankTournament);
  const [uploading, setUploading] = useState(false);
  const [category, setCategory] = useState('');
  const [status, setStatus] = useState('');
  const list = useAdminList<Tournament>('tournaments', token, mutation.revision, {
    category,
    status,
  });
  const reset = () => {
    setEditing(null);
    setForm(blankTournament);
  };
  const edit = (row: Tournament) => {
    setEditing(row);
    setForm({
      name: row.name,
      shortName: row.shortName,
      category: row.category,
      format: row.format,
      logoUrl: row.logoUrl,
      active: row.active,
      startDate: day(row.startDate),
      endDate: day(row.endDate),
    });
  };
  return (
    <div className="column cricket-content">
      <Feedback mutation={mutation} />
      <section className="panel inner cricket-panel">
        <h2>{editing ? 'Edit tournament' : 'Create tournament'}</h2>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (uploading || mutation.busy) return;
            if (
              editing?.active &&
              !form.active &&
              !confirm(
                'Deactivate this tournament? Its open events will stop accepting entries.',
              )
            )
              return;
            void mutation.send(
              'tournaments' + (editing ? '/' + editing.id : ''),
              editing ? 'PUT' : 'POST',
              {
                ...form,
                startDate: form.startDate || null,
                endDate: form.endDate || null,
              },
              'Tournament saved.',
              reset,
            );
          }}
        >
          <div className="cricket-form-grid">
            <TextField
              label="Tournament name"
              value={form.name}
              onChange={(name) => setForm((old) => ({ ...old, name }))}
            />
            <TextField
              label="Short name"
              max={40}
              value={form.shortName}
              onChange={(shortName) => setForm((old) => ({ ...old, shortName }))}
            />
            <SelectOptions
              label="Category"
              values={categoryLabels}
              value={form.category}
              onChange={(category) =>
                setForm((old) => ({ ...old, category: category as Category }))
              }
            />
            <SelectOptions
              label="Format"
              values={formatLabels}
              value={form.format}
              onChange={(format) =>
                setForm((old) => ({ ...old, format: format as Tournament['format'] }))
              }
            />
            <TextField
              label="Start date"
              type="date"
              required={false}
              value={form.startDate}
              onChange={(startDate) => setForm((old) => ({ ...old, startDate }))}
            />
            <TextField
              label="End date"
              type="date"
              required={false}
              value={form.endDate}
              onChange={(endDate) => setForm((old) => ({ ...old, endDate }))}
            />
          </div>
          <PhotoField
            label="Tournament logo"
            token={token}
            value={form.logoUrl}
            onChange={(logoUrl) => setForm((old) => ({ ...old, logoUrl }))}
            onBusy={setUploading}
            disabled={mutation.busy}
          />
          <label className="cricket-check">
            <input
              type="checkbox"
              checked={form.active}
              disabled={!!editing?.archivedAt}
              onChange={(e) => setForm((old) => ({ ...old, active: e.target.checked }))}
            />
            Active and visible to users
          </label>
          <SaveBar
            label={editing ? 'Save tournament' : 'Create tournament'}
            busy={mutation.busy || uploading}
            editing={!!editing}
            onCancel={reset}
          />
        </form>
      </section>
      <section className="panel inner cricket-panel">
        <div className="section-head">
          <h2>Tournaments</h2>
          <Btn onClick={list.refresh}>Refresh</Btn>
        </div>
        <div className="cricket-filter-grid">
          <ListSearch
            value={list.search}
            onChange={list.setSearch}
            label="Search tournaments"
          />
          <SelectOptions
            label="Category"
            values={categoryLabels}
            value={category}
            empty
            onChange={setCategory}
          />
          <SelectOptions
            label="Status"
            values={{ ACTIVE: 'Active', INACTIVE: 'Inactive', ARCHIVED: 'Archived' }}
            value={status}
            empty
            onChange={setStatus}
          />
        </div>
        <Table
          headers={['Tournament', 'Category / format', 'Dates', 'Status', 'Actions']}
        >
          {list.rows.map((row) => (
            <tr key={row.id}>
              <td>
                <div className="cricket-inline">
                  <Logo url={row.logoUrl} label={row.shortName} />
                  <span>
                    <b>{row.name}</b>
                    <small>{row.shortName}</small>
                  </span>
                </div>
              </td>
              <td>
                {categoryLabels[row.category]}
                <small>{formatLabels[row.format]}</small>
              </td>
              <td>
                {dateLabel(row.startDate)}
                <small>{dateLabel(row.endDate)}</small>
              </td>
              <td>
                <Status
                  status={
                    row.archivedAt ? 'Archived' : row.active ? 'Active' : 'Inactive'
                  }
                />
              </td>
              <td>
                <Actions>
                  <Btn disabled={mutation.busy || uploading} onClick={() => edit(row)}>
                    Edit
                  </Btn>
                  <Btn
                    onClick={() =>
                      navigate('Season Management', {
                        ...blankScope,
                        category: row.category,
                        tournamentId: row.id,
                        tournamentName: row.name,
                      })
                    }
                  >
                    Seasons & teams
                  </Btn>
                  {!row.archivedAt && (
                    <Btn
                      disabled={mutation.busy}
                      onClick={() => {
                        if (
                          !row.active ||
                          confirm(
                            'Deactivate this tournament? Open events will be hidden.',
                          )
                        )
                          void mutation.send(
                            'tournaments/' + row.id,
                            'PUT',
                            {
                              name: row.name,
                              shortName: row.shortName,
                              category: row.category,
                              format: row.format,
                              logoUrl: row.logoUrl,
                              startDate: day(row.startDate) || null,
                              endDate: day(row.endDate) || null,
                              active: !row.active,
                            },
                            row.active ? 'Deactivated.' : 'Activated.',
                          );
                      }}
                    >
                      {row.active ? 'Deactivate' : 'Activate'}
                    </Btn>
                  )}
                  <Btn
                    disabled={mutation.busy}
                    danger={!row.archivedAt}
                    onClick={() => {
                      if (
                        confirm(
                          row.archivedAt
                            ? 'Restore this archived tournament as inactive?'
                            : 'Archive this tournament and hide it from fans?',
                        )
                      )
                        void mutation.send(
                          'tournaments/' + row.id + '/archive',
                          'POST',
                          { archived: !row.archivedAt },
                          row.archivedAt
                            ? 'Tournament restored.'
                            : 'Tournament archived.',
                        );
                    }}
                  >
                    {row.archivedAt ? 'Restore' : 'Archive'}
                  </Btn>
                  <Btn
                    disabled={mutation.busy}
                    danger
                    onClick={() => {
                      if (
                        confirm(
                          'Permanently delete this tournament? Tournaments with seasons cannot be deleted.',
                        )
                      )
                        void mutation.send(
                          'tournaments/' + row.id,
                          'DELETE',
                          undefined,
                          'Tournament deleted.',
                          () => {
                            if (editing?.id === row.id) reset();
                          },
                        );
                    }}
                  >
                    Delete
                  </Btn>
                </Actions>
              </td>
            </tr>
          ))}
        </Table>
        <ListEnd list={list} />
      </section>
    </div>
  );
}

function TeamMemberships({
  token,
  seasonId,
  teamId,
  navigate,
  readOnly = false,
  mutation,
}: {
  token: string;
  seasonId?: string;
  teamId?: string;
  navigate: Nav;
  readOnly?: boolean;
  mutation: Mutation;
}) {
  const [chosenTeam, setChosenTeam] = useState('');
  const [chosenScope, setChosenScope] = useState(blankScope);
  const [history, setHistory] = useState(false);
  const list = useAdminList<Participation>(
    'participations',
    token,
    mutation.revision,
    { seasonId, teamId, history: history ? 'true' : 'false' },
    !!(seasonId || teamId),
  );
  const addSeason = seasonId || chosenScope.seasonId;
  const addTeam = teamId || chosenTeam;
  return (
    <div className="column cricket-memberships">
      {!readOnly && (
        <div className="cricket-form-grid">
          {seasonId ? (
            <RemotePicker<Team>
              path={base + 'teams'}
              label="Participating team"
              name={(row) => row.name + ' · ' + row.country}
              image={(row) => row.logoUrl}
              token={token}
              revision={mutation.revision}
              value={chosenTeam}
              onChange={setChosenTeam}
            />
          ) : (
            <ScopeInputs
              token={token}
              scope={chosenScope}
              setScope={setChosenScope}
              revision={mutation.revision}
            />
          )}
          <div className="cricket-align-end">
            <button
              type="button"
              className="primary"
              disabled={!addSeason || !addTeam || mutation.busy}
              onClick={() =>
                void mutation.send(
                  'participations',
                  'POST',
                  { seasonId: addSeason, teamId: addTeam },
                  'Team assigned to season.',
                  () => setChosenTeam(''),
                )
              }
            >
              Assign team
            </button>
          </div>
        </div>
      )}
      <div className="cricket-filter-grid">
        <ListSearch
          label="Find participating team"
          value={list.search}
          onChange={list.setSearch}
        />
        <label className="cricket-check">
          <input
            type="checkbox"
            checked={history}
            onChange={(e) => setHistory(e.target.checked)}
          />
          Include removed teams
        </label>
      </div>
      <Table headers={['Team', 'Tournament / season', 'Squad', 'Actions']}>
        {list.rows.map((row) => (
          <tr key={row.id}>
            <td>
              <div className="cricket-inline">
                <Logo url={row.team.logoUrl} label={row.team.shortName} />
                <b>{row.team.name}</b>
              </div>
            </td>
            <td>
              {row.season.tournament.name}
              <small>
                {row.season.name} · {row.season.status}
              </small>
            </td>
            <td>
              {row._count?.squad ?? 0} players
              <small>
                {row.removedAt ? 'Removed ' + dateLabel(row.removedAt) : 'Participating'}
              </small>
            </td>
            <td>
              <Actions>
                <Btn
                  onClick={() =>
                    navigate('Squad Management', scopeFromParticipation(row))
                  }
                >
                  View squad
                </Btn>
                {!row.removedAt && row.season.status !== 'COMPLETED' && !readOnly && (
                  <Btn
                    danger
                    disabled={mutation.busy}
                    onClick={() => {
                      if (
                        confirm(
                          'Remove this team and close its current squad memberships? History will remain.',
                        )
                      )
                        void mutation.send(
                          'participations/' + row.id,
                          'DELETE',
                          undefined,
                          'Team removed.',
                        );
                    }}
                  >
                    Remove team
                  </Btn>
                )}
                {row.removedAt && row.season.status !== 'COMPLETED' && !readOnly && (
                  <Btn
                    disabled={mutation.busy}
                    onClick={() =>
                      void mutation.send(
                        'participations',
                        'POST',
                        { seasonId: row.seasonId, teamId: row.teamId },
                        'Team restored. Reassign current players in Squad Management.',
                      )
                    }
                  >
                    Restore team
                  </Btn>
                )}
              </Actions>
            </td>
          </tr>
        ))}
      </Table>
      <ListEnd list={list} />
    </div>
  );
}

function SeasonManagement({
  token,
  initial,
  navigate,
}: {
  token: string;
  initial: Scope;
  navigate: Nav;
}) {
  const mutation = useMutation(token);
  const [tournamentId, setTournamentId] = useState(initial.tournamentId);
  const [tournamentName, setTournamentName] = useState(initial.tournamentName);
  const [editing, setEditing] = useState<Season | null>(null);
  const [manager, setManager] = useState<Season | null>(null);
  const [status, setStatus] = useState('');
  const defaultForm = {
    name: '',
    year: new Date().getFullYear(),
    startDate: '',
    endDate: '',
    status: 'UPCOMING' as Season['status'],
  };
  const [form, setForm] = useState(defaultForm);
  const list = useAdminList<Season>('seasons', token, mutation.revision, {
    tournamentId,
    status,
  });
  const reset = () => {
    setEditing(null);
    setForm(defaultForm);
  };
  const currentManager =
    manager && (list.rows.find((row) => row.id === manager.id) || manager);
  return (
    <div className="column cricket-content">
      <Feedback mutation={mutation} />
      <section className="panel inner cricket-panel">
        <h2>{editing ? 'Edit season' : 'Create season'}</h2>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!tournamentId || mutation.busy) return;
            if (
              editing?.status !== 'COMPLETED' &&
              form.status === 'COMPLETED' &&
              !confirm(
                'Mark this season completed? Squad changes and new submissions will close.',
              )
            )
              return;
            void mutation.send(
              'seasons' + (editing ? '/' + editing.id : ''),
              editing ? 'PUT' : 'POST',
              { ...form, tournamentId },
              'Season saved.',
              reset,
            );
          }}
        >
          <TournamentPicker
            path={base + 'tournaments'}
            token={token}
            revision={mutation.revision}
            value={tournamentId}
            selectedLabel={tournamentName}
            onChange={(id, row) => {
              if (editing) reset();
              setTournamentId(id);
              setTournamentName(row?.name ?? '');
              setManager(null);
            }}
          />
          <div className="cricket-form-grid">
            <TextField
              label="Season name (e.g. 2027)"
              value={form.name}
              max={40}
              onChange={(name) => setForm((old) => ({ ...old, name }))}
            />
            <NumberField
              label="Season year"
              min={1800}
              max={2200}
              value={form.year}
              onChange={(year) => setForm((old) => ({ ...old, year }))}
            />
            <TextField
              label="Start date"
              type="date"
              value={form.startDate}
              onChange={(startDate) => setForm((old) => ({ ...old, startDate }))}
            />
            <TextField
              label="End date"
              type="date"
              value={form.endDate}
              onChange={(endDate) => setForm((old) => ({ ...old, endDate }))}
            />
            <SelectOptions
              label="Season status"
              values={seasonStatusLabels}
              value={form.status}
              onChange={(status) =>
                setForm((old) => ({ ...old, status: status as Season['status'] }))
              }
            />
          </div>
          <SaveBar
            busy={!tournamentId || mutation.busy}
            editing={!!editing}
            onCancel={reset}
            label={editing ? 'Save season' : 'Create season'}
          />
        </form>
      </section>
      <section className="panel inner cricket-panel">
        <h2>Seasons</h2>
        <div className="cricket-filter-grid">
          <ListSearch
            label="Search seasons"
            value={list.search}
            onChange={list.setSearch}
          />
          <SelectOptions
            label="Status"
            values={seasonStatusLabels}
            empty
            value={status}
            onChange={setStatus}
          />
        </div>
        <Table headers={['Season', 'Tournament', 'Dates', 'Status', 'Actions']}>
          {list.rows.map((row) => (
            <tr key={row.id}>
              <td>
                <b>{row.name}</b>
                <small>{row.year}</small>
              </td>
              <td>{row.tournament.name}</td>
              <td>
                {dateLabel(row.startDate)}
                <small>{dateLabel(row.endDate)}</small>
              </td>
              <td>
                <Status status={seasonStatusLabels[row.status]} />
              </td>
              <td>
                <Actions>
                  <Btn
                    onClick={() => {
                      setEditing(row);
                      setTournamentId(row.tournamentId);
                      setTournamentName(row.tournament.name);
                      setForm({
                        name: row.name,
                        year: row.year,
                        startDate: day(row.startDate),
                        endDate: day(row.endDate),
                        status: row.status,
                      });
                    }}
                  >
                    Edit
                  </Btn>
                  <Btn onClick={() => setManager(row)}>Participating teams</Btn>
                  <Btn onClick={() => navigate('Squad Management', scopeFromSeason(row))}>
                    Squads
                  </Btn>
                </Actions>
              </td>
            </tr>
          ))}
        </Table>
        <ListEnd list={list} />
      </section>
      {currentManager && (
        <section className="panel inner cricket-panel">
          <div className="section-head">
            <h2>{currentManager.name} · participating teams</h2>
            <Btn onClick={() => setManager(null)}>Close</Btn>
          </div>
          <TeamMemberships
            key={currentManager.id}
            token={token}
            seasonId={currentManager.id}
            navigate={navigate}
            mutation={mutation}
            readOnly={currentManager.status === 'COMPLETED'}
          />
        </section>
      )}
    </div>
  );
}

const blankTeam = { name: '', shortName: '', country: '', logoUrl: '' };
function TeamManagement({ token, navigate }: { token: string; navigate: Nav }) {
  const mutation = useMutation(token);
  const [editing, setEditing] = useState<Team | null>(null);
  const [manager, setManager] = useState<Team | null>(null);
  const [form, setForm] = useState(blankTeam);
  const [uploading, setUploading] = useState(false);
  const [status, setStatus] = useState('');
  const list = useAdminList<Team>('teams', token, mutation.revision, { status });
  const reset = () => {
    setEditing(null);
    setForm(blankTeam);
  };
  return (
    <div className="column cricket-content">
      <Feedback mutation={mutation} />
      <section className="panel inner cricket-panel">
        <h2>{editing ? 'Edit team' : 'Create team'}</h2>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!uploading && !mutation.busy)
              void mutation.send(
                'teams' + (editing ? '/' + editing.id : ''),
                editing ? 'PUT' : 'POST',
                form,
                'Team saved.',
                reset,
              );
          }}
        >
          <div className="cricket-form-grid">
            <TextField
              label="Team name"
              value={form.name}
              onChange={(name) => setForm((old) => ({ ...old, name }))}
            />
            <TextField
              label="Short name"
              max={40}
              value={form.shortName}
              onChange={(shortName) => setForm((old) => ({ ...old, shortName }))}
            />
            <TextField
              label="Country"
              value={form.country}
              onChange={(country) => setForm((old) => ({ ...old, country }))}
            />
          </div>
          <PhotoField
            key={editing?.id || 'new'}
            label="Team logo"
            value={form.logoUrl}
            token={token}
            onChange={(logoUrl) => setForm((old) => ({ ...old, logoUrl }))}
            onBusy={setUploading}
            disabled={mutation.busy}
          />
          <SaveBar
            busy={mutation.busy || uploading}
            editing={!!editing}
            onCancel={reset}
            label={editing ? 'Save team' : 'Create team'}
          />
        </form>
      </section>
      <section className="panel inner cricket-panel">
        <h2>Registered teams</h2>
        <div className="cricket-filter-grid">
          <ListSearch
            label="Search teams"
            value={list.search}
            onChange={list.setSearch}
          />
          <SelectOptions
            label="Status"
            values={{ ACTIVE: 'Registered', ARCHIVED: 'Archived', ALL: 'All teams' }}
            value={status || 'ACTIVE'}
            onChange={setStatus}
          />
        </div>
        <Table headers={['Team', 'Country', 'Status', 'Actions']}>
          {list.rows.map((row) => (
            <tr key={row.id}>
              <td>
                <div className="cricket-inline">
                  <Logo url={row.logoUrl} label={row.shortName} />
                  <span>
                    <b>{row.name}</b>
                    <small>{row.shortName}</small>
                  </span>
                </div>
              </td>
              <td>{row.country}</td>
              <td>
                <Status status={row.archivedAt ? 'Archived' : 'Registered'} />
              </td>
              <td>
                <Actions>
                  <Btn
                    disabled={uploading || mutation.busy}
                    onClick={() => {
                      setEditing(row);
                      setForm({
                        name: row.name,
                        shortName: row.shortName,
                        country: row.country,
                        logoUrl: row.logoUrl,
                      });
                    }}
                  >
                    Edit
                  </Btn>
                  <Btn onClick={() => setManager(row)}>Seasons & squads</Btn>
                  <Btn
                    danger={!row.archivedAt}
                    disabled={mutation.busy}
                    onClick={() => {
                      if (
                        confirm(
                          row.archivedAt
                            ? 'Restore this team?'
                            : 'Archive this team? Remove open-season assignments first.',
                        )
                      )
                        void mutation.send(
                          'teams/' + row.id + '/archive',
                          'POST',
                          { archived: !row.archivedAt },
                          'Team status updated.',
                          () => setManager(null),
                        );
                    }}
                  >
                    {row.archivedAt ? 'Restore' : 'Archive'}
                  </Btn>
                </Actions>
              </td>
            </tr>
          ))}
        </Table>
        <ListEnd list={list} />
      </section>
      {manager && (
        <section className="panel inner cricket-panel">
          <div className="section-head">
            <h2>{manager.name} · seasons and squads</h2>
            <Btn onClick={() => setManager(null)}>Close</Btn>
          </div>
          <TeamMemberships
            key={manager.id}
            token={token}
            teamId={manager.id}
            navigate={navigate}
            readOnly={!!manager.archivedAt}
            mutation={mutation}
          />
        </section>
      )}
    </div>
  );
}

const blankPlayer = {
  name: '',
  nationality: '',
  role: 'BATTER' as Player['role'],
  availability: 'AVAILABLE' as Player['availability'],
  photoUrl: '',
};
function PlayerEditor({
  token,
  editing,
  busy,
  onSave,
  onCancel,
  submitLabel,
}: {
  token: string;
  editing?: Player | null;
  busy: boolean;
  onSave: (data: typeof blankPlayer) => Promise<boolean>;
  onCancel?: () => void;
  submitLabel?: string;
}) {
  const [form, setForm] = useState(
    editing
      ? {
          name: editing.name,
          nationality: editing.nationality,
          role: editing.role,
          availability: editing.availability,
          photoUrl: editing.photoUrl,
        }
      : blankPlayer,
  );
  const [uploading, setUploading] = useState(false);
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        if (busy || uploading) return;
        if (await onSave(form)) setForm(blankPlayer);
      }}
    >
      <div className="cricket-form-grid">
        <TextField
          label="Player name"
          value={form.name}
          onChange={(name) => setForm((old) => ({ ...old, name }))}
        />
        <TextField
          label="Nationality"
          value={form.nationality}
          onChange={(nationality) => setForm((old) => ({ ...old, nationality }))}
        />
        <SelectOptions
          label="Playing role"
          values={roleLabels}
          value={form.role}
          onChange={(role) =>
            setForm((old) => ({ ...old, role: role as Player['role'] }))
          }
        />
        <SelectOptions
          label="Availability"
          values={availabilityLabels}
          value={form.availability}
          onChange={(availability) =>
            setForm((old) => ({
              ...old,
              availability: availability as Player['availability'],
            }))
          }
        />
      </div>
      <PhotoField
        value={form.photoUrl}
        label="Player photo"
        token={token}
        onChange={(photoUrl) => setForm((old) => ({ ...old, photoUrl }))}
        onBusy={setUploading}
        disabled={busy}
      />
      <SaveBar
        busy={busy || uploading}
        editing={!!editing}
        onCancel={onCancel}
        label={submitLabel ?? (editing ? 'Save player' : 'Create player')}
      />
    </form>
  );
}
function PlayerManagement({ token }: { token: string }) {
  const mutation = useMutation(token);
  const [editing, setEditing] = useState<Player | null>(null);
  const [assignment, setAssignment] = useState<Player | null>(null);
  const [assignScope, setAssignScope] = useState(blankScope);
  const [transfer, setTransfer] = useState(false);
  const [status, setStatus] = useState('');
  const [csv, setCsv] = useState<ReturnType<typeof parsePlayerCsv>>([]);
  const [csvError, setCsvError] = useState('');
  const filters = usePlayerFilters();
  const list = useAdminList<Player>('players', token, mutation.revision, {
    status, nationality: filters.nationality.trim(), role: filters.role,
  });
  return (
    <div className="column cricket-content">
      <Feedback mutation={mutation} />
      <section className="panel inner cricket-panel">
        <h2>{editing ? 'Edit player' : 'Register a player'}</h2>
        <PlayerEditor
          key={editing?.id || 'new'}
          token={token}
          busy={mutation.busy}
          editing={editing}
          onCancel={() => setEditing(null)}
          onSave={(form) =>
            mutation.send(
              'players' + (editing ? '/' + editing.id : ''),
              editing ? 'PUT' : 'POST',
              form,
              'Player saved.',
              () => setEditing(null),
            )
          }
        />
      </section>
      <section className="panel inner cricket-panel">
        <h2>Bulk player CSV import</h2>
        <p className="muted">
          Required columns: name, nationality, role. Optional: availability, photoUrl.
          Import up to 500 verified players. Existing matching records are rejected to
          prevent accidental duplicates.
        </p>
        <a
          className="secondary"
          download="players-template.csv"
          href={
            'data:text/csv;charset=utf-8,' +
            encodeURIComponent('name,nationality,role,availability,photoUrl\n')
          }
        >
          Download blank CSV template
        </a>
        <label>
          Choose CSV file
          <input
            type="file"
            accept=".csv,text/csv"
            disabled={mutation.busy}
            onChange={async (e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              setCsv([]);
              setCsvError('');
              if (!file) return;
              try {
                if (file.size > 1024 * 1024) throw new Error('CSV exceeds 1 MB');
                setCsv(parsePlayerCsv(await file.text()));
              } catch (error) {
                setCsvError(errorText(error));
              }
            }}
          />
        </label>
        {csvError && (
          <p className="error" role="alert">
            {csvError}
          </p>
        )}
        {!!csv.length && (
          <>
            <p>{csv.length} valid rows ready to import.</p>
            <Table headers={['Player', 'Nationality', 'Role']}>
              {csv.slice(0, 5).map((row, i) => (
                <tr key={i}>
                  <td>{row.name}</td>
                  <td>{row.nationality}</td>
                  <td>{row.role}</td>
                </tr>
              ))}
            </Table>
            <button
              type="button"
              className="primary"
              disabled={mutation.busy}
              onClick={() => {
                if (confirm('Import ' + csv.length + ' players into the registry?'))
                  void mutation.send(
                    'players/import',
                    'POST',
                    { rows: csv },
                    'Players imported.',
                    () => setCsv([]),
                  );
              }}
            >
              Import players
            </button>
          </>
        )}
      </section>
      <section className="panel inner cricket-panel">
        <h2>Registered players</h2>
        <div className="cricket-filter-grid">
          <ListSearch
            label="Search players"
            value={list.search}
            onChange={list.setSearch}
          />
          <SelectOptions
            label="Status"
            values={{ ...availabilityLabels, ARCHIVED: 'Archived', ALL: 'All players' }}
            empty
            value={status}
            onChange={setStatus}
          />
        </div>
        <PlayerFilters filters={filters} />
        <Table headers={['Player', 'Role / nationality', 'Status', 'Actions']}>
          {list.rows.map((row) => (
            <tr key={row.id}>
              <td>
                <div className="cricket-inline">
                  <Logo photo url={row.photoUrl} label={row.name} />
                  <b>{row.name}</b>
                </div>
              </td>
              <td>
                {roleLabels[row.role]}
                <small>{row.nationality}</small>
              </td>
              <td>
                <Status
                  status={
                    row.archivedAt ? 'Archived' : availabilityLabels[row.availability]
                  }
                />
              </td>
              <td>
                <Actions>
                  <Btn disabled={mutation.busy} onClick={() => setEditing(row)}>
                    Edit
                  </Btn>
                  {!row.archivedAt && (
                    <Btn
                      onClick={() => {
                        setAssignment(row);
                        setAssignScope(blankScope);
                        setTransfer(false);
                      }}
                    >
                      Assign squad
                    </Btn>
                  )}
                  <Btn
                    danger={!row.archivedAt}
                    disabled={mutation.busy}
                    onClick={() => {
                      if (
                        confirm(
                          row.archivedAt
                            ? 'Restore this player? Reassign squads separately.'
                            : 'Archive this player and close active squad memberships? History is preserved.',
                        )
                      )
                        void mutation.send(
                          'players/' + row.id + '/archive',
                          'POST',
                          { archived: !row.archivedAt },
                          'Player status updated.',
                        );
                    }}
                  >
                    {row.archivedAt ? 'Restore' : 'Archive'}
                  </Btn>
                  <Btn
                    danger
                    disabled={mutation.busy}
                    onClick={() => {
                      if (
                        confirm(
                          'Permanently delete this unassigned player? Players with historical memberships must be archived.',
                        )
                      )
                        void mutation.send(
                          'players/' + row.id,
                          'DELETE',
                          undefined,
                          'Player deleted.',
                          () => {
                            if (editing?.id === row.id) setEditing(null);
                          },
                        );
                    }}
                  >
                    Delete
                  </Btn>
                </Actions>
              </td>
            </tr>
          ))}
        </Table>
        <ListEnd list={list} />
      </section>
      {assignment && (
        <section className="panel inner cricket-panel">
          <div className="section-head">
            <h2>Assign {assignment.name} to a squad</h2>
            <Btn onClick={() => setAssignment(null)}>Close</Btn>
          </div>
          <ScopeInputs
            token={token}
            scope={assignScope}
            setScope={setAssignScope}
            revision={mutation.revision}
            includeTeam
          />
          <label className="cricket-check">
            <input
              type="checkbox"
              checked={transfer}
              onChange={(e) => setTransfer(e.target.checked)}
            />
            Transfer from a different team in this season
          </label>
          <button
            className="primary"
            disabled={!assignScope.participationId || mutation.busy}
            type="button"
            onClick={() => {
              if (
                transfer &&
                !confirm(
                  'Transfer this player and keep the previous membership as history?',
                )
              )
                return;
              void mutation.send(
                'squads',
                'POST',
                {
                  participationId: assignScope.participationId,
                  playerIds: [assignment.id],
                  transfer,
                },
                'Player assigned to squad.',
                () => setAssignment(null),
              );
            }}
          >
            Assign player
          </button>
        </section>
      )}
    </div>
  );
}

function SquadManagement({ token, initial }: { token: string; initial: Scope }) {
  const mutation = useMutation(token);
  const [scope, setScope] = useState(initial);
  const [history, setHistory] = useState(false);
  const [selectedPlayers, setSelectedPlayers] = useState<Player[]>([]);
  const [transfer, setTransfer] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const squadFilters = usePlayerFilters();
  const playerFilters = usePlayerFilters();
  const list = useAdminList<SquadMember>(
    'squads',
    token,
    mutation.revision,
    { participationId: scope.participationId, history: history ? 'true' : 'false', nationality: squadFilters.nationality.trim(), role: squadFilters.role },
    !!scope.participationId,
  );
  const players = useAdminList<Player>(
    'players',
    token,
    mutation.revision,
    { nationality: playerFilters.nationality.trim(), role: playerFilters.role },
    !!scope.participationId,
  );
  const currentIds = new Set(
    list.rows.filter((row) => !row.removedAt).map((row) => row.playerId),
  );
  useEffect(() => {
    setSelectedPlayers([]);
    setTransfer(false);
    setShowNew(false);
  }, [scope.participationId]);
  return (
    <div className="column cricket-content">
      <Feedback mutation={mutation} />
      <section className="panel inner cricket-panel">
        <h2>Squad Management</h2>
        <p className="muted">
          Select category → tournament → season → team. Transfers end the previous
          membership in this season and create a new one; historical entries are never
          changed.
        </p>
        <ScopeInputs
          token={token}
          revision={mutation.revision}
          scope={scope}
          setScope={setScope}
          includeTeam
        />
      </section>
      {scope.participationId && (
        <>
          <section className="panel inner cricket-panel">
            <h2>{scope.teamName || 'Selected team'} squad</h2>
            <div className="cricket-filter-grid">
              <ListSearch
                label="Search squad"
                value={list.search}
                onChange={list.setSearch}
              />
              <label className="cricket-check">
                <input
                  type="checkbox"
                  checked={history}
                  onChange={(e) => setHistory(e.target.checked)}
                />
                Show historical memberships
              </label>
            </div>
            <PlayerFilters filters={squadFilters} />
            <Table
              headers={[
                'Player',
                'Role / nationality',
                'Availability',
                'Membership',
                'Actions',
              ]}
            >
              {list.rows.map((row) => (
                <tr key={row.id}>
                  <td>
                    <div className="cricket-inline">
                      <Logo photo url={row.player.photoUrl} label={row.player.name} />
                      <b>{row.player.name}</b>
                    </div>
                  </td>
                  <td>
                    {roleLabels[row.player.role]}
                    <small>{row.player.nationality}</small>
                  </td>
                  <td>
                    <Status
                      status={
                        row.player.archivedAt
                          ? 'Archived'
                          : availabilityLabels[row.player.availability]
                      }
                    />
                  </td>
                  <td>
                    {dateLabel(row.joinedAt)}
                    <small>
                      {row.removedAt ? 'Ended ' + dateLabel(row.removedAt) : 'Current'}
                    </small>
                  </td>
                  <td>
                    {!row.removedAt && (
                      <Btn
                        danger
                        disabled={mutation.busy}
                        onClick={() => {
                          if (
                            confirm(
                              'Remove ' +
                                row.player.name +
                                ' from this squad? The historical membership and entries will remain.',
                            )
                          )
                            void mutation.send(
                              'squads/' + row.id,
                              'DELETE',
                              undefined,
                              'Player removed from current squad.',
                            );
                        }}
                      >
                        Remove
                      </Btn>
                    )}
                  </td>
                </tr>
              ))}
            </Table>
            <ListEnd list={list} />
          </section>
          <section className="panel inner cricket-panel">
            <div className="section-head">
              <h2>Add existing players</h2>
              <b>{selectedPlayers.length} selected</b>
            </div>
            <ListSearch
              label="Find registered players"
              value={players.search}
              onChange={players.setSearch}
            />
            <PlayerFilters filters={playerFilters} />
            <RemoteState state={players} empty={!players.rows.length}>
              <div className="cricket-player-grid">
                {players.rows.map((row) => {
                  const selected = selectedPlayers.some((person) => person.id === row.id);
                  const existing = currentIds.has(row.id);
                  return (
                    <label
                      className={'cricket-player-card' + (selected ? ' chosen' : '')}
                      key={row.id}
                    >
                      <Logo photo url={row.photoUrl} label={row.name} />
                      <span>
                        <b>{row.name}</b>
                        <small>
                          {roleLabels[row.role]} · {row.nationality}
                        </small>
                        <small>
                          {existing
                            ? 'Already assigned'
                            : availabilityLabels[row.availability]}
                        </small>
                      </span>
                      <input
                        type="checkbox"
                        aria-label={'Select ' + row.name}
                        checked={existing || selected}
                        disabled={
                          existing || (!selected && selectedPlayers.length >= 100)
                        }
                        onChange={(e) =>
                          setSelectedPlayers((old) =>
                            e.target.checked
                              ? [...old, row]
                              : old.filter((person) => person.id !== row.id),
                          )
                        }
                      />
                    </label>
                  );
                })}
              </div>
            </RemoteState>
            <PageButtons data={players.data} onPage={players.setPage} />
            {!!selectedPlayers.length && (
              <div className="cricket-selected-list">
                {selectedPlayers.map((person) => (
                  <button
                    className="secondary"
                    type="button"
                    key={person.id}
                    onClick={() =>
                      setSelectedPlayers((old) =>
                        old.filter((item) => item.id !== person.id),
                      )
                    }
                  >
                    {person.name} ×
                  </button>
                ))}
              </div>
            )}
            <label className="cricket-check">
              <input
                type="checkbox"
                checked={transfer}
                onChange={(e) => setTransfer(e.target.checked)}
              />
              Transfer players currently assigned to another team in this season
            </label>
            <button
              className="primary"
              type="button"
              disabled={!selectedPlayers.length || mutation.busy}
              onClick={() => {
                if (
                  transfer &&
                  !confirm(
                    'Transfer the selected players, ending their current memberships in other teams for this season?',
                  )
                )
                  return;
                void mutation.send(
                  'squads',
                  'POST',
                  {
                    participationId: scope.participationId,
                    playerIds: selectedPlayers.map((person) => person.id),
                    transfer,
                  },
                  'Squad updated.',
                  () => {
                    setSelectedPlayers([]);
                    setTransfer(false);
                  },
                );
              }}
            >
              {transfer ? 'Transfer selected players' : 'Add selected players'}
            </button>
          </section>
          <section className="panel inner cricket-panel">
            <div className="section-head">
              <h2>Register a new player</h2>
              <Btn onClick={() => setShowNew((value) => !value)}>
                {showNew ? 'Close' : 'Add new player'}
              </Btn>
            </div>
            {showNew && (
              <PlayerEditor
                token={token}
                busy={mutation.busy}
                submitLabel="Register and add to squad"
                onSave={(form) =>
                  mutation.run(async () => {
                    const created = await request<Player>(
                      base + 'players',
                      token,
                      'POST',
                      form,
                    );
                    try {
                      await request(base + 'squads', token, 'POST', {
                        participationId: scope.participationId,
                        playerIds: [created.id],
                      });
                    } catch (error) {
                      // The registered player is real even when the assignment failed.
                      players.refresh();
                      throw new Error(
                        'Player registered, but assignment failed: ' +
                          errorText(error) +
                          '. Use Add existing players to retry.',
                      );
                    }
                  }, 'Player registered and added to the selected squad.')
                }
              />
            )}
          </section>
        </>
      )}
    </div>
  );
}

type EventForm = {
  name: string;
  description: string;
  minPlayers: number;
  maxPlayers: number;
  maxPerTeam: number;
  requireCaptain: boolean;
  requireVice: boolean;
  deadline: string;
};
const blankEvent: EventForm = {
  name: '',
  description: '',
  minPlayers: 11,
  maxPlayers: 11,
  maxPerTeam: 11,
  requireCaptain: true,
  requireVice: true,
  deadline: '',
};
function EntryAward({
  entry,
  mutation,
  scoring,
}: {
  entry: DreamEntry;
  mutation: Mutation;
  scoring: boolean;
}) {
  const [points, setPoints] = useState(entry.awardPoints ?? 0);
  return (
    <tr>
      <td>
        <b>{entry.user?.name || 'Fan'}</b>
        <small>{timeLabel(entry.updatedAt)}</small>
      </td>
      <td>
        <details>
          <summary>{entry.snapshot.players.length} players</summary>
          <EntryPlayers entry={entry} />
        </details>
      </td>
      <td>
        {entry.points !== null ? (
          <Status status={entry.points + ' pts'} />
        ) : entry.awardPoints !== null && entry.awardPoints !== undefined ? (
          <Status status={'Staged: ' + entry.awardPoints} />
        ) : (
          <span className="muted">Not scored</span>
        )}
      </td>
      <td>
        {scoring && (
          <form
            className="cricket-award-form"
            onSubmit={(e) => {
              e.preventDefault();
              void mutation.send(
                'entries/' + entry.id + '/award',
                'PUT',
                { points },
                'Award staged. Publish results when all entries are scored.',
              );
            }}
          >
            <input
              type="number"
              required
              min="0"
              max="10000"
              aria-label={'Points for ' + (entry.user?.name || 'entry')}
              value={Number.isNaN(points) ? '' : points}
              onChange={(e) => setPoints(e.target.valueAsNumber)}
            />
            <button type="submit" className="secondary" disabled={mutation.busy}>
              Save award
            </button>
          </form>
        )}
      </td>
    </tr>
  );
}
function EventEntries({
  token,
  event,
  mutation,
  onClose,
}: {
  token: string;
  event: DreamEvent;
  mutation: Mutation;
  onClose: () => void;
}) {
  const list = useAdminList<DreamEntry>('entries', token, mutation.revision, {
    eventId: event.id,
  });
  const details = useRemote<DreamEvent>(
    base + 'events/' + event.id,
    token,
    mutation.revision,
  );
  const current = details.data ?? event;
  const scoring =
    !details.loading &&
    !details.error &&
    (current.status === 'LOCKED' ||
      (current.status === 'PUBLISHED' && +new Date(current.deadline) <= Date.now()));
  return (
    <section className="panel inner cricket-panel">
      <div className="section-head">
        <h2>{current.name} · user entries</h2>
        <RemoteState state={details} />
        <Btn onClick={onClose}>Close</Btn>
      </div>
      <p className="muted">
        {list.data?.total ?? event._count.entries} submissions.{' '}
        {scoring
          ? 'Set each entry’s award, including zero-point entries, then publish results. Awards become redeemable practice points only on publication.'
          : 'Lock the event or wait until the deadline before allocating points.'}
      </p>
      <ListSearch label="Search entrants" value={list.search} onChange={list.setSearch} />
      <Table headers={['User', 'Saved team snapshot', 'Points', 'Award']}>
        {list.rows.map((row) => (
          <EntryAward
            key={row.id + ':' + row.awardPoints + ':' + row.points}
            entry={row}
            mutation={mutation}
            scoring={scoring}
          />
        ))}
      </Table>
      <ListEnd list={list} />
      {scoring && (
        <button
          type="button"
          className="primary"
          disabled={mutation.busy}
          onClick={() => {
            if (
              confirm(
                'Publish final results and credit the staged points to user wallets? This cannot be reversed.',
              )
            )
              void mutation.send(
                'events/' + event.id + '/results',
                'POST',
                undefined,
                'Results published and wallet awards credited.',
              );
          }}
        >
          Publish results and allocate points
        </button>
      )}
    </section>
  );
}
function DreamManagement({ token, initial }: { token: string; initial: Scope }) {
  const mutation = useMutation(token);
  const [scope, setScope] = useState(initial);
  const [form, setForm] = useState(blankEvent);
  const [editing, setEditing] = useState<DreamEvent | null>(null);
  const [teamIds, setTeamIds] = useState<string[]>([]);
  const [filter, setFilter] = useState('');
  const [entriesEvent, setEntriesEvent] = useState<DreamEvent | null>(null);
  const [reopen, setReopen] = useState<DreamEvent | null>(null);
  const [newDeadline, setNewDeadline] = useState('');
  const teams = useAdminList<Participation>(
    'participations',
    token,
    mutation.revision,
    { seasonId: scope.seasonId },
    !!scope.seasonId,
  );
  const list = useAdminList<DreamEvent>('events', token, mutation.revision, {
    status: filter,
  });
  const focused =
    entriesEvent && (list.rows.find((row) => row.id === entriesEvent.id) || entriesEvent);
  const reset = () => {
    setEditing(null);
    setForm(blankEvent);
    setTeamIds([]);
  };
  function statusAction(
    event: DreamEvent,
    action: 'PUBLISH' | 'LOCK' | 'CANCEL',
    message: string,
  ) {
    if (confirm(message))
      void mutation.send(
        'events/' + event.id + '/status',
        'POST',
        { action },
        'Event status updated.',
        () => {
          if (entriesEvent?.id === event.id) setEntriesEvent(null);
        },
      );
  }
  return (
    <div className="column cricket-content">
      <Feedback mutation={mutation} />
      <section className="panel inner cricket-panel">
        <h2>{editing ? 'Edit draft event' : 'Create Dream XI event'}</h2>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (mutation.busy || !scope.seasonId || !teamIds.length || !form.deadline)
              return;
            const deadline = new Date(form.deadline);
            if (Number.isNaN(+deadline)) return;
            void mutation.send(
              'events' + (editing ? '/' + editing.id : ''),
              editing ? 'PUT' : 'POST',
              {
                ...form,
                deadline: deadline.toISOString(),
                seasonId: scope.seasonId,
                participationIds: teamIds,
              },
              editing
                ? 'Draft event updated.'
                : 'Draft event created. Publish it when the squads and rules are ready.',
              reset,
            );
          }}
        >
          <ScopeInputs
            token={token}
            scope={scope}
            setScope={(next) => {
              if (next.seasonId !== scope.seasonId) setTeamIds([]);
              setScope(next);
            }}
            revision={mutation.revision}
          />
          {scope.seasonId && (
            <>
              <h3>Participating event teams ({teamIds.length} selected)</h3>
              <ListSearch
                label="Find season teams"
                value={teams.search}
                onChange={teams.setSearch}
              />
              <RemoteState state={teams} empty={!teams.rows.length}>
                <div className="cricket-player-grid">
                  {teams.rows.map((row) => (
                    <label
                      className={
                        'cricket-player-card' +
                        (teamIds.includes(row.id) ? ' chosen' : '')
                      }
                      key={row.id}
                    >
                      <Logo url={row.team.logoUrl} label={row.team.shortName} />
                      <span>
                        <b>{row.team.name}</b>
                        <small>{row._count?.squad || 0} players</small>
                      </span>
                      <input
                        aria-label={'Select ' + row.team.name}
                        type="checkbox"
                        checked={teamIds.includes(row.id)}
                        disabled={!teamIds.includes(row.id) && teamIds.length >= 24}
                        onChange={(e) =>
                          setTeamIds((old) =>
                            e.target.checked
                              ? [...old, row.id]
                              : old.filter((id) => id !== row.id),
                          )
                        }
                      />
                    </label>
                  ))}
                </div>
              </RemoteState>
              <PageButtons data={teams.data} onPage={teams.setPage} />
              <Btn disabled={!teamIds.length} onClick={() => setTeamIds([])}>
                Clear selected teams
              </Btn>
            </>
          )}
          <TextField
            label="Event name"
            value={form.name}
            onChange={(name) => setForm((old) => ({ ...old, name }))}
          />
          <label>
            Description
            <textarea
              maxLength={2000}
              value={form.description}
              onChange={(e) =>
                setForm((old) => ({ ...old, description: e.target.value }))
              }
            />
          </label>
          <div className="cricket-form-grid">
            <NumberField
              label="Minimum players"
              value={form.minPlayers}
              onChange={(minPlayers) => setForm((old) => ({ ...old, minPlayers }))}
            />
            <NumberField
              label="Maximum players"
              value={form.maxPlayers}
              onChange={(maxPlayers) => setForm((old) => ({ ...old, maxPlayers }))}
            />
            <NumberField
              label="Maximum players per team"
              value={form.maxPerTeam}
              onChange={(maxPerTeam) => setForm((old) => ({ ...old, maxPerTeam }))}
            />
            <TextField
              label="Submission deadline (local time)"
              type="datetime-local"
              value={form.deadline}
              onChange={(deadline) => setForm((old) => ({ ...old, deadline }))}
            />
          </div>
          <label className="cricket-check">
            <input
              type="checkbox"
              checked={form.requireCaptain}
              onChange={(e) =>
                setForm((old) => ({ ...old, requireCaptain: e.target.checked }))
              }
            />
            Require captain
          </label>
          <label className="cricket-check">
            <input
              type="checkbox"
              checked={form.requireVice}
              onChange={(e) =>
                setForm((old) => ({ ...old, requireVice: e.target.checked }))
              }
            />
            Require vice-captain
          </label>
          <SaveBar
            busy={mutation.busy || !scope.seasonId || !teamIds.length}
            editing={!!editing}
            onCancel={reset}
            label={editing ? 'Save draft' : 'Create draft event'}
          />
        </form>
      </section>
      <section className="panel inner cricket-panel">
        <h2>Dream XI events</h2>
        <div className="cricket-filter-grid">
          <ListSearch
            label="Search events"
            value={list.search}
            onChange={list.setSearch}
          />
          <SelectOptions
            label="Status"
            values={eventStatusLabels}
            empty
            value={filter}
            onChange={setFilter}
          />
        </div>
        <Table
          headers={['Event', 'Season / teams', 'Deadline', 'Status / entries', 'Actions']}
        >
          {list.rows.map((row) => (
            <tr key={row.id}>
              <td>
                <b>{row.name}</b>
                <small>
                  {row.minPlayers}–{row.maxPlayers} players · max {row.maxPerTeam}/team
                </small>
              </td>
              <td>
                {row.season.tournament.name}
                <small>
                  {row.season.name} ·{' '}
                  {row.teams.map((team) => team.participation.team.shortName).join(', ')}
                </small>
              </td>
              <td>{timeLabel(row.deadline)}</td>
              <td>
                <Status
                  status={
                    row.status === 'PUBLISHED' && +new Date(row.deadline) <= Date.now()
                      ? 'Deadline passed'
                      : eventStatusLabels[row.status]
                  }
                />
                <small>{row._count.entries} entries</small>
              </td>
              <td>
                <Actions>
                  {row.status === 'DRAFT' && (
                    <>
                      <Btn
                        onClick={() => {
                          setEditing(row);
                          setScope(scopeFromSeason(row.season));
                          setTeamIds(row.teams.map((team) => team.participationId));
                          setForm({
                            name: row.name,
                            description: row.description,
                            minPlayers: row.minPlayers,
                            maxPlayers: row.maxPlayers,
                            maxPerTeam: row.maxPerTeam,
                            requireCaptain: row.requireCaptain,
                            requireVice: row.requireVice,
                            deadline: localDateTime(row.deadline),
                          });
                        }}
                      >
                        Edit
                      </Btn>
                      <Btn
                        disabled={mutation.busy}
                        onClick={() =>
                          statusAction(
                            row,
                            'PUBLISH',
                            'Publish this event to users? Its selection rules will be fixed.',
                          )
                        }
                      >
                        Publish
                      </Btn>
                    </>
                  )}
                  {row.status === 'PUBLISHED' && (
                    <Btn
                      disabled={mutation.busy}
                      onClick={() =>
                        statusAction(
                          row,
                          'LOCK',
                          'Lock this event and stop new submissions?',
                        )
                      }
                    >
                      Lock
                    </Btn>
                  )}
                  {(row.status === 'LOCKED' ||
                    (row.status === 'PUBLISHED' &&
                      +new Date(row.deadline) <= Date.now())) && (
                    <Btn
                      disabled={mutation.busy}
                      onClick={() => {
                        setReopen(row);
                        setNewDeadline(localDateTime(row.deadline));
                      }}
                    >
                      Reopen
                    </Btn>
                  )}
                  {!['RESULTS', 'CANCELLED'].includes(row.status) && (
                    <Btn
                      danger
                      disabled={mutation.busy}
                      onClick={() =>
                        statusAction(
                          row,
                          'CANCEL',
                          'Cancel this event? Entries are preserved but points will not be awarded.',
                        )
                      }
                    >
                      Cancel
                    </Btn>
                  )}
                  <Btn onClick={() => setEntriesEvent(row)}>Entries / results</Btn>
                </Actions>
              </td>
            </tr>
          ))}
        </Table>
        <ListEnd list={list} />
      </section>
      {reopen && (
        <section className="panel inner cricket-panel">
          <h2>Reopen {reopen.name}</h2>
          <p className="muted">
            Reopening clears unpublished point awards and allows entries to be updated
            until the new deadline.
          </p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!confirm('Reopen this event and clear staged point awards?')) return;
              const deadline = new Date(newDeadline);
              if (!Number.isNaN(+deadline))
                void mutation.send(
                  'events/' + reopen.id + '/status',
                  'POST',
                  { action: 'REOPEN', deadline: deadline.toISOString() },
                  'Event reopened.',
                  () => {
                    setReopen(null);
                    setEntriesEvent(null);
                  },
                );
            }}
          >
            <TextField
              label="New deadline"
              type="datetime-local"
              value={newDeadline}
              onChange={setNewDeadline}
            />
            <SaveBar
              busy={mutation.busy}
              label="Confirm reopen"
              editing
              onCancel={() => setReopen(null)}
            />
          </form>
        </section>
      )}
      {focused && (
        <EventEntries
          key={focused.id}
          token={token}
          event={focused}
          mutation={mutation}
          onClose={() => setEntriesEvent(null)}
        />
      )}
    </div>
  );
}

export function CricketManagement({
  token,
  section,
  initial = blankScope,
  navigate,
}: {
  token: string;
  section: CricketSection;
  initial?: Scope;
  navigate: Nav;
}) {
  return (
    <CricketTheme>
      {section === 'Tournament Management' && (
        <TournamentManagement token={token} navigate={navigate} />
      )}
      {section === 'Season Management' && (
        <SeasonManagement token={token} initial={initial} navigate={navigate} />
      )}
      {section === 'Team Management' && (
        <TeamManagement token={token} navigate={navigate} />
      )}
      {section === 'Player Management' && <PlayerManagement token={token} />}
      {section === 'Squad Management' && (
        <SquadManagement token={token} initial={initial} />
      )}
      {section === 'Dream XI Management' && (
        <DreamManagement token={token} initial={initial} />
      )}
    </CricketTheme>
  );
}
