// Dates are 'YYYY-MM-DD' strings and all math is done in UTC, so the time zone never shifts them.

export function parseDate(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

export function formatDate(date) {
  return date.toISOString().slice(0, 10);
}

export function addDays(iso, days) {
  const d = parseDate(iso);
  d.setUTCDate(d.getUTCDate() + days);
  return formatDate(d);
}

// Easter Sunday (Meeus/Jones/Butcher algorithm for the Gregorian calendar).
export function easterSunday(year) {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return formatDate(new Date(Date.UTC(year, month - 1, day)));
}

const holidayCache = new Map();

// Public holidays in Poland. Since 2025 Christmas Eve (24 December) is also a day off.
export function polishHolidays(year) {
  if (holidayCache.has(year)) return holidayCache.get(year);
  const easter = easterSunday(year);
  const fixed = ['01-01', '01-06', '05-01', '05-03', '08-15', '11-01', '11-11', '12-25', '12-26'];
  if (year >= 2025) fixed.push('12-24');
  const holidays = new Set([
    ...fixed.map((md) => `${year}-${md}`),
    easter,
    addDays(easter, 1), // Easter Monday
    addDays(easter, 49), // Pentecost (Sunday)
    addDays(easter, 60), // Corpus Christi
  ]);
  holidayCache.set(year, holidays);
  return holidays;
}

export function isWorkingDay(iso) {
  const day = parseDate(iso).getUTCDay();
  if (day === 0 || day === 6) return false;
  return !polishHolidays(Number(iso.slice(0, 4))).has(iso);
}

// Number of working days in [start, end] (both dates included).
export function countWorkingDays(start, end) {
  if (end < start) return 0;
  let count = 0;
  for (let d = start; d <= end; d = addDays(d, 1)) {
    if (isWorkingDay(d)) count += 1;
  }
  return count;
}

// Monday of the week the given date falls in.
export function startOfWeek(iso) {
  const day = parseDate(iso).getUTCDay();
  const diff = day === 0 ? -6 : 1 - day;
  return addDays(iso, diff);
}

export function today() {
  // Today's date in server local time.
  const now = new Date();
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
}
