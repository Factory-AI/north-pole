import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseManifest } from '../src/manifest.js';

const HEADER = 'id,recipient,length_mm,width_mm,height_mm,weight_g,fragile,note';

const summarize = (errors) => errors.map(({ line, code, column }) => ({ line, code, column }));

test('parses a complete row into an item with numeric fields', () => {
  const { items, errors } = parseManifest(`${HEADER}\ng1,Ann,200,100,50,500,true,Handle with care\n`);
  assert.deepEqual(errors, []);
  assert.deepEqual(items, [
    {
      id: 'g1',
      recipient: 'Ann',
      length: 200,
      width: 100,
      height: 50,
      weight: 500,
      fragile: true,
      note: 'Handle with care',
      line: 2,
    },
  ]);
});

test('matches header names case-insensitively in any order and ignores unknown columns', () => {
  const text = 'Weight_G , ID,Recipient,extra,HEIGHT_MM,Width_mm,length_mm\n 500,g9, Bo ,zzz,50,100,200\n';
  const { items, errors } = parseManifest(text);
  assert.deepEqual(errors, []);
  assert.deepEqual(items, [
    {
      id: 'g9',
      recipient: 'Bo',
      length: 200,
      width: 100,
      height: 50,
      weight: 500,
      fragile: false,
      note: '',
      line: 2,
    },
  ]);
});

test('quoted fields keep commas, escaped quotes and their surrounding spaces', () => {
  const text = [
    HEADER,
    'g1,"Smith, Ann",200,100,50,500,false,"She said ""hi"" ,  "',
    'we"ird,Cy,1,1,1,1,false,',
  ].join('\n');
  const { items, errors } = parseManifest(text);
  assert.deepEqual(errors, []);
  assert.equal(items.length, 2);
  assert.equal(items[0].recipient, 'Smith, Ann');
  assert.equal(items[0].note, 'She said "hi" ,  ');
  assert.equal(items[1].id, 'we"ird');
  assert.equal(items[1].note, '');
});

test('keeps line breaks inside quoted fields and accepts CRLF record endings', () => {
  const text = `${HEADER}\r\ng1,Ann,200,100,50,500,false,"line one\r\nline two\nline three"\r\ng2,Bo,1,1,1,1,true,plain\r\n`;
  const { items, errors } = parseManifest(text);
  assert.deepEqual(errors, []);
  assert.deepEqual(
    items.map((item) => item.note),
    ['line one\r\nline two\nline three', 'plain'],
  );
  assert.equal(items[1].fragile, true);
});

test('strips a leading BOM, skips blank lines and accepts a missing final newline', () => {
  const text = `\uFEFF${HEADER}\n\n  \ng1,Ann,200,100,50,500,false,\n\n\ng2,Bo,10,20,30,40,true,x`;
  const { items, errors } = parseManifest(text);
  assert.deepEqual(errors, []);
  assert.deepEqual(
    items.map((item) => [item.id, item.line]),
    [
      ['g1', 4],
      ['g2', 7],
    ],
  );
});

test('fragile accepts true/yes/y/1 and false/no/n/0/empty in any letter case', () => {
  const cases = [
    ['true', true],
    ['TRUE', true],
    ['Yes', true],
    ['y', true],
    ['1', true],
    ['false', false],
    ['No', false],
    ['n', false],
    ['0', false],
    ['', false],
  ];
  for (const [word, expected] of cases) {
    const { items, errors } = parseManifest(`${HEADER}\ng1,Ann,1,1,1,1,${word},`);
    assert.deepEqual(errors, [], `fragile "${word}"`);
    assert.equal(items[0].fragile, expected, `fragile "${word}"`);
  }
});

test('an unrecognised fragile value is an invalid-boolean error and the row is dropped', () => {
  const { items, errors } = parseManifest(`${HEADER}\ng1,Ann,1,1,1,1,maybe,\ng2,Bo,1,1,1,1,true,`);
  assert.deepEqual(summarize(errors), [{ line: 2, code: 'invalid-boolean', column: 'fragile' }]);
  assert.deepEqual(
    items.map((item) => item.id),
    ['g2'],
  );
});

test('error line numbers are physical lines, counting quoted line breaks and blank lines', () => {
  const text = `${HEADER}\ng1,Ann,200,100,50,500,false,"a\nb\nc"\n\ng2,Bo,x,100,50,500,false,\n`;
  const { items, errors } = parseManifest(text);
  assert.deepEqual(summarize(errors), [{ line: 6, code: 'invalid-number', column: 'length_mm' }]);
  assert.equal(items[0].line, 2);
});

test('each bad row yields one error for its first failing check and good rows survive', () => {
  const text = [
    HEADER,
    '  ,Ann,1,1,1,1,false,',
    'g3,,1,1,1,1,false,',
    'g4,Ann,12abc,1,1,1,false,',
    'g5,Ann,1,0,1,1,false,',
    'g6,Ann,1,1,-3,1,false,',
    'g7,Ann,1,1,1,1.5,false,',
    'g8,Ann,1,1,1',
    'g9,Ann,007,1,1,1,false,',
    'g10,Ann,,x,1,1,false,',
    'g11,Ann,1e3,1,1,1,false,',
  ].join('\n');
  const { items, errors } = parseManifest(text);
  assert.deepEqual(summarize(errors), [
    { line: 2, code: 'required', column: 'id' },
    { line: 3, code: 'required', column: 'recipient' },
    { line: 4, code: 'invalid-number', column: 'length_mm' },
    { line: 5, code: 'invalid-number', column: 'width_mm' },
    { line: 6, code: 'invalid-number', column: 'height_mm' },
    { line: 7, code: 'invalid-number', column: 'weight_g' },
    { line: 8, code: 'field-count', column: null },
    { line: 10, code: 'invalid-number', column: 'length_mm' },
    { line: 11, code: 'invalid-number', column: 'length_mm' },
  ]);
  assert.deepEqual(
    items.map((item) => [item.id, item.length]),
    [['g9', 7]],
  );
});

test('missing required columns are reported on the header line and no items are returned', () => {
  const { items, errors } = parseManifest('\n\nid,recipient,length_mm,height_mm\ng1,Ann,1,1\n');
  assert.deepEqual(items, []);
  assert.deepEqual(summarize(errors), [
    { line: 3, code: 'missing-column', column: 'width_mm' },
    { line: 3, code: 'missing-column', column: 'weight_g' },
  ]);
});

test('an unterminated quote is reported on the line it opened and earlier rows are kept', () => {
  const text = `${HEADER}\ng1,Ann,200,100,50,500,false,\ng2,Bo,1,1,1,1,false,"never closed\nstill open\n`;
  const { items, errors } = parseManifest(text);
  assert.deepEqual(summarize(errors), [{ line: 3, code: 'unterminated-quote', column: null }]);
  assert.deepEqual(
    items.map((item) => item.id),
    ['g1'],
  );
});

test('empty text, blank lines only and a header-only manifest produce no items and no errors', () => {
  for (const text of ['', '\n\n', `${HEADER}\n`]) {
    assert.deepEqual(parseManifest(text), { items: [], errors: [] });
  }
});
