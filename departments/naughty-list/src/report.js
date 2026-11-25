import { mergeRecords } from './dedupe.js';
import { niceness } from './scoring.js';
import { compile } from './query.js';

function compareText(a, b) {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

/**
 * Buckets a score. Scores in the review band around `cutoff` need a human.
 *
 * @param {number} score
 * @param {{ cutoff?: number, band?: number }} [options]
 * @returns {'nice' | 'naughty' | 'review'}
 */
export function classify(score, { cutoff = 60, band = 5 } = {}) {
  if (score >= cutoff + band) return 'nice';
  if (score < cutoff - band) return 'naughty';
  return 'review';
}

/**
 * Orders entries by score (highest first) then id (ascending, by UTF-16 code
 * unit) and assigns each a competition `rank`: tied scores share a rank and
 * the next rank skips ahead (1, 2, 2, 4). Returns new objects.
 *
 * @param {Array<{ id: string, score: number }>} entries
 * @returns {Array<{ id: string, score: number, rank: number }>}
 */
export function rankEntries(entries) {
  const sorted = [...entries].sort((x, y) => y.score - x.score || compareText(x.id, y.id));
  let rank = 0;
  return sorted.map((entry, index) => {
    if (index === 0 || sorted[index - 1].score !== entry.score) {
      rank = index + 1;
    }
    return { ...entry, rank };
  });
}

function cursorFor(entry) {
  return `${entry.score}:${entry.id}`;
}

function parseCursor(cursor) {
  const separator = typeof cursor === 'string' ? cursor.indexOf(':') : -1;
  const score = separator > 0 ? Number(cursor.slice(0, separator)) : Number.NaN;
  if (!Number.isFinite(score)) {
    throw new RangeError(`invalid cursor: ${cursor}`);
  }
  return { score, id: cursor.slice(separator + 1) };
}

/**
 * Returns one page of already ranked entries.
 *
 * @param {Array<{ id: string, score: number }>} entries sorted by score desc, id asc
 * @param {{ limit?: number, cursor?: string | null }} [options]
 * @returns {{ entries: Array<object>, nextCursor: string | null }}
 * @throws {RangeError} on a limit that is not a positive integer or a malformed cursor
 */
export function paginate(entries, { limit = 10, cursor = null } = {}) {
  if (!Number.isInteger(limit) || limit < 1) {
    throw new RangeError('limit must be a positive integer');
  }
  let remaining = entries;
  if (cursor !== null) {
    const after = parseCursor(cursor);
    remaining = entries.slice(entries.findIndex((entry) => entry.id === after.id) + 1);
  }
  const page = remaining.slice(0, limit);
  return {
    entries: page,
    nextCursor: remaining.length > limit ? cursorFor(page[page.length - 1]) : null,
  };
}

/**
 * Merges duplicate records, scores and classifies every child, optionally
 * filters, and returns one page of the ranked result.
 *
 * @param {Array<object>} records raw child records
 * @param {string} asOf ISO-8601 timestamp the books are closed at
 * @param {object} [options]
 * @param {number} [options.cutoff]
 * @param {number} [options.band]
 * @param {number} [options.limit]
 * @param {string | null} [options.cursor]
 * @param {string} [options.where] filter expression, see `compile`
 * @param {number} [options.similarity] name-match threshold for merging
 * @param {number} [options.halfLifeDays]
 * @param {Record<string, number>} [options.caps]
 * @returns {{ entries: Array<object>, nextCursor: string | null, total: number,
 *   counts: { nice: number, naughty: number, review: number } }}
 */
export function closeTheBooks(records, asOf, options = {}) {
  const { cutoff, band, limit, cursor, where, similarity, halfLifeDays, caps } = options;
  const matches = where === undefined ? () => true : compile(where);
  const scored = mergeRecords(records, { threshold: similarity }).map((record) => {
    const score = niceness(record.deeds, asOf, { halfLifeDays, caps });
    return {
      id: record.id,
      name: record.name,
      region: record.region ?? null,
      birthdate: record.birthdate ?? null,
      score,
      status: classify(score, { cutoff, band }),
      deeds: {
        count: record.deeds.length,
        categories: [...new Set(record.deeds.map((deed) => deed.category))].sort(compareText),
      },
      mergedIds: record.mergedIds,
    };
  });
  const selected = rankEntries(scored).filter(matches);
  const counts = { nice: 0, naughty: 0, review: 0 };
  for (const entry of selected) {
    counts[entry.status] += 1;
  }
  const { entries, nextCursor } = paginate(selected, { limit, cursor });
  return { entries, nextCursor, total: selected.length, counts };
}
