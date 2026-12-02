// Admin Panel tests - real Express app + real MySQL test database (never touches development data).
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

process.env.DB_NAME = 'meal_management_test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test_secret_that_is_long_enough_123456';
process.env.AUTH_RATE_LIMIT_MAX = '10000';
delete process.env.ALLOW_REGISTRATION;

const { default: request } = await import('supertest');
const { default: jwt } = await import('jsonwebtoken');
const { createApp } = await import('../src/app.js');
const { pool } = await import('../src/config/db.js');
const { initDatabase } = await import('../scripts/initDb.js');
const { createInitialAdmin } = await import('../src/services/adminBootstrap.js');
const { currentMonth } = await import('../src/utils/dates.js');

const app = createApp();
const API = (p) => `/api${p}`;
const bearer = (t) => ({ Authorization: `Bearer ${t}` });
const MONTH = currentMonth();
const day = (n) => `${MONTH}-${String(n).padStart(2, '0')}`;
const PW = 'Secret123';
const ADMIN_PW = 'AdminSecret123';
const here = path.dirname(fileURLToPath(import.meta.url));

async function wipeAll() {
  await pool.query('SET FOREIGN_KEY_CHECKS = 0');
  for (const t of ['snapshot_balances', 'monthly_snapshots', 'payments', 'expenses', 'meals', 'users']) await pool.query(`TRUNCATE TABLE ${t}`);
  await pool.query('SET FOREIGN_KEY_CHECKS = 1');
}
const login = (email, password = PW) => request(app).post(API('/auth/login')).send({ email, password });
async function tokenFor(email, password = PW) {
  const res = await login(email, password);
  assert.equal(res.status, 200, JSON.stringify(res.body));
  return res.body.token;
}
const dbUser = async (email) => (await pool.query('SELECT * FROM users WHERE email = ?', [email]))[0][0];

let admin; // { id, token }
let member; // { id, token }

before(async () => {
  await initDatabase({ reset: true, dbName: 'meal_management_test' });
  await wipeAll();
});
after(async () => {
  await pool.end();
});

describe('1. Initial admin creation (bootstrap)', () => {
  test('creates an ADMIN with a bcrypt hash; the plaintext password is never stored', async () => {
    const a = await createInitialAdmin({ name: 'Site Admin', email: 'Admin@Example.com', password: ADMIN_PW });
    assert.equal(a.role, 'ADMIN');
    const row = await dbUser('admin@example.com');
    assert.equal(row.role, 'ADMIN');
    assert.equal(row.is_active, 1);
    assert.match(row.password_hash, /^\$2[aby]\$\d{2}\$/);
    assert.ok(!JSON.stringify(row).includes(ADMIN_PW));
  });

  test('a second bootstrap is refused (one-time operation) unless --additional is deliberate', async () => {
    await assert.rejects(() => createInitialAdmin({ name: 'Second', email: 'second@example.com', password: ADMIN_PW }), /already exists/);
    const [[{ n }]] = await pool.query("SELECT COUNT(*) n FROM users WHERE role='ADMIN'");
    assert.equal(n, 1);
  });

  test('simultaneous bootstraps on an empty system create exactly one admin', async () => {
    await wipeAll();
    const results = await Promise.allSettled([
      createInitialAdmin({ name: 'Race One', email: 'r1@example.com', password: ADMIN_PW }),
      createInitialAdmin({ name: 'Race Two', email: 'r2@example.com', password: ADMIN_PW }),
    ]);
    assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
    const [[{ n }]] = await pool.query("SELECT COUNT(*) n FROM users WHERE role='ADMIN'");
    assert.equal(n, 1);
  });

  test('weak admin passwords are rejected', async () => {
    await wipeAll();
    await assert.rejects(() => createInitialAdmin({ name: 'Weak', email: 'weak@example.com', password: 'abc12345' }), /Validation failed/);
    const [[{ n }]] = await pool.query('SELECT COUNT(*) n FROM users');
    assert.equal(n, 0);
  });

  test('CLI: creates the first admin from env vars, then refuses to run again', async () => {
    await wipeAll();
    const env = { ...process.env, ADMIN_NAME: 'Cli Admin', ADMIN_EMAIL: 'cli@example.com', ADMIN_PASSWORD: ADMIN_PW };
    const script = path.resolve(here, '../scripts/createAdmin.js');
    const first = spawnSync(process.execPath, [script], { env, encoding: 'utf8', input: '' });
    assert.equal(first.status, 0, first.stdout + first.stderr);
    assert.ok(!(first.stdout + first.stderr).includes(ADMIN_PW), 'password must never be printed');
    const second = spawnSync(process.execPath, [script], { env: { ...env, ADMIN_EMAIL: 'cli2@example.com' }, encoding: 'utf8', input: '' });
    assert.equal(second.status, 1);
    assert.match(second.stderr, /already exists/);
    assert.equal((await dbUser('cli@example.com')).role, 'ADMIN');
    assert.equal(await dbUser('cli2@example.com'), undefined);
  });
});

