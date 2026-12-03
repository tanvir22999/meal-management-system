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
  console.error('\n[db] Database connection/startup failed.');
  console.error('[db] Diagnostic details:', {
    code: err.code,
    errno: err.errno,
    sqlState: err.sqlState,
    message: err.message,
    causeCode: err.cause?.code,
    causeMessage: err.cause?.message,
  });
  process.exit(1);
}
const app = createApp();
app.listen(config.port, () => console.log(`[api] MMS API listening on http://localhost:${config.port}`));
