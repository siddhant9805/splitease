// Date helpers for recurring expenses. Dates are plain "YYYY-MM-DD" strings and all math is done in UTC,
// so the server timezone can never shift a date by one day.

const pad = (n) => String(n).padStart(2, '0');
const fmt = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;

function parse(value) {
  const [y, m, d] = value.split('-').map(Number);
  return { y, m, d };
}

// m is 1-based (1 = January).
const daysInMonth = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();

export function isValidDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const { y, m, d } = parse(value);
  return m >= 1 && m <= 12 && d >= 1 && d <= daysInMonth(y, m);
}

// The run date after `current`. Monthly runs stick to anchorDay (the day of the month the
// schedule started on), clamped to the length of the month: 31 Jan -> 28 Feb -> 31 Mar.
export function nextRunDate(current, frequency, anchorDay) {
  const { y, m, d } = parse(current);
  if (frequency === 'weekly') {
    const t = new Date(Date.UTC(y, m - 1, d + 7));
    return fmt(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
  }
  const ny = m === 12 ? y + 1 : y;
  const nm = m === 12 ? 1 : m + 1;
  return fmt(ny, nm, Math.min(anchorDay, daysInMonth(ny, nm)));
}

// Moves a run date forward until it is today or later. Used when a paused schedule is resumed,
// so missed runs are skipped instead of being created all at once.
export function firstOnOrAfter(date, today, frequency, anchorDay) {
  let next = date;
  while (next < today) next = nextRunDate(next, frequency, anchorDay);
  return next;
}