/** Score of a child with no (remaining) deeds. */
export const BASE_SCORE = 50;
/** Days after which a deed counts for half as much. */
export const DEFAULT_HALF_LIFE_DAYS = 90;
/** Maximum total (after decay) a single category can add to the score. */
export const DEFAULT_CAPS = Object.freeze({ chores: 30, kindness: 25, homework: 20 });

const MS_PER_DAY = 86_400_000;

function toInstant(timestamp) {
  const instant = Date.parse(timestamp);
  if (Number.isNaN(instant)) {
    throw new RangeError(`invalid timestamp: ${timestamp}`);
  }
  return instant;
}

function assertHalfLife(halfLifeDays) {
  if (!Number.isFinite(halfLifeDays) || halfLifeDays <= 0) {
    throw new RangeError('halfLifeDays must be a positive finite number');
  }
}

/**
 * Fraction of a deed's points that remains after `days`: 1 at day 0, 0.5 after
 * one half-life, 0.25 after two, and so on.
 *
 * @param {number} days
 * @param {number} halfLifeDays
 * @returns {number}
 * @throws {RangeError} when `halfLifeDays` is not a positive finite number
 */
export function decayWeight(days, halfLifeDays) {
  assertHalfLife(halfLifeDays);
  return 0.5 ** (days / halfLifeDays);
}

/**
 * Niceness score in [0, 100], rounded half up to 2 decimals.
 *
 * @param {Array<{ category: string, points: number, at: string }>} deeds
 * @param {string} asOf ISO-8601 timestamp the score is computed for
 * @param {{ halfLifeDays?: number, caps?: Record<string, number> }} [options]
 * @returns {number}
 * @throws {RangeError} on an unparsable `asOf` or deed `at`, or an invalid `halfLifeDays`
 */
export function niceness(deeds, asOf, { halfLifeDays = DEFAULT_HALF_LIFE_DAYS, caps = DEFAULT_CAPS } = {}) {
  assertHalfLife(halfLifeDays);
  const now = toInstant(asOf);
  const credited = new Map();
  const chronological = [...deeds].sort((x, y) => toInstant(x.at) - toInstant(y.at));
  let score = BASE_SCORE;
  for (const deed of chronological) {
    const age = (now - toInstant(deed.at)) / MS_PER_DAY;
    if (age < 0) continue;
    const used = credited.get(deed.category) ?? 0;
    const room = Object.hasOwn(caps, deed.category) ? caps[deed.category] - used : Infinity;
    const points = Math.min(deed.points, room);
    credited.set(deed.category, used + points);
    score += points * decayWeight(age, halfLifeDays);
  }
  return Number(Math.min(100, Math.max(0, score)).toFixed(2));
}
