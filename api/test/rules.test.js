import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateLeave } from '../src/services/leaveRules.js';
import { retryDelaySeconds, sign, verifySignature } from '../src/services/webhooks.js';

const base = {
  type: 'vacation',
  startDate: '2026-12-07',
  endDate: '2026-12-11',
  workingDays: 5,
  annualDays: 26,
  usedTotal: 0,
  usedOnDemand: 0,
};

test('a valid request passes', () => {
  assert.equal(validateLeave(base), null);
});

test('no working days in the period', () => {
  assert.match(validateLeave({ ...base, workingDays: 0 }), /nie ma dni roboczych/);
  // sick leave may cover only a weekend
  assert.equal(validateLeave({ ...base, type: 'sick', workingDays: 0 }), null);
});

test('not enough leave days', () => {
  assert.match(validateLeave({ ...base, usedTotal: 24 }), /do wykorzystania 2/);
  // sick and unpaid leave do not use the balance
  assert.equal(validateLeave({ ...base, type: 'sick', usedTotal: 26 }), null);
  assert.equal(validateLeave({ ...base, type: 'unpaid', usedTotal: 26 }), null);
});

test('on-demand leave: at most 4 days a year', () => {
  const onDemand = { ...base, type: 'on_demand', workingDays: 1 };
  assert.equal(validateLeave({ ...onDemand, usedOnDemand: 3 }), null);
  assert.match(validateLeave({ ...onDemand, usedOnDemand: 4 }), /zostało: 0/);
});

test('leave across New Year must be split', () => {
  assert.match(validateLeave({ ...base, startDate: '2026-12-28', endDate: '2027-01-04' }), /dwa osobne/);
});

test('webhook signature: valid passes, changed body fails', () => {
  const body = JSON.stringify({ event: 'leave.approved' });
  const signature = `sha256=${sign('secret', '1700000000', body)}`;
  assert.equal(verifySignature('secret', '1700000000', body, signature), true);
  assert.equal(verifySignature('secret', '1700000000', `${body} `, signature), false);
  assert.equal(verifySignature('other', '1700000000', body, signature), false);
  assert.equal(verifySignature('secret', '1700000000', body, undefined), false);
});

test('retry delays grow', () => {
  assert.deepEqual([1, 2, 3, 4].map(retryDelaySeconds), [30, 60, 120, 240]);
});
