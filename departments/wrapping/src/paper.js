/** Extra paper, in mm, so the two edges of the wrap overlap. */
export const OVERLAP_MM = 20;
/** Sheet dimensions are cut in multiples of this many mm. */
export const ROUND_MM = 5;

/**
 * @typedef {object} Sheet
 * @property {number} wrap Millimetres of paper that go around the box.
 * @property {number} span Millimetres of paper that cover the box lengthwise, with the end folds.
 */

function assertPositiveInteger(name, value) {
  if (!Number.isInteger(value) || value <= 0) {
    throw new RangeError(`${name} must be a positive integer, got ${value}`);
  }
}

function roundUp(mm) {
  return mm + (ROUND_MM - (mm % ROUND_MM));
}

/**
 * Size of the sheet of wrapping paper needed for a box.
 *
 * @param {{ length: number, width: number, height: number }} box Millimetres.
 * @returns {Sheet}
 * @throws {RangeError} If a dimension is not a positive integer.
 */
export function sheetSize(box) {
  for (const name of ['length', 'width', 'height']) assertPositiveInteger(name, box[name]);
  return {
    wrap: roundUp(2 * (box.length + box.height) + OVERLAP_MM),
    span: roundUp(box.length + box.height),
  };
}

/**
 * Number of rolls needed to cut all sheets, using shelf packing.
 *
 * @param {Sheet[]} sheets
 * @param {{ width: number, length: number }} roll Millimetres.
 * @returns {number} 0 when there are no sheets.
 * @throws {RangeError} If the roll is invalid or a sheet cannot be cut from a roll.
 */
export function rollsNeeded(sheets, roll) {
  throw new Error('not implemented');
}
