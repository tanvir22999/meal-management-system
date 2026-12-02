import { config, assertConfig } from './config/env.js';
import { pool } from './config/db.js';
import { createApp } from './app.js';
import { archiveAllPastMonths } from './services/archiveService.js';

try {
  assertConfig();
} catch (err) {
  console.error(`\n[config] ${err.message}\n`);
  process.exit(1);
}

try {
  await pool.query('SELECT 1');
  console.log(`[db] Connected to MySQL ${config.db.host}:${config.db.port}/${config.db.database}`);
  const archived = await archiveAllPastMonths();
  if (archived.length) console.log(`[archive] Created snapshots for: ${archived.join(', ')}`);
} catch (err) {
  console.error(`\n[db] Cannot reach MySQL (${err.code || err.message}).`);
  console.error('     Check DB_* values in backend/.env and that you ran: npm run db:init\n');
  process.exit(1);
}

const app = createApp();
app.listen(config.port, () => console.log(`[api] MMS API listening on http://localhost:${config.port}`));
