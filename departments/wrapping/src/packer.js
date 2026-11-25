/** Padding, in mm, added on every side of a fragile gift. */
export const PADDING_MM = 20;
/** Gifts heavier than this many grams need a reinforced box. */
export const HEAVY_WEIGHT_G = 5000;

/**
 * @typedef {object} BoxType
 * @property {string} name Unique name.
 * @property {number} length Millimetres.
 * @property {number} width Millimetres.
 * @property {number} height Millimetres.
 * @property {boolean} [reinforced]
 */

/**
 * @typedef {object} Gift
 * @property {string} id
 * @property {number} length Millimetres.
 * @property {number} width Millimetres.
 * @property {number} height Millimetres.
 * @property {number} weight Grams.
 * @property {boolean} [fragile]
 */

function volume({ length, width, height }) {
  return length * width * height;
}

function compareBoxes(a, b) {
  if (volume(a) !== volume(b)) return volume(a) - volume(b);
  if (a.name === b.name) return 0;
  return a.name < b.name ? -1 : 1;
}

/**
 * Whether a gift is heavy enough to need a reinforced box.
 *
 * @param {Gift} gift
 * @returns {boolean}
 */
export function isHeavy(gift) {
  return gift.weight > HEAVY_WEIGHT_G;
}

/**
 * Whether a gift fits inside a box by size, in any orientation.
 * Fragile gifts need `PADDING_MM` of room on every side. Weight is not considered here.
 *
 * @param {Gift} gift
 * @param {BoxType} box
 * @returns {boolean}
 */
export function fitsInBox(gift, box) {
  const margin = gift.fragile ? 2 * PADDING_MM : 0;
  return (
    gift.length + margin <= box.length &&
    gift.width + margin <= box.width &&
    gift.height + margin <= box.height
  );
}

/**
 * Chooses a box type for every gift.
 *
 * @param {Gift[]} gifts
 * @param {BoxType[]} boxTypes
 * @returns {{
 *   packed: { id: string, box: BoxType, padding: number }[],
 *   unpackable: { id: string, reason: 'too-large'|'needs-reinforced' }[],
 * }} Both lists follow the order of `gifts`. Inputs are not modified.
 */
export function packGifts(gifts, boxTypes) {
  const ordered = boxTypes.sort(compareBoxes);
  const packed = [];
  const unpackable = [];
  for (const gift of gifts) {
    const fitting = ordered.filter((box) => fitsInBox(gift, box));
    if (fitting.length === 0) {
      unpackable.push({ id: gift.id, reason: 'too-large' });
      continue;
    }
    const usable = isHeavy(gift) ? fitting.filter((box) => box.reinforced) : fitting;
    if (usable.length === 0) {
      unpackable.push({ id: gift.id, reason: 'needs-reinforced' });
      continue;
    }
    packed.push({ id: gift.id, box: { ...usable[0] }, padding: gift.fragile ? PADDING_MM : 0 });
  }
  return { packed, unpackable };
}
