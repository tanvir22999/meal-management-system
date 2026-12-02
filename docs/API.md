# MMS REST API

Base URL: `http://localhost:5000/api`. All bodies and responses are JSON. Every endpoint except register, login and
`/health` needs `Authorization: Bearer <JWT>` and returns **401** without a valid token.
Money values are strings with 2 decimals (for example `"1200.00"`); the meal rate has 4 (`"92.8799"`).
Dates are `YYYY-MM-DD`, months `YYYY-MM`.

## Errors

```json
{ "message": "Validation failed", "errors": { "amount": "Amount must be greater than zero." } }
```

`errors` (field -> message) is present only for validation and conflict errors.

| Status | Meaning |
|---|---|
| 400 | Invalid input |
| 401 | Missing, expired or tampered token; wrong credentials; token issued before a password reset |
| 403 | Not allowed: deactivated account, non-admin on an admin endpoint, editing another user's record, writing to a closed month, registration disabled |
| 404 | Unknown record or route |
| 409 | Conflict: duplicate email, last active admin, member with financial history |
| 429 | Too many auth attempts |

## Auth

| Method | Path | Body | Success |
|---|---|---|---|
| GET | `/auth/config` | | 200 `{ registrationEnabled }` (public) |
| POST | `/auth/register` | `name` (2-100), `email`, `password` | 201 `{ token, user:{id,name,email,role} }`. Always `MEMBER` (a `role` field is ignored). **403 when registration is disabled** (production default) |
| POST | `/auth/login` | `email`, `password` | 200 `{ token, user }`. 401 bad credentials, **403 deactivated account** |
| GET | `/auth/me` | | 200 `{ user }` |

The JWT carries `sub` (user id) and `role`. The server still reloads role and `is_active` from the database on every
request, so a stale or forged claim never grants access.

## Dashboard

`GET /dashboard?month=YYYY-MM` (defaults to the current billing month).

| Field | Content |
|---|---|
| `month`, `status` (`open`/`archived`), `readOnly` | Period and whether it is closed |
| `kpis` | `totalUsers`, `totalMeals`, `totalLunch`, `totalDinner`, `totalExpenses`, `mealRate`, `totalPayments`, `usersToPay`, `usersToReceive`, `settledUsers`, `totalPayable`, `totalReceivable` |
| `balances[]` | Every user: `userId`, `name`, `lunch`, `dinner`, `meals`, `expenses`, `paid`, `mealCost`, `balance`, `status` |
| `payableUsers[]`, `receivableUsers[]`, `settledUsers[]` | `balances` grouped by status |
| `me` | The caller's row from `balances` |
| `recentExpenses[]`, `expenseStats` | Latest 5 expenses; `{ count, total, average, largest }` |
| `mealsByDay[]`, `expensesByDay[]` | Chart series |
| `highestExpense` | `{ amount, users[] }` |

## Meals

| Method | Path | Notes |
|---|---|---|
| GET | `/meals?date=YYYY-MM-DD` | Every user's `lunch`/`dinner` for that day with `dailyMeals`, `monthlyMeals`, `overallMeals`, plus `dailyTotal`, `monthlyTotal`, `overallTotal`. Defaults to today. |
| GET | `/meals?month=YYYY-MM` | All meal rows in the month |
| POST | `/meals` | `{ date, lunch, dinner }` (0/1 or booleans). Upserts the **caller's** row; any `userId` in the body is ignored. 403 for a closed month. |

## Expenses and payments

`/expenses` takes `amount`, `description`, `date`; `/payments` takes `amount`, `date`.

| Method | Path | Notes |
|---|---|---|
| GET | `/expenses?month=YYYY-MM` | `{ expenses[], count, total, perUser[], mealRate, readOnly }`; each record has `userId`, `userName`, `amount`, `description`, `date` |
| POST | `/expenses` | `amount` > 0 with at most 2 decimals; `description` required (max 255, HTML stripped). 201 `{ message, expense, ledger }` |
| PUT | `/expenses/:id` | Own records only (403 otherwise) |
| DELETE | `/expenses/:id` | Own records only |
| GET / POST / PUT / DELETE | `/payments[...]` | Identical, without `description` (list key is `payments`) |

