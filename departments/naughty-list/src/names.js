const COMBINING_MARKS = /\p{M}/gu;
const DASHES_AND_UNDERSCORES = /[\p{Pd}_]/gu;
const NON_NAME_CHARACTERS = /[^\p{L}\p{N}\s]/gu;
const WHITESPACE_RUNS = /\s+/g;

/** Similarity at or above which two names are considered the same person. */
export const DEFAULT_THRESHOLD = 0.85;

/**
 * Reduces a name to a canonical comparison form: accents removed, case folded,
 * punctuation dropped and whitespace collapsed.
 *
 * @param {string} name
 * @returns {string}
 * @throws {TypeError} when `name` is not a string
 */
export function normalizeName(name) {
  if (typeof name !== 'string') {
    throw new TypeError('name must be a string');
  }
  return name
    .normalize('NFKD')
    .replace(COMBINING_MARKS, '')
    .toLowerCase()
    .replace(DASHES_AND_UNDERSCORES, ' ')
    .replace(NON_NAME_CHARACTERS, '')
    .replace(WHITESPACE_RUNS, ' ')
    .trim();
}

/**
 * Edit distance between two strings, counted in Unicode code points. Insertions,
 * deletions and substitutions cost 1; swapping two neighbours therefore costs 2.
 * The strings are compared exactly as given (no normalization).
 *
 * @param {string} a
 * @param {string} b
 * @returns {number}
 */
export function levenshtein(a, b) {
  const left = a;
  const right = b;
  let previous = Array.from({ length: right.length + 1 }, (_, index) => index);
  for (let i = 1; i <= left.length; i++) {
    const current = [i];
    for (let j = 1; j <= right.length; j++) {
      const substitution = previous[j - 1] + (left[i - 1] === right[j - 1] ? 0 : 1);
      current[j] = Math.min(previous[j] + 1, current[j - 1] + 1, substitution);
    }
    previous = current;
  }
  return previous[right.length];
}

/**
 * Similarity of two names in [0, 1] after normalizing both:
 * `(maxLength - distance) / maxLength`, lengths in code points.
 * Two names that both normalize to the empty string have similarity 1.
 *
 * @param {string} a
 * @param {string} b
 * @returns {number}
 */
export function similarity(a, b) {
  const left = normalizeName(a);
  const right = normalizeName(b);
  const maxLength = Math.max(Array.from(left).length, Array.from(right).length);
  if (maxLength === 0) {
    return 1;
  }
  return (maxLength - levenshtein(left, right)) / maxLength;
}

/**
 * Whether two names refer to the same person: similarity is at least
 * `threshold`, and neither name normalizes to the empty string.
 *
 * @param {string} a
 * @param {string} b
 * @param {number} [threshold]
 * @returns {boolean}
 */
export function namesMatch(a, b, threshold = DEFAULT_THRESHOLD) {
  if (normalizeName(a) === '' || normalizeName(b) === '') {
    return false;
  }
  return similarity(a, b) >= threshold;
}
