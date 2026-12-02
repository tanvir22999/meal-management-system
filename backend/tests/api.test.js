// Integration / system tests (SRS section 6) - real Express app + real MySQL test database.
// Uses its own database (meal_management_test) so development data is never touched.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';

process.env.DB_NAME = 'meal_management_test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test_secret_that_is_long_enough_123456';
process.env.AUTH_RATE_LIMIT_MAX = '10000';

const { default: request } = await import('supertest');
const { createApp } = await import('../src/app.js');
const { pool } = await import('../src/config/db.js');
const { initDatabase } = await import('../scripts/initDb.js');
const { currentMonth } = await import('../src/utils/dates.js');

const app = createApp();
const API = (path) => `/api${path}`;
const MONTH = currentMonth();
const pad = (n) => String(n).padStart(2, '0');
const day = (n) => `${MONTH}-${pad(n)}`;
const bearer = (t) => ({ Authorization: `Bearer ${t}` });

const users = {};
async function register(key, name, email) {
  const res = await request(app).post(API('/auth/register')).send({ name, email, password: 'Secret123', confirmPassword: 'Secret123' });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  users[key] = { ...res.body.user, token: res.body.token };
}

async function wipeLedger() {
  await pool.query('SET FOREIGN_KEY_CHECKS = 0');
  for (const t of ['snapshot_balances', 'monthly_snapshots', 'payments', 'expenses', 'meals']) await pool.query(`TRUNCATE TABLE ${t}`);
  await pool.query('SET FOREIGN_KEY_CHECKS = 1');
}

const postMeal = (u, date, lunch, dinner) => request(app).post(API('/meals')).set(bearer(u.token)).send({ date, lunch, dinner });
const postExpense = (u, body) => request(app).post(API('/expenses')).set(bearer(u.token)).send(body);
const postPayment = (u, body) => request(app).post(API('/payments')).set(bearer(u.token)).send(body);
const getDash = (u, month = MONTH) => request(app).get(API(`/dashboard?month=${month}`)).set(bearer(u.token));

before(async () => {
  await initDatabase({ reset: true, dbName: 'meal_management_test' });
  await pool.query('SET FOREIGN_KEY_CHECKS = 0');
  for (const t of ['users', 'meals', 'expenses', 'payments']) await pool.query(`TRUNCATE TABLE ${t}`);
  await pool.query('SET FOREIGN_KEY_CHECKS = 1');
});
after(async () => {
  await pool.end();
});

