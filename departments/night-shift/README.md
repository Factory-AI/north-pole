# Night Shift

Christmas Eve is a relay race against the clock. Midnight arrives at a different moment in every
time zone, the elves work in shifts that run past midnight, and the sleigh's job runner has to
keep hundreds of flaky tasks moving without ever running too many at once. The Night Owl keeps
the clocks. Four modules need your attention; the tests in `test/` are the checklist.

```text
npm run test:night-shift
# or, from the repository root:
TZ=America/Los_Angeles node --test departments/night-shift/test/*.test.js
```

Each module has one test file with the same name (`test/midnight.test.js` and so on).

## Conventions

- **Instant**: an integer number of milliseconds since the Unix epoch, like `Date.now()`.
- **Zone**: an IANA time zone name such as `Asia/Kolkata`.
- **Date**: a calendar date string `YYYY-MM-DD`. It must be a real date (`2024-02-30` is not).
- **Minutes**: integer minutes since 00:00 of a day. A day has 1440 of them.
- **Interval**: an object `{ start, end }` that includes `start` and excludes `end` (half-open),
  so `[0, 10)` and `[10, 20)` do not overlap but do touch.
- The code must work in every machine time zone. The tests run with `TZ=America/Los_Angeles`, so
  anything that reads the machine's local time gives wrong answers for every other zone. Use
  `Intl.DateTimeFormat` for time zone arithmetic.
- No dependencies, no real clock, no randomness. Do not edit the tests.

## `src/midnight.js`

Time zone arithmetic: when does a calendar day begin somewhere on Earth?

### `zoneOffsetMinutes(zone, instantMs)`

Returns the zone's UTC offset in whole minutes at that instant: positive east of UTC
(`Asia/Tokyo` is `540`), negative to the west (`America/Los_Angeles` in winter is `-480`).

- Offsets are not whole hours everywhere: `Asia/Kolkata` is `330`, `Asia/Kathmandu` is `345`,
  `America/St_Johns` in winter is `-210`, `Pacific/Chatham` in December is `825`.
- DST is respected, and a switch takes effect exactly at the transition instant: the offset
  of `America/Los_Angeles` is `-480` at `2024-03-10T09:59:59.999Z` and `-420` at
  `2024-03-10T10:00:00.000Z`.
- Throws `RangeError` for an unknown zone and for an instant that is not a finite number.

### `utcInstantOfLocalMidnight(zone, date)`

Returns the instant at which calendar day `date` begins in `zone`, that is the first instant
at which the zone's clocks show that date. `utcInstantOfLocalMidnight('Asia/Kolkata', '2024-12-25')`
is `Date.parse('2024-12-24T18:30:00Z')`.

- The offset that applies is the one in force at local midnight, not the one at UTC midnight.
  On the day a zone changes its clocks this matters: Auckland's day `2024-04-07` begins at
  `2024-04-06T11:00:00Z`, while the UTC midnight that precedes it already uses the new offset.
- If DST skips local midnight (the clocks jump from 23:59 to 01:00), that date begins at the
  transition instant. `Asia/Beirut` on `2024-03-31` begins at `2024-03-30T22:00:00Z`.
- If local midnight happens twice (the clocks go back from 01:00 to 00:00), return the earlier
  instant. `America/Havana` on `2024-11-03` begins at `2024-11-03T04:00:00Z`.
- Throws `RangeError` for an unknown zone, for a string that is not exactly `YYYY-MM-DD`, and for
  a date that does not exist (`2024-02-30`, `2024-13-01`, `2023-02-29`).

### `localDateOf(zone, instantMs)`

Returns the `YYYY-MM-DD` date that the zone's clocks show at the instant. At the instant returned
by `utcInstantOfLocalMidnight(zone, date)` the result is `date`; one millisecond earlier it is
the previous date. Throws `RangeError` for an unknown zone or a non-finite instant.

### `dayLengthMinutes(zone, date)`

Returns the number of minutes from the start of `date` to the start of the next date in the zone.
Usually `1440`; `1380` on a day where the clocks go forward an hour, `1500` where they go back.
Throws `RangeError` like `utcInstantOfLocalMidnight`.

