// Decimal-safe money helpers.
//
// All money is handled as BigInt "minor units" (never JS floats):
//   - amounts  -> cents       (scale 2, matches DECIMAL(10,2))
//   - meal rate-> 1/10000 unit (scale 4, matches DECIMAL(10,4))
// DB values arrive from mysql2 as strings, so no float is ever involved.

export const MAX_AMOUNT_CENTS = 9_999_999_999n; // DECIMAL(10,2) upper bound

/** Parse a user-supplied amount ("1200", "1200.5", 1200.5) into cents. Returns null if invalid. */
export function parseAmountToCents(input) {
  let s;
  if (typeof input === 'number') s = Number.isFinite(input) ? String(input) : '';
  else if (typeof input === 'string') s = input.trim();
  else return null;
  if (!/^\d{1,8}(\.\d{1,2})?$/.test(s)) return null;
  const [whole, frac = ''] = s.split('.');
  return BigInt(whole) * 100n + BigInt(frac.padEnd(2, '0'));
}

/** Convert a DB DECIMAL string (e.g. "-12.30") into BigInt units of the given scale. */
export function decimalToUnits(value, scale = 2) {
  const s = String(value ?? '0').trim();
  const m = /^(-)?(\d+)(?:\.(\d+))?$/.exec(s);
  if (!m) throw new Error(`Invalid decimal value: ${s}`);
  const frac = (m[3] ?? '').padEnd(scale, '0').slice(0, scale);
  const units = BigInt(m[2]) * 10n ** BigInt(scale) + BigInt(frac === '' ? '0' : frac);
  return m[1] ? -units : units;
}

/** Convert BigInt units back into a fixed-scale decimal string. */
export function unitsToDecimal(units, scale = 2) {
  const negative = units < 0n;
  const abs = negative ? -units : units;
  const base = 10n ** BigInt(scale);
  const whole = abs / base;
  const frac = (abs % base).toString().padStart(scale, '0');
  return `${negative && abs !== 0n ? '-' : ''}${whole}.${frac}`;
}

/** Integer division rounding half away from zero (consistent rounding rule). */
export function divRound(numerator, denominator) {
  if (denominator === 0n) throw new RangeError('Division by zero');
  const negative = (numerator < 0n) !== (denominator < 0n);
  const n = numerator < 0n ? -numerator : numerator;
  const d = denominator < 0n ? -denominator : denominator;
  const q = (2n * n + d) / (2n * d);
  return negative ? -q : q;
}

export const centsToDecimal = (cents) => unitsToDecimal(cents, 2);
export const decimalToCents = (value) => decimalToUnits(value, 2);
