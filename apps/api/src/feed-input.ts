import { z } from 'zod';
const positive = z.number().int().positive().safe();
const team = z.object({ name: z.string().trim().min(1).max(150) }).passthrough();
const row = z
  .object({
    team_id: positive,
    inning: positive,
    score: z.number().int().nonnegative(),
    wickets: z.number().int().min(0).max(10),
    overs: z
      .union([z.string(), z.number()])
      .refine((v) => /^\d+(\.[0-5])?$/.test(String(v))),
  })
  .passthrough();
export const pushSchema = z.object({
  revision: positive,
  fixture: z
    .object({
      id: positive,
      localteam_id: positive,
      visitorteam_id: positive,
      localteam: team,
      visitorteam: team,
      live: z.boolean(),
      status: z.string().min(1),
      runs: z.array(row).min(1),
      balls: z.array(
        z
          .object({
            id: positive,
            ball: z.union([z.number(), z.string()]),
            score: z.object({ name: z.string().min(1) }).passthrough(),
          })
          .passthrough(),
      ),
      batting: z.array(z.record(z.any())),
      bowling: z.array(z.record(z.any())),
      lineup: z.array(z.record(z.any())),
      scoreboards: z.array(z.record(z.any())),
    })
    .passthrough()
    .refine(
      (f) =>
        f.localteam_id !== f.visitorteam_id &&
        f.runs.every((r) => [f.localteam_id, f.visitorteam_id].includes(r.team_id)) &&
        new Set(f.runs.map((r) => r.inning)).size === f.runs.length,
    ),
});
