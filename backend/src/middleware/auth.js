import jwt from 'jsonwebtoken';
import { config } from '../config/env.js';
import { pool } from '../config/db.js';
import { unauthorized, forbidden, asyncHandler } from '../utils/httpError.js';

export const ROLES = Object.freeze({ ADMIN: 'ADMIN', MEMBER: 'MEMBER' });

/** The token carries the user id and role; the role is informational - the database is the authority. */
export function signToken(user) {
  return jwt.sign({ sub: String(user.id), role: user.role || ROLES.MEMBER }, config.jwtSecret, {
    algorithm: 'HS256',
    expiresIn: config.jwtExpiresIn,
  });
}

/**
 * JWT middleware. 401: missing / malformed / tampered / expired token, deleted account, or a token
 * issued before the password was reset. 403: the account has been deactivated.
 * Role and status are re-read from MySQL on EVERY request, so a deactivation or demotion
 * takes effect immediately and a stale token can never keep elevated rights.
 */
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

  const [rows] = await pool.query(
    'SELECT id, name, email, role, is_active, created_at, UNIX_TIMESTAMP(password_changed_at) AS pwd_changed FROM users WHERE id = ?',
    [Number(payload.sub)]
  );
  if (!rows.length) throw unauthorized('Account no longer exists.');
  const u = rows[0];
  if (!u.is_active) throw forbidden('Your account has been deactivated. Please contact an administrator.');
  if (u.pwd_changed && Number(payload.iat) < Math.floor(Number(u.pwd_changed))) {
    throw unauthorized('Your password was changed. Please log in again.');
  }
  req.user = { id: u.id, name: u.name, email: u.email, role: u.role, isActive: true, createdAt: u.created_at };
  next();
});

/** Authorization middleware - must run after requireAuth. */
export const requireRole = (...roles) => (req, _res, next) => {
  if (!req.user || !roles.includes(req.user.role)) return next(forbidden('You do not have permission to perform this action.'));
  next();
};
export const requireAdmin = requireRole(ROLES.ADMIN);