## `src/route.js`

Santa follows midnight around the globe. Uses `src/midnight.js`.

### `deliveryOrder(zones, date)`

`zones` is an array of zone names, `date` the calendar date whose first instant Santa has to reach
in every zone. Returns an array of stops `{ at, zones }` in ascending order of `at`, the instant
of local midnight:

- Zones whose midnight arrives at exactly the same instant share one stop. Zones that differ by
  even a minute (`Asia/Kolkata` and `Asia/Kathmandu`) are separate stops.
- Within a stop, zone names are sorted in ascending order of the usual string comparison
  (`'Africa/Lagos' < 'Europe/Berlin' < 'UTC'`), whatever the input order.
- A zone name that occurs more than once in the input appears once.
- The input array is never modified (it may be frozen). An empty array gives `[]`.
- Daylight saving time follows `date`: `Europe/London` shares a stop with `Africa/Lagos` in July,
  and with `UTC` in December.
- Throws `RangeError` for an unknown zone or an invalid date.

### `nextStop(order, nowMs)`

`order` is an array of stops as returned by `deliveryOrder`, but possibly in any order, and it
is not modified. Returns the stop with the smallest `at` that is **strictly greater** than
`nowMs`, as a new object `{ at, zones, waitMs }` where `zones` is a copy and `waitMs` is
`at - nowMs`. A stop whose `at` equals `nowMs` has already been reached, so the following stop is
returned. Returns `null` when no stop lies ahead (including for an empty `order`).

## `src/intervals.js`

Shift rosters. Everything is measured in minutes of a day on the line `[0, 1440)`; nothing is
ever joined across midnight, so a shift from 22:00 to 06:00 is two pieces: `[1320, 1440)` and
`[0, 360)`.

### `parseShift(text)`

Parses `HH:MM-HH:MM` (exactly two digits for each number, no spaces) into `{ start, end }`.

- Hours are 00-23 and minutes 00-59, except that the end may be `24:00`. The start may not.
- When the end is at or before the start on the clock, the shift ends on the next day and `end`
  is increased by 1440. `'22:00-06:00'` gives `{ start: 1320, end: 1800 }`, `'22:00-00:00'` gives
  `{ start: 1320, end: 1440 }`, `'12:00-11:59'` gives `{ start: 720, end: 2159 }`.
  `'00:00-24:00'` gives `{ start: 0, end: 1440 }`.
- Throws `RangeError` for anything else: wrong format or any non-string input, out-of-range hours or
  minutes (`'08:60-12:00'`, `'25:00-26:00'`, `'24:00-06:00'`, `'08:00-24:30'`), and shifts whose start
  and end are the same time (`'08:00-08:00'`).

### `splitAtMidnight(interval)`

Cuts an interval that runs past 1440 into pieces that each lie within one day. Input: integer
`start` in `[0, 1440)` and `end` with `start < end <= start + 1440`. Output: an array of new
objects in chronological order.

- `end <= 1440`: a single piece, the interval itself (`{1320, 1440}` stays one piece).
- Otherwise two pieces: `[start, 1440)` and `[0, end - 1440)`.
- Throws `RangeError` for any input that does not satisfy the constraints above, including
  non-integers.

### `mergeIntervals(intervals)`

Merges intervals that overlap or touch. Returns new objects sorted by `start`, so that no two
neighbours overlap or touch. `[0, 100)`, `[10, 20)` and `[30, 40)` merge into `[0, 100)`; `[0, 10)`
and `[10, 20)` merge into `[0, 20)`.

- The input array and its objects are never modified (they may be frozen) and none of them appears in
  the result. An empty input gives `[]`.
- Empty intervals (`start === end`) are dropped.
- Throws `RangeError` when an interval has `start > end`.

### `coverage(shifts)`

`shifts` is an array of shift strings. Returns the minutes that at least one shift covers as merged
intervals within `[0, 1440)`: parse each shift, split it at midnight, merge. For example
`['22:00-06:00', '06:00-14:00']` gives `[{0, 840}, {1320, 1440}]`. An empty list gives `[]`. Throws
`RangeError` for an invalid shift.