describe('Authentication (TC-01, TC-02, TC-11)', () => {
  test('TC-01 register -> 201, bcrypt hash stored, JWT works, login works', async () => {
    await register('A', 'Alice Rahman', 'alice@example.com');
    const [rows] = await pool.query('SELECT password_hash FROM users WHERE email = ?', ['alice@example.com']);
    assert.match(rows[0].password_hash, /^\$2[aby]\$\d{2}\$/);
    assert.notEqual(rows[0].password_hash, 'Secret123');

    const login = await request(app).post(API('/auth/login')).send({ email: 'alice@example.com', password: 'Secret123' });
    assert.equal(login.status, 200);
    assert.ok(login.body.token);
    assert.equal(login.body.user.email, 'alice@example.com');
    assert.equal(login.body.user.password_hash, undefined);

    const me = await request(app).get(API('/auth/me')).set(bearer(login.body.token));
    assert.equal(me.status, 200);
    assert.equal(me.body.user.name, 'Alice Rahman');
  });

  test('TC-02 duplicate email (any case) -> 409', async () => {
    for (const email of ['alice@example.com', 'ALICE@Example.com']) {
      const res = await request(app).post(API('/auth/register')).send({ name: 'Dup', email, password: 'Secret123' });
      assert.equal(res.status, 409);
      assert.ok(res.body.errors.email);
    }
  });

  test('TC-02 protected routes -> 401 without / with tampered / with garbage token', async () => {
    const endpoints = ['/dashboard', '/meals', '/expenses', '/payments', '/users/overview', '/history/months'];
    for (const ep of endpoints) {
      assert.equal((await request(app).get(API(ep))).status, 401, `${ep} without token`);
    }
    const tampered = users.A.token.slice(0, -3) + (users.A.token.endsWith('aaa') ? 'bbb' : 'aaa');
    assert.equal((await request(app).get(API('/dashboard')).set(bearer(tampered))).status, 401);
    assert.equal((await request(app).get(API('/dashboard')).set({ Authorization: 'Bearer not.a.jwt' })).status, 401);
    assert.equal((await request(app).post(API('/expenses')).send({ amount: 5 })).status, 401);
  });

  test('registration validation messages', async () => {
    const res = await request(app).post(API('/auth/register')).send({ name: 'A', email: 'nope', password: 'short', confirmPassword: 'x' });
    assert.equal(res.status, 400);
    assert.ok(res.body.errors.name && res.body.errors.email && res.body.errors.password && res.body.errors.confirmPassword);
  });

  test('login with wrong password / unknown user -> 401 (same generic message)', async () => {
    const a = await request(app).post(API('/auth/login')).send({ email: 'alice@example.com', password: 'WrongPass1' });
    const b = await request(app).post(API('/auth/login')).send({ email: 'ghost@example.com', password: 'WrongPass1' });
    assert.equal(a.status, 401);
    assert.equal(b.status, 401);
    assert.equal(a.body.message, b.body.message);
  });

  test("TC-11 SQL injection in login/register is neutralised; users table intact", async () => {
    const login = await request(app).post(API('/auth/login')).send({ email: "' OR 1=1 --", password: "' OR '1'='1" });
    assert.equal(login.status, 401);
    assert.equal(login.body.token, undefined);
    const reg = await request(app).post(API('/auth/register')).send({ name: "x'); DROP TABLE users;--", email: "a'--@x.com", password: 'Secret123' });
    assert.ok([400, 201].includes(reg.status));
    const [rows] = await pool.query('SELECT COUNT(*) AS c FROM users');
    assert.ok(Number(rows[0].c) >= 1);
    // clean up the harmless injected-looking account so later user counts stay exact
    await pool.query('DELETE FROM users WHERE email = ?', ["a'--@x.com"]);
    // injection via query string
    const qs = await request(app).get(API("/expenses?month=2026-12' OR '1'='1")).set(bearer(users.A.token));
    assert.equal(qs.status, 400);
  });

  test('register B and C for later tests', async () => {
    await register('B', 'Bob Karim', 'bob@example.com');
    await register('C', 'Chris Sakib', 'chris@example.com');
    await pool.query("UPDATE users SET created_at = '2019-12-01 00:00:00'"); // present in every test month
  });
});

describe('Zero-meal edge case (TC-05)', () => {
  test('expense 500.00 with 0 meals -> rate 0.00, no NaN, no crash', async () => {
    const res = await postExpense(users.A, { amount: 500, description: 'Rice', date: day(1) });
    assert.equal(res.status, 201);
    assert.equal(res.body.ledger.totals.mealRate, '0.0000');
    const dash = await getDash(users.B);
    assert.equal(dash.body.kpis.mealRate, '0.0000');
    assert.equal(dash.body.kpis.totalMeals, 0);
    assert.ok(dash.body.balances.every((u) => u.mealCost === '0.00' && !u.balance.includes('NaN')));
  });
});

