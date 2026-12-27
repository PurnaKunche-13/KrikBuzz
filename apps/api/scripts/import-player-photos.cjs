// Run from the API workspace with a trusted Sportmonks player export.
const fs = require('node:fs');
const { PrismaClient } = require('@prisma/client');
const { runtimeDatabaseUrl } = require('./database-urls.cjs');
const normalize = (value) => String(value || '').trim().replace(/\s+/g, ' ').toLowerCase();
const key = (name, country) => JSON.stringify([normalize(name), normalize(country)]);

async function main() {
  const file = process.argv[2];
  if (!file) throw new Error('Usage: node scripts/import-player-photos.cjs players.json [--apply]');
  const input = JSON.parse(fs.readFileSync(file, 'utf8'));
  const rows = Array.isArray(input) ? input : input.data;
  if (!Array.isArray(rows)) throw new Error('Expected an array or Sportmonks data array');
  const index = new Map();
  for (const row of rows) {
    const name = row.fullname || row.name;
    const country = row.country?.name || row.nationality;
    if (!name || typeof country !== 'string' || !country.trim()) continue;
    const id = key(name, country);
    const url = row.image_path || row.photoUrl;
    const previous = index.get(id) || [];
    previous.push(url);
    index.set(id, previous);
  }
  const db = new PrismaClient({
    datasourceUrl: runtimeDatabaseUrl(process.env.DATABASE_URL),
  });
  try {
    const players = await db.cricketPlayer.findMany({ where: { photoUrl: '', archivedAt: null } });
    let matched = 0;
    let updated = 0;
    for (const player of players) {
      const urls = index.get(key(player.name, player.nationality));
      if (!urls || urls.length !== 1 || typeof urls[0] !== 'string') continue;
      let url;
      try { url = new URL(urls[0]); } catch { continue; }
      if (url.protocol !== 'https:' || url.username || url.password || urls[0].length > 2000) continue;
      matched++;
      if (process.argv.includes('--apply')) {
        const result = await db.cricketPlayer.updateMany({
          where: { id: player.id, photoUrl: '', archivedAt: null },
          data: { photoUrl: urls[0] },
        });
        updated += result.count;
      }
    }
    console.log({ missing: players.length, matched, updated, dryRun: !process.argv.includes('--apply') });
  } finally {
    await db.$disconnect();
  }
}
main().catch((error) => { console.error(error.message); process.exitCode = 1; });
