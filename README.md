# Meal Management System (MMS)

A multi-user shared meal and expense ledger for hostels, messes and co-living flats, built from `SRS-MMS-2026-01`.
Members record their own Lunch/Dinner, expenses and payments. Everyone can see everyone's records, and the backend
calculates the meal rate, each person's meal cost and their payable or receivable balance.

| Layer | Stack |
|---|---|
| Frontend | React 19, Vite, Tailwind CSS, React Router, Axios, Recharts, Lucide icons, Inter font |
| Backend | Node.js, Express, JWT, bcryptjs, helmet, express-rate-limit |
| Database | MySQL 8+ (`mysql2`), `DECIMAL(10,2)` money, foreign keys, unique and date indexes |

## Project layout

```
meal-management-system/
├── backend/            Express API  (src/routes, src/services, src/middleware, tests/)
├── frontend/           React SPA    (src/pages, src/components, src/context)
├── database/database.sql   schema + sample data (fresh installs)
├── database/migrations/    safe, idempotent upgrades for existing databases
├── docs/API.md         API reference
└── postman/MMS.postman_collection.json
```

## Setup (Visual Studio Code)

Prerequisites: Node.js 18+ and MySQL 8+ running locally.

**1. Create the database.** In the VS Code terminal, from the project root:

```bash
mysql -u root -p < database/database.sql
```

This creates the `meal_management` database and tables if they do not exist and loads sample data
(4 members, closed October/November and a live current month). It never drops anything, so it is safe to re-run.
Every sample member's password is `password123`
(`rahim@example.com`, `karim@example.com`, `sakib@example.com`, `jahid@example.com`).
There is **no default admin account** - create one in step 3.

**2. Start the backend** (port 5000):

```bash
cd backend
npm install
cp .env.example .env      # Windows: copy .env.example .env
# edit .env: set DB_USER, DB_PASSWORD and a long random JWT_SECRET
npm run dev
```

Generate a secret with `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`.
The server refuses to start without a `JWT_SECRET` (and in production it must be at least 32 characters).

