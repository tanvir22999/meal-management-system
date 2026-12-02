// Unit tests - SRS 6.1 "Unit Testing": meal rate, division-by-zero guard, meal cost,
// balance classification, plus the decimal-safe money helpers. No database needed.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  computeRateUnits,
  computeMealCostCents,
  computeBalanceCents,
  settlementStatus,
  buildLedger,
} from '../src/services/calculationService.js';
import { parseAmountToCents, centsToDecimal, decimalToUnits, unitsToDecimal, divRound } from '../src/utils/money.js';
import { sanitizeText, validateTransaction } from '../src/utils/validators.js';

describe('money helpers (no floating point)', () => {
  test('parseAmountToCents accepts valid amounts', () => {
    assert.equal(parseAmountToCents('1200'), 120000n);
    assert.equal(parseAmountToCents('1200.5'), 120050n);
    assert.equal(parseAmountToCents(0.1), 10n);
    assert.equal(parseAmountToCents('99999999.99'), 9999999999n);
  });

  test('parseAmountToCents rejects invalid amounts', () => {
    for (const bad of ['', 'abc', '-5', '1.234', '1e3', '100000000', null, undefined, NaN, Infinity, {}, [], '1,000'])
      assert.equal(parseAmountToCents(bad), null, `should reject ${String(bad)}`);
  });

  test('0.1 + 0.2 style sums stay exact', () => {
    const sum = parseAmountToCents('0.10') + parseAmountToCents('0.20');
    assert.equal(centsToDecimal(sum), '0.30');
  });

  test('decimal <-> units round trip, including negatives', () => {
    assert.equal(decimalToUnits('-12.30', 2), -1230n);
    assert.equal(unitsToDecimal(-1230n, 2), '-12.30');
    assert.equal(unitsToDecimal(0n, 2), '0.00');
    assert.equal(unitsToDecimal(505n, 4), '0.0505');
  });

  test('divRound rounds half away from zero', () => {
    assert.equal(divRound(5n, 2n), 3n);
    assert.equal(divRound(-5n, 2n), -3n);
    assert.equal(divRound(4n, 3n), 1n);
    assert.throws(() => divRound(1n, 0n), RangeError);
  });
});

describe('calculation engine (SRS 3.1)', () => {
  test('TC-06: 3000.00 / 60 meals => rate 50.00; costs 1000 and 2000', () => {
    const rate = computeRateUnits(300000n, 60);
    assert.equal(unitsToDecimal(rate, 4), '50.0000');
    assert.equal(centsToDecimal(computeMealCostCents(20, rate)), '1000.00');
    assert.equal(centsToDecimal(computeMealCostCents(40, rate)), '2000.00');
  });

  test('TC-07: paid 1500 vs cost 1000 => +500 RECEIVABLE; paid 1200 vs 2000 => -800 PAYABLE', () => {
    const a = computeBalanceCents(150000n, 100000n);
    const b = computeBalanceCents(120000n, 200000n);
    assert.equal(centsToDecimal(a), '500.00');
    assert.equal(settlementStatus(a), 'RECEIVABLE');
    assert.equal(centsToDecimal(b), '-800.00');
    assert.equal(settlementStatus(b), 'PAYABLE');
    assert.equal(settlementStatus(0n), 'SETTLED');
  });

  test('TC-05: zero total meals => rate 0.00, no NaN / no throw', () => {
    const rate = computeRateUnits(50000n, 0);
    assert.equal(rate, 0n);
    assert.equal(unitsToDecimal(rate, 4), '0.0000');
    assert.equal(computeMealCostCents(0, rate), 0n);
  });

  test('repeating decimals use consistent half-up rounding (10.00 / 3 meals)', () => {
    const rate = computeRateUnits(1000n, 3); // 3.3333
    assert.equal(unitsToDecimal(rate, 4), '3.3333');
    assert.equal(centsToDecimal(computeMealCostCents(1, rate)), '3.33');
    assert.equal(centsToDecimal(computeMealCostCents(2, rate)), '6.67'); // 6.6666 -> 6.67
  });

  test('buildLedger aggregates users, groups and highest expense', () => {
    const ledger = buildLedger({
      month: '2026-12',
      status: 'open',
      rows: [
        { userId: 1, name: 'A', lunch: 10, dinner: 10, expensesCents: 180000n, paidCents: 150000n },
        { userId: 2, name: 'B', lunch: 20, dinner: 20, expensesCents: 120000n, paidCents: 120000n },
        { userId: 3, name: 'C', lunch: 0, dinner: 0, expensesCents: 0n, paidCents: 0n },
      ],
    });
    assert.equal(ledger.totals.meals, 60);
    assert.equal(ledger.totals.expenses, '3000.00');
    assert.equal(ledger.totals.mealRate, '50.0000');
    assert.equal(ledger.totals.payments, '2700.00');
    assert.deepEqual(
      ledger.users.map((u) => [u.name, u.mealCost, u.balance, u.status]),
      [
        ['A', '1000.00', '500.00', 'RECEIVABLE'],
        ['B', '2000.00', '-800.00', 'PAYABLE'],
        ['C', '0.00', '0.00', 'SETTLED'],
      ]
    );
    assert.equal(ledger.totals.payableCount, 1);
    assert.equal(ledger.totals.receivableCount, 1);
    assert.equal(ledger.totals.settledCount, 1);
    assert.equal(ledger.totals.totalPayable, '800.00');
    assert.equal(ledger.totals.totalReceivable, '500.00');
    assert.equal(ledger.highestExpense.amount, '1800.00');
    assert.deepEqual(ledger.highestExpense.users, [{ userId: 1, name: 'A' }]);
  });

  test('empty ledger (no users / no meals) is all zeros', () => {
    const ledger = buildLedger({ month: '2026-12', status: 'open', rows: [] });
    assert.equal(ledger.totals.mealRate, '0.0000');
    assert.equal(ledger.highestExpense, null);
  });
});

describe('input sanitising / validation', () => {
  test('sanitizeText strips markup', () => {
    assert.equal(sanitizeText('<script>alert(1)</script>Rice &  Dal'), 'alert(1)Rice & Dal');
    assert.equal(sanitizeText('  a\n\tb  '), 'a b');
    assert.ok(!sanitizeText('<img src=x onerror=alert(1)>hi').includes('<'));
  });

  test('validateTransaction enforces amount > 0 and required fields', () => {
    assert.throws(() => validateTransaction({ amount: 0, description: 'x', date: '2026-12-01' }, { kind: 'expense' }));
    assert.throws(() => validateTransaction({ amount: 10, description: '   ', date: '2026-12-01' }, { kind: 'expense' }));
    assert.throws(() => validateTransaction({ amount: 10, date: '2026-02-31' }, { kind: 'payment' }));
    const ok = validateTransaction({ amount: '12.5', description: 'Eggs', date: '2026-12-01' }, { kind: 'expense' });
    assert.deepEqual(ok, { amount: '12.50', date: '2026-12-01', description: 'Eggs' });
  });
});