describe('Daily meals (TC-03)', () => {
  before(wipeLedger);

  test('lunch+dinner = 2 then uncheck dinner = 1; monthly/overall update', async () => {
    let res = await postMeal(users.A, day(1), true, true);
    assert.equal(res.status, 200);
    let me = res.body.daily.users.find((u) => u.userId === users.A.id);
    assert.equal(me.dailyMeals, 2);
    assert.equal(me.monthlyMeals, 2);

    res = await postMeal(users.A, day(1), true, false);
    me = res.body.daily.users.find((u) => u.userId === users.A.id);
    assert.equal(me.dailyMeals, 1);
    assert.equal(me.monthlyMeals, 1);
    assert.equal(me.overallMeals, 1);
    assert.equal(res.body.daily.dailyTotal, 1);

    const get = await request(app).get(API(`/meals?date=${day(1)}`)).set(bearer(users.B.token));
    assert.equal(get.body.users.find((u) => u.userId === users.A.id).lunch, true);
    assert.equal(get.body.users.find((u) => u.userId === users.A.id).dinner, false);
    assert.equal(get.body.monthlyTotal, 1);
  });

  test('upsert keeps one row per (user, date)', async () => {
    await postMeal(users.A, day(1), true, true);
    const [rows] = await pool.query('SELECT COUNT(*) c FROM meals WHERE user_id = ? AND meal_date = ?', [users.A.id, day(1)]);
    assert.equal(Number(rows[0].c), 1);
  });

  test('a user cannot change another user’s meals (userId in body is ignored)', async () => {
    const res = await request(app).post(API('/meals')).set(bearer(users.B.token)).send({ date: day(2), lunch: true, dinner: true, userId: users.A.id });
    assert.equal(res.status, 200);
    const [rows] = await pool.query('SELECT user_id FROM meals WHERE meal_date = ?', [day(2)]);
    assert.deepEqual(rows.map((r) => r.user_id), [users.B.id]);
  });

  test('meal validation', async () => {
    assert.equal((await postMeal(users.A, 'not-a-date', true, true)).status, 400);
    assert.equal((await postMeal(users.A, day(1), 'maybe', true)).status, 400);
  });
});

