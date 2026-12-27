import { config } from 'dotenv';
import { resolve } from 'node:path';

// Render and Docker inject real environment variables. For a direct local npm
// startup, also read the monorepo .env even if the API starts from apps/api.
config({
  path: [resolve(process.cwd(), '.env'), resolve(__dirname, '../../../.env')],
  override: false,
});