describe('2-4. Login, JWT claims and public registration', () => {
  before(async () => {
    await wipeAll();
    const a = await createInitialAdmin({ name: 'Site Admin', email: 'admin@example.com', password: ADMIN_PW });
    admin = { id: a.id };
  });

  test('admin login returns role ADMIN and a JWT carrying user id + role; no password hash leaks', async () => {
    const res = await login('admin@example.com', ADMIN_PW);
    assert.equal(res.status, 200);
    assert.equal(res.body.user.role, 'ADMIN');
    assert.ok(!JSON.stringify(res.body).includes('password_hash'));
    const payload = jwt.decode(res.body.token);
    assert.equal(payload.sub, String(admin.id));
    assert.equal(payload.role, 'ADMIN');
    admin.token = res.body.token;
    const me = await request(app).get(API('/admin/me')).set(bearer(admin.token));
    assert.equal(me.status, 200);
    assert.equal(me.body.admin.role, 'ADMIN');
    assert.equal(me.body.admin.password_hash, undefined);
  });

  test('member login returns role MEMBER', async () => {
    const created = await request(app).post(API('/admin/members')).set(bearer(admin.token)).send({ name: 'Mina Member', email: 'mina@example.com', password: PW });
    assert.equal(created.status, 201);
    const res = await login('mina@example.com');
    assert.equal(res.status, 200);
    assert.equal(res.body.user.role, 'MEMBER');
    member = { id: created.body.member.id, token: res.body.token };
  });

  test('public registration cannot grant ADMIN (role / isActive in the body are ignored)', async () => {
    const res = await request(app).post(API('/auth/register')).send({ name: 'Sneaky', email: 'sneaky@example.com', password: PW, role: 'ADMIN', isActive: false, is_active: 0 });
    assert.equal(res.status, 201);
    assert.equal(res.body.user.role, 'MEMBER');
    const row = await dbUser('sneaky@example.com');
    assert.equal(row.role, 'MEMBER');
    assert.equal(row.is_active, 1);
    assert.equal((await request(app).get(API('/admin/members')).set(bearer(res.body.token))).status, 403);
  });

  test('public registration is disabled in production (unless explicitly re-enabled)', async () => {
    const before = process.env.NODE_ENV;
    try {
      process.env.NODE_ENV = 'production';
      const cfg = await request(app).get(API('/auth/config'));
      assert.equal(cfg.body.registrationEnabled, false);
      const res = await request(app).post(API('/auth/register')).send({ name: 'Prod User', email: 'prod@example.com', password: PW });
      assert.equal(res.status, 403);
      assert.equal(await dbUser('prod@example.com'), undefined);
      assert.equal((await login('admin@example.com', ADMIN_PW)).status, 200, 'login still works in production');

      process.env.ALLOW_REGISTRATION = 'true';
      assert.equal((await request(app).post(API('/auth/register')).send({ name: 'Prod User', email: 'prod@example.com', password: PW })).status, 201);
    } finally {
      process.env.NODE_ENV = before;
      delete process.env.ALLOW_REGISTRATION;
    }
    assert.equal((await request(app).get(API('/auth/config'))).body.registrationEnabled, true);
  });

  test('a forged role claim does not elevate a member (the database is the authority)', async () => {
    const forged = jwt.sign({ sub: String(member.id), role: 'ADMIN' }, process.env.JWT_SECRET, { algorithm: 'HS256', expiresIn: '1h' });
    assert.equal((await request(app).get(API('/admin/dashboard')).set(bearer(forged))).status, 403);
  });
});