describe('Calculation scenario TC-04 / TC-06 / TC-07 / TC-08 / TC-10', () => {
  before(wipeLedger);

  test('build scenario: A=20 meals, B=40 meals, expenses 3000, payments 1500 / 1200', async () => {
    for (let d = 1; d <= 20; d++) {
      assert.equal((await postMeal(users.A, day(d), true, false)).status, 200); // 1 meal/day -> 20
      assert.equal((await postMeal(users.B, day(d), true, true)).status, 200); // 2 meals/day -> 40
    }
    // TC-04: A logs 1200.00 "Rice & Chicken", visible to B, total expenses +1200
    const before = await getDash(users.B);
    assert.equal(before.body.kpis.totalExpenses, '0.00');
    const exp = await postExpense(users.A, { amount: 1200, description: 'Rice & Chicken', date: day(1) });
    assert.equal(exp.status, 201);
    assert.equal(exp.body.expense.userId, users.A.id);
    assert.equal(exp.body.expense.userName, 'Alice Rahman');
    assert.equal(exp.body.expense.description, 'Rice & Chicken'); // '&' preserved (React escapes on output)
    const seenByB = await request(app).get(API('/expenses')).set(bearer(users.B.token));
    assert.equal(seenByB.body.expenses.length, 1);
    assert.equal(seenByB.body.total, '1200.00');
    assert.equal((await postExpense(users.B, { amount: '1800.00', description: 'Fish & Oil', date: day(3) })).status, 201);

    assert.equal((await postPayment(users.A, { amount: 1500, date: day(2) })).status, 201);
    assert.equal((await postPayment(users.B, { amount: 1200, date: day(2) })).status, 201);
  });

  test('TC-06 rate = 3000/60 = 50.00; costs 1000.00 and 2000.00', async () => {
    const res = await request(app).get(API('/users/overview')).set(bearer(users.C.token));
    assert.equal(res.status, 200);
    assert.equal(res.body.totals.meals, 60);
    assert.equal(res.body.totals.expenses, '3000.00');
    assert.equal(res.body.totals.mealRate, '50.0000');
    const byName = Object.fromEntries(res.body.users.map((u) => [u.name, u]));
    assert.equal(byName['Alice Rahman'].mealCost, '1000.00');
    assert.equal(byName['Bob Karim'].mealCost, '2000.00');
  });

  test('TC-07 A = +500.00 RECEIVABLE, B = -800.00 PAYABLE, C settled', async () => {
    const res = await request(app).get(API('/users/overview')).set(bearer(users.C.token));
    const byName = Object.fromEntries(res.body.users.map((u) => [u.name, u]));
    assert.equal(byName['Alice Rahman'].balance, '500.00');
    assert.equal(byName['Alice Rahman'].status, 'RECEIVABLE');
    assert.equal(byName['Bob Karim'].balance, '-800.00');
    assert.equal(byName['Bob Karim'].status, 'PAYABLE');
    assert.equal(byName['Chris Sakib'].status, 'SETTLED');
    assert.deepEqual(res.body.groups.payable.map((u) => u.name), ['Bob Karim']);
    assert.deepEqual(res.body.groups.receivable.map((u) => u.name), ['Alice Rahman']);
    assert.deepEqual(res.body.groups.settled.map((u) => u.name), ['Chris Sakib']);
  });

  test('TC-08 overview has every column for all 3 users + highest expense', async () => {
    const res = await request(app).get(API('/users/overview')).set(bearer(users.A.token));
    assert.equal(res.body.users.length, 3);
    for (const u of res.body.users) {
      for (const k of ['name', 'lunch', 'dinner', 'meals', 'expenses', 'paid', 'mealCost', 'balance', 'status']) assert.ok(k in u, `missing ${k}`);
    }
    const a = res.body.users.find((u) => u.userId === users.A.id);
    assert.equal(a.lunch, 20);
    assert.equal(a.dinner, 0);
    assert.equal(a.expenses, '1200.00');
    assert.equal(res.body.highestExpense.amount, '1800.00');
    assert.equal(res.body.highestExpense.users[0].name, 'Bob Karim');
  });

  test('TC-10 dashboard exposes all 10 KPIs matching the database', async () => {
    const res = await getDash(users.C);
    assert.equal(res.status, 200);
    const k = res.body.kpis;
    assert.deepEqual(
      [k.totalUsers, k.totalMeals, k.totalLunch, k.totalDinner, k.totalExpenses, k.mealRate, k.totalPayments, k.usersToPay, k.usersToReceive],
      [3, 60, 40, 20, '3000.00', '50.0000', '2700.00', 1, 1]
    );
    assert.equal(res.body.balances.length, 3);
    assert.equal(res.body.payableUsers[0].name, 'Bob Karim');
    assert.equal(res.body.receivableUsers[0].name, 'Alice Rahman');
    assert.equal(res.body.recentExpenses.length, 2);
    assert.equal(res.body.me.status, 'SETTLED');

    // ground truth straight from MySQL
    const [[m]] = await pool.query('SELECT SUM(lunch) l, SUM(dinner) d FROM meals');
    const [[e]] = await pool.query('SELECT SUM(amount) s FROM expenses');
    const [[p]] = await pool.query('SELECT SUM(amount) s FROM payments');
    assert.equal(Number(m.l), k.totalLunch);
    assert.equal(Number(m.d), k.totalDinner);
    assert.equal(e.s, k.totalExpenses);
    assert.equal(p.s, k.totalPayments);
  });

  test('changes by one user show up immediately for another user (NFR-03)', async () => {
    const before = await getDash(users.C);
    await postPayment(users.B, { amount: '800.00', date: day(4) });
    const after = await getDash(users.C);
    assert.equal(after.body.kpis.totalPayments, '3500.00');
    assert.notEqual(after.body.kpis.totalPayments, before.body.kpis.totalPayments);
    assert.equal(after.body.kpis.usersToPay, 0);
    assert.equal(after.body.balances.find((u) => u.userId === users.B.id).status, 'SETTLED');
    const overview = await request(app).get(API('/users/overview')).set(bearer(users.A.token));
    assert.equal(overview.body.users.find((u) => u.userId === users.B.id).paid, '2000.00');
  });
});

