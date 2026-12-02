import { currentMonth, monthOf } from './dates.js';
import { forbidden, badRequest } from './httpError.js';

/**
 * Only the current (open) month accepts writes. Earlier months are archived, read-only
 * history (SRS FR-11); future months cannot be recorded yet.
 */
export function assertOpenMonth(dateStr) {
  const month = monthOf(dateStr);
  const now = currentMonth();
  if (month < now) throw forbidden(`${month} is an archived month and is read-only. Records can only be changed in ${now}.`);
  if (month > now) throw badRequest(`Dates in a future month (${month}) cannot be recorded yet.`, { date: 'Choose a date in the current month.' });
}