describe('5-9. Admin member management and access control', () => {
  test('admin creates a member: validated, bcrypt-hashed, always MEMBER, no hash in the response', async () => {
    const res = await request(app).post(API('/admin/members')).set(bearer(admin.token)).send({ name: 'Nadia  <b>Khan</b>', email: 'Nadia@Example.com', password: PW, role: 'ADMIN' });
    assert.equal(res.status, 201);
    assert.equal(res.body.member.role, 'MEMBER');
    assert.equal(res.body.member.name, 'Nadia Khan');
    assert.equal(res.body.member.email, 'nadia@example.com');
    assert.ok(!JSON.stringify(res.body).includes('password'));
    const row = await dbUser('nadia@example.com');
    assert.equal(row.role, 'MEMBER');
    assert.match(row.password_hash, /^\$2[aby]\$/);
    assert.equal((await login('nadia@example.com')).status, 200);
  });

  test('create validates input and rejects duplicate emails', async () => {
    const bad = await request(app).post(API('/admin/members')).set(bearer(admin.token)).send({ name: 'x', email: 'nope', password: 'short' });
    assert.equal(bad.status, 400);
    assert.ok(bad.body.errors.name && bad.body.errors.email && bad.body.errors.password);
    const dup = await request(app).post(API('/admin/members')).set(bearer(admin.token)).send({ name: 'Dup', email: 'MINA@example.com', password: PW });
    assert.equal(dup.status, 409);
  });

  test('admin updates a member; role/status in the body are rejected; duplicate email -> 409', async () => {
    const ok = await request(app).put(API(`/admin/members/${member.id}`)).set(bearer(admin.token)).send({ name: 'Mina Updated', email: 'mina.new@example.com' });
    assert.equal(ok.status, 200);
    assert.equal(ok.body.member.name, 'Mina Updated');
    assert.equal((await dbUser('mina.new@example.com')).id, member.id);
    assert.equal((await request(app).put(API(`/admin/members/${member.id}`)).set(bearer(admin.token)).send({ name: 'Mina', email: 'mina.new@example.com', role: 'ADMIN' })).status, 400);
    assert.equal((await dbUser('mina.new@example.com')).role, 'MEMBER');
    assert.equal((await request(app).put(API(`/admin/members/${member.id}`)).set(bearer(admin.token)).send({ name: 'Mina', email: 'nadia@example.com' })).status, 409);
    assert.equal((await request(app).put(API('/admin/members/999999')).set(bearer(admin.token)).send({ name: 'Ghost', email: 'ghost@example.com' })).status, 404);
  });

  test('member cannot reach ANY admin endpoint (403) and unauthenticated callers get 401', async () => {
    const calls = [
      ['get', '/admin/me'], ['get', '/admin/dashboard'], ['get', '/admin/members'], ['get', `/admin/members/${admin.id}`],
      ['post', '/admin/members'], ['put', `/admin/members/${member.id}`], ['patch', `/admin/members/${member.id}/status`],
      ['patch', `/admin/members/${member.id}/password`], ['delete', `/admin/members/${member.id}`],
      ['get', '/admin/reports/overview'], ['get', '/admin/reports/monthly'],
    ];
    const memberToken = await tokenFor('mina.new@example.com');
    for (const [method, url] of calls) {
      assert.equal((await request(app)[method](API(url)).set(bearer(memberToken)).send({})).status, 403, `${method} ${url} as member`);
      assert.equal((await request(app)[method](API(url)).send({})).status, 401, `${method} ${url} anonymous`);
    }
  });

  test('member cannot create another member or escalate themselves', async () => {
    const memberToken = await tokenFor('mina.new@example.com');
    const res = await request(app).post(API('/admin/members')).set(bearer(memberToken)).send({ name: 'Evil', email: 'evil@example.com', password: PW, role: 'ADMIN' });
    assert.equal(res.status, 403);
    assert.equal(await dbUser('evil@example.com'), undefined);
    assert.equal((await request(app).put(API(`/admin/members/${member.id}`)).set(bearer(memberToken)).send({ name: 'Mina', email: 'mina.new@example.com', role: 'ADMIN' })).status, 403);
    assert.equal((await dbUser('mina.new@example.com')).role, 'MEMBER');
  });

  test('admin deactivates a member: old token -> 403, login -> 403; reactivation restores access', async () => {
    const memberToken = await tokenFor('mina.new@example.com');
    const off = await request(app).patch(API(`/admin/members/${member.id}/status`)).set(bearer(admin.token)).send({ isActive: false });
    assert.equal(off.status, 200);
    assert.equal(off.body.member.isActive, false);
    assert.equal((await request(app).get(API('/dashboard')).set(bearer(memberToken))).status, 403);
    const blocked = await login('mina.new@example.com');
    assert.equal(blocked.status, 403);
    assert.equal(blocked.body.token, undefined);
    assert.equal((await login('mina.new@example.com', 'WrongPass1')).status, 401, 'bad password stays a generic 401');

    assert.equal((await request(app).patch(API(`/admin/members/${member.id}/status`)).set(bearer(admin.token)).send({ isActive: 'no' })).status, 400);
    assert.equal((await request(app).patch(API(`/admin/members/${member.id}/status`)).set(bearer(admin.token)).send({ isActive: true })).status, 200);
    assert.equal((await login('mina.new@example.com')).status, 200);
  });

  test('password reset: works, enforces strength, and signs out old sessions', async () => {
    const oldToken = await tokenFor('mina.new@example.com');
    await new Promise((r) => setTimeout(r, 1100)); // JWT iat has 1-second resolution
    assert.equal((await request(app).patch(API(`/admin/members/${member.id}/password`)).set(bearer(admin.token)).send({ password: 'weak' })).status, 400);
    const res = await request(app).patch(API(`/admin/members/${member.id}/password`)).set(bearer(admin.token)).send({ password: 'BrandNew456' });
    assert.equal(res.status, 200);
    assert.equal((await request(app).get(API('/dashboard')).set(bearer(oldToken))).status, 401);
    assert.equal((await login('mina.new@example.com', PW)).status, 401);
    const fresh = await login('mina.new@example.com', 'BrandNew456');
    assert.equal(fresh.status, 200);
    member.token = fresh.body.token;
    assert.equal((await request(app).get(API('/dashboard')).set(bearer(member.token))).status, 200);
  });

  test('admin keeps full access to the normal meal features', async () => {
    const meal = await request(app).post(API('/meals')).set(bearer(admin.token)).send({ date: day(1), lunch: true, dinner: false });
    assert.equal(meal.status, 200);
    assert.equal((await request(app).get(API('/dashboard')).set(bearer(admin.token))).status, 200);
  });
});