describe('Expense / payment validation, XSS and ownership', () => {
  test('amount must be > 0 and well-formed', async () => {
    for (const amount of [0, -5, 'abc', '10.999', '', null, 1e12]) {
      const res = await postExpense(users.A, { amount, description: 'x', date: day(1) });
      assert.equal(res.status, 400, `expense amount ${amount}`);
      assert.ok(res.body.errors.amount);
    }
    assert.equal((await postPayment(users.A, { amount: 0, date: day(1) })).status, 400);
    assert.equal((await postPayment(users.A, { amount: 10, date: '2026-13-40' })).status, 400);
    assert.equal((await postExpense(users.A, { amount: 10, description: '   ', date: day(1) })).status, 400);
  });

  test('TC-11 XSS payload in description is stripped before storage', async () => {
    const res = await postExpense(users.A, { amount: 10, description: '<script>alert(1)</script>Onions <img src=x onerror=alert(1)>', date: day(5) });
    assert.equal(res.status, 201);
    assert.ok(!/[<>]/.test(res.body.expense.description), res.body.expense.description);
    const [rows] = await pool.query('SELECT description FROM expenses WHERE id = ?', [res.body.expense.id]);
    assert.ok(!rows[0].description.includes('<script'));
  });

  test('SQL injection payload in description is stored as inert text', async () => {
    const res = await postExpense(users.A, { amount: 11, description: "x'); DELETE FROM expenses; --", date: day(5) });
    assert.equal(res.status, 201);
    const [rows] = await pool.query('SELECT COUNT(*) c FROM expenses');
    assert.ok(Number(rows[0].c) > 1);
  });

  test('users may edit only their own expense/payment (403 otherwise), edits recalculate', async () => {
    const created = await postExpense(users.A, { amount: 100, description: 'Spices', date: day(6) });
    const id = created.body.expense.id;
    const forbidden = await request(app).put(API(`/expenses/${id}`)).set(bearer(users.B.token)).send({ amount: 1, description: 'hack', date: day(6) });
    assert.equal(forbidden.status, 403);

    const before = (await getDash(users.A)).body.kpis.totalExpenses;
    const ok = await request(app).put(API(`/expenses/${id}`)).set(bearer(users.A.token)).send({ amount: '150.50', description: 'Spices & Salt', date: day(6) });
    assert.equal(ok.status, 200);
    assert.equal(ok.body.expense.amount, '150.50');
    const after = (await getDash(users.A)).body.kpis.totalExpenses;
    assert.notEqual(before, after);

    assert.equal((await request(app).put(API('/expenses/999999')).set(bearer(users.A.token)).send({ amount: 1, description: 'x', date: day(6) })).status, 404);
    assert.equal((await request(app).put(API('/expenses/abc')).set(bearer(users.A.token)).send({ amount: 1, description: 'x', date: day(6) })).status, 400);

    const pay = await postPayment(users.A, { amount: 50, date: day(6) });
    const pid = pay.body.payment.id;
    assert.equal((await request(app).put(API(`/payments/${pid}`)).set(bearer(users.C.token)).send({ amount: 1, date: day(6) })).status, 403);
    const pok = await request(app).put(API(`/payments/${pid}`)).set(bearer(users.A.token)).send({ amount: '75.25', date: day(7) });
    assert.equal(pok.status, 200);
    assert.equal(pok.body.payment.amount, '75.25');
  });

  test('future-month dates are rejected', async () => {
    const res = await postExpense(users.A, { amount: 10, description: 'future', date: '2099-01-01' });
    assert.equal(res.status, 400);
    assert.equal((await getDash(users.A, '2099-01')).status, 400);
  });

  test('malformed JSON -> 400, unknown route -> 404', async () => {
    const bad = await request(app).post(API('/auth/login')).set('Content-Type', 'application/json').send('{"email":');
    assert.equal(bad.status, 400);
    assert.equal((await request(app).get(API('/nope')).set(bearer(users.A.token))).status, 404);
  });
});

