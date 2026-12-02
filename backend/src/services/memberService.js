import bcrypt from 'bcryptjs';
import { pool, withTransaction } from '../config/db.js';
import { config } from '../config/env.js';
import { badRequest, conflict, forbidden, notFound } from '../utils/httpError.js';
import { currentMonth } from '../utils/dates.js';
import { getLedger } from './archiveService.js';

const HISTORY_MSG =
  'This member has meals, expenses, payments or archived history. Deleting them would corrupt the financial ledger - deactivate the account instead.';

const HAS_RECORDS = `(
  EXISTS (SELECT 1 FROM meals m WHERE m.user_id = u.id)
  OR EXISTS (SELECT 1 FROM expenses e WHERE e.user_id = u.id)
  OR EXISTS (SELECT 1 FROM payments p WHERE p.user_id = u.id)
  OR EXISTS (SELECT 1 FROM snapshot_balances s WHERE s.user_id = u.id))`;

export const mapMember = (r) => ({
  id: r.id,
  name: r.name,
  email: r.email,
  role: r.role,
  isActive: Boolean(r.is_active),
  createdAt: r.created_at,
  ...(r.has_records !== undefined ? { hasRecords: Boolean(r.has_records) } : {}),
});

const escapeLike = (v) => v.replace(/[!%_]/g, (c) => `!${c}`);

export async function listMembers({ page, pageSize, q, status, role, sortColumn, order }) {
  const where = [];
  const params = [];
  if (q) {
    where.push("(u.name LIKE ? ESCAPE '!' OR u.email LIKE ? ESCAPE '!')");
    params.push(`%${escapeLike(q)}%`, `%${escapeLike(q)}%`);
  }
  if (status === 'active') where.push('u.is_active = 1');
  if (status === 'inactive') where.push('u.is_active = 0');
  if (role) {
    where.push('u.role = ?');
    params.push(role);
  }
  const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';

  const [[{ total }]] = await pool.query(`SELECT COUNT(*) AS total FROM users u ${clause}`, params);
  // sortColumn / order come from a fixed whitelist in parseMemberQuery, never from raw input.
  const [rows] = await pool.query(
    `SELECT u.id, u.name, u.email, u.role, u.is_active, u.created_at, ${HAS_RECORDS} AS has_records
       FROM users u ${clause}
      ORDER BY ${sortColumn} ${order}, u.id ASC
      LIMIT ? OFFSET ?`,
    [...params, pageSize, (page - 1) * pageSize]
  );
  return {
    members: rows.map(mapMember),
    pagination: { page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) },
  };
}

export async function getMemberDetail(id) {
  const [rows] = await pool.query(
    `SELECT u.id, u.name, u.email, u.role, u.is_active, u.created_at, ${HAS_RECORDS} AS has_records FROM users u WHERE u.id = ?`,
    [id]
  );
  if (!rows.length) throw notFound('Member not found.');

  const [[life]] = await pool.query(
    `SELECT
       (SELECT COALESCE(SUM(lunch), 0)  FROM meals WHERE user_id = ?) AS lunch,
       (SELECT COALESCE(SUM(dinner), 0) FROM meals WHERE user_id = ?) AS dinner,
       (SELECT COALESCE(SUM(amount), 0) FROM expenses WHERE user_id = ?) AS expenses,
       (SELECT COUNT(*) FROM expenses WHERE user_id = ?) AS expense_entries,
       (SELECT COALESCE(SUM(amount), 0) FROM payments WHERE user_id = ?) AS payments,
       (SELECT COUNT(*) FROM payments WHERE user_id = ?) AS payment_entries`,
    [id, id, id, id, id, id]
  );
  const [recentExpenses] = await pool.query(
    'SELECT id, amount, description, expense_date AS date FROM expenses WHERE user_id = ? ORDER BY expense_date DESC, id DESC LIMIT 5',
    [id]
  );
  const [recentPayments] = await pool.query(
    'SELECT id, amount, payment_date AS date FROM payments WHERE user_id = ? ORDER BY payment_date DESC, id DESC LIMIT 5',
    [id]
  );
  const month = currentMonth();
  const ledger = await getLedger(month);
  const standing = ledger.users.find((u) => u.userId === id) || null;

  return {
    member: mapMember(rows[0]),
    lifetime: {
      lunch: Number(life.lunch),
      dinner: Number(life.dinner),
      meals: Number(life.lunch) + Number(life.dinner),
      expenses: life.expenses,
      expenseEntries: Number(life.expense_entries),
      payments: life.payments,
      paymentEntries: Number(life.payment_entries),
    },
    currentMonth: { month, mealRate: ledger.totals.mealRate, standing },
    recentExpenses,
    recentPayments,
  };
}

export async function createMember({ name, email, password }) {
  const hash = await bcrypt.hash(password, config.bcryptRounds);
  try {
    // role is hard-coded: an admin can never mint another admin through the API.
    const [r] = await pool.query("INSERT INTO users (name, email, password_hash, role, is_active) VALUES (?, ?, ?, 'MEMBER', 1)", [name, email, hash]);
    return mapMember({ id: r.insertId, name, email, role: 'MEMBER', is_active: 1, created_at: new Date().toISOString().slice(0, 19).replace('T', ' '), has_records: 0 });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') throw conflict('A user with this email already exists.', { email: 'This email is already registered.' });
    throw err;
  }
}

