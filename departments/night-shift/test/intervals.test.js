import assert from 'node:assert/strict';
import { test } from 'node:test';
import { coverage, findGaps, mergeIntervals, parseShift, splitAtMidnight, staffingLevels } from '../src/intervals.js';

test('parseShift reads day and overnight shifts, with the end moved past midnight when needed', () => {
  assert.deepEqual(parseShift('08:00-16:30'), { start: 480, end: 990 });
  assert.deepEqual(parseShift('22:00-06:00'), { start: 1320, end: 1800 });
  assert.deepEqual(parseShift('00:00-24:00'), { start: 0, end: 1440 });
  assert.deepEqual(parseShift('22:00-24:00'), { start: 1320, end: 1440 });
  assert.deepEqual(parseShift('22:00-00:00'), { start: 1320, end: 1440 });
  assert.deepEqual(parseShift('23:59-00:01'), { start: 1439, end: 1441 });
  assert.deepEqual(parseShift('12:00-11:59'), { start: 720, end: 2159 });
});

test('parseShift rejects malformed text, out-of-range times and empty shifts with RangeError', () => {
  const bad = [
    '8:00-16:00',
    '08:00-16:00 ',
    '08:00 - 16:00',
    '08:00\u201316:00',
    '08:60-12:00',
    '25:00-26:00',
    '24:00-06:00',
    '08:00-24:30',
    '08:00-08:00',
    '00:00-00:00',
    '',
    null,
  ];
  for (const text of bad) {
    assert.throws(() => parseShift(text), RangeError, String(text));
  }
});

test('splitAtMidnight cuts overnight intervals in two, in chronological order', () => {
  assert.deepEqual(splitAtMidnight({ start: 480, end: 990 }), [{ start: 480, end: 990 }]);
  assert.deepEqual(splitAtMidnight({ start: 1320, end: 1440 }), [{ start: 1320, end: 1440 }]);
  assert.deepEqual(splitAtMidnight({ start: 0, end: 1440 }), [{ start: 0, end: 1440 }]);
  assert.deepEqual(splitAtMidnight({ start: 1320, end: 1800 }), [
    { start: 1320, end: 1440 },
    { start: 0, end: 360 },
  ]);
  assert.deepEqual(splitAtMidnight({ start: 600, end: 2040 }), [
    { start: 600, end: 1440 },
    { start: 0, end: 600 },
  ]);
  const invalid = [
    { start: 1440, end: 1500 },
    { start: -5, end: 10 },
    { start: 100, end: 100 },
    { start: 0, end: 1441 },
    { start: 10.5, end: 20 },
  ];
  for (const interval of invalid) {
    assert.throws(() => splitAtMidnight(interval), RangeError, JSON.stringify(interval));
  }
});

test('mergeIntervals sorts and joins overlapping and touching intervals', () => {
  const merged = mergeIntervals([
    { start: 300, end: 400 },
    { start: 0, end: 100 },
    { start: 90, end: 120 },
    { start: 120, end: 150 },
    { start: 200, end: 250 },
  ]);
  assert.deepEqual(merged, [
    { start: 0, end: 150 },
    { start: 200, end: 250 },
    { start: 300, end: 400 },
  ]);
  assert.deepEqual(mergeIntervals([]), []);
});

test('mergeIntervals keeps the furthest end when an interval contains later ones', () => {
  assert.deepEqual(
    mergeIntervals([
      { start: 0, end: 100 },
      { start: 10, end: 20 },
      { start: 30, end: 40 },
    ]),
    [{ start: 0, end: 100 }],
  );
  assert.deepEqual(
    mergeIntervals([
      { start: 40, end: 60 },
      { start: 0, end: 50 },
      { start: 10, end: 20 },
    ]),
    [{ start: 0, end: 60 }],
  );
});

