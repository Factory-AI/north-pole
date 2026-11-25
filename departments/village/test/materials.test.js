import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GraphError } from '../src/graph.js';
import { explode } from '../src/materials.js';

const RECIPES = {
  'toy-train': { needs: { wheel: 4, 'train-body': 1 } },
  'toy-car': { needs: { wheel: 4, 'car-body': 1 } },
  wheel: { makes: 6, needs: { rubber: 1, 'axle-pin': 2 } },
  'train-body': { needs: { plank: 3, paint: 1 } },
  'car-body': { makes: 2, needs: { plank: 2, paint: 1 } },
};

function deepFreeze(value) {
  for (const inner of Object.values(value)) {
    if (typeof inner === 'object' && inner !== null) deepFreeze(inner);
  }
  return Object.freeze(value);
}

const line = (item, demand, batches, produced, surplus) => ({ item, demand, batches, produced, surplus });

test('whole batches are rounded up once and the surplus is reported', () => {
  assert.deepEqual(explode(RECIPES, { wheel: 13 }), {
    items: [line('wheel', 13, 3, 18, 5)],
    raw: [
      { item: 'axle-pin', quantity: 6 },
      { item: 'rubber', quantity: 3 },
    ],
  });
});

test('ordering a raw material just lists it as a raw material', () => {
  assert.deepEqual(explode(RECIPES, { plank: 5 }), { items: [], raw: [{ item: 'plank', quantity: 5 }] });
});

test('a sub-assembly shared by two products is totalled before it is rounded to batches', () => {
  assert.deepEqual(explode(RECIPES, { 'toy-train': 5, 'toy-car': 2 }), {
    items: [
      line('car-body', 2, 1, 2, 0),
      line('toy-car', 2, 2, 2, 0),
      line('toy-train', 5, 5, 5, 0),
      line('train-body', 5, 5, 5, 0),
      line('wheel', 28, 5, 30, 2),
    ],
    raw: [
      { item: 'axle-pin', quantity: 10 },
      { item: 'paint', quantity: 6 },
      { item: 'plank', quantity: 17 },
      { item: 'rubber', quantity: 5 },
    ],
  });
});

test('an item that is both ordered and used by another product adds the two demands', () => {
  assert.deepEqual(explode(RECIPES, { 'toy-car': 1, wheel: 3 }), {
    items: [line('car-body', 1, 1, 2, 1), line('toy-car', 1, 1, 1, 0), line('wheel', 7, 2, 12, 5)],
    raw: [
      { item: 'axle-pin', quantity: 4 },
      { item: 'paint', quantity: 1 },
      { item: 'plank', quantity: 2 },
      { item: 'rubber', quantity: 2 },
    ],
  });
});

test('explode does not modify the recipes or the orders', () => {
  const recipes = deepFreeze(structuredClone(RECIPES));
  const orders = deepFreeze({ 'toy-train': 5, wheel: 1 });
  const first = explode(recipes, orders);
  assert.deepEqual(explode(recipes, orders), first);
  assert.deepEqual(recipes, RECIPES);
});

test('names are sorted in plain code-unit order, so capitals come first', () => {
  const recipes = { bell: { needs: { brass: 2, 'Zinc-alloy': 1 } } };
  assert.deepEqual(explode(recipes, { bell: 3 }), {
    items: [line('bell', 3, 3, 3, 0)],
    raw: [
      { item: 'Zinc-alloy', quantity: 3 },
      { item: 'brass', quantity: 6 },
    ],
  });
});

test('recipes that need each other are rejected with the cycle path, unless they are unreachable', () => {
  const recipes = { gingerbread: { needs: { icing: 1 } }, icing: { needs: { gingerbread: 1 } } };
  assert.throws(
    () => explode(recipes, { gingerbread: 1 }),
    (error) => {
      assert.ok(error instanceof GraphError);
      assert.equal(error.code, 'CYCLE');
      assert.deepEqual(error.cycle, ['gingerbread', 'icing', 'gingerbread']);
      return true;
    },
  );
  assert.deepEqual(explode(recipes, { sugar: 2 }), { items: [], raw: [{ item: 'sugar', quantity: 2 }] });
});

test('quantities, batch sizes and orders must be positive integers', () => {
  const bad = [0, -1, 2.5, '3', Number.NaN];
  for (const quantity of bad) {
    assert.throws(() => explode(RECIPES, { wheel: quantity }), RangeError, `order ${String(quantity)}`);
    assert.throws(
      () => explode({ box: { needs: { nail: quantity } } }, { box: 1 }),
      RangeError,
      `need ${String(quantity)}`,
    );
    assert.throws(
      () => explode({ box: { makes: quantity, needs: { nail: 1 } } }, { box: 1 }),
      RangeError,
      `makes ${String(quantity)}`,
    );
  }
});
