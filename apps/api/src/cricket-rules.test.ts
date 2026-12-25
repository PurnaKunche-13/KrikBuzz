import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  eventInput,
  tournamentInput,
  validateEntry,
  eventIsOpen,
  eventCanScore,
  type EligiblePlayer,
} from './cricket-rules';

const rules = {
  minPlayers: 2,
  maxPlayers: 3,
  maxPerTeam: 1,
  requireCaptain: true,
  requireVice: true,
};
const roster: EligiblePlayer[] = [
  {
    playerId: 'a',
    teamId: 'A',
    participationId: 'pa',
    teamName: 'A',
    name: 'One',
    role: 'BATTER',
    nationality: 'India',
    photoUrl: '',
  },
  {
    playerId: 'b',
    teamId: 'B',
    participationId: 'pb',
    teamName: 'B',
    name: 'Two',
    role: 'BOWLER',
    nationality: 'Sri Lanka',
    photoUrl: '',
  },
  {
    playerId: 'c',
    teamId: 'A',
    participationId: 'pa',
    teamName: 'A',
    name: 'Three',
    role: 'BATTER',
    nationality: 'India',
    photoUrl: '',
  },
];
const entry = {
  eventId: 'event',
  playerIds: ['a', 'b'],
  captainId: 'a',
  viceCaptainId: 'b',
};
test('valid entry is scoped to registered eligible players; original player identities are retained', () => {
  assert.deepEqual(validateEntry(rules, entry, roster), roster.slice(0, 2));
  assert.throws(
    () =>
      validateEntry(
        rules,
        { ...entry, playerIds: ['a', 'c'], viceCaptainId: 'c' },
        roster,
      ),
    /Too many players/,
  );
  assert.throws(
    () =>
      validateEntry(
        rules,
        { ...entry, playerIds: ['a', 'x'], viceCaptainId: 'x' },
        roster,
      ),
    /no longer eligible/,
  );
  assert.throws(
    () => validateEntry(rules, { ...entry, playerIds: ['a', 'a'] }, roster),
    /distinct/,
  );
  assert.throws(
    () => validateEntry(rules, { ...entry, viceCaptainId: 'a' }, roster),
    /different/,
  );
  assert.throws(
    () => validateEntry(rules, { ...entry, captainId: null }, roster),
    /required/,
  );
  assert.throws(
    () =>
      validateEntry(rules, entry, [...roster, { ...roster[0], participationId: 'pb' }]),
    /no longer eligible/,
  );
});
test('event rules reject impossible selection limits and invalid dates', () => {
  const event = {
    name: 'Event',
    seasonId: 's',
    participationIds: ['a', 'b'],
    deadline: '2027-05-01T12:00:00.000Z',
    ...rules,
  };
  assert.equal(eventInput.safeParse(event).success, true);
  assert.equal(eventInput.safeParse({ ...event, minPlayers: 4 }).success, false);
  assert.equal(
    eventInput.safeParse({ ...event, participationIds: ['a', 'a'] }).success,
    false,
  );
  const tournament = {
    name: 'T',
    shortName: 'T',
    category: 'FRANCHISE',
    format: 'T20',
    startDate: '2027-02-30',
  };
  assert.equal(tournamentInput.safeParse(tournament).success, false);
  assert.equal(
    tournamentInput.safeParse({
      ...tournament,
      startDate: '2027-02-28',
      endDate: '2027-02-27',
    }).success,
    false,
  );
  assert.equal(
    tournamentInput.safeParse({
      ...tournament,
      startDate: null,
      logoUrl: 'javascript:alert(1)',
    }).success,
    false,
  );
});
test('deadline closes entries exactly at cutoff and allows scoring only when locked or expired', () => {
  const now = new Date('2027-01-01T00:00:00Z');
  assert.equal(eventIsOpen({ status: 'PUBLISHED', deadline: now }, now), false);
  assert.equal(eventCanScore({ status: 'PUBLISHED', deadline: now }, now), true);
  assert.equal(
    eventCanScore({ status: 'LOCKED', deadline: new Date(+now + 1000) }, now),
    true,
  );
  assert.equal(
    eventIsOpen({ status: 'LOCKED', deadline: new Date(+now + 1000) }, now),
    false,
  );
  assert.equal(eventCanScore({ status: 'RESULTS', deadline: now }, now), false);
  assert.equal(eventCanScore({ status: 'CANCELLED', deadline: now }, now), false);
});
