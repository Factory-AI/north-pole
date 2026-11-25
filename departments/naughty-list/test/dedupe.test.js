import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { mergeRecords } from '../src/dedupe.js';

function child(overrides) {
  return {
    id: 'c0',
    name: 'Pip Thistlewick',
    birthdate: '2015-03-02',
    region: 'EU',
    updatedAt: '2024-11-01T00:00:00Z',
    deeds: [],
    ...overrides,
  };
}

function deed(id, points, at, category = 'chores') {
  return { id, category, points, at };
}

describe('mergeRecords', () => {
  it('merges records with the same birthdate and matching names, keeping first-appearance order', () => {
    const merged = mergeRecords([
      child({ id: 'c1', name: 'Greta Strauß', updatedAt: '2024-11-01T00:00:00Z' }),
      child({ id: 'c2', name: 'GRETA STRAUSS', updatedAt: '2024-11-02T00:00:00Z' }),
      child({ id: 'c3', name: 'Zoë Fernsby' }),
      child({ id: 'c4', name: 'Gréta Straus', updatedAt: '2024-10-01T00:00:00Z' }),
    ]);
    assert.equal(merged.length, 2);
    assert.equal(merged[0].id, 'c2');
    assert.equal(merged[0].name, 'GRETA STRAUSS');
    assert.deepEqual(merged[0].mergedIds, ['c1', 'c2', 'c4']);
    assert.equal(merged[1].id, 'c3');
    assert.deepEqual(merged[1].mergedIds, ['c3']);
  });

  it('keeps records apart when birthdates differ or are missing, or names are too different', () => {
    const merged = mergeRecords([
      child({ id: 'a' }),
      child({ id: 'b', birthdate: '2015-03-03' }),
      child({ id: 'c', birthdate: null }),
      child({ id: 'd', birthdate: null }),
      child({ id: 'e', birthdate: undefined }),
      child({ id: 'f', name: 'Maple Brightwater' }),
    ]);
    assert.deepEqual(
      merged.map((record) => record.mergedIds),
      [['a'], ['b'], ['c'], ['d'], ['e'], ['f']],
    );
  });

  it('closes links transitively, whatever the input order', () => {
    const merged = mergeRecords(
      [
        child({ id: 'a', name: 'Wilhelmina Featherstone', updatedAt: '2024-11-01T00:00:00Z' }),
        child({ id: 'c', name: 'Wilhelmena Fetherstone', updatedAt: '2024-11-03T00:00:00Z' }),
        child({ id: 'b', name: 'Wilhelmina Fetherstone', updatedAt: '2024-11-02T00:00:00Z' }),
      ],
      { threshold: 0.95 },
    );
    assert.equal(merged.length, 1);
    assert.equal(merged[0].id, 'c');
    assert.deepEqual(merged[0].mergedIds, ['a', 'c', 'b']);
  });

  it('picks the newest record by instant, not by text, and breaks ties by input position', () => {
    const offsetButEarlier = child({ id: 'a', region: 'EU', updatedAt: '2024-12-01T01:00:00+05:00' });
    const laterInUtc = child({ id: 'b', region: 'US', updatedAt: '2024-12-01T00:00:00Z' });
    const sameInstantAsB = child({ id: 'c', region: 'AS', updatedAt: '2024-12-01T05:00:00+05:00' });
    assert.equal(mergeRecords([offsetButEarlier, laterInUtc])[0].id, 'b');
    assert.equal(mergeRecords([offsetButEarlier, laterInUtc])[0].region, 'US');
    assert.equal(mergeRecords([sameInstantAsB, laterInUtc])[0].id, 'c');
    assert.equal(mergeRecords([laterInUtc, sameInstantAsB])[0].id, 'b');

    const undated = child({ id: 'x', region: 'AS', updatedAt: undefined });
    const garbled = child({ id: 'y', region: 'AS', updatedAt: 'yesterday' });
    const dated = child({ id: 'z', region: 'US', updatedAt: '2000-01-01T00:00:00Z' });
    assert.equal(mergeRecords([undated, dated])[0].id, 'z');
    assert.equal(mergeRecords([garbled, dated])[0].id, 'z');
  });

  it('fills fields that are null or missing on the newest record from older ones', () => {
    const merged = mergeRecords([
      child({ id: 'm', region: 'EU', updatedAt: '2024-02-01T00:00:00Z' }),
      child({ id: 'n', region: null, updatedAt: '2024-03-01T00:00:00Z' }),
      child({ id: 'o', region: 'US', nickname: 'Pipsqueak', updatedAt: '2024-01-01T00:00:00Z' }),
    ]);
    assert.deepEqual(merged, [
      {
        id: 'n',
        name: 'Pip Thistlewick',
        birthdate: '2015-03-02',
        region: 'EU',
        nickname: 'Pipsqueak',
        updatedAt: '2024-03-01T00:00:00Z',
        deeds: [],
        mergedIds: ['m', 'n', 'o'],
      },
    ]);
  });

  it('unions deeds by id, prefers the newest record copy, and sorts by instant then id', () => {
    const older = child({
      id: 'a',
      updatedAt: '2024-11-01T00:00:00Z',
      deeds: [deed('d2', 5, '2024-10-02T00:00:00Z'), deed('d9', 3, '2024-10-01T00:00:00Z')],
    });
    const newer = child({
      id: 'b',
      updatedAt: '2024-11-02T00:00:00Z',
      deeds: [
        deed('d2', 8, '2024-10-02T00:00:00Z'),
        deed('d4', 2, '2024-10-01T00:00:00Z', 'kindness'),
        deed('d3', 1, '2024-10-01T12:00:00Z'),
      ],
    });
    assert.deepEqual(mergeRecords([older, newer])[0].deeds, [
      deed('d4', 2, '2024-10-01T00:00:00Z', 'kindness'),
      deed('d9', 3, '2024-10-01T00:00:00Z'),
      deed('d3', 1, '2024-10-01T12:00:00Z'),
      deed('d2', 8, '2024-10-02T00:00:00Z'),
    ]);
  });

  it('never modifies the input and returns independent deeds; a missing deeds list becomes empty', () => {
    const input = [
      child({ id: 'a', deeds: [deed('d1', 3, '2024-10-01T00:00:00Z')], updatedAt: '2024-11-01T00:00:00Z' }),
      child({ id: 'b', deeds: [deed('d2', 4, '2024-10-02T00:00:00Z')], updatedAt: '2024-11-02T00:00:00Z' }),
      { id: 'z', name: 'Solo Snowfield', birthdate: '2010-01-01', updatedAt: '2024-11-01T00:00:00Z' },
    ];
    const snapshot = structuredClone(input);
    const merged = mergeRecords(input);
    assert.deepEqual(input, snapshot);

    merged[0].deeds.push(deed('extra', 1, '2024-10-03T00:00:00Z'));
    merged[0].deeds[0].points = 999;
    merged[0].mergedIds.push('extra');
    assert.deepEqual(input, snapshot);
    assert.deepEqual(merged[1].deeds, []);
    assert.deepEqual(merged[1].mergedIds, ['z']);
  });
});
