import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rollsNeeded, sheetSize } from '../src/paper.js';

test('sheetSize wraps around width and height with a 20 mm overlap and spans length plus height', () => {
  assert.deepEqual(sheetSize({ length: 300, width: 200, height: 100 }), { wrap: 620, span: 400 });
  assert.deepEqual(sheetSize({ length: 100, width: 50, height: 30 }), { wrap: 180, span: 130 });
});

test('sheetSize rounds each dimension up (never to nearest) to a multiple of 5 mm', () => {
  // wrap = 2 * (202 + 101) + 20 = 626, span = 300 + 101 = 401
  assert.deepEqual(sheetSize({ length: 300, width: 202, height: 101 }), { wrap: 630, span: 405 });
});

test('sheetSize leaves exact multiples of 5 alone and moves up one step for 1 mm more', () => {
  assert.deepEqual(sheetSize({ length: 301, width: 200, height: 100 }), { wrap: 620, span: 405 });
  assert.deepEqual(sheetSize({ length: 300, width: 201, height: 100 }), { wrap: 625, span: 400 });
});

test('sheetSize rejects dimensions that are not positive integers', () => {
  assert.throws(() => sheetSize({ length: 300, width: 0, height: 100 }), RangeError);
  assert.throws(() => sheetSize({ length: 300.5, width: 200, height: 100 }), RangeError);
  assert.throws(() => sheetSize({ length: '300', width: 200, height: 100 }), RangeError);
});

test('rollsNeeded is 0 without sheets and 1 for a single sheet that fits', () => {
  const roll = { width: 1000, length: 1000 };
  assert.equal(rollsNeeded([], roll), 0);
  assert.equal(rollsNeeded([{ wrap: 620, span: 400 }], roll), 1);
});

test('rollsNeeded turns a sheet so that it fits across the roll width', () => {
  const roll = { width: 500, length: 1200 };
  assert.equal(rollsNeeded([{ wrap: 1200, span: 400 }], roll), 1);
  assert.equal(rollsNeeded([{ wrap: 400, span: 1200 }], roll), 1);
  assert.throws(() => rollsNeeded([{ wrap: 1200, span: 400 }], { width: 500, length: 1100 }), RangeError);
});

test('rollsNeeded keeps the long side across the roll when it fits to use less roll length', () => {
  // 400 across and 300 along: two per shelf, shelves of 300 mm. 3 sheets need 2 shelves = 600 mm.
  const sheets = Array.from({ length: 3 }, () => ({ wrap: 400, span: 300 }));
  assert.equal(rollsNeeded(sheets, { width: 1000, length: 500 }), 2);
  assert.equal(rollsNeeded(sheets, { width: 1000, length: 600 }), 1);
});

test('rollsNeeded rejects sheets wider than the roll in both orientations and invalid rolls', () => {
  assert.throws(() => rollsNeeded([{ wrap: 600, span: 700 }], { width: 500, length: 5000 }), RangeError);
  assert.throws(() => rollsNeeded([{ wrap: 100, span: 100 }], { width: 0, length: 5000 }), RangeError);
});

test('rollsNeeded treats an exactly full shelf and an exactly full roll as fitting', () => {
  const roll = { width: 900, length: 900 };
  const sheet = { wrap: 450, span: 300 };
  assert.equal(rollsNeeded(Array.from({ length: 12 }, () => sheet), roll), 2);
  assert.equal(rollsNeeded(Array.from({ length: 13 }, () => sheet), roll), 3);
});

test('rollsNeeded fills gaps in earlier shelves (first fit)', () => {
  const sheets = [
    { wrap: 600, span: 500 },
    { wrap: 650, span: 400 },
    { wrap: 400, span: 400 },
  ];
  assert.equal(rollsNeeded(sheets, { width: 1000, length: 1000 }), 1);
});

test('rollsNeeded sizes a shelf by its tallest sheet no matter the input order', () => {
  const sheets = [
    { wrap: 400, span: 100 },
    { wrap: 500, span: 400 },
    { wrap: 900, span: 900 },
  ];
  assert.equal(rollsNeeded(sheets, { width: 1000, length: 1000 }), 2);
});
