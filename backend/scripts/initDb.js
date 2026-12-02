// Creates the database from ../../database/database.sql (schema + sample data).
//   npm run db:init     -> safe to re-run (CREATE IF NOT EXISTS / INSERT IGNORE)
//   npm run db:reset    -> DROPs the database first, then recreates it
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mysql from 'mysql2/promise';
import { config } from '../src/config/env.js';
import { applyMigrations } from './migrate.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const SQL_FILE = path.resolve(here, '../../database/database.sql');

export async function initDatabase({ reset = false, dbName = config.db.database } = {}) {
  const { database: _ignored, ...conn } = config.db;
  const connection = await mysql.createConnection({ ...conn, multipleStatements: true });
  try {
    let sql = await fs.readFile(SQL_FILE, 'utf8');
    sql = sql.replace(/\bmeal_management\b/g, dbName);
    if (reset) await connection.query(`DROP DATABASE IF EXISTS \`${dbName}\``);
    await connection.query(sql);
  } finally {
    await connection.end();
  }
  // Upgrades databases created before the role columns existed (no-op otherwise).
  await applyMigrations({ dbName });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const reset = process.argv.includes('--reset');
  initDatabase({ reset })
    .then(() => console.log(`[db] ${reset ? 'Reset and initialised' : 'Initialised'} database "${config.db.database}".`))
    .catch((err) => {
      console.error('[db] Failed:', err.message);
      process.exit(1);
    });
}