Writes to a closed month return 403. Every write recalculates the month in the same transaction and returns the new `ledger`.

## Users overview

`GET /users/overview?month=YYYY-MM` returns `{ month, status, readOnly, totals, users[], highestExpense, groups }`.
`totals` has `users`, `lunch`, `dinner`, `meals`, `expenses`, `payments`, `mealRate`, `totalPayable`, `totalReceivable`,
`payableCount`, `receivableCount`, `settledCount`. Each `users[]` row has `lunch`, `dinner`, `meals`, `expenses`, `paid`,
`mealCost`, `balance`, `status` (`RECEIVABLE` | `PAYABLE` | `SETTLED`). `groups` has `payable[]`, `receivable[]`, `settled[]`.

## History

| Method | Path | Notes |
|---|---|---|
| GET | `/history/months` | `{ currentMonth, months[] }`; each has `month`, `status`, `totalUsers`, `totalLunch`, `totalDinner`, `totalMeals`, `totalExpenses`, `totalPayments`, `mealRate`, `archivedAt` |
| GET | `/history/months/:month` | `{ month, status, readOnly, archivedAt, ledger, groups, expenses[], payments[], mealsByDay[] }`; `ledger` has the same `totals` and `users[]` as the overview |

Finished months are served from an immutable snapshot, so figures never change after the month ends.

## Health

`GET /health` returns `{ "status": "ok" }`.

## Admin API

Every `/admin/*` endpoint requires a valid token **and** the `ADMIN` role: **401** without a token, **403** for members.

| Method | Path | Notes |
|---|---|---|
| GET | `/admin/me` | `{ admin }` - the caller's profile |
| GET | `/admin/dashboard?month=YYYY-MM` | `{ month, status, readOnly, members:{total,active,inactive,admins}, kpis, charts }`. `kpis`: `totalMembers`, `activeMembers`, `inactiveMembers`, `totalMeals`, `allTimeMeals`, `monthlyExpenses`, `monthlyPayments`, `mealRate`, `totalReceivable`, `totalPayable`. `charts`: `expensesByDay[]`, `paymentsByDay[]` (`{date,amount}`), `mealStats`, `memberActivity[]`, `monthlyTrend[]` (last 6 months) |
| GET | `/admin/members` | Query: `q` (name/email search), `status` (`active`/`inactive`/`all`), `role`, `page`, `pageSize` (max 100, default 10), `sort` (`name`/`email`/`createdAt`), `order`. Returns `{ members[], pagination:{page,pageSize,total,totalPages} }`; each member: `id,name,email,role,isActive,createdAt,hasRecords` |
| GET | `/admin/members/:id` | `{ member, lifetime, currentMonth:{month,mealRate,standing}, recentExpenses[], recentPayments[] }` |
| POST | `/admin/members` | `name`, `email`, `password` -> 201 `{ member }`. Always role MEMBER. 409 duplicate email |
| PUT | `/admin/members/:id` | `name`, `email`. 400 if `role`/`isActive` supplied. 403 when editing another admin |
| PATCH | `/admin/members/:id/status` | `{ "isActive": true\|false }`. 409 if it would deactivate the last active admin |
| PATCH | `/admin/members/:id/password` | `{ "password": "..." }` (8+ chars, letter + number). Signs the member out everywhere. 403 for another admin's account |
| DELETE | `/admin/members/:id` | 409 if the member has any meals, expenses, payments or snapshots (deactivate instead) or is the last active admin; 400 for your own account |
| GET | `/admin/reports/overview` | All-time totals, current-month payable/receivable groups, every billing month, top spenders, top eaters |
| GET | `/admin/reports/monthly?month=YYYY-MM` | The month's full ledger (`totals`, `users[]`, `groups`), `expenses[]`, `payments[]`, `mealsByDay[]` |

Password hashes and secrets are never returned by any endpoint.