**3. Create the first administrator** (one time, see [Admin Panel](#admin-panel)):

```bash
cd backend
npm run admin:create
```

**4. Start the frontend** (port 5173), in a second terminal:

```bash
cd frontend
npm install
npm run dev
```

Open <http://localhost:5173>. Vite proxies `/api` to `http://localhost:5000`, so no CORS setup is needed in development.
To point at another API, set `VITE_API_URL` (see `frontend/.env.example`).

## Admin Panel

Two roles exist: **ADMIN** and **MEMBER**. Admins get an *Administration* section (Admin Dashboard, Members, Reports)
and keep full access to the normal meal features. Members cannot see the admin pages, and every `/api/admin/*`
request is re-checked on the server (role and active status are read from MySQL on every request, never trusted
from the token).

### Upgrading an existing database (no data loss)

```bash
cd backend
npm run db:migrate
# or, without Node:  mysql -u root -p meal_management < database/migrations/001_add_user_roles.sql
```

The migration only *adds* `users.role` (default `MEMBER`), `users.is_active` (default `1`), `users.password_changed_at`
and an index. It is idempotent (safe to run repeatedly) and all existing users, meals, expenses, payments and history
are untouched; every existing user becomes an active MEMBER. Take a backup first on real data:
`mysqldump -u root -p meal_management > backup.sql`. `npm run db:init` also applies pending migrations.

### Creating the first admin

```bash
cd backend
npm run admin:create
```

You are prompted for name, email and a hidden password (min 10 characters, letters + numbers). For scripts, set
`ADMIN_NAME`, `ADMIN_EMAIL` and `ADMIN_PASSWORD` in the environment instead; the password is **never** accepted as a
command-line argument. The password is bcrypt-hashed and never stored, printed or logged. The command refuses to run
if an admin already exists (a database lock also stops two simultaneous runs); `npm run admin:create -- --additional`
adds another one deliberately. Admins cannot be created through the web app or the API.

### Rules enforced by the API

- Public registration always creates a MEMBER (a `role` in the request body is ignored) and is **disabled when
  `NODE_ENV=production`** unless `ALLOW_REGISTRATION=true`. The UI hides the Register links accordingly.
- Admins create members (always MEMBER), edit name/email, reset passwords (this also signs the member out everywhere),
  and activate/deactivate accounts. Deactivated accounts get 403 on login and on every API call, immediately.
- The last active admin cannot be deactivated or deleted, and admins cannot delete themselves or edit/reset each other.
- A member with any meals, expenses, payments or archived history cannot be deleted (409) - deactivate instead -
  so the financial ledger and historical snapshots stay intact. Members with no records can be deleted.
- Deactivated members keep their history and remain in the month's ledger so balances stay correct.

### Environment variables

| Variable | Purpose |
|---|---|
| `JWT_SECRET` | Required. Long random string (32+ chars in production) |
| `JWT_EXPIRES_IN` | Token lifetime, default `7d` |
| `NODE_ENV` | `production` turns public registration off |
| `ALLOW_REGISTRATION` | `true`/`false` overrides the NODE_ENV default |
| `AUTH_RATE_LIMIT_MAX` | Login/register attempts per IP per 15 min (default 30) |
| `CLIENT_ORIGIN` | Allowed CORS origin(s) |
| `ADMIN_NAME`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Optional, only for non-interactive `admin:create` |

`.env` files are git-ignored; commit only `.env.example`.

## How the money works (SRS 3.1)

All arithmetic is in `backend/src/services/calculationService.js`, using BigInt fixed-point integers (no JS floats).

- Meal rate = total expenses ÷ total meals for the month, or `0.00` when there are no meals.
- Meal cost = user meals × meal rate. Balance = total paid − meal cost.
- Balance > 0 is RECEIVABLE, < 0 is PAYABLE, = 0 is SETTLED.
- Rounding: the rate is rounded half-up to 4 decimals, each meal cost to 2 decimals, and the balance is the exact difference.
  The 4-decimal rate is shown so a rate like 92.8799 is not misread as 92.88.
- The frontend never sends or computes totals. It only displays what the API returns.

## Monthly history and archival

The billing month follows `APP_TIMEZONE` (default `Asia/Dhaka`). When a month ends:

- An immutable snapshot (rate, totals, per-user cost and balance) is stored in `monthly_snapshots` and `monthly_snapshot_users`.
  It is created at server start, hourly, and on first read, and is never updated.
- Creating, editing or deleting a meal, expense or payment dated in a closed month is rejected with HTTP 403.
- The History page shows closed months as read-only records.

## Testing

Automated tests run against a separate database (`meal_management_test`) so your data is untouched:

```bash
cd backend
npm test        # 71 tests: calculation unit tests, API integration, admin panel / roles
```

The tests drop and recreate the `meal_management_test` database from `database/database.sql`, so the MySQL user in `.env`
needs privileges to create and drop it (`root` works).

`tests/admin.test.js` covers the Admin Panel: one-time admin bootstrap (including a race), admin/member login and JWT
claims, public registration disabled in production, member CRUD, deactivation and re-activation, password reset and
session revocation, last-active-admin protection, safe delete, role-escalation attempts (forged token claims, `role` in
bodies), pagination/search/SQL-injection safety, and the admin dashboard/report figures.

The suite covers SRS cases TC-01 to TC-11: registration, login, duplicate email (409), missing/tampered JWT (401),
meal toggles, expenses, payments, the TC-06/TC-07 figures (rate 50.00, balances +500 and −800), zero-meal handling,
All Users, dashboard KPIs, history, snapshot immutability, SQL injection and XSS payloads, and multi-user propagation.

**Postman:** import `postman/MMS.postman_collection.json`. Run **Auth > Login** first; it saves the JWT in the
`token` collection variable and every other request uses it. For the **Admin** folder, set the `adminEmail` /
`adminPassword` variables and run **Admin > Admin login** (saves `adminToken`). `baseUrl` defaults to `http://localhost:5000/api`.

**Responsive check (TC-12):** in the browser dev tools, set the viewport to 360×800, 768×1024 and 1440×900 and open each page.
Tables switch to cards on small screens and the page never scrolls horizontally.

## Security notes

bcrypt (10+ rounds), JWT on every route except register/login/health, parameterized SQL only, input validation,
HTML stripped from descriptions (and React escapes output), helmet headers, rate limiting on `/api/auth`
(30 attempts per 15 minutes per IP by default), role-based authorization with a live database check on every request,
the one-time admin bootstrap CLI, and ownership checks so a user can only change their own records.
Everyone signed in can read the shared ledger by design.

## Production build

```bash
cd frontend && npm run build     # outputs frontend/dist
cd ../backend && NODE_ENV=production npm start
```

Serve `frontend/dist` from a web server that proxies `/api` to the backend, or set `VITE_API_URL` before building
and add the frontend origin to `CLIENT_ORIGIN`.

## Live Demo

 **Live Website:** https://mealsystem-pearl.vercel.app/

## Source Code

**GitHub Repository:** https://github.com/tanvir22999/meal-management-system

## Deployment

- Frontend: Vercel
- Backend: Render
- Database: TiDB Cloud
