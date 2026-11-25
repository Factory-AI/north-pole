import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dayLengthMinutes, localDateOf, utcInstantOfLocalMidnight, zoneOffsetMinutes } from '../src/midnight.js';

const at = (iso) => Date.parse(iso);

test('zoneOffsetMinutes returns whole-hour offsets, positive east of UTC, and follows DST', () => {
  const christmas = at('2024-12-25T12:00:00Z');
  assert.equal(zoneOffsetMinutes('UTC', christmas), 0);
  assert.equal(zoneOffsetMinutes('Asia/Tokyo', christmas), 540);
  assert.equal(zoneOffsetMinutes('America/Los_Angeles', christmas), -480);
  assert.equal(zoneOffsetMinutes('Pacific/Kiritimati', christmas), 840);
  assert.equal(zoneOffsetMinutes('Pacific/Pago_Pago', christmas), -660);
  assert.equal(zoneOffsetMinutes('America/Los_Angeles', at('2024-07-01T12:00:00Z')), -420);
  assert.equal(zoneOffsetMinutes('Europe/Berlin', at('2024-01-15T12:00:00Z')), 60);
  assert.equal(zoneOffsetMinutes('Europe/Berlin', at('2024-07-15T12:00:00Z')), 120);
  assert.equal(zoneOffsetMinutes('America/Los_Angeles', at('2024-03-10T09:59:59.999Z')), -480);
  assert.equal(zoneOffsetMinutes('America/Los_Angeles', at('2024-03-10T10:00:00.000Z')), -420);
});

test('zoneOffsetMinutes keeps the minutes of half-hour and 45-minute zones, east and west', () => {
  const christmas = at('2024-12-25T12:00:00Z');
  assert.equal(zoneOffsetMinutes('Asia/Kolkata', christmas), 330);
  assert.equal(zoneOffsetMinutes('Asia/Kathmandu', christmas), 345);
  assert.equal(zoneOffsetMinutes('America/St_Johns', christmas), -210);
  assert.equal(zoneOffsetMinutes('Pacific/Chatham', christmas), 825);
  assert.equal(zoneOffsetMinutes('Australia/Adelaide', christmas), 630);
  assert.equal(zoneOffsetMinutes('Australia/Adelaide', at('2024-07-01T12:00:00Z')), 570);
});

test('unknown zones and impossible dates are rejected with RangeError', () => {
  assert.throws(() => zoneOffsetMinutes('Mars/Olympus_Mons', 0), RangeError);
  assert.throws(() => utcInstantOfLocalMidnight('Mars/Olympus_Mons', '2024-12-25'), RangeError);
  assert.throws(() => zoneOffsetMinutes('UTC', Number.NaN), RangeError);
  const badDates = ['2024-02-30', '2023-02-29', '2024-13-01', '2024-2-3', '2024-12-25T00:00', '', '25/12/2024'];
  for (const date of badDates) {
    assert.throws(() => utcInstantOfLocalMidnight('UTC', date), RangeError, date);
  }
  assert.equal(utcInstantOfLocalMidnight('UTC', '2024-02-29'), at('2024-02-29T00:00:00Z'));
});

test('utcInstantOfLocalMidnight finds local midnight in whole-hour zones', () => {
  assert.equal(utcInstantOfLocalMidnight('UTC', '2024-12-25'), at('2024-12-25T00:00:00Z'));
  assert.equal(utcInstantOfLocalMidnight('Asia/Tokyo', '2024-12-25'), at('2024-12-24T15:00:00Z'));
  assert.equal(utcInstantOfLocalMidnight('America/Los_Angeles', '2024-12-25'), at('2024-12-25T08:00:00Z'));
  assert.equal(utcInstantOfLocalMidnight('America/Los_Angeles', '2024-07-01'), at('2024-07-01T07:00:00Z'));
  assert.equal(utcInstantOfLocalMidnight('Pacific/Kiritimati', '2024-12-25'), at('2024-12-24T10:00:00Z'));
  assert.equal(utcInstantOfLocalMidnight('Pacific/Pago_Pago', '2024-12-25'), at('2024-12-25T11:00:00Z'));
});

test('utcInstantOfLocalMidnight handles half-hour and 45-minute zones', () => {
  assert.equal(utcInstantOfLocalMidnight('Asia/Kolkata', '2024-12-25'), at('2024-12-24T18:30:00Z'));
  assert.equal(utcInstantOfLocalMidnight('Asia/Kathmandu', '2024-12-25'), at('2024-12-24T18:15:00Z'));
  assert.equal(utcInstantOfLocalMidnight('Australia/Adelaide', '2024-12-25'), at('2024-12-24T13:30:00Z'));
  assert.equal(utcInstantOfLocalMidnight('America/St_Johns', '2024-12-25'), at('2024-12-25T03:30:00Z'));
  assert.equal(utcInstantOfLocalMidnight('Pacific/Chatham', '2024-12-25'), at('2024-12-24T10:15:00Z'));
});

