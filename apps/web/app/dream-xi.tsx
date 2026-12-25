'use client';
import { useEffect, useState } from 'react';
import { request } from './http';
import {
  CricketTheme,
  PlayerFilters,
  usePlayerFilters,
  TournamentPicker,
  SeasonPicker,
  RemotePicker,
  RemoteState,
  PageButtons,
  Logo,
  Status,
  EntryPlayers,
  SelectOptions,
  categoryLabels,
  roleLabels,
  availabilityLabels,
  eventStatusLabels,
  timeLabel,
  query,
  useRemote,
  useSearch,
  errorText,
  type Tournament,
  type Season,
  type Participation,
  type SquadMember,
  type DreamEvent,
  type DreamEntry,
  type ChosenPlayer,
  type Page,
} from './cricket-ui';

type LegacyEntry = {
  id: string;
  body: { title: string; detail: string; teamName?: string; competition?: string };
  createdAt: string;
};

export function DreamXI({ token }: { token: string }) {
  return (
    <CricketTheme>
      <DreamXIContent token={token} />
    </CricketTheme>
  );
}
function DreamXIContent({ token }: { token: string }) {
  const [category, setCategory] = useState('');
  const [tournament, setTournament] = useState<Tournament | null>(null);
  const [season, setSeason] = useState<Season | null>(null);
  const [eventId, setEventId] = useState('');
  const [participationId, setParticipationId] = useState('');
  const [teamName, setTeamName] = useState('');
  const [chosen, setChosen] = useState<ChosenPlayer[]>([]);
  const [captain, setCaptain] = useState('');
  const [vice, setVice] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [legacyError, setLegacyError] = useState('');
  const [legacyBusy, setLegacyBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  const historySearch = useSearch();
  const squadSearch = useSearch();
  const filters = usePlayerFilters();
  useEffect(() => {
    squadSearch.setPage(1);
  }, [filters.nationality, filters.role]);
  const activeEvents = useRemote<Page<DreamEvent>>(
    season ? query('/cricket/events', { seasonId: season.id, size: 100 }) : '',
    '',
    revision,
    true,
  );
  const events = activeEvents.data?.items ?? [];
  const squad = useRemote<Page<SquadMember>>(
    participationId
      ? query('/cricket/squads', {
          participationId,
          q: squadSearch.q,
          nationality: filters.nationality.trim(),
          role: filters.role,
          page: squadSearch.page,
          size: 30,
        })
      : '',
    '',
    revision,
    true,
  );
  const previous = useRemote<Page<DreamEntry>>(
    token ? query('/cricket/entries', { page: historySearch.page, size: 10 }) : '',
    token,
    revision,
    true,
  );
  const legacy = useRemote<LegacyEntry[]>(
    token ? '/community/mine?kind=dream' : '',
    token,
  );
  const currentEntry = useRemote<Page<DreamEntry>>(
    token && eventId ? query('/cricket/entries', { eventId, size: 1 }) : '',
    token,
    revision,
    true,
  );
  const entry = currentEntry.data?.items[0];
  const seasonId = season?.id ?? '';
  const [selectedEvent, setSelectedEvent] = useState<DreamEvent | null>(null);
  const selectedStatus = useRemote<DreamEvent>(
    eventId ? '/cricket/events/' + eventId : '',
    '',
    revision,
    true,
  );
  const event = selectedStatus.error ? undefined : (selectedStatus.data ?? undefined);
  const eventTeams =
    event?.teams.filter(
      (row) => !row.participation.removedAt && !row.participation.team.archivedAt,
    ) ?? [];
  const validTeam =
    !eventId || eventTeams.some((row) => row.participationId === participationId);
  const open =
    !!event &&
    new Date(event.deadline).getTime() > Date.now() &&
    event.status === 'PUBLISHED';
  const activeEntry = token && eventId ? entry : undefined;
  useEffect(() => {
    setParticipationId('');
    setTeamName('');
    setChosen([]);
    setCaptain('');
    setVice('');
    setError('');
    setMessage('');
  }, [seasonId, eventId]);
  useEffect(() => {
    squadSearch.setPage(1);
    squadSearch.setSearch('');
  }, [participationId]);
  useEffect(() => {
    if (eventId && selectedStatus.error)
      setError(
        'This event is no longer available. Select another published event or view your saved entries.',
      );
  }, [eventId, selectedStatus.error]);
  function chooseEvent(id: string, row?: DreamEvent) {
    setEventId(id);
    setSelectedEvent(row ?? null);
  }
  function removePlayer(id: string) {
    setChosen((items) => items.filter((person) => person.playerId !== id));
    if (captain === id) setCaptain('');
    if (vice === id) setVice('');
  }
  function selectPlayer(member: SquadMember) {
    if (chosen.some((person) => person.playerId === member.playerId))
      return removePlayer(member.playerId);
    if (
      !event ||
      chosen.length >= event.maxPlayers ||
      member.player.availability !== 'AVAILABLE' ||
      !validTeam
    )
      return;
    if (
      chosen.filter((person) => person.participationId === member.participationId)
        .length >= event.maxPerTeam
    )
      return;
    setChosen((items) => [
      ...items,
      {
        playerId: member.playerId,
        participationId: member.participationId,
        teamId: member.participation.team.id,
        teamName: member.participation.team.name,
        name: member.player.name,
        role: member.player.role,
        nationality: member.player.nationality,
        photoUrl: member.player.photoUrl,
      },
    ]);
  }
  const canSubmit = !!(
    token &&
    event &&
    open &&
    chosen.every((person) =>
      eventTeams.some((row) => row.participationId === person.participationId),
    ) &&
    !busy &&
    chosen.length >= event.minPlayers &&
    chosen.length <= event.maxPlayers &&
    (!event.requireCaptain || captain) &&
    (!event.requireVice || vice) &&
    (!captain || chosen.some((person) => person.playerId === captain)) &&
    (!vice || chosen.some((person) => person.playerId === vice)) &&
    (!captain || captain !== vice)
  );
  async function submit() {
    if (!canSubmit || !event) return;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await request('/cricket/entries', token, 'POST', {
        eventId: event.id,
        playerIds: chosen.map((person) => person.playerId),
        captainId: captain || null,
        viceCaptainId: vice || null,
      });
      setMessage('Your Dream XI entry has been saved.');
      setRevision((value) => value + 1);
    } catch (error) {
      setError(errorText(error));
      squad.refresh();
      selectedStatus.refresh();
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="column cricket-content">
      <section className="panel inner cricket-panel">
        <div className="section-head">
          <h2>Build your Dream XI</h2>
          <button
            type="button"
            className="secondary"
            onClick={() => setRevision((value) => value + 1)}
          >
            Refresh catalogue
          </button>
        </div>
        <p className="muted">
          Choose a tournament, season and published event. Switch between the event's
          participating teams to build your squad.
        </p>
        <div className="cricket-form-grid">
          <SelectOptions
            label="Category"
            values={categoryLabels}
            empty
            value={category}
            onChange={(value) => {
              setCategory(value);
              setTournament(null);
              setSeason(null);
              chooseEvent('');
            }}
          />
          <TournamentPicker
            path="/cricket/tournaments"
            category={category}
            value={tournament?.id ?? ''}
            selectedLabel={tournament?.name}
            revision={revision}
            live
            onChange={(_id, row) => {
              setTournament(row ?? null);
              setSeason(null);
              chooseEvent('');
            }}
          />
          <SeasonPicker
            path={
              tournament ? query('/cricket/seasons', { tournamentId: tournament.id }) : ''
            }
            value={seasonId}
            selectedLabel={season?.name}
            revision={revision}
            live
            onChange={(_id, row) => {
              setSeason(row ?? null);
              chooseEvent('');
            }}
          />
          <RemotePicker<DreamEvent>
            path={season ? query('/cricket/events', { seasonId }) : ''}
            label="Published event"
            value={eventId}
            selectedLabel={selectedEvent?.name}
            revision={revision}
            live
            name={(row) => row.name + ' · ' + timeLabel(row.deadline)}
            onChange={chooseEvent}
          />
        </div>
        {tournament && (
          <div className="cricket-inline">
            <Logo url={tournament.logoUrl} label={tournament.shortName} />
            <span>
              <b>{tournament.name}</b>
              <small>{categoryLabels[tournament.category]}</small>
            </span>
          </div>
        )}
        {season && !activeEvents.loading && !activeEvents.error && !events.length && (
          <p className="notice">
            No open Dream XI events in this season yet. You can browse participating
            squads below.
          </p>
        )}
        {eventId && <RemoteState state={selectedStatus} />}
        {event && (
          <div className="cricket-event-summary">
            <div className="section-head">
              <h3>{event.name}</h3>
              <Status status={eventStatusLabels[event.status]} />
            </div>
            {event.description && <p>{event.description}</p>}
            <div className="cricket-rule-grid">
              <span>
                <small>Players</small>
                <b>
                  {event.minPlayers === event.maxPlayers
                    ? event.maxPlayers
                    : event.minPlayers + '–' + event.maxPlayers}
                </b>
              </span>
              <span>
                <small>Maximum per team</small>
                <b>{event.maxPerTeam}</b>
              </span>
              <span>
                <small>Deadline</small>
                <b>{timeLabel(event.deadline)}</b>
              </span>
            </div>
            <div className="cricket-team-logos">
              {eventTeams.map((row) => (
                <div className="cricket-inline" key={row.participationId}>
                  <Logo
                    url={row.participation.team.logoUrl}
                    label={row.participation.team.shortName}
                  />
                  <small>{row.participation.team.name}</small>
                </div>
              ))}
            </div>
          </div>
        )}
        {season &&
          (eventId ? (
            <label>
              Team
              <select
                value={participationId}
                disabled={!event}
                onChange={(e) => {
                  setParticipationId(e.target.value);
                  setTeamName(
                    eventTeams.find((row) => row.participationId === e.target.value)
                      ?.participation.team.name ?? '',
                  );
                }}
              >
                <option value="">Select a team</option>
                {eventTeams.map((row) => (
                  <option key={row.participationId} value={row.participationId}>
                    {row.participation.team.name}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <RemotePicker<Participation>
              path={query('/cricket/participations', { seasonId })}
              label="Team"
              value={participationId}
              selectedLabel={teamName}
              name={(row) => row.team.name}
              image={(row) => row.team.logoUrl}
              revision={revision}
              live
              onChange={(id, row) => {
                setParticipationId(id);
                setTeamName(row?.team.name ?? '');
              }}
            />
          ))}
        {participationId && validTeam && (
          <div className="cricket-squad">
            <div className="section-head">
              <h3>{teamName} squad</h3>
              {event && (
                <b>
                  {chosen.length}/{event.maxPlayers} selected
                </b>
              )}
            </div>
            <input
              type="search"
              aria-label="Search squad players"
              placeholder="Search players"
              value={squadSearch.search}
              onChange={(e) => squadSearch.setSearch(e.target.value)}
            />
            <PlayerFilters filters={filters} />
            <RemoteState state={squad} empty={!squad.data?.items.length}>
              <div className="cricket-player-grid">
                {squad.data?.items.map((row) => {
                  const player = row.player;
                  const selected = chosen.some((person) => person.playerId === player.id);
                  const full =
                    !!event &&
                    (chosen.length >= event.maxPlayers ||
                      chosen.filter(
                        (person) => person.participationId === row.participationId,
                      ).length >= event.maxPerTeam);
                  return (
                    <label
                      key={row.id}
                      className={'cricket-player-card' + (selected ? ' chosen' : '')}
                    >
                      <Logo photo url={player.photoUrl} label={player.name} />
                      <span>
                        <b>{player.name}</b>
                        <small>
                          {roleLabels[player.role]} · {player.nationality}
                        </small>
                        <small>{availabilityLabels[player.availability]}</small>
                      </span>
                      {event && (
                        <input
                          type="checkbox"
                          aria-label={'Select ' + player.name}
                          checked={selected}
                          disabled={
                            !selected &&
                            (!open || full || player.availability !== 'AVAILABLE')
                          }
                          onChange={() => selectPlayer(row)}
                        />
                      )}
                    </label>
                  );
                })}
              </div>
            </RemoteState>
            <PageButtons data={squad.data} onPage={squadSearch.setPage} />
          </div>
        )}
        {event && (
          <div className="cricket-selected">
            <div className="section-head">
              <h3>
                Your selection ({chosen.length}/{event.maxPlayers})
              </h3>
              {activeEntry && open && (
                <button
                  type="button"
                  className="secondary"
                  onClick={() => {
                    setChosen(activeEntry.snapshot.players);
                    setCaptain(activeEntry.snapshot.captainId ?? '');
                    setVice(activeEntry.snapshot.viceCaptainId ?? '');
                  }}
                >
                  Load saved entry
                </button>
              )}
            </div>
            {!chosen.length && (
              <p className="muted">Select eligible players from the event teams.</p>
            )}
            {chosen.map((person) => (
              <div className="cricket-inline cricket-selection-row" key={person.playerId}>
                <Logo photo url={person.photoUrl} label={person.name} />
                <span>
                  <b>{person.name}</b>
                  <small>
                    {person.teamName} · {roleLabels[person.role]}
                  </small>
                </span>
                <button
                  type="button"
                  className="secondary"
                  onClick={() => removePlayer(person.playerId)}
                >
                  Remove
                </button>
              </div>
            ))}
            <div className="cricket-form-grid">
              {event.requireCaptain && (
                <label>
                  Captain
                  <select value={captain} onChange={(e) => setCaptain(e.target.value)}>
                    <option value="">Select captain</option>
                    {chosen
                      .filter((person) => person.playerId !== vice)
                      .map((person) => (
                        <option value={person.playerId} key={person.playerId}>
                          {person.name}
                        </option>
                      ))}
                  </select>
                </label>
              )}
              {event.requireVice && (
                <label>
                  Vice-captain
                  <select value={vice} onChange={(e) => setVice(e.target.value)}>
                    <option value="">Select vice-captain</option>
                    {chosen
                      .filter((person) => person.playerId !== captain)
                      .map((person) => (
                        <option value={person.playerId} key={person.playerId}>
                          {person.name}
                        </option>
                      ))}
                  </select>
                </label>
              )}
            </div>
            {!token && (
              <p className="muted">Sign in from your profile to submit an entry.</p>
            )}
            {activeEntry && (
              <p className="muted">
                One entry per event. Submitting before the deadline updates your saved
                entry.
              </p>
            )}
            <button
              className="primary"
              type="button"
              disabled={!canSubmit}
              onClick={() => void submit()}
            >
              {busy ? 'Saving…' : activeEntry ? 'Update Dream XI' : 'Submit Dream XI'}
            </button>
          </div>
        )}
        {message && (
          <p role="status" className="notice">
            {message}
          </p>
        )}
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
      </section>
      {token && (
        <section className="panel inner cricket-panel">
          <h2>My Dream XI entries</h2>
          <RemoteState state={previous} empty={!previous.data?.items.length}>
            {previous.data?.items.map((entry) => (
              <details key={entry.id} className="cricket-entry">
                <summary>
                  <span>
                    <b>{entry.snapshot.eventName}</b>
                    <small>
                      {entry.snapshot.tournamentName} · {entry.snapshot.seasonName}
                    </small>
                  </span>
                  <Status status={eventStatusLabels[entry.event.status]} />
                  <b>{entry.points === null ? 'Pending' : '+' + entry.points + ' pts'}</b>
                </summary>
                <p className="muted">Saved {timeLabel(entry.updatedAt)}</p>
                <EntryPlayers entry={entry} />
              </details>
            ))}
          </RemoteState>
          <PageButtons data={previous.data} onPage={historySearch.setPage} />
          {!!legacy.data?.length && (
            <>
              <h3>Previous Dream XI teams</h3>
              {legacy.data.map((item) => (
                <details className="cricket-entry" key={item.id}>
                  <summary>{item.body.title}</summary>
                  <p>
                    {item.body.teamName} {item.body.competition}
                  </p>
                  <p>{item.body.detail}</p>
                  <button
                    type="button"
                    className="secondary cricket-danger"
                    disabled={legacyBusy}
                    onClick={async () => {
                      if (!window.confirm('Delete this previously saved Dream XI team?'))
                        return;
                      setLegacyBusy(true);
                      setLegacyError('');
                      try {
                        await request('/community/items/' + item.id, token, 'DELETE');
                        legacy.refresh();
                      } catch (error) {
                        setLegacyError(errorText(error));
                      } finally {
                        setLegacyBusy(false);
                      }
                    }}
                  >
                    Delete old team
                  </button>
                </details>
              ))}
            </>
          )}
          {legacy.error && <RemoteState state={legacy} />}
          {legacyError && (
            <p role="alert" className="error">
              {legacyError}
            </p>
          )}
        </section>
      )}
    </div>
  );
}