test('mergeIntervals leaves its input untouched, returns new objects, drops empty intervals and rejects reversed ones', () => {
  const input = Object.freeze([
    Object.freeze({ start: 50, end: 60 }),
    Object.freeze({ start: 0, end: 10 }),
    Object.freeze({ start: 5, end: 5 }),
  ]);
  const merged = mergeIntervals(input);
  assert.deepEqual(merged, [
    { start: 0, end: 10 },
    { start: 50, end: 60 },
  ]);
  assert.ok(!input.includes(merged[0]) && !input.includes(merged[1]));
  assert.deepEqual(mergeIntervals([{ start: 5, end: 5 }]), []);
  assert.throws(() => mergeIntervals([{ start: 10, end: 5 }]), RangeError);
});

test('coverage combines overnight shifts into intervals within the day', () => {
  assert.deepEqual(coverage(['22:00-06:00', '06:00-14:00']), [
    { start: 0, end: 840 },
    { start: 1320, end: 1440 },
  ]);
  assert.deepEqual(coverage(['20:00-04:00', '23:00-01:00', '01:00-02:00']), [
    { start: 0, end: 240 },
    { start: 1200, end: 1440 },
  ]);
  assert.deepEqual(coverage([]), []);
  assert.throws(() => coverage(['22:00-06:00', 'late']), RangeError);
});

test('staffingLevels counts overlapping shifts and covers the whole day', () => {
  assert.deepEqual(staffingLevels(['22:00-06:00', '04:00-12:00']), [
    { start: 0, end: 240, count: 1 },
    { start: 240, end: 360, count: 2 },
    { start: 360, end: 720, count: 1 },
    { start: 720, end: 1320, count: 0 },
    { start: 1320, end: 1440, count: 1 },
  ]);
});

test('staffingLevels merges neighbouring segments with equal counts and counts identical shifts twice', () => {
  assert.deepEqual(staffingLevels([]), [{ start: 0, end: 1440, count: 0 }]);
  assert.deepEqual(staffingLevels(['00:00-24:00']), [{ start: 0, end: 1440, count: 1 }]);
  assert.deepEqual(staffingLevels(['00:00-06:00', '06:00-12:00']), [
    { start: 0, end: 720, count: 1 },
    { start: 720, end: 1440, count: 0 },
  ]);
  assert.deepEqual(staffingLevels(['22:00-06:00', '22:00-06:00']), [
    { start: 0, end: 360, count: 2 },
    { start: 360, end: 1320, count: 0 },
    { start: 1320, end: 1440, count: 2 },
  ]);
});

test('findGaps lists the uncovered minutes of the day', () => {
  assert.deepEqual(findGaps(['22:00-06:00', '08:00-16:00']), [
    { start: 360, end: 480 },
    { start: 960, end: 1320 },
  ]);
  assert.deepEqual(findGaps([]), [{ start: 0, end: 1440 }]);
  assert.deepEqual(findGaps(['00:00-24:00']), []);
  assert.deepEqual(findGaps(['06:00-18:00', '18:00-24:00']), [{ start: 0, end: 360 }]);
});

test('findGaps clips gaps to the requested window', () => {
  const shifts = ['22:00-06:00', '08:00-16:00'];
  assert.deepEqual(findGaps(shifts, { from: 300, to: 400 }), [{ start: 360, end: 400 }]);
  assert.deepEqual(findGaps(shifts, { from: 420, to: 500 }), [{ start: 420, end: 480 }]);
  assert.deepEqual(findGaps(shifts, { from: 950, to: 1330 }), [{ start: 960, end: 1320 }]);
  assert.deepEqual(findGaps(shifts, { from: 1000, to: 1100 }), [{ start: 1000, end: 1100 }]);
  assert.deepEqual(findGaps(shifts, { from: 100, to: 200 }), []);
  assert.deepEqual(findGaps(shifts, { from: 1380 }), []);
  assert.deepEqual(findGaps(shifts, { to: 400 }), [{ start: 360, end: 400 }]);
});

test('findGaps rejects invalid windows with RangeError', () => {
  const windows = [
    { from: -1, to: 100 },
    { from: 100, to: 100 },
    { from: 200, to: 100 },
    { from: 0, to: 1441 },
    { from: 0.5, to: 10 },
  ];
  for (const window of windows) {
    assert.throws(() => findGaps(['08:00-16:00'], window), RangeError, JSON.stringify(window));
  }
});
