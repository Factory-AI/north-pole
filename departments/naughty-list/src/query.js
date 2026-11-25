/** Thrown for any lexical or syntax error in a filter. */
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

const WHITESPACE = ' \t\r\n';
const NUMBER = /-?\d+(?:\.\d+)?/y;
const WORD = /[A-Za-z_][A-Za-z0-9_]*(?:\.[A-Za-z0-9_]+)*/y;
const OPERATOR = /!=|<=|>=|[=<>~()[\],]/y;
const KEYWORDS = new Set(['AND', 'OR', 'NOT', 'IN', 'BETWEEN']);
const LITERALS = new Map([
  ['true', true],
  ['false', false],
  ['null', null],
]);
const ESCAPABLE = new Set(['\\', "'", '"']);

function matchAt(pattern, source, position) {
  pattern.lastIndex = position;
  return pattern.exec(source)?.[0];
}

function readString(source, start) {
  const quote = source[start];
  let value = '';
  let index = start + 1;
  while (index < source.length) {
    const character = source[index];
    if (character === quote) {
      return { token: { type: 'string', value, position: start }, end: index + 1 };
    }
    if (character === '\\') {
      if (!ESCAPABLE.has(source[index + 1])) {
        return { error: { message: 'invalid escape sequence', position: index } };
      }
      value += source[index + 1];
      index += 2;
    } else {
      value += character;
      index += 1;
    }
  }
  return { error: { message: 'unterminated string', position: start } };
}

/**
 * Splits a filter into tokens `{ type, value, position }` where `type` is one
 * of `number`, `string`, `literal` (`true`, `false`, `null`), `path`,
 * `keyword` (value upper-cased) or `operator`. The list ends with
 * `{ type: 'end', position: source.length }`, or, when the text cannot be
 * tokenized, with `{ type: 'error', message, position }` at the first
 * lexical problem.
 *
 * @param {string} source
 * @returns {Array<{ type: string, value?: unknown, message?: string, position: number }>}
 */
export function tokenize(source) {
  const tokens = [];
  let position = 0;
  while (position < source.length) {
    if (WHITESPACE.includes(source[position])) {
      position += 1;
      continue;
    }
    const character = source[position];
    let text;
    if (character === "'" || character === '"') {
      const { token, end, error } = readString(source, position);
      if (error) {
        tokens.push({ type: 'error', ...error });
        return tokens;
      }
      tokens.push(token);
      position = end;
    } else if ((text = matchAt(NUMBER, source, position))) {
      tokens.push({ type: 'number', value: Number(text), position });
      position += text.length;
    } else if ((text = matchAt(WORD, source, position))) {
      if (KEYWORDS.has(text)) {
        tokens.push({ type: 'keyword', value: text.toUpperCase(), position });
      } else if (LITERALS.has(text)) {
        tokens.push({ type: 'literal', value: LITERALS.get(text), position });
      } else {
        tokens.push({ type: 'path', value: text, position });
      }
      position += text.length;
    } else if ((text = matchAt(OPERATOR, source, position))) {
      tokens.push({ type: 'operator', value: text, position });
      position += text.length;
    } else {
      tokens.push({ type: 'error', message: `unexpected character '${character}'`, position });
      return tokens;
    }
  }
  tokens.push({ type: 'end', position: source.length });
  return tokens;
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

function valuesEqual(actual, expected) {
  return expected === null ? actual == null : actual === expected;
}

function isOrderable(actual, expected) {
  return typeof actual === typeof expected;
}

const COMPARATORS = {
  '=': valuesEqual,
  '!=': (actual, expected) => !valuesEqual(actual, expected),
  '<': (actual, expected) => isOrderable(actual, expected) && actual < expected,
  '<=': (actual, expected) => isOrderable(actual, expected) && actual <= expected,
  '>': (actual, expected) => isOrderable(actual, expected) && actual > expected,
  '>=': (actual, expected) => isOrderable(actual, expected) && actual >= expected,
  '~': (actual, expected) => typeof actual === 'string' && actual.toLowerCase().includes(expected.toLowerCase()),
};

function parse(tokens) {
  throw new Error('not implemented');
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
  if (typeof source !== 'string') {
    throw new TypeError('source must be a string');
  }
  return parse(tokenize(source));
}