describe('10. Listing: pagination, search, filters and injection safety', () => {
  before(async () => {
    for (let i = 1; i <= 12; i++) {
      const r = await request(app).post(API('/admin/members')).set(bearer(admin.token)).send({ name: `Bulk Person ${String(i).padStart(2, '0')}`, email: `bulk${i}@example.com`, password: PW });
      assert.equal(r.status, 201);
    }
    await request(app).patch(API(`/admin/members/${(await dbUser('bulk3@example.com')).id}/status`)).set(bearer(admin.token)).send({ isActive: false });
  });
  const list = (qs) => request(app).get(API(`/admin/members?${qs}`)).set(bearer(admin.token));

  test('pagination metadata and page slicing', async () => {
    const p1 = await list('q=bulk&pageSize=5&page=1&sort=name&order=asc');
    assert.equal(p1.status, 200);
    assert.equal(p1.body.members.length, 5);
    assert.equal(p1.body.pagination.total, 12);
    assert.equal(p1.body.pagination.totalPages, 3);
    const p3 = await list('q=bulk&pageSize=5&page=3&sort=name&order=asc');
    assert.equal(p3.body.members.length, 2);
    assert.equal(p3.body.members[1].name, 'Bulk Person 12');
    assert.equal((await list('pageSize=9999')).body.pagination.pageSize, 100, 'page size is capped');
  });

  test('search by name or email, status filter, role filter', async () => {
    assert.equal((await list('q=Person 07')).body.pagination.total, 1);
    assert.equal((await list('q=bulk7@')).body.pagination.total, 1);
    assert.equal((await list('q=bulk&status=inactive')).body.pagination.total, 1);
    assert.equal((await list('q=bulk&status=active')).body.pagination.total, 11);
    const admins = await list('role=ADMIN');
    assert.ok(admins.body.members.length >= 1 && admins.body.members.every((m) => m.role === 'ADMIN'));
  });

  test('SQL metacharacters in search and sort are treated as data', async () => {
    assert.equal((await list(`q=${encodeURIComponent("' OR '1'='1")}`)).body.pagination.total, 0);
    assert.equal((await list(`q=${encodeURIComponent("x'; DROP TABLE users; --")}`)).body.pagination.total, 0);
    assert.equal((await list('q=%25')).body.pagination.total, 0, '% is escaped, not a wildcard');
    assert.equal((await list(`sort=${encodeURIComponent('name; DROP TABLE users')}&order=desc`)).status, 200);
    const [[{ n }]] = await pool.query('SELECT COUNT(*) n FROM users');
    assert.ok(n > 10, 'users table intact');
  });

  test('member detail includes lifetime totals and current standing; unknown / invalid ids handled', async () => {
    const res = await request(app).get(API(`/admin/members/${admin.id}`)).set(bearer(admin.token));
    assert.equal(res.status, 200);
    assert.equal(res.body.member.id, admin.id);
    assert.equal(res.body.lifetime.lunch, 1);
    assert.ok(res.body.currentMonth.standing);
    assert.equal(JSON.stringify(res.body).includes('password'), false);
    assert.equal((await request(app).get(API('/admin/members/999999')).set(bearer(admin.token))).status, 404);
    assert.equal((await request(app).get(API('/admin/members/abc')).set(bearer(admin.token))).status, 400);
  });
});

