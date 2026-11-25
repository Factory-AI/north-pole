import { boxVolume, compareBoxes, fitsInBox, HEAVY_WEIGHT_G, isHeavy, paddedVolume } from './packer.js';

/** A box may be filled with at most this percentage of its volume (gift volumes include padding). */
export const FILL_PERCENT = 75;

/**
 * Whether a set of gifts can travel together in one box: every gift fits the box by size
 * (`fitsInBox`), the sum of the `paddedVolume`s is at most `FILL_PERCENT` percent of the box
 * volume, and the box is reinforced if any gift is heavy or the total weight exceeds
 * `HEAVY_WEIGHT_G`.
 *
 * @param {import('./packer.js').Gift[]} gifts
 * @param {import('./packer.js').BoxType} box
 * @returns {boolean}
 */
export function canHold(gifts, box) {
  if (!gifts.every((gift) => fitsInBox(gift, box))) return false;
  const volume = gifts.reduce((sum, gift) => sum + paddedVolume(gift), 0);
  if (volume * 100 > boxVolume(box) * FILL_PERCENT) return false;
  const weight = gifts.reduce((sum, gift) => sum + gift.weight, 0);
  return box.reinforced === true || (!gifts.some(isHeavy) && weight <= HEAVY_WEIGHT_G);
}

/**
 * Splits the gifts of one recipient over as few boxes as the first-fit-decreasing heuristic manages.
 *
 * Gifts that no box type can hold alone are `unpackable` (in input order): `'needs-reinforced'`
 * if a reinforced version of some box type would hold them, otherwise `'too-large'`. The others are
 * sorted by `paddedVolume`, largest first (ties: input order). Each goes into the first existing group
 * that some box type can still hold together with it (`canHold`), otherwise it starts a new group.
 * Finally every group gets the smallest box type that holds all its gifts (`compareBoxes` order).
 *
 * @param {import('./packer.js').Gift[]} gifts
 * @param {import('./packer.js').BoxType[]} boxTypes
 * @returns {{
 *   boxes: { box: import('./packer.js').BoxType, gifts: string[] }[],
 *   unpackable: { id: string, reason: 'too-large'|'needs-reinforced' }[],
 * }} `boxes` are in order of creation; `gifts` are ids in placement order; `box` is a copy.
 *   Inputs are not modified.
 */
export function splitOrder(gifts, boxTypes) {
  throw new Error('not implemented');
}
