import { namesMatch } from './names.js';

function instantOf(timestamp) {
  const instant = Date.parse(timestamp);
  return Number.isNaN(instant) ? -Infinity : instant;
}

function compareText(a, b) {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

function areLinked(a, b, threshold) {
  return a.birthdate != null && a.birthdate === b.birthdate && namesMatch(a.name, b.name, threshold);
}

function clusterIndices(records, threshold) {
  const clusters = [];
  records.forEach((record, index) => {
    const cluster = clusters.find((indices) => areLinked(records[indices[0]], record, threshold));
    if (cluster) {
      cluster.push(index);
    } else {
      clusters.push([index]);
    }
  });
  return clusters;
}

function mergeCluster(members) {
  const oldestFirst = [...members].sort(
    (x, y) => compareText(x.record.updatedAt, y.record.updatedAt) || y.index - x.index,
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
    (x, y) => instantOf(x.at) - instantOf(y.at) || compareText(x.id, y.id),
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
