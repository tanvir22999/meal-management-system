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
├── database/database.sql   schema + sample data
├── docs/API.md         API reference
└── postman/MMS.postman_collection.json
```

## Setup (Visual Studio Code)

Prerequisites: Node.js 18+ and MySQL 8+ running locally.

**1. Create the database.** In the VS Code terminal, from the project root:

```bash
mysql -u root -p < database/database.sql
```

This drops and recreates the MMS tables, then loads sample data (4 users, a closed November and a live current month).
Do not run it against a database you want to keep. Every sample user's password is `password123`
(`rahim@example.com`, `karim@example.com`, `sakib@example.com`, `jahid@example.com`).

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

**3. Start the frontend** (port 5173), in a second terminal:

```bash
cd frontend
npm install
npm run dev
```

Open <http://localhost:5173>. Vite proxies `/api` to `http://localhost:5000`, so no CORS setup is needed in development.
To point at another API, set `VITE_API_URL` (see `frontend/.env.example`).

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

Automated tests run against a separate database (`mms_test`) so your data is untouched:

```bash
cd backend
npm test        # 41 tests: unit (calculation) + API integration
```

The tests drop and recreate the `mms_test` database from `database/database.sql`, so the MySQL user in `.env` needs
privileges to create and drop it (`root` works). Set `DB_NAME_TEST` to use another name.

The suite covers SRS cases TC-01 to TC-11: registration, login, duplicate email (409), missing/tampered JWT (401),
meal toggles, expenses, payments, the TC-06/TC-07 figures (rate 50.00, balances +500 and −800), zero-meal handling,
All Users, dashboard KPIs, history, snapshot immutability, SQL injection and XSS payloads, and multi-user propagation.

**Postman:** import `postman/MMS.postman_collection.json`. Run **Auth > Login** first; it saves the JWT in the
`token` collection variable and every other request uses it. `baseUrl` defaults to `http://localhost:5000/api`.

**Responsive check (TC-12):** in the browser dev tools, set the viewport to 360×800, 768×1024 and 1440×900 and open each page.
Tables switch to cards on small screens and the page never scrolls horizontally.

## Security notes

bcrypt (10+ rounds), JWT on every route except register/login/health, parameterized SQL only, input validation,
HTML stripped from descriptions (and React escapes output), helmet headers, rate limiting on `/api/auth`
(50 attempts per 15 minutes per IP), and ownership checks so a user can only change their own records.
Everyone signed in can read the shared ledger by design.

## Production build

```bash
cd frontend && npm run build     # outputs frontend/dist
cd ../backend && NODE_ENV=production npm start
```

Serve `frontend/dist` from a web server that proxies `/api` to the backend, or set `VITE_API_URL` before building
and add the frontend origin to `CLIENT_ORIGIN`.
