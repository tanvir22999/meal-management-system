import bcrypt from 'bcryptjs';
import { pool } from '../config/db.js';
import { config } from '../config/env.js';
import { validateRegistration } from '../utils/validators.js';
import { HttpError, badRequest } from '../utils/httpError.js';

export const MIN_ADMIN_PASSWORD = 10;

/**
 * One-time bootstrap of the FIRST administrator (used by `npm run admin:create`).
 * - Refuses if any ADMIN already exists (unless `additional: true` is passed deliberately).
 * - A named MySQL lock makes two simultaneous runs unable to both succeed.
 * - The password is bcrypt-hashed; the plaintext is never stored or logged.
 */
export async function createInitialAdmin({ name, email, password, additional = false }) {
  const clean = validateRegistration({ name, email, password });
  if (clean.password.length < MIN_ADMIN_PASSWORD) {
    throw badRequest('Validation failed', { password: `Admin passwords must be at least ${MIN_ADMIN_PASSWORD} characters.` });
  }

  const conn = await pool.getConnection();
  try {
    const [[lock]] = await conn.query("SELECT GET_LOCK('mms_create_admin', 10) AS got");
    if (lock.got !== 1) throw new HttpError(409, 'Another admin bootstrap is in progress. Try again.');
    try {
      const [[{ n }]] = await conn.query("SELECT COUNT(*) AS n FROM users WHERE role = 'ADMIN'");
      if (n > 0 && !additional) {
        throw new HttpError(409, 'An administrator already exists. Initial admin creation is a one-time operation. Use the admin panel for members.');
      }
      const [dup] = await conn.query('SELECT id FROM users WHERE email = ?', [clean.email]);
      if (dup.length) throw new HttpError(409, 'A user with this email already exists.');

      const hash = await bcrypt.hash(clean.password, config.bcryptRounds);
      const [result] = await conn.query(
        "INSERT INTO users (name, email, password_hash, role, is_active) VALUES (?, ?, ?, 'ADMIN', 1)",
        [clean.name, clean.email, hash]
      );
      return { id: result.insertId, name: clean.name, email: clean.email, role: 'ADMIN' };
    } finally {
      await conn.query("SELECT RELEASE_LOCK('mms_create_admin')");
    }
  } finally {
    conn.release();
  }
}
