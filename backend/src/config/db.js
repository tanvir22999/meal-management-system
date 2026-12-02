import mysql from 'mysql2/promise';
import { config } from './env.js';

// Money columns come back as strings (never floats) and DATE columns as 'YYYY-MM-DD' strings.
export const pool = mysql.createPool({
  ...config.db,
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
  decimalNumbers: false,
  dateStrings: true,
  charset: 'utf8mb4',
});

/**
 * Run `fn(conn)` inside a transaction. Commits on success, rolls back on any error.
 * Used for every financial write so the write and the recalculation are atomic.
 */
export async function withTransaction(fn) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const result = await fn(conn);
    await conn.commit();
    return result;
  } catch (err) {
    try {
      await conn.rollback();
    } catch {
      /* ignore rollback failure */
    }
    throw err;
  } finally {
    conn.release();
  }
}
