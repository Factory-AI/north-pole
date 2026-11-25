const DAY_MINUTES = 24 * 60;
const SHIFT_PATTERN = /^(\d{2}):(\d{2})-(\d{2}):(\d{2})$/;

function toMinutes(hours, minutes, text, lastValid) {
  const total = hours * 60 + minutes;
  if (minutes > 59 || total > lastValid) throw new RangeError(`invalid shift: ${text}`);
  return total;
}

function isMinuteInterval({ start, end }) {
  return Number.isInteger(start) && Number.isInteger(end);
}

/**
 * @typedef {object} Interval
 * @property {number} start Minute of the day (0-1440) at which the interval begins (included).
 * @property {number} end Minute at which it ends (excluded).
 */

/**
 * Parses a shift such as `22:00-06:00`.
 *
 * The end is on the day after the start when it is at or before the start
 * (`22:00-06:00`, `22:00-00:00`), so `end` is then increased by 1440. `24:00` is
 * accepted as an end, never as a start.
 *
 * @param {string} text Shift as `HH:MM-HH:MM`, two digits each, no spaces.
 * @returns {Interval} `start` in [0, 1440) and `end` in (start, start + 1440].
 * @throws {RangeError} If the text is malformed, a time is out of range, or start and end are equal.
 */
export function parseShift(text) {
  const match = SHIFT_PATTERN.exec(text);
  if (!match) throw new RangeError(`invalid shift: ${text}`);
  const [startHours, startMinutes, endHours, endMinutes] = match.slice(1).map(Number);
  const start = toMinutes(startHours, startMinutes, text, DAY_MINUTES - 1);
  const end = toMinutes(endHours, endMinutes, text, DAY_MINUTES);
  if (end === start) throw new RangeError(`empty shift: ${text}`);
  return { start, end: end > start ? end : end + DAY_MINUTES };
}

/**
 * Cuts an interval that runs past midnight into pieces that lie within one day.
 *
 * @param {Interval} interval Integer minutes with `start` in [0, 1440) and `start < end <= start + 1440`.
 * @returns {Interval[]} One piece when `end <= 1440`, otherwise `[start, 1440)` followed by `[0, end - 1440)`.
 * @throws {RangeError} If the interval does not satisfy the constraints above.
 */
export function splitAtMidnight(interval) {
  const { start, end } = interval;
  if (!isMinuteInterval(interval) || start < 0 || start >= DAY_MINUTES || end <= start || end - start > DAY_MINUTES) {
    throw new RangeError(`invalid interval: ${start}-${end}`);
  }
  if (end <= DAY_MINUTES) return [{ start, end }];
  return [
    { start, end: DAY_MINUTES },
    { start: 0, end: end - DAY_MINUTES },
  ];
}

/**
 * Merges intervals that overlap or touch ([0, 10) and [10, 20) become [0, 20)).
 *
 * @param {Interval[]} intervals In any order. Neither the array nor its objects are modified.
 * @returns {Interval[]} New objects sorted by `start`, pairwise disjoint and not touching. Empty
 *   intervals (`start === end`) are dropped.
 * @throws {RangeError} If an interval has `start > end`.
 */
export function mergeIntervals(intervals) {
  const sorted = intervals
    .map(({ start, end }) => {
      if (!(start <= end)) throw new RangeError(`invalid interval: ${start}-${end}`);
      return { start, end };
    })
    .filter(({ start, end }) => end > start)
    .sort((a, b) => a.start - b.start);
  const merged = [];
  for (const interval of sorted) {
    const last = merged.at(-1);
    if (last && interval.start <= last.end) last.end = interval.end;
    else merged.push(interval);
  }
  return merged;
}

function dayPieces(shifts) {
  return shifts.flatMap((shift) => splitAtMidnight(parseShift(shift)));
}

/**
 * The minutes of the day (0-1440) that at least one shift covers.
 *
 * @param {string[]} shifts Shifts as accepted by `parseShift`.
 * @returns {Interval[]} Merged intervals within [0, 1440), sorted. Nothing is joined across
 *   midnight: `22:00-06:00` yields `[0, 360)` and `[1320, 1440)`.
 * @throws {RangeError} If a shift is invalid.
 */
export function coverage(shifts) {
  return mergeIntervals(dayPieces(shifts));
}

/**
 * The minutes of a window of the day that no shift covers.
 *
 * @param {string[]} shifts Shifts as accepted by `parseShift`.
 * @param {{ from?: number, to?: number }} [window] Integer minutes with `0 <= from < to <= 1440`;
 *   defaults to the whole day.
 * @returns {Interval[]} Sorted, disjoint, non-touching intervals inside the window that no shift
 *   covers. With no shifts, the whole window is one gap. Nothing is joined across midnight.
 * @throws {RangeError} If the window is invalid or a shift is invalid.
 */
export function findGaps(shifts, { from = 0, to = DAY_MINUTES } = {}) {
  throw new Error('not implemented');
}

/**
 * How many shifts are on duty over the day.
 *
 * @param {string[]} shifts Shifts as accepted by `parseShift`. Identical shifts count separately.
 * @returns {Array<{ start: number, end: number, count: number }>} A partition of [0, 1440) into
 *   consecutive segments, with `count` the number of shifts on duty throughout the segment
 *   (0 when nobody is). Neighbouring segments with the same count are merged into one.
 * @throws {RangeError} If a shift is invalid.
 */
export function staffingLevels(shifts) {
  const deltas = new Map([
    [0, 0],
    [DAY_MINUTES, 0],
  ]);
  for (const { start, end } of dayPieces(shifts)) {
    deltas.set(start, (deltas.get(start) ?? 0) + 1);
    deltas.set(end, (deltas.get(end) ?? 0) - 1);
  }
  const points = [...deltas.keys()].sort((a, b) => a - b);
  const levels = [];
  let count = 0;
  for (let i = 0; i < points.length - 1; i += 1) {
    count += deltas.get(points[i]);
    const last = levels.at(-1);
    if (last && last.count === count) last.end = points[i + 1];
    else levels.push({ start: points[i], end: points[i + 1], count });
  }
  return levels;
}
