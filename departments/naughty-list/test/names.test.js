import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { levenshtein, namesMatch, normalizeName, similarity } from '../src/names.js';

describe('normalizeName', () => {
  it('removes accents, folds case, expands compatibility characters and keeps letters that have no decomposition', () => {
    assert.equal(normalizeName('Zoë Fernsby'), 'zoe fernsby');
    assert.equal(normalizeName('Zoe\u0308 FERNSBY'), 'zoe fernsby');
    assert.equal(normalizeName('ÁSA Lindqvist'), 'asa lindqvist');
    assert.equal(normalizeName('\uFB01ona Brightwater'), 'fiona brightwater');
    assert.equal(normalizeName('Søren Æbelø'), 'søren æbelø');
  });

  it('folds the sharp s to ss, in either case', () => {
    assert.equal(normalizeName('Greta Strauß'), 'greta strauss');
    assert.equal(normalizeName('GRETA STRAU\u1E9E'), 'greta strauss');
  });

  it('turns dashes and underscores into spaces, drops other punctuation and symbols, collapses whitespace, rejects non-strings', () => {
    assert.equal(normalizeName("  Mary-Jane\t O'Brien-Smythe  "), 'mary jane obrien smythe');
    assert.equal(normalizeName('Anne\u2013Marie D\u2019Arcy'), 'anne marie darcy');
    assert.equal(normalizeName('St. Nick_Jr'), 'st nick jr');
    assert.equal(normalizeName('Pip \u{1F384} Thistlewick'), 'pip thistlewick');
    assert.equal(normalizeName('Pip\u00A0\n Thistlewick 2nd'), 'pip thistlewick 2nd');
    assert.equal(normalizeName('?!'), '');
    assert.throws(() => normalizeName(null), TypeError);
    assert.throws(() => normalizeName(42), TypeError);
  });
});

describe('levenshtein', () => {
  it('counts insertions, deletions and substitutions on the strings as given', () => {
    assert.equal(levenshtein('kitten', 'sitting'), 3);
    assert.equal(levenshtein('', 'abc'), 3);
    assert.equal(levenshtein('abc', ''), 3);
    assert.equal(levenshtein('', ''), 0);
    assert.equal(levenshtein('flaw', 'flaw'), 0);
    assert.equal(levenshtein('ab', 'ba'), 2);
    assert.equal(levenshtein('A', 'a'), 1);
    assert.equal(levenshtein('é', 'e'), 1);
  });

  it('counts code points, not UTF-16 units', () => {
    assert.equal(levenshtein('\u{20BB7}', 'a'), 1);
    assert.equal(levenshtein('\u{20BB7}\u7530', '\u7530'), 1);
    assert.equal(levenshtein('\u{1F600}\u{1F600}', '\u{1F600}'), 1);
    assert.equal(similarity('\u{20BB7}\u7530', '\u7530'), 0.5);
  });
});

describe('similarity and namesMatch', () => {
  it('computes (maxLength - distance) / maxLength on normalized names', () => {
    assert.equal(similarity('Pip', 'pip'), 1);
    assert.equal(similarity('Zoë', 'zoe'), 1);
    assert.equal(similarity('abcd', 'abce'), 0.75);
    assert.equal(similarity('ab', 'abcd'), 0.5);
    assert.equal(similarity('abc', 'xyz'), 0);
    assert.equal(similarity('!!', '??'), 1);
  });

  it('matches at or above the threshold and never matches empty names', () => {
    assert.equal(namesMatch('Pip Thistlewick', 'pip  thistlewik'), true);
    assert.equal(namesMatch('Pip Thistlewick', 'Pim Thistlewack'), true);
    assert.equal(namesMatch('Pip Thistlewick', 'Maple Brightwater'), false);
    assert.equal(namesMatch('abcde', 'abcdf'), false);
    assert.equal(namesMatch('abcde', 'abcdf', 0.8), true);
    assert.equal(namesMatch('abcde', 'abcdf', 0.81), false);
    assert.equal(namesMatch('!!!', '???'), false);
    assert.equal(namesMatch('', ''), false);
    assert.equal(namesMatch('Pip', '!!!'), false);
  });
});