### `findGaps(shifts, window)`

Returns the intervals of the window that no shift covers: sorted by `start`, clipped to the window,
and with no two of them touching. `window` is `{ from, to }` with defaults `from = 0` and
`to = 1440`; each can be given alone. With no shifts the whole window is one gap, and with no gap the
result is `[]`.

- `findGaps(['22:00-06:00', '08:00-16:00'])` gives `[{360, 480}, {960, 1320}]`; with the window
  `{ from: 300, to: 400 }` it gives `[{360, 400}]`.
- Throws `RangeError` if the window is not made of integers with `0 <= from < to <= 1440`, and for an
  invalid shift.

### `staffingLevels(shifts)`

How many shifts are on duty at each minute. Returns an array of `{ start, end, count }` that
partitions `[0, 1440)` into consecutive segments, with `count` the number of shifts on duty
throughout the segment (`0` when nobody is).

- Identical shifts count separately: two people on `22:00-06:00` make `count: 2`.
- Neighbouring segments with the same `count` are one segment. `['00:00-06:00', '06:00-12:00']`
  gives `[{0, 720, 1}, {720, 1440, 0}]`.
- No shifts: `[{ start: 0, end: 1440, count: 0 }]`. Throws `RangeError` for an invalid shift.

## `src/jobqueue.js`

The sleigh's job runner.

### `backoffDelay(retry, options)`

Milliseconds to wait before retry number `retry` (counting from 1):
`backoffMs * backoffFactor ** (retry - 1)`, but never more than `maxBackoffMs`. Options and their
defaults: `backoffMs = 100`, `backoffFactor = 2`, `maxBackoffMs = 30000`. The result is not rounded.
Throws `RangeError` unless `retry` is an integer of at least 1.

### `class JobTimeoutError extends Error`

Reason used when an attempt exceeds `timeoutMs`. `name` is `'JobTimeoutError'`, `message` is
`job timed out after <timeoutMs>ms` and `timeoutMs` holds the limit.

### `runJobs(tasks, options)`

`tasks` is an array of functions. Returns a promise of an array with one outcome per task, **in the
order of `tasks`**, whatever order the jobs finish in:

- `{ status: 'fulfilled', value, attempts }` or `{ status: 'rejected', error, attempts }`, where
  `attempts` is the number of attempts made and `error` is the error of the last attempt.
- A failing job never makes the returned promise reject; the other jobs carry on.

Running a job:

- A task is called with the 1-based attempt number. It may return a plain value or a promise, or throw
  synchronously; throwing and rejecting both count as a failed attempt.
- **Concurrency**: at most `concurrency` jobs are in progress at once (default `1`; a positive integer or
  `Infinity`). Jobs start in input order, and a waiting job starts as soon as a slot is free. A job holds
  its slot for all of its attempts, including while it waits to retry.
- **Retries**: a failed job is attempted again up to `retries` more times (default `0`), so at most
  `retries + 1` attempts. Before retry `n` it waits `backoffDelay(n, options)`. It does not wait after
  the final failed attempt or after a success.
- **Timeout**: when `timeoutMs` is given (a positive finite number; no timeout by default), an attempt
  that has not finished after that long fails with `JobTimeoutError` and is retried like any other
  failure. A result that arrives later is ignored.
- **Timers**: waits go through `options.sleep`, a function `sleep(ms, signal?)` returning a promise that
  resolves after `ms` milliseconds. It is how the tests control time. Backoff waits call `sleep(ms)` with
  no signal. Each attempt with a timeout calls `sleep(timeoutMs, signal)`, and runJobs aborts that signal
  as soon as the attempt has finished, whatever its result, so that no timer is left running; an aborted
  `sleep` rejects its promise with the signal's reason and releases its timer. When `sleep` is not
  given a default built on `setTimeout` is used.
- Validation (the returned promise rejects): `TypeError` when `tasks` is not an array of functions or
  `sleep` is not a function; `RangeError` for an invalid `concurrency`, `retries` or `timeoutMs`.
  An empty `tasks` array gives `[]`.
