import { topoSort } from './graph.js';

/**
 * Bill-of-materials explosion for the village workshops.
 *
 * A recipe book maps an item name to `{ makes?: number, needs?: Record<string, number> }`.
 * One batch of the recipe consumes `needs` and yields `makes` units (default 1).
 * An item without a recipe is a raw material.
 */

const byItem = (a, b) => (a.item < b.item ? -1 : a.item > b.item ? 1 : 0);
const compareNames = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

function assertPositiveInteger(value, what) {
  if (!Number.isInteger(value) || value < 1) {
    throw new RangeError(`${what} must be a positive integer, got ${value}`);
  }
}

function roundToBatches(recipes, item, quantity) {
  const makes = Object.hasOwn(recipes, item) ? (recipes[item].makes ?? 1) : 1;
  return Math.ceil(quantity / makes) * makes;
}

function ingredientsOf(recipes, item) {
  return Object.hasOwn(recipes, item) ? Object.keys(recipes[item].needs ?? {}).sort(compareNames) : [];
}

function reachableItems(recipes, orders) {
  const seen = new Set();
  const pending = Object.keys(orders);
  while (pending.length > 0) {
    const item = pending.pop();
    if (seen.has(item)) continue;
    seen.add(item);
    pending.push(...ingredientsOf(recipes, item));
  }
  return [...seen].sort(compareNames);
}

/**
 * Works out how much of everything the workshops must make and buy to fill
 * the orders.
 *
 * Demand for each item is totalled across the whole recipe tree first, and
 * only then rounded up to whole batches, once per item. Ingredients are
 * consumed per whole batch, so a surplus never reduces what other items need.
 * Neither argument is modified.
 *
 * @param {Record<string, { makes?: number, needs?: Record<string, number> }>} recipes
 * @param {Record<string, number>} orders item name to positive integer quantity
 * @returns {{
 *   items: { item: string, demand: number, batches: number, produced: number, surplus: number }[],
 *   raw: { item: string, quantity: number }[],
 * }} `items` are the crafted items and `raw` the raw materials, both sorted by
 *   item name in plain code-unit order (not locale order)
 * @throws {RangeError} for a non-positive-integer order, `makes` or ingredient quantity
 * @throws {GraphError} CYCLE when reachable recipes depend on each other
 */
export function explode(recipes, orders) {
  const demand = new Map();
  for (const [item, quantity] of Object.entries(orders)) {
    assertPositiveInteger(quantity, `order for "${item}"`);
    demand.set(item, roundToBatches(recipes, item, quantity));
  }

  const nodes = reachableItems(recipes, orders);
  for (const item of nodes) {
    if (!Object.hasOwn(recipes, item)) continue;
    assertPositiveInteger(recipes[item].makes ?? 1, `makes of "${item}"`);
    for (const [need, quantity] of Object.entries(recipes[item].needs ?? {})) {
      assertPositiveInteger(quantity, `quantity of "${need}" in "${item}"`);
    }
  }

  const parentsFirst = topoSort(nodes.map((item) => ({ id: item, deps: ingredientsOf(recipes, item) }))).reverse();
  const items = [];
  const raw = [];
  for (const item of parentsFirst) {
    const needed = demand.get(item);
    if (!Object.hasOwn(recipes, item)) {
      raw.push({ item, quantity: needed });
      continue;
    }
    const makes = recipes[item].makes ?? 1;
    const batches = Math.ceil(needed / makes);
    items.push({ item, demand: needed, batches, produced: batches * makes, surplus: batches * makes - needed });
    for (const [need, quantity] of Object.entries(recipes[item].needs ?? {})) {
      demand.set(need, (demand.get(need) ?? 0) + roundToBatches(recipes, need, quantity * batches));
    }
  }

  return { items: items.sort(byItem), raw: raw.sort(byItem) };
}