describe('Monthly history & historical data preservation (TC-09, FR-11)', () => {
  const PAST = '2020-01';
  let frozen;

  before(async () => {
    await pool.query(
      `INSERT INTO meals (user_id, meal_date, lunch, dinner) VALUES (?, '2020-01-05', 1, 1), (?, '2020-01-05', 1, 0), (?, '2020-01-06', 0, 1)`,
      [users.A.id, users.B.id, users.B.id]
    );
    await pool.query(
      `INSERT INTO expenses (user_id, amount, description, expense_date) VALUES (?, 600.00, 'Old groceries', '2020-01-05')`,
      [users.A.id]
    );
    await pool.query(`INSERT INTO payments (user_id, amount, payment_date) VALUES (?, 400.00, '2020-01-07'), (?, 100.00, '2020-01-07')`, [users.A.id, users.B.id]);
  });

  test('past month is archived with its own exact rate and closing balances', async () => {
    // A and B "existed" back then (users are only part of a month if registered before it ended)
    await pool.query('UPDATE users SET created_at = ? WHERE id IN (?, ?)', ['2019-12-01 00:00:00', users.A.id, users.B.id]);
    const res = await request(app).get(API(`/users/overview?month=${PAST}`)).set(bearer(users.A.token));
    assert.equal(res.status, 200);
    assert.equal(res.body.status, 'archived');
    assert.equal(res.body.readOnly, true);
    assert.equal(res.body.totals.meals, 4);
    assert.equal(res.body.totals.expenses, '600.00');
    assert.equal(res.body.totals.mealRate, '150.0000');
    const a = res.body.users.find((u) => u.userId === users.A.id);
    const b = res.body.users.find((u) => u.userId === users.B.id);
    assert.deepEqual([a.mealCost, a.balance, a.status], ['300.00', '100.00', 'RECEIVABLE']);
    assert.deepEqual([b.mealCost, b.balance, b.status], ['300.00', '-200.00', 'PAYABLE']);
    frozen = JSON.stringify(res.body);
  });

  test('archived month appears in /history/months and in the detail endpoint', async () => {
    const list = await request(app).get(API('/history/months')).set(bearer(users.A.token));
    assert.equal(list.status, 200);
    const entry = (list.body.months ?? list.body).find((m) => m.month === PAST);
    assert.ok(entry, 'archived month listed');
    const detail = await request(app).get(API(`/history/months/${PAST}`)).set(bearer(users.A.token));
    assert.equal(detail.status, 200);
    assert.equal(detail.body.readOnly, true);
    assert.equal(detail.body.expenses.records?.length ?? detail.body.expenses.length, 1);
  });

  test('historical data is preserved: writes are refused and current-month changes never alter it', async () => {
    // writes into the archived month are rejected
    const e = await request(app).post(API('/expenses')).set(bearer(users.A.token)).send({ amount: 99, description: 'late', date: '2020-01-20' });
    assert.equal(e.status, 403);
    const m = await request(app).post(API('/meals')).set(bearer(users.A.token)).send({ date: '2020-01-20', lunch: true, dinner: true });
    assert.equal(m.status, 403);

    // current-month activity
    const r1 = await request(app).post(API('/expenses')).set(bearer(users.A.token)).send({ amount: 777, description: 'Now', date: day(1) });
    assert.equal(r1.status, 201);
    await request(app).post(API('/meals')).set(bearer(users.B.token)).send({ date: day(1), lunch: true, dinner: true });

    // even a direct database change to the raw 2020 rows cannot move the frozen snapshot
    await pool.query(`INSERT INTO expenses (user_id, amount, description, expense_date) VALUES (?, 5000.00, 'tamper', '2020-01-09')`, [users.A.id]);

    const again = await request(app).get(API(`/users/overview?month=${PAST}`)).set(bearer(users.A.token));
    assert.equal(JSON.stringify(again.body), frozen);
  });
});

describe('Delete own records', () => {
  test('owner can delete expense/payment; others get 403; totals recalculate; unknown id 404', async () => {
    await wipeLedger();
    const e = await postExpense(users.A, { amount: '100.00', description: 'Delete me', date: day(1) });
    assert.equal(e.status, 201);
    const p = await postPayment(users.A, { amount: '40.00', date: day(1) });
    assert.equal(p.status, 201);

    const forbidden = await request(app).delete(API(`/expenses/${e.body.expense.id}`)).set(bearer(users.B.token));
    assert.equal(forbidden.status, 403);

    const delE = await request(app).delete(API(`/expenses/${e.body.expense.id}`)).set(bearer(users.A.token));
    assert.equal(delE.status, 200);
    const delP = await request(app).delete(API(`/payments/${p.body.payment.id}`)).set(bearer(users.A.token));
    assert.equal(delP.status, 200);

    const dash = await getDash(users.B);
    assert.equal(dash.body.kpis.totalExpenses, '0.00');
    assert.equal(dash.body.kpis.totalPayments, '0.00');

    const missing = await request(app).delete(API(`/expenses/${e.body.expense.id}`)).set(bearer(users.A.token));
    assert.equal(missing.status, 404);
  });
});
