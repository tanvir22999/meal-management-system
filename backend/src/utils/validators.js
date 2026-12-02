import { badRequest } from './httpError.js';
import { isValidDate, isValidMonth, currentMonth, monthOf } from './dates.js';
import { parseAmountToCents, centsToDecimal } from './money.js';

/**
 * XSS hardening for free text (NFR-02). React also escapes on output, but we never
 * store markup: strip tags and control characters, collapse whitespace.
 */
export function sanitizeText(value) {
  return String(value ?? '')
    .replace(/<[^>]*>?/g, '') // remove tags (including unterminated ones)
    .replace(/[<>]/g, '')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function passwordError(password) {
  if (typeof password !== 'string' || password.length < 8) return 'Password must be at least 8 characters.';
  if (password.length > 72) return 'Password must be 72 characters or fewer.';
  if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) return 'Password must contain at least one letter and one number.';
  return null;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function validateRegistration(body = {}) {
  const errors = {};
  const name = sanitizeText(body.name);
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const password = typeof body.password === 'string' ? body.password : '';

  if (name.length < 2) errors.name = 'Full name must be at least 2 characters.';
  else if (name.length > 100) errors.name = 'Full name must be 100 characters or fewer.';

  if (!email) errors.email = 'Email is required.';
  else if (email.length > 150 || !EMAIL_RE.test(email)) errors.email = 'Enter a valid email address.';

  const pwError = passwordError(password);
  if (pwError) errors.password = pwError;

  if (body.confirmPassword !== undefined && body.confirmPassword !== password)
    errors.confirmPassword = 'Passwords do not match.';

  if (Object.keys(errors).length) throw badRequest('Validation failed', errors);
  return { name, email, password };
}

export function validateLogin(body = {}) {
  const errors = {};
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const password = typeof body.password === 'string' ? body.password : '';
  if (!email) errors.email = 'Email is required.';
  if (!password) errors.password = 'Password is required.';
  if (Object.keys(errors).length) throw badRequest('Validation failed', errors);
  return { email, password };
}

/** Validate a boolean-ish meal flag (true/false/0/1). */
function toFlag(value) {
  if (value === true || value === 1 || value === '1' || value === 'true') return 1;
  if (value === false || value === 0 || value === '0' || value === 'false') return 0;
  return null;
}

export function validateMeal(body = {}) {
  const errors = {};
  const date = body.date ?? body.mealDate;
  const lunch = toFlag(body.lunch);
  const dinner = toFlag(body.dinner);
  if (!isValidDate(date)) errors.date = 'Date must be a valid date in YYYY-MM-DD format.';
  if (lunch === null) errors.lunch = 'Lunch must be true or false.';
  if (dinner === null) errors.dinner = 'Dinner must be true or false.';
  if (Object.keys(errors).length) throw badRequest('Validation failed', errors);
  return { date, lunch, dinner };
}

/** Shared validation for expenses (amount, description, date) and payments (amount, date). */
export function validateTransaction(body = {}, { kind }) {
  const errors = {};
  const date = body.date ?? (kind === 'expense' ? body.expenseDate : body.paymentDate);
  const cents = parseAmountToCents(body.amount);

  if (cents === null) errors.amount = 'Amount must be a number with at most 2 decimal places (max 99,999,999.99).';
  else if (cents <= 0n) errors.amount = 'Amount must be greater than zero.';

  if (!isValidDate(date)) errors.date = 'Date must be a valid date in YYYY-MM-DD format.';

  let description;
  if (kind === 'expense') {
    description = sanitizeText(body.description);
    if (!description) errors.description = 'Description is required.';
    else if (description.length > 255) errors.description = 'Description must be 255 characters or fewer.';
  }

  if (Object.keys(errors).length) throw badRequest('Validation failed', errors);
  return { amount: centsToDecimal(cents), date, description };
}

/** Optional ?month=YYYY-MM query parameter (defaults to the current month). */
export function parseMonthParam(value) {
  if (value === undefined || value === '') return currentMonth();
  if (!isValidMonth(value)) throw badRequest('month must be in YYYY-MM format.');
  if (value > currentMonth()) throw badRequest('Future months are not available.');
  return value;
}

export { monthOf };

// ---------------------------------------------------------------- admin: member management

/** Admin edits name/email only. Role and status have no public path through this endpoint. */
export function validateMemberUpdate(body = {}) {
  if (['role', 'isActive', 'is_active'].some((k) => k in body)) {
    throw badRequest('Role and status cannot be changed here. Use the status endpoint; admin roles are managed only through the bootstrap CLI.');
  }
  const errors = {};
  const name = sanitizeText(body.name);
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  if (name.length < 2) errors.name = 'Full name must be at least 2 characters.';
  else if (name.length > 100) errors.name = 'Full name must be 100 characters or fewer.';
  if (!email) errors.email = 'Email is required.';
  else if (email.length > 150 || !EMAIL_RE.test(email)) errors.email = 'Enter a valid email address.';
  if (Object.keys(errors).length) throw badRequest('Validation failed', errors);
  return { name, email };
}

export function validateStatus(body = {}) {
  if (typeof body.isActive !== 'boolean') throw badRequest('Validation failed', { isActive: 'isActive must be true or false.' });
  return { isActive: body.isActive };
}

export function validatePasswordReset(body = {}) {
  const password = typeof body.password === 'string' ? body.password : '';
  const err = passwordError(password);
  if (err) throw badRequest('Validation failed', { password: err });
  if (body.confirmPassword !== undefined && body.confirmPassword !== password) {
    throw badRequest('Validation failed', { confirmPassword: 'Passwords do not match.' });
  }
  return { password };
}

export function parseId(value) {
  const id = Number(value);
  if (!Number.isInteger(id) || id <= 0) throw badRequest('Invalid id.');
  return id;
}

const SORTS = { name: 'u.name', email: 'u.email', createdAt: 'u.created_at' };

/** page / pageSize / q / status / role / sort / order - everything whitelisted, nothing interpolated. */
export function parseMemberQuery(query = {}) {
  const page = Math.max(1, Number.parseInt(query.page, 10) || 1);
  const pageSize = Math.min(100, Math.max(1, Number.parseInt(query.pageSize, 10) || 10));
  const q = sanitizeText(query.q ?? query.search ?? '').slice(0, 100);
  const status = ['active', 'inactive'].includes(query.status) ? query.status : 'all';
  const role = ['ADMIN', 'MEMBER'].includes(query.role) ? query.role : null;
  const sortKey = Object.hasOwn(SORTS, query.sort) ? query.sort : 'createdAt';
  const order = String(query.order).toLowerCase() === 'asc' ? 'ASC' : 'DESC';
  return { page, pageSize, q, status, role, sortColumn: SORTS[sortKey], order };
}
