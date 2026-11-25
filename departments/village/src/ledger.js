/**
 * Money handling for the village budget. All amounts are integer cents.
 */

/**
 * Splits `totalCents` between parties in proportion to `weights` so that the
 * shares are whole cents and add up to exactly `totalCents`.
 *
 * Each party first gets the whole cents of its exact proportional share. The
 * cents still unassigned go one each to the parties with the largest
 * fractional remainders; equal remainders go to the lower index first. A
 * party with weight 0 always gets 0. A negative total is the mirror image of
 * the positive one: every share is negated (and is never `-0`).
 *
 * @param {number} totalCents safe integer, may be negative or 0
 * @param {number[]} weights non-empty, non-negative safe integers, at least one positive
 * @returns {number[]} one share per weight, same order
 * @throws {RangeError} for any argument that breaks the rules above
 */
export function allocate(totalCents, weights) {
  if (!Number.isSafeInteger(totalCents)) {
    throw new RangeError(`totalCents must be a safe integer, got ${totalCents}`);
  }
  if (!Array.isArray(weights) || weights.length === 0) {
    throw new RangeError('weights must be a non-empty array');
  }
  if (!weights.every((weight) => Number.isSafeInteger(weight) && weight >= 0)) {
    throw new RangeError('weights must be non-negative safe integers');
  }
  const weightSum = weights.reduce((sum, weight) => sum + weight, 0);
  if (weightSum === 0) {
    throw new RangeError('at least one weight must be positive');
  }

  const quotas = weights.map((weight) => (totalCents * weight) / weightSum);
  const shares = quotas.map((quota) => Math.floor(quota));
  const leftover = totalCents - shares.reduce((sum, share) => sum + share, 0);
  const byRemainder = quotas
    .map((quota, index) => ({ index, remainder: quota - Math.floor(quota) }))
    .sort((a, b) => b.remainder - a.remainder || a.index - b.index);
  for (const { index } of byRemainder.slice(0, leftover)) shares[index] += 1;
  return shares;
}

/**
 * Prices a list of raw-material quantities.
 *
 * A price is `{ cents, per? }`: `cents` for every `per` units (default 1). Each
 * line costs `quantity * cents / per` rounded to whole cents with halves
 * rounding up, and the bill total is the sum of the rounded lines.
 *
 * @param {{ item: string, quantity: number }[]} rawLines for example `explode(...).raw`
 * @param {Record<string, { cents: number, per?: number }>} prices
 * @returns {{ lines: { item: string, quantity: number, totalCents: number }[], totalCents: number }}
 *   lines keep the input order
 * @throws {RangeError} when an item has no price, or a price has a negative or
 *   non-integer `cents`, or a `per` that is not a positive integer
 */
export function costBill(rawLines, prices) {
  const lines = rawLines.map(({ item, quantity }) => {
    if (!Object.hasOwn(prices, item)) {
      throw new RangeError(`no price for "${item}"`);
    }
    const { cents, per = 1 } = prices[item];
    if (!Number.isSafeInteger(cents) || cents < 0 || !Number.isSafeInteger(per) || per < 1) {
      throw new RangeError(`invalid price for "${item}"`);
    }
    return { item, quantity, totalCents: Math.round((quantity * cents) / per) };
  });
  return { lines, totalCents: lines.reduce((sum, line) => sum + line.totalCents, 0) };
}
