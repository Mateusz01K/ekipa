import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  employeeSchema,
  employeeUpdateSchema,
  leaveSchema,
  webhookSchema,
  webhookUpdateSchema,
} from '../src/lib/schemas.js';

test('a new employee gets default values', () => {
  const e = employeeSchema.parse({ email: 'a@b.pl', full_name: 'Jan Test', password: 'haslo1234' });
  assert.equal(e.role, 'employee');
  assert.equal(e.annual_leave_days, 26);
});

test('editing an employee does not overwrite fields that were not sent', () => {
  assert.deepEqual(employeeUpdateSchema.parse({ active: false }), { active: false });
});

test('webhook: active by default, but renaming does not activate it', () => {
  const created = webhookSchema.parse({ name: 'x', url: 'https://example.com/hook', events: ['*'] });
  assert.equal(created.active, true);
  assert.deepEqual(webhookUpdateSchema.parse({ name: 'y' }), { name: 'y' });
});

test('leave request: end before start and invalid date are rejected', () => {
  assert.equal(leaveSchema.safeParse({ type: 'vacation', start_date: '2026-12-10', end_date: '2026-12-09' }).success, false);
  assert.equal(leaveSchema.safeParse({ type: 'vacation', start_date: '2026-02-30', end_date: '2026-03-02' }).success, false);
});
