const REQUIRED_COLUMNS = ['id', 'recipient', 'length_mm', 'width_mm', 'height_mm', 'weight_g'];
const NUMERIC_COLUMNS = [
  ['length_mm', 'length'],
  ['width_mm', 'width'],
  ['height_mm', 'height'],
  ['weight_g', 'weight'],
];
const DIGITS_ONLY = /^\d+$/;

/**
 * @typedef {object} ManifestItem
 * @property {string} id
 * @property {string} recipient
 * @property {number} length Millimetres.
 * @property {number} width Millimetres.
 * @property {number} height Millimetres.
 * @property {number} weight Grams.
 * @property {boolean} fragile
 * @property {string} note
 * @property {number} line 1-based physical line the row starts on.
 */

/**
 * @typedef {object} ManifestError
 * @property {number} line 1-based physical line the offending record starts on.
 * @property {'missing-column'|'unterminated-quote'|'field-count'|'required'|'invalid-number'|'invalid-boolean'|'duplicate-id'} code
 * @property {string|null} column Name of the offending column, or null.
 * @property {string} message Human readable description.
 */

/**
 * Splits CSV text into records of fields.
 * Handles a leading BOM, quoted fields (commas, line breaks and "" escapes inside),
 * CRLF or LF record terminators, and tracks the physical line each record starts on.
 *
 * @param {string} text
 * @returns {{ line: number, fields: { value: string, quoted: boolean }[], unterminated: boolean }[]}
 */
function readRecords(text) {
  const source = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const records = [];
  let fields = [];
  let value = '';
  let quoted = false;
  let inQuotes = false;

  const endField = () => {
    fields.push({ value: quoted ? value : value.trim(), quoted });
    value = '';
    quoted = false;
  };
  const endRecord = (unterminated) => {
    endField();
    records.push({ line: records.length + 1, fields, unterminated });
    fields = [];
  };

  for (let i = 0; i < source.length; i += 1) {
    const char = source[i];
    if (inQuotes) {
      if (char === '"' && source[i + 1] === '"') {
        value += '"';
        i += 1;
      } else if (char === '"') {
        inQuotes = false;
      } else {
        value += char;
      }
    } else if (char === '"' && value === '' && !quoted) {
      inQuotes = true;
      quoted = true;
    } else if (char === ',') {
      endField();
    } else if (char === '\n') {
      endRecord(false);
    } else if (char === '\r' && source[i + 1] === '\n') {
      // The CR of a CRLF terminator is not part of any field.
    } else {
      value += char;
    }
  }
  if (inQuotes) {
    endRecord(true);
  } else if (value !== '' || quoted || fields.length > 0) {
    endRecord(false);
  }
  return records;
}

function isBlank(record) {
  const [only] = record.fields;
  return record.fields.length === 1 && !only.quoted && only.value === '';
}

function parseFragile(raw) {
  return raw !== '' && raw !== '0';
}

function readItem(row, columns) {
  const fail = (code, column, message) => ({
    error: { line: row.line, code, column, message },
  });
  if (row.unterminated) {
    return fail('unterminated-quote', null, 'a quoted field is never closed');
  }
  if (row.fields.length !== columns.length) {
    return fail('field-count', null, `expected ${columns.length} fields but found ${row.fields.length}`);
  }
  const cell = (name) => {
    const index = columns.indexOf(name);
    return index === -1 ? '' : row.fields[index].value;
  };

  for (const column of ['id', 'recipient']) {
    if (cell(column) === '') return fail('required', column, `${column} is required`);
  }
  const numbers = {};
  for (const [column, key] of NUMERIC_COLUMNS) {
    const raw = cell(column);
    const parsed = DIGITS_ONLY.test(raw) ? Number(raw) : Number.NaN;
    if (!Number.isSafeInteger(parsed) || parsed <= 0) {
      return fail('invalid-number', column, `${column} must be a positive integer, got "${raw}"`);
    }
    numbers[key] = parsed;
  }
  const fragile = parseFragile(cell('fragile'));
  return {
    item: {
      id: cell('id'),
      recipient: cell('recipient'),
      ...numbers,
      fragile,
      note: cell('note'),
      line: row.line,
    },
  };
}

/**
 * Parses an order manifest (CSV with a header row) into gift items.
 * Never throws for bad content: invalid rows are reported in `errors`
 * and the remaining rows are still returned.
 *
 * @param {string} text Raw manifest text.
 * @returns {{ items: ManifestItem[], errors: ManifestError[] }}
 */
export function parseManifest(text) {
  const records = readRecords(text).filter((record) => !isBlank(record));
  const items = [];
  const errors = [];
  if (records.length === 0) return { items, errors };

  const [header, ...rows] = records;
  if (header.unterminated) {
    errors.push({
      line: header.line,
      code: 'unterminated-quote',
      column: null,
      message: 'a quoted field is never closed',
    });
    return { items, errors };
  }
  const columns = header.fields.map((field) => field.value.toLowerCase());
  const missing = REQUIRED_COLUMNS.filter((column) => !columns.includes(column));
  if (missing.length > 0) {
    for (const column of missing) {
      errors.push({
        line: header.line,
        code: 'missing-column',
        column,
        message: `the header has no ${column} column`,
      });
    }
    return { items, errors };
  }

  for (const row of rows) {
    const result = readItem(row, columns);
    if (result.error) errors.push(result.error);
    else items.push(result.item);
  }
  return { items, errors };
}
