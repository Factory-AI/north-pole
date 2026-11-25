import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fitsInBox, isHeavy, packGifts } from '../src/packer.js';

const box = (name, length, width, height, reinforced = false) => ({ name, length, width, height, reinforced });
const gift = (id, length, width, height, weight = 100, fragile = false) => ({
  id,
  length,
  width,
  height,
  weight,
  fragile,
});

test('fitsInBox allows an exact fit and rejects one millimetre less', () => {
  assert.equal(fitsInBox(gift('g', 50, 100, 200), box('b', 50, 100, 200)), true);
  assert.equal(fitsInBox(gift('g', 50, 100, 200), box('b', 49, 100, 200)), false);
});

test('fitsInBox tries every orientation of the gift', () => {
  assert.equal(fitsInBox(gift('g', 100, 200, 50), box('b', 210, 110, 60)), true);
  assert.equal(fitsInBox(gift('g', 100, 200, 50), box('b', 60, 110, 210)), true);
  assert.equal(fitsInBox(gift('g', 10, 10, 100), box('b', 90, 90, 90)), false);
});

test('fitsInBox gives fragile gifts 20 mm of padding on every side', () => {
  const fragile = gift('g', 100, 100, 100, 100, true);
  assert.equal(fitsInBox(fragile, box('b', 140, 140, 140)), true);
  assert.equal(fitsInBox(fragile, box('b', 139, 140, 140)), false);
  assert.equal(fitsInBox(gift('g', 100, 100, 100), box('b', 100, 100, 100)), true);
});

test('isHeavy is true only above 5000 g', () => {
  assert.equal(isHeavy(gift('g', 1, 1, 1, 5000)), false);
  assert.equal(isHeavy(gift('g', 1, 1, 1, 5001)), true);
});

test('packGifts picks the box with the smallest volume that fits, wherever it is in the list', () => {
  const boxTypes = [box('big', 400, 400, 400), box('flat', 500, 100, 100), box('snug', 110, 110, 110), box('tiny', 90, 90, 90)];
  const { packed, unpackable } = packGifts([gift('g1', 100, 100, 100)], boxTypes);
  assert.deepEqual(unpackable, []);
  assert.equal(packed[0].box.name, 'snug');
});

test('packGifts breaks volume ties by box name in plain character-code order', () => {
  const alpha = box('alpha', 200, 100, 100);
  const zeta = box('Zeta', 100, 100, 200);
  const small = gift('g1', 50, 50, 50);
  assert.equal(packGifts([small], [alpha, zeta]).packed[0].box.name, 'Zeta');
  assert.equal(packGifts([small], [zeta, alpha]).packed[0].box.name, 'Zeta');
});

test('packGifts gives heavy gifts a reinforced box even when a smaller plain box fits', () => {
  const boxTypes = [box('snug', 110, 110, 110), box('sturdy', 200, 200, 200, true)];
  assert.equal(packGifts([gift('g1', 100, 100, 100, 6000)], boxTypes).packed[0].box.name, 'sturdy');
  assert.equal(packGifts([gift('g1', 100, 100, 100, 5000)], boxTypes).packed[0].box.name, 'snug');
});

test('packGifts lists unpackable gifts with a reason and keeps both lists in input order', () => {
  const boxTypes = [box('small', 120, 120, 120), box('sturdy', 100, 100, 300, true)];
  const gifts = [
    gift('a', 100, 100, 100),
    gift('b', 400, 400, 400),
    gift('c', 110, 110, 110, 9000),
    gift('d', 90, 90, 90, 100, true),
    gift('e', 100, 100, 250, 6000),
  ];
  const { packed, unpackable } = packGifts(gifts, boxTypes);
  assert.deepEqual(
    packed.map((entry) => [entry.id, entry.box.name, entry.padding]),
    [
      ['a', 'small', 0],
      ['e', 'sturdy', 0],
    ],
  );
  assert.deepEqual(unpackable, [
    { id: 'b', reason: 'too-large' },
    { id: 'c', reason: 'needs-reinforced' },
    { id: 'd', reason: 'too-large' },
  ]);
});

test('packGifts reports 20 mm padding for fragile gifts and returns a copy of the box type', () => {
  const boxTypes = [box('cube', 200, 200, 200)];
  const { packed } = packGifts([gift('g1', 100, 100, 100, 100, true)], boxTypes);
  assert.equal(packed[0].padding, 20);
  assert.deepEqual(packed[0].box, boxTypes[0]);
  packed[0].box.name = 'changed';
  assert.equal(boxTypes[0].name, 'cube');
});

test('packGifts does not modify the gifts or the box types it is given', () => {
  const boxTypes = [box('big', 300, 300, 300), box('small', 120, 120, 120), box('mid', 200, 200, 200)];
  const gifts = [gift('g2', 100, 100, 100), gift('g1', 150, 150, 150)];
  const boxesBefore = structuredClone(boxTypes);
  const giftsBefore = structuredClone(gifts);
  packGifts(gifts, boxTypes);
  assert.deepEqual(boxTypes, boxesBefore);
  assert.deepEqual(gifts, giftsBefore);
});