test('utcInstantOfLocalMidnight uses the offset in force at midnight on DST change days (LA, Berlin)', () => {
  assert.equal(utcInstantOfLocalMidnight('America/Los_Angeles', '2024-03-10'), at('2024-03-10T08:00:00Z'));
  assert.equal(utcInstantOfLocalMidnight('America/Los_Angeles', '2024-03-11'), at('2024-03-11T07:00:00Z'));
  assert.equal(utcInstantOfLocalMidnight('America/Los_Angeles', '2024-11-03'), at('2024-11-03T07:00:00Z'));
  assert.equal(utcInstantOfLocalMidnight('America/Los_Angeles', '2024-11-04'), at('2024-11-04T08:00:00Z'));
  assert.equal(utcInstantOfLocalMidnight('Europe/Berlin', '2024-03-31'), at('2024-03-30T23:00:00Z'));
  assert.equal(utcInstantOfLocalMidnight('Europe/Berlin', '2024-04-01'), at('2024-03-31T22:00:00Z'));
  assert.equal(utcInstantOfLocalMidnight('Europe/Berlin', '2024-10-27'), at('2024-10-26T22:00:00Z'));
  assert.equal(utcInstantOfLocalMidnight('Europe/Berlin', '2024-10-28'), at('2024-10-27T23:00:00Z'));
});

test('utcInstantOfLocalMidnight is right on the days Auckland changes its clocks', () => {
  assert.equal(utcInstantOfLocalMidnight('Pacific/Auckland', '2024-04-07'), at('2024-04-06T11:00:00Z'));
  assert.equal(utcInstantOfLocalMidnight('Pacific/Auckland', '2024-04-08'), at('2024-04-07T12:00:00Z'));
  assert.equal(utcInstantOfLocalMidnight('Pacific/Auckland', '2024-09-29'), at('2024-09-28T12:00:00Z'));
  assert.equal(utcInstantOfLocalMidnight('Pacific/Auckland', '2024-09-30'), at('2024-09-29T11:00:00Z'));
});

test('when DST skips local midnight the day starts at the transition instant', () => {
  assert.equal(utcInstantOfLocalMidnight('America/Havana', '2024-03-10'), at('2024-03-10T05:00:00Z'));
  assert.equal(utcInstantOfLocalMidnight('America/Havana', '2024-03-11'), at('2024-03-11T04:00:00Z'));
  assert.equal(utcInstantOfLocalMidnight('Asia/Beirut', '2024-03-31'), at('2024-03-30T22:00:00Z'));
  assert.equal(utcInstantOfLocalMidnight('Asia/Beirut', '2024-04-01'), at('2024-03-31T21:00:00Z'));
});

test('when local midnight happens twice the earlier instant is returned', () => {
  assert.equal(utcInstantOfLocalMidnight('America/Havana', '2024-11-03'), at('2024-11-03T04:00:00Z'));
  assert.equal(utcInstantOfLocalMidnight('America/Havana', '2024-11-04'), at('2024-11-04T05:00:00Z'));
});

test('dayLengthMinutes reflects 23-hour and 25-hour days', () => {
  assert.equal(dayLengthMinutes('America/Los_Angeles', '2024-06-15'), 1440);
  assert.equal(dayLengthMinutes('Asia/Kolkata', '2024-12-25'), 1440);
  assert.equal(dayLengthMinutes('America/Los_Angeles', '2024-03-10'), 1380);
  assert.equal(dayLengthMinutes('America/Los_Angeles', '2024-11-03'), 1500);
  assert.equal(dayLengthMinutes('Pacific/Auckland', '2024-04-07'), 1500);
  assert.equal(dayLengthMinutes('Pacific/Auckland', '2024-09-29'), 1380);
  assert.equal(dayLengthMinutes('Asia/Beirut', '2024-03-31'), 1380);
  assert.equal(dayLengthMinutes('America/Havana', '2024-11-03'), 1500);
});

test('localDateOf reports the calendar date shown on the zone clocks', () => {
  assert.equal(localDateOf('Asia/Tokyo', at('2024-12-24T16:00:00Z')), '2024-12-25');
  assert.equal(localDateOf('America/Los_Angeles', at('2024-12-25T03:00:00Z')), '2024-12-24');
  assert.equal(localDateOf('Pacific/Kiritimati', at('2024-12-31T10:00:00Z')), '2025-01-01');
  assert.equal(localDateOf('Pacific/Pago_Pago', at('2024-12-25T00:00:00Z')), '2024-12-24');
  assert.equal(localDateOf('UTC', at('2024-02-29T23:59:59.999Z')), '2024-02-29');
});

test('localDateOf switches date exactly at the start of the day, including odd days', () => {
  const days = [
    ['Asia/Kolkata', '2024-12-25', '2024-12-24'],
    ['Pacific/Chatham', '2024-12-25', '2024-12-24'],
    ['Asia/Beirut', '2024-03-31', '2024-03-30'],
    ['America/Los_Angeles', '2024-03-10', '2024-03-09'],
    ['America/Havana', '2024-11-03', '2024-11-02'],
  ];
  assert.ok(days.length > 0);
  for (const [zone, date, previous] of days) {
    const start = utcInstantOfLocalMidnight(zone, date);
    assert.equal(localDateOf(zone, start), date, `${zone} at start of ${date}`);
    assert.equal(localDateOf(zone, start - 1), previous, `${zone} just before ${date}`);
  }
});
