import jwt from 'jsonwebtoken';
import { config } from '../config/env.js';
import { pool } from '../config/db.js';
import { unauthorized, asyncHandler } from '../utils/httpError.js';

export function signToken(user) {
  return jwt.sign({ sub: String(user.id) }, config.jwtSecret, {
    algorithm: 'HS256',
    expiresIn: config.jwtExpiresIn,
  });
}

/** JWT middleware: 401 when the token is missing, malformed, tampered with or expired. */
export const requireAuth = asyncHandler(async (req, _res, next) => {
  const header = req.headers.authorization || '';
  const [scheme, token] = header.split(' ');
  if (scheme !== 'Bearer' || !token) throw unauthorized('Authentication required. Please log in.');

  let payload;
  try {
    payload = jwt.verify(token, config.jwtSecret, { algorithms: ['HS256'] });
  } catch {
    throw unauthorized('Invalid or expired token. Please log in again.');
  }

  const [rows] = await pool.query('SELECT id, name, email, created_at FROM users WHERE id = ?', [Number(payload.sub)]);
  if (!rows.length) throw unauthorized('Account no longer exists.');
  req.user = { id: rows[0].id, name: rows[0].name, email: rows[0].email, createdAt: rows[0].created_at };
  next();
});
