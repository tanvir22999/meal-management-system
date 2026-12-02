// Applies every database/migrations/*.sql file in name order.
// All migrations are idempotent and non-destructive, so this is safe to re-run.
//   npm run db:migrate
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mysql from 'mysql2/promise';
import { config } from '../src/config/env.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const DIR = path.resolve(here, '../../database/migrations');

export async function applyMigrations({ dbName = config.db.database } = {}) {
  const files = (await fs.readdir(DIR)).filter((f) => f.endsWith('.sql')).sort();
  const connection = await mysql.createConnection({ ...config.db, database: dbName, multipleStatements: true });
  try {
    for (const file of files) {
      await connection.query(await fs.readFile(path.join(DIR, file), 'utf8'));
    }
  } finally {
    await connection.end();
  }
  return files;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  applyMigrations()
    .then((files) => console.log(`[migrate] Applied (idempotent): ${files.join(', ')}`))
    .catch((err) => {
      console.error('[migrate] Failed:', err.message);
      process.exit(1);
    });
}
