import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ribbonLength, spoolsNeeded } from '../src/ribbon.js';

test('ribbonLength is two bands around the box plus a 250 mm bow', () => {
  assert.equal(ribbonLength({ length: 300, width: 200, height: 100 }), 1650);
  assert.equal(ribbonLength({ length: 100, width: 50, height: 30 }), 670);
  assert.equal(ribbonLength({ length: 300, width: 200, height: 100 }, { bow: false }), 1400);
});

test('ribbon functions reject values that are not positive integers', () => {
  assert.throws(() => ribbonLength({ length: 0, width: 10, height: 10 }), RangeError);
  assert.throws(() => ribbonLength({ length: 10, width: 10.5, height: 10 }), RangeError);
  const spool = { length: 1000, cutWaste: 0 };
  assert.throws(() => spoolsNeeded([100, 0], spool), RangeError);
  assert.throws(() => spoolsNeeded([10.5], spool), RangeError);
  assert.throws(() => spoolsNeeded([100], { length: 0, cutWaste: 0 }), RangeError);
  assert.throws(() => spoolsNeeded([100], { length: 1000, cutWaste: -1 }), RangeError);
});

test('spoolsNeeded packs first-fit decreasing and reports input indices in cutting order', () => {
  const plan = spoolsNeeded([400, 300, 500, 200], { length: 1000, cutWaste: 10 });
  assert.deepEqual(plan, {
    count: 2,
    spools: [
      { pieces: [2, 0], remaining: 80 },
      { pieces: [1, 3], remaining: 480 },
    ],
  });
});

test('spoolsNeeded charges the cut waste for every piece including the last one on a spool', () => {
  const spool = { length: 1000, cutWaste: 50 };
  assert.deepEqual(spoolsNeeded([500, 450], spool), {
    count: 2,
    spools: [
      { pieces: [0], remaining: 450 },
      { pieces: [1], remaining: 500 },
    ],
  });
  assert.deepEqual(spoolsNeeded([950], spool), { count: 1, spools: [{ pieces: [0], remaining: 0 }] });
});

test('spoolsNeeded throws RangeError for a piece that cannot fit on an empty spool with its waste', () => {
  const spool = { length: 1000, cutWaste: 50 };
  assert.throws(() => spoolsNeeded([951], spool), RangeError);
  assert.throws(() => spoolsNeeded([200, 960], spool), RangeError);
});

test('spoolsNeeded keeps input order for equal lengths, handles no pieces and leaves its input alone', () => {
  assert.deepEqual(spoolsNeeded([300, 300, 300], { length: 1000, cutWaste: 0 }), {
    count: 1,
    spools: [{ pieces: [0, 1, 2], remaining: 100 }],
  });
  assert.deepEqual(spoolsNeeded([], { length: 1000, cutWaste: 5 }), { count: 0, spools: [] });
  const lengths = Object.freeze([300, 100, 200]);
  assert.doesNotThrow(() => spoolsNeeded(lengths, { length: 1000, cutWaste: 0 }));
  assert.deepEqual([...lengths], [300, 100, 200]);
});
