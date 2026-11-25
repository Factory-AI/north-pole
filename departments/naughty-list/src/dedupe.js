import { namesMatch } from './names.js';
import { parseInstant } from './instants.js';

function instantOf(timestamp) {
  const instant = parseInstant(timestamp);
  return Number.isNaN(instant) ? -Infinity : instant;
}

function compareText(a, b) {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

function clusterIndices(records, threshold) {
  const parent = records.map((_, index) => index);
  const find = (index) => {
    let root = index;
    while (parent[root] !== root) {
      root = parent[root];
    }
    for (let node = index; parent[node] !== root; ) {
      const next = parent[node];
      parent[node] = root;
      node = next;
    }
    return root;
  };
  for (let a = 0; a < records.length; a++) {
    for (let b = a + 1; b < records.length; b++) {
      const rootA = find(a);
      const rootB = find(b);
      if (rootA === rootB) continue;
      if (!namesMatch(records[a].name, records[b].name, threshold)) continue;
      if (records[a].birthdate == null || records[a].birthdate !== records[b].birthdate) continue;
      parent[b] = rootA;
    }
  }
  const clusters = new Map();
  records.forEach((_, index) => {
    const root = find(index);
    clusters.set(root, [...(clusters.get(root) ?? []), index]);
  });
  return [...clusters.values()];
}

function mergeCluster(members) {
  const oldestFirst = [...members].sort(
    (x, y) => instantOf(x.record.updatedAt) - instantOf(y.record.updatedAt) || y.index - x.index,
  );
  const merged = {};
  const deedsById = new Map();
  for (const { record } of oldestFirst) {
    for (const [key, value] of Object.entries(record)) {
      if (key !== 'deeds' && value != null) {
        merged[key] = value;
      }
    }
    for (const deed of record.deeds ?? []) {
      deedsById.set(deed.id, { ...deed });
    }
  }
  merged.deeds = [...deedsById.values()].sort(
    (x, y) => compareText(x.at, y.at) || compareText(x.id, y.id),
  );
  merged.mergedIds = members.map(({ record }) => record.id);
  return merged;
}

/**
 * Collapses duplicate child records into one record per person.
 *
 * Records are linked when they share a birthdate and their names match; linked
 * groups are closed transitively. See the department README for how the
 * surviving fields and deeds are chosen. The input is never modified.
 *
 * @param {Array<object>} records
 * @param {{ threshold?: number }} [options]
 * @returns {Array<object>} one merged record per person, ordered by the input
 *   position of the first record of each group
 */
export function mergeRecords(records, { threshold } = {}) {
  return clusterIndices(records, threshold).map((indices) =>
    mergeCluster(indices.map((index) => ({ record: records[index], index }))),
  );
}
