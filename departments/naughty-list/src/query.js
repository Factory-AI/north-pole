/** Thrown by `compile` for any lexical or syntax error in a filter. */
export class QueryError extends Error {
  /**
   * @param {string} message
   * @param {number} position zero-based index into the source where the problem starts
   */
  constructor(message, position) {
    super(`${message} at position ${position}`);
    this.name = 'QueryError';
    this.position = position;
  }
}

/**
 * Reads a dotted path out of a record. Only own properties of objects and
 * arrays are followed (array indexes and `length` included); anything else
 * resolves to `undefined`.
 *
 * @param {unknown} record
 * @param {string} path e.g. `deeds.count` or `tags.0`
 * @returns {unknown}
 */
export function getField(record, path) {
  let current = record;
  for (const segment of path.split('.')) {
    if (current === null || typeof current !== 'object' || !Object.hasOwn(current, segment)) {
      return undefined;
    }
    current = current[segment];
  }
  return current;
}

/**
 * Compiles a filter expression into a predicate over records. See the
 * department README for the grammar and semantics.
 *
 * @param {string} source
 * @returns {(record: unknown) => boolean}
 * @throws {TypeError} when `source` is not a string
 * @throws {QueryError} on any lexical or syntax error
 */
export function compile(source) {
  throw new Error('not implemented');
}
