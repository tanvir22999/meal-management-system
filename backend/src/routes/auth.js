import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import bcrypt from 'bcryptjs';
import { pool } from '../config/db.js';
import { config } from '../config/env.js';
import { signToken, requireAuth } from '../middleware/auth.js';
import { validateRegistration, validateLogin } from '../utils/validators.js';
import { asyncHandler, conflict, HttpError } from '../utils/httpError.js';

const router = Router();

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: config.authRateLimitMax,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: 'Too many attempts. Please try again in a few minutes.' },
});

const publicUser = (u) => ({ id: u.id, name: u.name, email: u.email });
// Pre-computed hash used to equalise timing when the e-mail is unknown.
const DUMMY_HASH = bcrypt.hashSync('timing-equaliser', config.bcryptRounds);

// POST /api/auth/register  (FR-01, UC-01)
router.post(
  '/register',
  authLimiter,
  asyncHandler(async (req, res) => {
    const { name, email, password } = validateRegistration(req.body);

    const [existing] = await pool.query('SELECT id FROM users WHERE email = ?', [email]);
    if (existing.length) throw conflict('An account with this email already exists.', { email: 'This email is already registered.' });

    const passwordHash = await bcrypt.hash(password, config.bcryptRounds);
    let insertId;
    try {
      const [result] = await pool.query('INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)', [name, email, passwordHash]);
      insertId = result.insertId;
    } catch (err) {
      if (err.code === 'ER_DUP_ENTRY') throw conflict('An account with this email already exists.', { email: 'This email is already registered.' });
      throw err;
    }

    const user = { id: insertId, name, email };
    res.status(201).json({ message: 'Account created.', token: signToken(user), user: publicUser(user) });
  })
);

// POST /api/auth/login  (FR-02)
router.post(
  '/login',
  authLimiter,
  asyncHandler(async (req, res) => {
    const { email, password } = validateLogin(req.body);
    const [rows] = await pool.query('SELECT id, name, email, password_hash FROM users WHERE email = ?', [email]);
    const user = rows[0];
    const ok = await bcrypt.compare(password, user ? user.password_hash : DUMMY_HASH);
    if (!user || !ok) throw new HttpError(401, 'Invalid email or password.');
    res.json({ message: 'Logged in.', token: signToken(user), user: publicUser(user) });
  })
);

// GET /api/auth/me - restore a session from a stored token
router.get('/me', requireAuth, (req, res) => {
  res.json({ user: publicUser(req.user) });
});

export default router;