describe('11. Delete safety', () => {
  test('a member with financial history cannot be deleted; a clean member can', async () => {
    const used = await dbUser('mina.new@example.com');
    await request(app).post(API('/expenses')).set(bearer(member.token)).send({ amount: '50.00', description: 'Rice', date: day(1) });
    const blocked = await request(app).delete(API(`/admin/members/${used.id}`)).set(bearer(admin.token));
    assert.equal(blocked.status, 409);
    assert.match(blocked.body.message, /deactivate/i);
    assert.ok(await dbUser('mina.new@example.com'));
    const [[{ n }]] = await pool.query('SELECT COUNT(*) n FROM expenses');
    assert.equal(n, 1, 'expense preserved');

    const clean = await dbUser('bulk12@example.com');
    const del = await request(app).delete(API(`/admin/members/${clean.id}`)).set(bearer(admin.token));
    assert.equal(del.status, 200);
    assert.equal(await dbUser('bulk12@example.com'), undefined);
    assert.equal((await request(app).delete(API(`/admin/members/${clean.id}`)).set(bearer(admin.token))).status, 404);
  });

  test('an admin cannot delete their own account', async () => {
    assert.equal((await request(app).delete(API(`/admin/members/${admin.id}`)).set(bearer(admin.token))).status, 400);
  });
});

describe('12. Last active admin protection', () => {
  test('the only active admin cannot be deactivated or deleted', async () => {
    const off = await request(app).patch(API(`/admin/members/${admin.id}/status`)).set(bearer(admin.token)).send({ isActive: false });
    assert.equal(off.status, 409);
    assert.match(off.body.message, /last active administrator/i);
    assert.equal((await dbUser('admin@example.com')).is_active, 1);
  });

  test('with two admins one can be deactivated, but then the remaining one is protected', async () => {
    const second = await createInitialAdmin({ name: 'Second Admin', email: 'admin2@example.com', password: ADMIN_PW, additional: true });
    const secondToken = await tokenFor('admin2@example.com', ADMIN_PW);

    // admins cannot edit or reset each other, but can change status
    assert.equal((await request(app).put(API(`/admin/members/${second.id}`)).set(bearer(admin.token)).send({ name: 'Hacked', email: 'hacked@example.com' })).status, 403);
    assert.equal((await request(app).patch(API(`/admin/members/${second.id}/password`)).set(bearer(admin.token)).send({ password: 'TakeOver123' })).status, 403);

    assert.equal((await request(app).patch(API(`/admin/members/${second.id}/status`)).set(bearer(admin.token)).send({ isActive: false })).status, 200);
    assert.equal((await request(app).get(API('/admin/me')).set(bearer(secondToken))).status, 403, 'deactivated admin loses access immediately');
    assert.equal((await request(app).patch(API(`/admin/members/${admin.id}/status`)).set(bearer(admin.token)).send({ isActive: false })).status, 409);
    assert.equal((await request(app).delete(API(`/admin/members/${second.id}`)).set(bearer(admin.token))).status, 200, 'an inactive extra admin without history can be removed');
  });

  test('concurrent deactivation of two admins can never leave zero active admins', async () => {
    const a2 = await createInitialAdmin({ name: 'Admin Three', email: 'admin3@example.com', password: ADMIN_PW, additional: true });
    const t2 = await tokenFor('admin3@example.com', ADMIN_PW);
    const results = await Promise.all([
      request(app).patch(API(`/admin/members/${admin.id}/status`)).set(bearer(t2)).send({ isActive: false }),
      request(app).patch(API(`/admin/members/${a2.id}/status`)).set(bearer(admin.token)).send({ isActive: false }),
    ]);
    assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
    const [[{ n }]] = await pool.query("SELECT COUNT(*) n FROM users WHERE role='ADMIN' AND is_active=1");
    assert.equal(n, 1);
    await pool.query("UPDATE users SET is_active = 1 WHERE role = 'ADMIN'");
  });
});

