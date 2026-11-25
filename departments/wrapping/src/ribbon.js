/** Ribbon, in mm, set aside for the bow. */
export const BOW_MM = 250;

function assertPositiveInteger(name, value) {
  if (!Number.isInteger(value) || value <= 0) {
    throw new RangeError(`${name} must be a positive integer, got ${value}`);
  }
}

/**
 * Ribbon needed to cross-wrap a box: one band around length and height,
 * one around width and height, plus the bow.
 *
 * @param {{ length: number, width: number, height: number }} box Millimetres.
 * @param {{ bow?: boolean }} [options] `bow` defaults to true.
 * @returns {number} Millimetres.
 * @throws {RangeError} If a dimension is not a positive integer.
 */
export function ribbonLength(box, { bow = true } = {}) {
  for (const name of ['length', 'width', 'height']) assertPositiveInteger(name, box[name]);
  return 2 * box.length + 2 * box.width + 4 * box.height + (bow ? BOW_MM : 0);
}

/**
 * @typedef {object} SpoolPlan
 * @property {number} count Number of spools used.
 * @property {{ pieces: number[], remaining: number }[]} spools
 *   `pieces` are indices into the input, in cutting order; `remaining` is the mm left on the spool.
 */

/**
 * Cuts ribbon pieces from spools with first-fit decreasing.
 * Every piece uses up its own length plus `cutWaste` of ribbon.
 *
 * @param {number[]} lengths Piece lengths in mm.
 * @param {{ length: number, cutWaste: number }} spool Spool length and waste per cut, in mm.
 * @returns {SpoolPlan}
 * @throws {RangeError} On invalid numbers, or when a piece cannot be cut from an empty spool.
 */
export function spoolsNeeded(lengths, spool) {
  assertPositiveInteger('spool.length', spool.length);
  if (!Number.isInteger(spool.cutWaste) || spool.cutWaste < 0) {
    throw new RangeError(`spool.cutWaste must be a non-negative integer, got ${spool.cutWaste}`);
  }
  lengths.forEach((length, index) => assertPositiveInteger(`lengths[${index}]`, length));

  const order = lengths
    .map((_, index) => index)
    .sort((a, b) => lengths[b] - lengths[a] || a - b);

  const spools = [];
  for (const index of order) {
    const cost = lengths[index] + spool.cutWaste;
    if (lengths[index] > spool.length) {
      throw new RangeError(`piece ${index} is longer than a spool (${spool.length} mm)`);
    }
    let target = spools.find((candidate) => candidate.remaining >= lengths[index]);
    if (!target) {
      target = { pieces: [], remaining: spool.length };
      spools.push(target);
    }
    target.pieces.push(index);
    target.remaining -= cost;
  }
  return { count: spools.length, spools };
}
