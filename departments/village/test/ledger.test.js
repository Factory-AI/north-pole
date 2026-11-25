import { test } from 'node:test';
import assert from 'node:assert/strict';
import { allocate, costBill } from '../src/ledger.js';

test('allocate splits a total that divides evenly', () => {
  assert.deepEqual(allocate(90, [1, 1, 1]), [30, 30, 30]);
  assert.deepEqual(allocate(1000, [50, 30, 20]), [500, 300, 200]);
});

test('allocate gives leftover cents to the largest remainders, lower index first on ties', () => {
  assert.deepEqual(allocate(100, [1, 1, 1]), [34, 33, 33]);
  assert.deepEqual(allocate(10, [1, 2, 3]), [2, 3, 5]);
  assert.deepEqual(allocate(7, [1, 1, 3]), [2, 1, 4]);
});

test('allocate treats remainders that are mathematically equal as a tie', () => {
  assert.deepEqual(allocate(5, [1, 4, 10]), [1, 1, 3]);
});

test('parties with weight 0 never receive a cent', () => {
  assert.deepEqual(allocate(10, [0, 1, 0, 1]), [0, 5, 0, 5]);
  assert.deepEqual(allocate(1, [0, 1, 1]), [0, 1, 0]);
  assert.deepEqual(allocate(0, [3, 4]), [0, 0]);
});

test('allocate neither loses nor creates a cent on very large totals', () => {
  assert.deepEqual(allocate(1_000_000_000_001, [1_000_000_007, 2_000_000_014, 3_000_000_021]), [
    166_666_666_667, 333_333_333_334, 500_000_000_000,
  ]);
  assert.deepEqual(allocate(Number.MAX_SAFE_INTEGER, [1, 1]), [4_503_599_627_370_496, 4_503_599_627_370_495]);
  assert.deepEqual(allocate(Number.MAX_SAFE_INTEGER, [1, 2, 3]), [
    1_501_199_875_790_165, 3_002_399_751_580_330, 4_503_599_627_370_496,
  ]);
});

test('a negative total is the mirror image of the positive one', () => {
  assert.deepEqual(allocate(-100, [1, 1, 1]), [-34, -33, -33]);
  assert.deepEqual(allocate(-1, [1, 1]), [-1, 0]);
  assert.deepEqual(allocate(-10, [0, 1, 0, 1]), [0, -5, 0, -5]);
});

test('allocate rejects totals and weights that break the rules', () => {
  for (const total of [1.5, Number.NaN, '10', Infinity, Number.MAX_SAFE_INTEGER + 1, undefined]) {
    assert.throws(() => allocate(total, [1, 1]), RangeError, `total ${String(total)}`);
  }
  for (const weights of [[], [0, 0], [-1, 2], [1.5, 1], [1, Number.NaN], '11', undefined]) {
    assert.throws(() => allocate(100, weights), RangeError, `weights ${String(weights)}`);
  }
});

test('costBill rounds each line half up and totals the rounded lines', () => {
  const rawLines = [
    { item: 'plank', quantity: 17 },
    { item: 'rubber', quantity: 5 },
    { item: 'axle-pin', quantity: 10 },
    { item: 'tag', quantity: 3 },
  ];
  const prices = {
    plank: { cents: 125 },
    rubber: { cents: 399, per: 4 },
    'axle-pin': { cents: 250, per: 100 },
    tag: { cents: 5, per: 6 },
  };
  assert.deepEqual(costBill(rawLines, prices), {
    lines: [
      { item: 'plank', quantity: 17, totalCents: 2125 },
      { item: 'rubber', quantity: 5, totalCents: 499 },
      { item: 'axle-pin', quantity: 10, totalCents: 25 },
      { item: 'tag', quantity: 3, totalCents: 3 },
    ],
    totalCents: 2652,
  });
});

test('costBill rejects a missing or malformed price and prices an empty bill at zero', () => {
  assert.deepEqual(costBill([], {}), { lines: [], totalCents: 0 });
  const line = [{ item: 'plank', quantity: 2 }];
  assert.throws(() => costBill(line, {}), RangeError);
  assert.throws(() => costBill(line, { plank: { cents: 10, per: 0 } }), RangeError);
  assert.throws(() => costBill(line, { plank: { cents: -10 } }), RangeError);
  assert.throws(() => costBill(line, { plank: { cents: 1.5 } }), RangeError);
  assert.throws(() => costBill([{ item: 'toString', quantity: 1 }], {}), RangeError);
});
