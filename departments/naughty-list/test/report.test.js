import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { QueryError } from '../src/query.js';
import { classify, closeTheBooks, paginate, rankEntries } from '../src/report.js';

const AS_OF = '2024-12-24T00:00:00Z';
const TEN_DAYS_AGO = '2024-12-14T00:00:00Z';

function deed(id, category, points, at = AS_OF) {
  return { id, category, points, at };
}

const BOOKS = [
  {
    id: 'child-1',
    name: 'Pip Thistlewick',
    birthdate: '2014-05-05',
    region: 'EU',
    updatedAt: '2024-12-01T00:00:00Z',
    deeds: [deed('c1', 'chores', 20, TEN_DAYS_AGO), deed('k1', 'kindness', 15)],
  },
  {
    id: 'child-2',
    name: 'Maple Brightwater',
    birthdate: '2013-01-09',
    region: 'US',
    updatedAt: '2024-12-01T00:00:00Z',
    deeds: [deed('m1', 'mischief', -20)],
  },
  {
    id: 'child-3',
    name: 'Juniper Oakhollow',
    birthdate: '2012-07-30',
    region: 'EU',
    updatedAt: '2024-12-01T00:00:00Z',
    deeds: [deed('k2', 'kindness', 5)],
  },
  {
    id: 'child-4',
    name: 'Oren Wildgrove',
    birthdate: '2011-11-11',
    region: 'EU',
    updatedAt: '2024-12-01T00:00:00Z',
    deeds: [deed('k3', 'kindness', 25), deed('c3', 'chores', 10), deed('f1', 'chores', 50, '2025-01-01T00:00:00Z')],
  },
  {
    id: 'child-9',
    name: 'PIP THISTLEWICK',
    birthdate: '2014-05-05',
    region: 'EU',
    updatedAt: '2024-11-01T00:00:00Z',
    deeds: [deed('c2', 'chores', 20, TEN_DAYS_AGO), deed('c1', 'chores', 20, TEN_DAYS_AGO)],
  },
];

const OPTIONS = { halfLifeDays: 10 };

function summary(entries) {
  return entries.map((entry) => [entry.rank, entry.id, entry.score, entry.status]);
}

describe('classify', () => {
  it('uses a review band of [cutoff - band, cutoff + band)', () => {
    assert.equal(classify(65), 'nice');
    assert.equal(classify(64.99), 'review');
    assert.equal(classify(60), 'review');
    assert.equal(classify(55), 'review');
    assert.equal(classify(54.99), 'naughty');
    assert.equal(classify(100), 'nice');
    assert.equal(classify(0), 'naughty');
    assert.equal(classify(80, { cutoff: 80, band: 10 }), 'review');
    assert.equal(classify(90, { cutoff: 80, band: 10 }), 'nice');
    assert.equal(classify(70, { cutoff: 80, band: 10 }), 'review');
    assert.equal(classify(69.5, { cutoff: 80, band: 10 }), 'naughty');
    assert.equal(classify(60, { band: 0 }), 'nice');
    assert.equal(classify(59.9, { band: 0 }), 'naughty');
  });
});

describe('rankEntries', () => {
  it('sorts by score then id, gives ties the same rank, and leaves the input alone', () => {
    const input = [
      { id: 'e', score: 70 },
      { id: 'b', score: 80 },
      { id: 'c', score: 70 },
      { id: 'a', score: 80 },
      { id: 'd', score: 60 },
    ];
    const snapshot = structuredClone(input);
    assert.deepEqual(rankEntries(input), [
      { id: 'a', score: 80, rank: 1 },
      { id: 'b', score: 80, rank: 1 },
      { id: 'c', score: 70, rank: 3 },
      { id: 'e', score: 70, rank: 3 },
      { id: 'd', score: 60, rank: 5 },
    ]);
    assert.deepEqual(input, snapshot);
    assert.deepEqual(rankEntries([]), []);
  });
});

describe('paginate', () => {
  const ranked = [
    { id: 'a', score: 80 },
    { id: 'b', score: 80 },
    { id: 'c', score: 70 },
    { id: 'e', score: 70 },
    { id: 'f', score: 60 },
  ];

  it('walks the list in pages and reports where the next page starts', () => {
    const first = paginate(ranked, { limit: 2 });
    assert.deepEqual(first.entries.map((entry) => entry.id), ['a', 'b']);
    assert.equal(first.nextCursor, '80:b');
    const second = paginate(ranked, { limit: 2, cursor: first.nextCursor });
    assert.deepEqual(second.entries.map((entry) => entry.id), ['c', 'e']);
    assert.equal(second.nextCursor, '70:e');
    const third = paginate(ranked, { limit: 2, cursor: second.nextCursor });
    assert.deepEqual(third.entries.map((entry) => entry.id), ['f']);
    assert.equal(third.nextCursor, null);
    assert.equal(paginate(ranked, { limit: 5 }).nextCursor, null);
    assert.equal(paginate(ranked).entries.length, 5);
    assert.deepEqual(paginate([], { limit: 3 }), { entries: [], nextCursor: null });
  });

  it('resumes after a cursor whose entry is no longer in the list', () => {
    assert.deepEqual(paginate(ranked, { limit: 10, cursor: '70:d' }).entries.map((entry) => entry.id), ['e', 'f']);
    assert.deepEqual(paginate(ranked, { limit: 10, cursor: '75:zzz' }).entries.map((entry) => entry.id), ['c', 'e', 'f']);
    assert.deepEqual(paginate(ranked, { limit: 10, cursor: '10:a' }).entries, []);
    const withColon = [
      { id: 'x:1', score: 70 },
      { id: 'x:2', score: 70 },
    ];
    assert.deepEqual(paginate(withColon, { cursor: '70:x:1' }).entries, [{ id: 'x:2', score: 70 }]);
  });

  it('rejects malformed cursors and limits', () => {
    for (const cursor of ['garbage', ':a', 'abc:a', '70', 5]) {
      assert.throws(() => paginate(ranked, { cursor }), RangeError, String(cursor));
    }
    for (const limit of [0, -1, 1.5, '3', Number.NaN]) {
      assert.throws(() => paginate(ranked, { limit }), RangeError, String(limit));
    }
  });
});

