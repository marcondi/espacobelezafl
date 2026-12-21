import test from 'node:test';
import assert from 'node:assert/strict';
import { daysUntilDate, expiryStatus, isExpiryAlert, isValidDateOnly, localDateOnly } from '../src/lib/inventoryDates.mjs';

test('strictly validates calendar dates and rejects malformed input', () => {
  assert.equal(isValidDateOnly('2024-02-29'), true);
  assert.equal(isValidDateOnly('2025-02-29'), false);
  assert.equal(isValidDateOnly('2026-13-01'), false);
  assert.equal(isValidDateOnly('2026-1-01'), false);
  assert.equal(isValidDateOnly(''), false);
  assert.equal(daysUntilDate('not-a-date', '2026-04-01'), null);
});

test('calendar-day arithmetic is stable across leap days and DST boundaries', () => {
  assert.equal(daysUntilDate('2024-03-01', '2024-02-28'), 2);
  assert.equal(daysUntilDate('2026-03-09', '2026-03-08'), 1);
  assert.equal(daysUntilDate('2026-11-02', '2026-11-01'), 1);
});

test('local current date uses local calendar components in contrasting timezones', () => {
  const previousTz = process.env.TZ;
  try {
    process.env.TZ = 'America/Manaus';
    assert.equal(localDateOnly(new Date('2026-06-01T02:00:00Z')), '2026-05-31');
    process.env.TZ = 'Asia/Tokyo';
    assert.equal(localDateOnly(new Date('2026-06-01T02:00:00Z')), '2026-06-01');
  } finally {
    if (previousTz === undefined) delete process.env.TZ;
    else process.env.TZ = previousTz;
  }
});

test('expiry status and in-app alert boundaries are explicit', () => {
  assert.deepEqual(expiryStatus('2026-05-31', '2026-06-01'), { kind: 'expired', days: -1, label: 'Vencido' });
  assert.equal(expiryStatus('2026-06-01', '2026-06-01').kind, 'today');
  assert.equal(expiryStatus('2026-07-01', '2026-06-01').kind, 'soon');
  assert.equal(expiryStatus('2026-07-02', '2026-06-01').kind, 'ok');
  assert.equal(isExpiryAlert('2026-07-01', '2026-06-01', 30), true);
  assert.equal(isExpiryAlert('2026-07-02', '2026-06-01', 30), false);
  assert.equal(isExpiryAlert('2026-05-31', '2026-06-01', 30), true);
});
