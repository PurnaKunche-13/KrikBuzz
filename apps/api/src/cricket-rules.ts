import { BadRequestException } from '@nestjs/common';
import { z } from 'zod';

export const categories = ['INTERNATIONAL', 'FRANCHISE', 'WOMEN', 'DOMESTIC'] as const;
export const formats = ['T20', 'ODI', 'TEST', 'T10', 'HUNDRED'] as const;
export const roles = ['BATTER', 'BOWLER', 'ALL_ROUNDER', 'WICKETKEEPER'] as const;
export const availability = ['AVAILABLE', 'INJURED', 'UNAVAILABLE'] as const;
export const seasonStatuses = ['UPCOMING', 'ACTIVE', 'COMPLETED'] as const;
export const eventStatuses = [
  'DRAFT',
  'PUBLISHED',
  'LOCKED',
  'RESULTS',
  'CANCELLED',
] as const;

export const identifier = z.string().trim().min(1).max(120);
const name = z.string().trim().min(1).max(150);
const shortName = z.string().trim().min(1).max(40);
const image = z
  .string()
  .trim()
  .max(2048)
  .refine(
    (value) =>
      !value ||
      /^\/reward-images\/[a-f0-9]{64}\.webp$/.test(value) ||
      /^https:\/\//i.test(value),
    'Use an uploaded image or an HTTPS image URL',
  );
const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a calendar date (YYYY-MM-DD)')
  .refine((value) => {
    const parsed = new Date(value + 'T00:00:00.000Z');
    return !Number.isNaN(+parsed) && parsed.toISOString().slice(0, 10) === value;
  }, 'Invalid calendar date')
  .transform((value) => new Date(value + 'T00:00:00.000Z'));
const timestamp = z
  .string()
  .datetime({ offset: true })
  .transform((value) => new Date(value));
export const tournamentInput = z
  .object({
    name,
    shortName,
    category: z.enum(categories),
    format: z.enum(formats),
    logoUrl: image.default(''),
    active: z.boolean().default(true),
    startDate: date.nullable().default(null),
    endDate: date.nullable().default(null),
  })
  .refine(
    (v) => !v.startDate || !v.endDate || v.endDate >= v.startDate,
    'End date must not precede start date',
  );
export const seasonInput = z
  .object({
    tournamentId: identifier,
    year: z.number().int().min(1800).max(2200),
    name: shortName,
    startDate: date,
    endDate: date,
    status: z.enum(seasonStatuses),
  })
  .refine((v) => v.endDate >= v.startDate, 'End date must not precede start date');
export const teamInput = z.object({
  name,
  shortName,
  country: name,
  logoUrl: image.default(''),
});
export const playerInput = z.object({
  name,
  nationality: name,
  role: z.enum(roles),
  photoUrl: image.default(''),
  availability: z.enum(availability).default('AVAILABLE'),
});
const uniqueIds = (max: number) =>
  z
    .array(identifier)
    .min(1)
    .max(max)
    .refine(
      (values) => new Set(values).size === values.length,
      'Duplicate selections are not allowed',
    );
export const eventInput = z
  .object({
    seasonId: identifier,
    name,
    description: z.string().trim().max(2000).default(''),
    participationIds: uniqueIds(24),
    minPlayers: z.number().int().min(1).max(11).default(11),
    maxPlayers: z.number().int().min(1).max(11).default(11),
    maxPerTeam: z.number().int().min(1).max(11).default(11),
    requireCaptain: z.boolean().default(true),
    requireVice: z.boolean().default(true),
    deadline: timestamp,
  })
  .superRefine((v, ctx) => {
    if (v.minPlayers > v.maxPlayers || v.maxPerTeam > v.maxPlayers)
      ctx.addIssue({
        code: 'custom',
        message:
          'Minimum players and maximum per team must not exceed the maximum players',
      });
    if (v.maxPerTeam * v.participationIds.length < v.minPlayers)
      ctx.addIssue({
        code: 'custom',
        message: 'Selected teams cannot satisfy the player limit',
      });
    if (v.minPlayers < Number(v.requireCaptain) + Number(v.requireVice))
      ctx.addIssue({
        code: 'custom',
        message: 'Player minimum must accommodate the required captain and vice-captain',
      });
  });
export const entryInput = z.object({
  eventId: identifier,
  playerIds: uniqueIds(11),
  captainId: identifier.nullable().default(null),
  viceCaptainId: identifier.nullable().default(null),
});
export const listInput = z.object({
  q: z.string().trim().max(150).default(''),
  page: z.coerce.number().int().min(1).max(100000).default(1),
  size: z.coerce.number().int().min(1).max(100).default(25),
  category: z.enum(categories).optional(),
  nationality: z.string().trim().max(150).optional(),
  role: z.enum(roles).optional(),
  tournamentId: identifier.optional(),
  seasonId: identifier.optional(),
  teamId: identifier.optional(),
  participationId: identifier.optional(),
  eventId: identifier.optional(),
  status: z.string().max(40).optional(),
  history: z.enum(['true', 'false']).default('false'),
});
export type ListInput = z.infer<typeof listInput>;
export type EntryInput = z.infer<typeof entryInput>;
export type EligiblePlayer = {
  playerId: string;
  participationId: string;
  teamId: string;
  teamName: string;
  name: string;
  role: string;
  nationality: string;
  photoUrl: string;
};

export function validateEntry(
  rules: {
    minPlayers: number;
    maxPlayers: number;
    maxPerTeam: number;
    requireCaptain: boolean;
    requireVice: boolean;
  },
  input: EntryInput,
  eligible: EligiblePlayer[],
) {
  const fail = (message: string): never => {
    throw new BadRequestException(message);
  };
  const { playerIds, captainId, viceCaptainId } = input;
  if (
    playerIds.length < rules.minPlayers ||
    playerIds.length > rules.maxPlayers ||
    new Set(playerIds).size !== playerIds.length
  )
    fail(
      'Select ' +
        rules.minPlayers +
        '–' +
        rules.maxPlayers +
        ' distinct eligible players',
    );
  const chosen = playerIds.map((id) => {
    const matches = eligible.filter((player) => player.playerId === id);
    if (matches.length !== 1)
      return fail('A selected player is no longer eligible; refresh the squad');
    return matches[0];
  });
  const counts = new Map<string, number>();
  for (const row of chosen) {
    const count = (counts.get(row.participationId) || 0) + 1;
    if (count > rules.maxPerTeam) fail('Too many players from ' + row.teamName);
    counts.set(row.participationId, count);
  }
  if ((rules.requireCaptain && !captainId) || (rules.requireVice && !viceCaptainId))
    fail('Choose the required captain and vice-captain');
  if (
    (captainId && !playerIds.includes(captainId)) ||
    (viceCaptainId && !playerIds.includes(viceCaptainId))
  )
    fail('Captain and vice-captain must be selected players');
  if (captainId && captainId === viceCaptainId)
    fail('Captain and vice-captain must be different');
  return chosen;
}

export function eventIsOpen(event: { status: string; deadline: Date }, now = new Date()) {
  return event.status === 'PUBLISHED' && event.deadline > now;
}
export function eventCanScore(
  event: { status: string; deadline: Date },
  now = new Date(),
) {
  return (
    event.status === 'LOCKED' || (event.status === 'PUBLISHED' && event.deadline <= now)
  );
}
