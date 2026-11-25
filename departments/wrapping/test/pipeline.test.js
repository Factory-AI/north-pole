import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dedupeById, wrapOrder } from '../src/pipeline.js';

const HEADER = 'id,recipient,length_mm,width_mm,height_mm,weight_g,fragile,note';

const config = {
  boxTypes: [
    { name: 'small', length: 250, width: 150, height: 100, reinforced: false },
    { name: 'large', length: 400, width: 300, height: 200, reinforced: true },
  ],
  roll: { width: 1000, length: 1200 },
  spool: { length: 3900, cutWaste: 25 },
};

test('dedupeById keeps the first row of each id and reports later rows by line', () => {
  const items = [
    { id: 'a', line: 2 },
    { id: 'b', line: 3 },
    { id: 'a', line: 4 },
    { id: 'a', line: 6 },
  ];
  const { unique, errors } = dedupeById(items);
  assert.deepEqual(unique, [items[0], items[1]]);
  assert.deepEqual(
    errors.map(({ line, code, column }) => ({ line, code, column })),
    [
      { line: 4, code: 'duplicate-id', column: 'id' },
      { line: 6, code: 'duplicate-id', column: 'id' },
    ],
  );
});

test('dedupeById compares ids case-sensitively and leaves its input alone', () => {
  const items = Object.freeze([Object.freeze({ id: 'A', line: 2 }), Object.freeze({ id: 'a', line: 3 })]);
  const { unique, errors } = dedupeById(items);
  assert.equal(unique.length, 2);
  assert.deepEqual(errors, []);
});

test('wrapOrder sizes paper and ribbon from the chosen box and totals the order', () => {
  const manifest = [
    HEADER,
    'g1,Ann,200,100,50,500,false,',
    'g2,Bo,300,200,100,6000,true,"big,\nheavy"',
    'g1,Cy,10,10,10,10,no,',
    'g3,Di,50,50,50,200,maybe,',
    'g4,Ed,5000,5000,5000,1,false,',
  ].join('\n');
  const result = wrapOrder(manifest, config);
  assert.deepEqual(result.gifts, [
    { id: 'g1', recipient: 'Ann', box: 'small', sheet: { wrap: 520, span: 350 }, ribbon: 1450 },
    { id: 'g2', recipient: 'Bo', box: 'large', sheet: { wrap: 1020, span: 600 }, ribbon: 2450 },
  ]);
  assert.deepEqual(result.rejected, [{ id: 'g4', reason: 'too-large' }]);
  assert.deepEqual(
    result.errors.map(({ line, code }) => ({ line, code })),
    [
      { line: 5, code: 'duplicate-id' },
      { line: 6, code: 'invalid-boolean' },
    ],
  );
  assert.deepEqual(result.totals, { gifts: 2, rolls: 2, spools: 2, ribbonMm: 3900 });
});

test('wrapOrder returns empty results for a manifest without rows', () => {
  assert.deepEqual(wrapOrder(`${HEADER}\n`, config), {
    gifts: [],
    rejected: [],
    errors: [],
    totals: { gifts: 0, rolls: 0, spools: 0, ribbonMm: 0 },
  });
});

test('wrapOrder leaves out the bow ribbon when config.bow is false', () => {
  const manifest = `${HEADER}\ng1,Ann,200,100,50,500,false,\ng2,Bo,300,200,100,6000,true,\n`;
  const { gifts, totals } = wrapOrder(manifest, { ...config, bow: false });
  assert.deepEqual(
    gifts.map((entry) => entry.ribbon),
    [1200, 2200],
  );
  assert.deepEqual(totals, { gifts: 2, rolls: 2, spools: 1, ribbonMm: 3400 });
});

test('wrapOrder throws a RangeError when a sheet cannot be cut from the roll', () => {
  const manifest = `${HEADER}\ng2,Bo,300,200,100,6000,true,\n`;
  assert.throws(() => wrapOrder(manifest, { ...config, roll: { width: 400, length: 5000 } }), RangeError);
});