/** Lock the target row and return it (inside a transaction). */
async function lockUser(conn, id) {
  const [rows] = await conn.query('SELECT id, name, email, role, is_active FROM users WHERE id = ? FOR UPDATE', [id]);
  if (!rows.length) throw notFound('Member not found.');
  return rows[0];
}

/**
 * Serialise every change that can remove an active admin (deactivate / delete). A named MySQL lock is taken
 * BEFORE the transaction starts and released AFTER it commits, so two such requests can never interleave their
 * InnoDB index/gap locks (which can deadlock) and the "last active admin" count is always evaluated on committed data.
 */
async function withAdminGuard(fn) {
  const guard = await pool.getConnection();
  try {
    const [[l]] = await guard.query("SELECT GET_LOCK('mms_admin_guard', 10) AS got");
    if (l.got !== 1) throw conflict('Another administrator change is in progress. Please try again.');
    try {
      for (let attempt = 1; ; attempt++) {
        try {
          return await withTransaction(fn);
        } catch (err) {
          if (err.code === 'ER_LOCK_DEADLOCK' && attempt < 3) continue; // safety net; fn is idempotent
          throw err;
        }
      }
    } finally {
      await guard.query("SELECT RELEASE_LOCK('mms_admin_guard')");
    }
  } finally {
    guard.release();
  }
}

/**
 * Lock every active admin row in a fixed (id) order. Operations that could remove an admin call this FIRST,
 * before locking their target, so two concurrent requests always queue up instead of deadlocking
 * and the "last active admin" count is evaluated serially.
 */
const lockActiveAdmins = async (conn) => (await conn.query("SELECT id FROM users WHERE role = 'ADMIN' AND is_active = 1 ORDER BY id FOR UPDATE"))[0];

/** Never let the system end up with zero active administrators. */
function assertNotLastActiveAdmin(activeAdmins, target, action) {
  if (target.role !== 'ADMIN' || !target.is_active) return;
  if (activeAdmins.length <= 1) throw conflict(`You cannot ${action} the last active administrator.`);
}

function assertCanEditAccount(actor, target) {
  if (target.role === 'ADMIN' && target.id !== actor.id) {
    throw forbidden('Administrator accounts can only be edited by their owner.');
  }
}

export async function updateMember(actor, id, { name, email }) {
  return withTransaction(async (conn) => {
    const target = await lockUser(conn, id);
    assertCanEditAccount(actor, target);
    try {
      await conn.query('UPDATE users SET name = ?, email = ? WHERE id = ?', [name, email, id]);
    } catch (err) {
      if (err.code === 'ER_DUP_ENTRY') throw conflict('A user with this email already exists.', { email: 'This email is already registered.' });
      throw err;
    }
    return { ...target, name, email };
  }).then((u) => mapMember(u));
}

export async function setMemberStatus(actor, id, isActive) {
  return withAdminGuard(async (conn) => {
    const admins = await lockActiveAdmins(conn);
    const target = await lockUser(conn, id);
    if (!isActive) assertNotLastActiveAdmin(admins, target, 'deactivate');
    await conn.query('UPDATE users SET is_active = ? WHERE id = ?', [isActive ? 1 : 0, id]);
    return { ...target, is_active: isActive ? 1 : 0 };
  }).then((u) => mapMember(u));
}

export async function resetMemberPassword(actor, id, password) {
  const hash = await bcrypt.hash(password, config.bcryptRounds);
  return withTransaction(async (conn) => {
    const target = await lockUser(conn, id);
    assertCanEditAccount(actor, target);
    // password_changed_at invalidates every token issued before this moment.
    await conn.query('UPDATE users SET password_hash = ?, password_changed_at = NOW() WHERE id = ?', [hash, id]);
  });
}

export async function deleteMember(actor, id) {
  if (id === actor.id) throw badRequest('You cannot delete your own account.');
  return withAdminGuard(async (conn) => {
    const admins = await lockActiveAdmins(conn);
    const target = await lockUser(conn, id);
    assertNotLastActiveAdmin(admins, target, 'delete');
    const [[used]] = await conn.query(
      `SELECT
         (SELECT COUNT(*) FROM meals WHERE user_id = ?) + (SELECT COUNT(*) FROM expenses WHERE user_id = ?) +
         (SELECT COUNT(*) FROM payments WHERE user_id = ?) + (SELECT COUNT(*) FROM snapshot_balances WHERE user_id = ?) AS n`,
      [id, id, id, id]
    );
    if (Number(used.n) > 0) throw conflict(HISTORY_MSG);
    try {
      await conn.query('DELETE FROM users WHERE id = ?', [id]);
    } catch (err) {
      if (err.code === 'ER_ROW_IS_REFERENCED_2') throw conflict(HISTORY_MSG);
      throw err;
    }
  });
}
