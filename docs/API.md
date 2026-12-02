# MMS REST API

Base URL: `http://localhost:5000/api`. All bodies and responses are JSON. Every endpoint except register, login and
`/health` needs `Authorization: Bearer <JWT>` and returns **401** without a valid token.
Money values are strings with 2 decimals (for example `"1200.00"`); the meal rate has 4 (`"92.8799"`).
Dates are `YYYY-MM-DD`, months `YYYY-MM`.

## Errors

```json
{ "error": { "code": "VALIDATION_ERROR", "message": "Please correct the highlighted fields", "details": { "fields": { "amount": "..." } } } }
```

| Status | Meaning |
|---|---|
| 400 | Invalid input (field messages in `details.fields`) |
| 401 | Missing, expired or tampered token; wrong credentials |
| 403 | Editing another user's record, or writing to a closed month |
| 404 | Unknown record or route |
| 409 | Email already registered |
| 429 | Too many auth attempts |

## Auth

| Method | Path | Body | Success |
|---|---|---|---|
| POST | `/auth/register` | `name` (2-100), `email`, `password` | 201 `{ token, user:{id,name,email} }` |
| POST | `/auth/login` | `email`, `password` | 200 `{ token, user }` |
| GET | `/auth/me` | | 200 `{ user }` |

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
