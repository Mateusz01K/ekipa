import { test } from 'node:test';
import assert from 'node:assert/strict';
import { countWorkingDays, easterSunday, isWorkingDay, polishHolidays, startOfWeek } from '../src/lib/dates.js';

test('Easter falls on the right dates', () => {
  assert.equal(easterSunday(2024), '2024-03-31');
  assert.equal(easterSunday(2025), '2025-04-20');
  assert.equal(easterSunday(2026), '2026-04-05');
});

test('movable holidays are counted from Easter (2026)', () => {
  const h = polishHolidays(2026);
  assert.ok(h.has('2026-04-06'), 'Easter Monday');
  assert.ok(h.has('2026-06-04'), 'Corpus Christi');
  assert.ok(h.has('2026-12-24'), 'Wigilia jest wolna od 2025');
  assert.ok(!polishHolidays(2024).has('2024-12-24'), 'Christmas Eve was a working day in 2024');
});

test('weekends and holidays are not working days', () => {
  assert.equal(isWorkingDay('2026-12-05'), false); // Saturday
  assert.equal(isWorkingDay('2026-11-11'), false); // Independence Day
  assert.equal(isWorkingDay('2026-12-03'), true); // Thursday
});

test('counts working days in a range', () => {
  assert.equal(countWorkingDays('2026-12-07', '2026-12-11'), 5); // full week
  assert.equal(countWorkingDays('2026-12-21', '2026-12-27'), 3); // 24, 25, 26 are days off
  assert.equal(countWorkingDays('2026-12-05', '2026-12-06'), 0); // weekend
  assert.equal(countWorkingDays('2026-12-10', '2026-12-09'), 0); // reversed range
});

test('week starts on Monday', () => {
  assert.equal(startOfWeek('2026-12-03'), '2026-11-30');
  assert.equal(startOfWeek('2026-12-06'), '2026-11-30'); // Sunday
  assert.equal(startOfWeek('2026-11-30'), '2026-11-30');
});