describe('Admin dashboard and reports use real data', () => {
  before(async () => {
    await pool.query("DELETE FROM users WHERE email = 'admin3@example.com'");
    await pool.query('SET FOREIGN_KEY_CHECKS = 0');
    for (const t of ['payments', 'expenses', 'meals']) await pool.query(`TRUNCATE TABLE ${t}`);
    await pool.query('SET FOREIGN_KEY_CHECKS = 1');
    admin.token = await tokenFor('admin@example.com', ADMIN_PW);
    member.token = await tokenFor('mina.new@example.com', 'BrandNew456');
    const send = (t, p, b) => request(app).post(API(p)).set(bearer(t)).send(b);
    await send(admin.token, '/meals', { date: day(1), lunch: true, dinner: true }); // 2 meals
    await send(member.token, '/meals', { date: day(1), lunch: true, dinner: false }); // 1 meal
    await send(admin.token, '/expenses', { amount: '90.00', description: 'Groceries', date: day(1) });
    await send(member.token, '/payments', { amount: '100.00', date: day(1) });
  });

  test('dashboard: member counts, KPIs and chart data come from the database', async () => {
    const res = await request(app).get(API('/admin/dashboard')).set(bearer(admin.token));
    assert.equal(res.status, 200);
    const [[c]] = await pool.query('SELECT COUNT(*) total, SUM(is_active=1) active, SUM(is_active=0) inactive FROM users');
    assert.equal(res.body.kpis.totalMembers, Number(c.total));
    assert.equal(res.body.kpis.activeMembers, Number(c.active));
    assert.equal(res.body.kpis.inactiveMembers, Number(c.inactive));
    assert.equal(res.body.kpis.totalMeals, 3);
    assert.equal(res.body.kpis.monthlyExpenses, '90.00');
    assert.equal(res.body.kpis.monthlyPayments, '100.00');
    assert.equal(res.body.kpis.mealRate, '30.0000');
    // admin: paid 0, cost 60 -> payable 60 ; member: paid 100, cost 30 -> receivable 70
    assert.equal(res.body.kpis.totalPayable, '60.00');
    assert.equal(res.body.kpis.totalReceivable, '70.00');
    assert.deepEqual(res.body.charts.mealStats, { lunch: 2, dinner: 1, meals: 3 });
    assert.equal(res.body.charts.expensesByDay[0].amount, '90.00');
    assert.equal(res.body.charts.paymentsByDay[0].amount, '100.00');
    assert.ok(res.body.charts.memberActivity.length >= 2);
    assert.ok(res.body.charts.monthlyTrend.length >= 1);
    assert.equal((await request(app).get(API('/admin/dashboard?month=2026-13')).set(bearer(admin.token))).status, 400);
  });

  test('reports: overview and monthly', async () => {
    const ov = await request(app).get(API('/admin/reports/overview')).set(bearer(admin.token));
    assert.equal(ov.status, 200);
    assert.equal(ov.body.allTime.meals, 3);
    assert.equal(ov.body.allTime.expenses, '90.00');
    assert.equal(ov.body.topSpenders[0].total, '90.00');
    assert.ok(Array.isArray(ov.body.months));
    const mo = await request(app).get(API(`/admin/reports/monthly?month=${MONTH}`)).set(bearer(admin.token));
    assert.equal(mo.status, 200);
    assert.equal(mo.body.totals.meals, 3);
    assert.equal(mo.body.expenses.length, 1);
    assert.equal(mo.body.payments.length, 1);
    assert.equal(mo.body.readOnly, false);
  });

  test('existing member features and calculations are unchanged by roles', async () => {
    const dash = await request(app).get(API('/dashboard')).set(bearer(member.token));
    assert.equal(dash.status, 200);
    assert.equal(dash.body.kpis.totalMeals, 3);
    const ov = await request(app).get(API('/users/overview')).set(bearer(member.token));
    assert.equal(ov.body.totals.expenses, '90.00');
  });
});