describe('closeTheBooks', () => {
  it('merges duplicates, decays and caps deeds, classifies and ranks with ties sharing a rank', () => {
    const result = closeTheBooks(BOOKS, AS_OF, OPTIONS);
    assert.deepEqual(summary(result.entries), [
      [1, 'child-1', 85, 'nice'],
      [1, 'child-4', 85, 'nice'],
      [3, 'child-3', 55, 'review'],
      [4, 'child-2', 30, 'naughty'],
    ]);
    assert.equal(result.total, 4);
    assert.deepEqual(result.counts, { nice: 2, naughty: 1, review: 1 });
    assert.equal(result.nextCursor, null);
    assert.deepEqual(result.entries[0], {
      rank: 1,
      id: 'child-1',
      name: 'Pip Thistlewick',
      region: 'EU',
      birthdate: '2014-05-05',
      score: 85,
      status: 'nice',
      deeds: { count: 3, categories: ['chores', 'kindness'] },
      mergedIds: ['child-1', 'child-9'],
    });
    assert.deepEqual(result.entries[1].deeds, { count: 3, categories: ['chores', 'kindness'] });
    assert.deepEqual(result.entries[3].deeds, { count: 1, categories: ['mischief'] });
  });

  it('applies the where filter to the ranked entries and keeps their global rank', () => {
    const result = closeTheBooks(BOOKS, AS_OF, {
      ...OPTIONS,
      where: "region = 'EU' AND (deeds.count > 2 OR name ~ 'JUNI')",
    });
    assert.deepEqual(summary(result.entries), [
      [1, 'child-1', 85, 'nice'],
      [1, 'child-4', 85, 'nice'],
      [3, 'child-3', 55, 'review'],
    ]);
    assert.equal(result.total, 3);
    assert.deepEqual(result.counts, { nice: 2, naughty: 0, review: 1 });
  });

  it('paginates the filtered entries and counts every match, not just the page', () => {
    const where = "NOT status = 'naughty'";
    const first = closeTheBooks(BOOKS, AS_OF, { ...OPTIONS, where, limit: 2 });
    assert.deepEqual(summary(first.entries), [
      [1, 'child-1', 85, 'nice'],
      [1, 'child-4', 85, 'nice'],
    ]);
    assert.equal(first.nextCursor, '85:child-4');
    assert.equal(first.total, 3);
    assert.deepEqual(first.counts, { nice: 2, naughty: 0, review: 1 });
    const second = closeTheBooks(BOOKS, AS_OF, { ...OPTIONS, where, limit: 2, cursor: first.nextCursor });
    assert.deepEqual(summary(second.entries), [[3, 'child-3', 55, 'review']]);
    assert.equal(second.nextCursor, null);
    assert.equal(second.total, 3);
  });

  it('passes the options through and rejects a filter that does not compile', () => {
    const custom = closeTheBooks(BOOKS, AS_OF, { ...OPTIONS, caps: { kindness: 5 }, cutoff: 70, band: 5 });
    assert.deepEqual(summary(custom.entries), [
      [1, 'child-1', 75, 'nice'],
      [2, 'child-4', 65, 'review'],
      [3, 'child-3', 55, 'naughty'],
      [4, 'child-2', 30, 'naughty'],
    ]);

    const lookalikes = [
      { id: 'a', name: 'Wilhelmina Featherstone', birthdate: '2012-01-01', updatedAt: '2024-11-01T00:00:00Z', deeds: [] },
      { id: 'b', name: 'Wilhelmina Fetherstone', birthdate: '2012-01-01', updatedAt: '2024-11-02T00:00:00Z', deeds: [] },
    ];
    assert.equal(closeTheBooks(lookalikes, AS_OF).total, 1);
    assert.equal(closeTheBooks(lookalikes, AS_OF, { similarity: 1 }).total, 2);
    assert.equal(closeTheBooks(lookalikes, AS_OF, { similarity: 1 }).entries[0].region, null);

    assert.throws(
      () => closeTheBooks(BOOKS, AS_OF, { where: 'score >=' }),
      (error) => error instanceof QueryError && error.position === 8,
    );
  });
});
