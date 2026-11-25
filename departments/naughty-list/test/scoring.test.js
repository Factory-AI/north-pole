import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { decayWeight, niceness } from '../src/scoring.js';

const AS_OF = '2024-12-24T00:00:00Z';

function deed(category, points, at = AS_OF) {
  return { id: `${category}-${points}-${at}`, category, points, at };
}

describe('niceness', () => {
  it('starts from 50 and stays within 0 to 100', () => {
    assert.equal(niceness([], AS_OF), 50);
    assert.equal(niceness([deed('bonus', 200)], AS_OF), 100);
    assert.equal(niceness([deed('bonus', -80)], AS_OF), 0);
  });

  it('halves a deed for every half-life that has passed, for positive and negative points', () => {
    const options = { halfLifeDays: 2 };
    assert.equal(niceness([deed('bonus', 20, '2024-12-22T00:00:00Z')], AS_OF, options), 60);
    assert.equal(niceness([deed('bonus', 40, '2024-12-20T00:00:00Z')], AS_OF, options), 60);
    assert.equal(niceness([deed('mischief', -15, '2024-12-22T00:00:00Z')], AS_OF, options), 42.5);
    assert.equal(niceness([deed('bonus', 40, '2024-09-25T00:00:00Z')], AS_OF), 70);
  });

  it('uses the exact elapsed time, not whole days', () => {
    assert.equal(niceness([deed('bonus', 10, '2024-12-22T12:00:00Z')], AS_OF, { halfLifeDays: 3 }), 57.07);
  });

  it('reads offsets, ignores deeds after asOf and counts a deed made exactly at asOf in full', () => {
    assert.equal(niceness([deed('bonus', 10, '2024-12-23T19:00:00-05:00')], AS_OF), 60);
    assert.equal(niceness([deed('bonus', 10, '2024-12-23T20:00:00-05:00')], AS_OF), 50);
    assert.equal(niceness([deed('bonus', 10), deed('bonus', 1000, '2024-12-24T00:00:00.001Z')], AS_OF), 60);
    assert.equal(niceness([deed('bonus', 10)], '2024-12-23T19:00:00-05:00'), 60);
  });

  it('applies a category cap to the decayed total, not to the raw points', () => {
    const twoDaysAgo = '2024-12-22T00:00:00Z';
    const options = { halfLifeDays: 2 };
    assert.equal(niceness([deed('chores', 20, twoDaysAgo), deed('chores', 21, twoDaysAgo)], AS_OF, options), 70.5);
    assert.equal(niceness([deed('chores', 20), deed('chores', 20), deed('chores', 20)], AS_OF), 80);
    assert.equal(niceness([deed('kindness', 30)], AS_OF), 75);
    assert.equal(niceness([deed('homework', 15, twoDaysAgo), deed('homework', 15, twoDaysAgo)], AS_OF, options), 65);
  });

  it('caps each category on its own, only from above, and a caps option replaces the defaults', () => {
    assert.equal(niceness([deed('chores', 40), deed('kindness', 10)], AS_OF), 90);
    assert.equal(niceness([deed('chores', -40)], AS_OF), 10);
    assert.equal(niceness([deed('chores', 20)], AS_OF, { caps: { chores: 5 } }), 55);
    assert.equal(niceness([deed('chores', 20), deed('chores', 20)], AS_OF, { caps: {} }), 90);
    assert.equal(niceness([deed('chores', 40)], AS_OF, { caps: { kindness: 1 } }), 90);
    assert.equal(niceness([deed('toString', 10), deed('constructor', 5)], AS_OF), 65);
  });

  it('rounds half up to 2 decimals', () => {
    assert.equal(niceness([deed('bonus', 0.025)], AS_OF), 50.03);
    assert.equal(niceness([deed('bonus', 0.035)], AS_OF), 50.04);
    assert.equal(niceness([deed('bonus', 0.004)], AS_OF), 50);
    assert.equal(niceness([deed('bonus', 0.015)], AS_OF), 50.02);
  });

  it('combines decay, caps and rounding', () => {
    const twoDaysAgo = '2024-12-22T00:00:00Z';
    const deeds = [deed('chores', 20, twoDaysAgo), deed('chores', 20, twoDaysAgo), deed('bonus', 0.035)];
    assert.equal(niceness(deeds, AS_OF, { halfLifeDays: 2 }), 70.04);
  });

  it('rejects unparsable timestamps and invalid half-lives', () => {
    assert.throws(() => niceness([], 'not a date'), RangeError);
    assert.throws(() => niceness([deed('bonus', 1, 'soon')], AS_OF), RangeError);
    assert.throws(() => niceness([deed('bonus', 1)], AS_OF, { halfLifeDays: 0 }), RangeError);
    assert.throws(() => niceness([], AS_OF, { halfLifeDays: -3 }), RangeError);
  });
});

describe('decayWeight', () => {
  it('is 1 at day zero and halves every half-life', () => {
    assert.equal(decayWeight(0, 10), 1);
    assert.equal(decayWeight(10, 10), 0.5);
    assert.equal(decayWeight(30, 10), 0.125);
    assert.throws(() => decayWeight(1, 0), RangeError);
    assert.throws(() => decayWeight(1, Number.NaN), RangeError);
  });
});
