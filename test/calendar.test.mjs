import test from 'node:test';
import assert from 'node:assert/strict';
import { calendarRange } from '../client/calendar-range.ts';

test('calendar uses Jakarta months and Monday-start weeks',()=>{
  const month=calendarRange('2028-02-15','month');
  assert.equal(month.start,Date.parse('2028-02-01T00:00:00+07:00'));
  assert.equal(month.end,Date.parse('2028-03-01T00:00:00+07:00'));
  const week=calendarRange('2026-12-13','week');
  assert.equal(week.start,Date.parse('2026-12-07T00:00:00+07:00'));
  assert.equal(week.end,Date.parse('2026-12-14T00:00:00+07:00'));
});
