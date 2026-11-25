/** Extra paper, in mm, so the two edges of the wrap overlap. */
export const OVERLAP_MM = 20;
/** Sheet dimensions are cut in multiples of this many mm. */
export const ROUND_MM = 5;

/**
 * @typedef {object} Sheet
 * @property {number} wrap Millimetres of paper that go around the box.
 * @property {number} span Millimetres of paper that cover the box lengthwise, with the end folds.
 */

/**
 * @typedef {object} Roll
 * @property {number} width Millimetres, fixed across the roll.
 * @property {number} length Millimetres along the roll.
 */

function assertPositiveInteger(name, value) {
  if (!Number.isInteger(value) || value <= 0) {
    throw new RangeError(`${name} must be a positive integer, got ${value}`);
  }
}

/**
 * Rounds up to a multiple of `ROUND_MM`.
 *
 * @param {number} mm
 * @returns {number}
 */
export function roundUp5(mm) {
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
    wrap: roundUp5(2 * (box.width + box.height) + OVERLAP_MM),
    span: roundUp5(box.length + box.height),
  };
}

/**
 * Turns a sheet so it lies on the roll: the longer side goes across the roll when it fits,
 * which uses the least roll length, otherwise the shorter side goes across.
 *
 * @param {Sheet} sheet
 * @param {Roll} roll
 * @returns {{ across: number, along: number, problem: null|'too-wide'|'too-long' }}
 *   `problem` says why the sheet cannot be cut from this roll in either orientation.
 * @throws {RangeError} If `wrap` or `span` is not a positive integer.
 */
export function orientSheet({ wrap, span }, roll) {
  assertPositiveInteger('wrap', wrap);
  assertPositiveInteger('span', span);
  const long = Math.max(wrap, span);
  const short = Math.min(wrap, span);
  const [across, along] = long < roll.width ? [long, short] : [short, long];
  let problem = null;
  if (across > roll.width) problem = 'too-wide';
  else if (along > roll.length) problem = 'too-long';
  return { across, along, problem };
}

/**
 * Lists the sheets that cannot be cut from the roll.
 *
 * @param {Sheet[]} sheets
 * @param {Roll} roll
 * @returns {{ index: number, reason: 'too-wide'|'too-long' }[]} In input order.
 */
export function checkSheets(sheets, roll) {
  const problems = [];
  sheets.forEach((sheet, index) => {
    const { problem } = orientSheet(sheet, roll);
    if (problem) problems.push({ index, reason: problem });
  });
  return problems;
}

/**
 * @typedef {object} RollPlan
 * @property {{
 *   used: number,
 *   shelves: { y: number, height: number, items: { index: number, x: number, across: number, along: number }[] }[],
 * }[]} rolls Roll by roll; `used` is the length in mm already cut from the roll.
 * @property {number} wasteMm2 Paper area of all rolls minus the area of all sheets.
 */

/**
 * Lays out all sheets on as few rolls as the shelf heuristic manages.
 *
 * @param {Sheet[]} sheets
 * @param {Roll} roll
 * @returns {RollPlan}
 * @throws {RangeError} If the roll is invalid or a sheet cannot be cut from it.
 */
export function planRolls(sheets, roll) {
  throw new Error('not implemented');
}

/**
 * Number of rolls needed to cut all sheets.
 *
 * @param {Sheet[]} sheets
 * @param {Roll} roll
 * @returns {number} 0 when there are no sheets.
 * @throws {RangeError} If the roll is invalid or a sheet cannot be cut from it.
 */
export function rollsNeeded(sheets, roll) {
  return planRolls(sheets, roll).rolls.length;
}
