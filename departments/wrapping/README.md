# Wrapping department

The Wrapping department turns an order manifest (a CSV file) into wrapped gifts: it picks a
box for every gift, cuts wrapping paper from rolls, cuts ribbon from spools and totals the order.
Everything lives in `src/`; the tests in `test/` are the checks the department is judged by.

| Module | What it does |
| --- | --- |
| `src/manifest.js` | `parseManifest`: reads the manifest CSV into gift items and row errors |
| `src/packer.js` | `isHeavy`, `fitsInBox`, `packGifts`: chooses a box for every gift |
| `src/paper.js` | `sheetSize`, `rollsNeeded`: paper sheet per box, rolls needed for all sheets |
| `src/ribbon.js` | `ribbonLength`, `spoolsNeeded`: ribbon per box, spools needed for all pieces |
| `src/pipeline.js` | `dedupeById`, `wrapOrder`: combines everything for a whole order |

Run the tests for this department from the repository root with `npm run test:wrapping`.
The department is done when every test passes.

## Units and rounding (read this first)

- Every length is an **integer number of millimetres (mm)**. Every weight is an **integer number of grams (g)**.
  Areas are never computed. No function in this department produces a fractional number.
- The only rounding is **rounding up to a multiple of 5 mm** for paper sheet dimensions (see `sheetSize`).
  "Round up" means towards larger values, but a value that already is a multiple of 5 stays unchanged
  (620 stays 620, 621 becomes 625). Nothing else is ever rounded.
- Ribbon lengths, box dimensions and totals are exact integer sums and products.
- Comparisons of fits and capacities are **inclusive**: something exactly as large as the space available fits.
- A "positive integer" is a number for which `Number.isInteger(x) && x > 0` holds. Strings, `NaN`,
  `Infinity`, `0`, negatives and fractions are not positive integers.
- Functions never mutate their arguments and never use the clock, randomness or the time zone.

## `src/manifest.js`

### `parseManifest(text)`

```js
parseManifest(text: string) -> { items: ManifestItem[], errors: ManifestError[] }
```

Parses CSV text with a header row. It **never throws** for bad content: a bad row becomes an entry in
`errors` and the other rows are still parsed. Items and errors are both in file order.

**CSV syntax**

- A single leading BOM (`U+FEFF`) is ignored.
- Fields are separated by `,`. Records end with `\n` or `\r\n`. The last record does not need a line terminator.
- A field is quoted only if its **first character** is `"`. In a quoted field, commas, `\r` and `\n` are
  ordinary characters (kept exactly as written, `\r\n` stays `\r\n`) and `""` stands for one `"`.
  The field ends at the closing quote. A `"` anywhere else in a field is an ordinary character.
- **Unquoted** fields are trimmed (leading and trailing whitespace removed). **Quoted** fields are kept
  exactly as written, including spaces.
- A blank line is a record that consists of a single unquoted field that is empty after trimming
  (so a line with only spaces is blank too). Blank lines are skipped everywhere, before and after the header.
- If a quoted field is never closed, the rest of the text up to the end belongs to that field and the
  record is reported with the error `unterminated-quote` (see below).

**Header**

- The first non-blank record is the header. Column names are trimmed and compared case-insensitively
  (`Weight_G` equals `weight_g`). Columns can be in any order and unknown columns are ignored.
  If a name appears twice, the first one is used.
- Required columns: `id`, `recipient`, `length_mm`, `width_mm`, `height_mm`, `weight_g`.
  Optional columns: `fragile`, `note`.
- For every required column that is missing there is one `missing-column` error on the header's line,
  in the order listed above, and `items` is empty (no rows are parsed). If the header itself has an
  unterminated quote, the result is one `unterminated-quote` error on the header line and no items.

**Rows.** A row is checked in this order and only the **first** failing check produces an error
(the row is then dropped):

1. The record is unterminated: `unterminated-quote` (column `null`).
2. The number of fields differs from the number of header columns: `field-count` (column `null`).
3. `id` is empty (after trimming): `required`, column `id`. Then `recipient` the same way.
4. `length_mm`, `width_mm`, `height_mm`, `weight_g`, in this order, must be a **positive integer
   written with digits only** (leading zeros allowed: `007` is 7; at most `Number.MAX_SAFE_INTEGER`).
   Anything else is `invalid-number` with that column: `12abc`, `1.5`, `-3`, `+4`, `1e3`, `0`, empty.
5. `fragile` (case-insensitive) must be one of `true`, `yes`, `y`, `1` (fragile) or `false`, `no`, `n`, `0`
   or empty (not fragile). A missing `fragile` column means not fragile. Any other value is
   `invalid-boolean`, column `fragile`.

**Result shapes**

```js
// ManifestItem
{ id, recipient, length, width, height, weight, fragile, note, line }
// length/width/height in mm, weight in g, fragile boolean, note string ('' if absent), line = 1-based line of the row

// ManifestError
{ line, code, column, message }
// code: 'missing-column' | 'unterminated-quote' | 'field-count' | 'required' | 'invalid-number'
//       | 'invalid-boolean' | 'duplicate-id' (the last one is produced by pipeline.js)
// column: the column name, or null; message: free text for humans (not tested)
```

**Line numbers** are **physical lines**: line 1 is the first line of the text (after the BOM), and every
`\n` (including `\n` inside quoted fields and on blank lines) starts a new line. `line` is the line on
which the record **starts**.

Empty text, text with only blank lines, and a manifest with only a header all give `{ items: [], errors: [] }`.

## `src/packer.js`

Constants: `PADDING_MM = 20`, `HEAVY_WEIGHT_G = 5000`.

A **gift** is `{ id, length, width, height, weight, fragile? }` (manifest items qualify).
A **box type** is `{ name, length, width, height, reinforced? }`; names are unique.

### `isHeavy(gift)`

`true` when `gift.weight > 5000` (exactly 5000 is not heavy).

### `fitsInBox(gift, box)`

Whether the gift fits inside the box **by size**, in any of the 6 orientations (any dimension of the
gift can be lined up with any dimension of the box). A fragile gift needs `PADDING_MM` of room on
**every side**, so each of its three dimensions counts as 40 mm bigger. Weight and `reinforced` are
ignored by this function. Returns a boolean.

### `packGifts(gifts, boxTypes)`

```js
packGifts(gifts, boxTypes) -> {
  packed:     { id, box, padding }[],
  unpackable: { id, reason }[],
}
```

Every gift gets its own box:

1. Candidate boxes are the box types for which `fitsInBox` is true. None: reason `'too-large'`.
2. If the gift is heavy, only `reinforced` boxes remain candidates. None left: reason `'needs-reinforced'`.
   (A heavy gift that fits no box by size at all is `'too-large'`.)
3. The chosen box is the candidate with the **smallest volume** (`length * width * height`). Volume ties are
   broken by `name` in plain character-code order (`'Zeta'` comes before `'alpha'`, no locale rules).
4. `padding` in the result is `PADDING_MM` (20) for a fragile gift and `0` otherwise.
   `box` is a **copy** of the chosen box type object (changing it never changes the input).

Both result lists follow the order of `gifts`. The `gifts` and `boxTypes` arrays and their objects must
not be modified (no in-place sorting).

## `src/paper.js`

Constants: `OVERLAP_MM = 20`, `ROUND_MM = 5`.

A **sheet** is `{ wrap, span }` in mm: `wrap` is the paper that goes around the box, `span` the paper
that covers the box lengthwise including the end folds.

### `sheetSize(box)`

`box` is `{ length, width, height }` in mm.

```text
wrap = roundUp5(2 * (width + height) + OVERLAP_MM)
span = roundUp5(length + height)
```

`roundUp5` rounds up to the next multiple of 5 mm, leaving multiples of 5 unchanged. Example: a
300 x 200 x 100 box gives `{ wrap: 620, span: 400 }`; 300 x 202 x 101 gives wrap 626 -> 630 and
span 401 -> 405. Throws `RangeError` if `length`, `width` or `height` is not a positive integer.

### `rollsNeeded(sheets, roll)`

```js
rollsNeeded(sheets: Sheet[], roll: { width, length }) -> number
```

How many rolls of paper are needed to cut all sheets. The roll is `roll.width` mm wide (fixed) and
`roll.length` mm long. Sheets are cut from the roll in "shelves" (strips across the roll width).

1. **Orient each sheet.** The side that runs **across** the roll must be at most `roll.width`; the other
   side runs **along** the roll. If the sheet's longer side fits across (`<= roll.width`), the longer side
   goes across and the shorter side along (this uses the least roll length). Otherwise the shorter side
   goes across and the longer side along. If even the shorter side is wider than the roll, or the `along`
   side is longer than `roll.length`, throw `RangeError`.
2. **Sort** the oriented sheets by `along`, largest first; equal `along` keeps input order.
3. **Place** the sheets in that order. A sheet goes into the **first shelf** (in the order the shelves
   were created) whose used width plus the sheet's `across` is `<= roll.width`. If no shelf has room, a new
   shelf is opened at the end of the current roll: it needs `along` mm of roll, and if the current roll has
   less than that left (`used + along > roll.length`) a **new roll** is started first. The first shelf
   always starts the first roll. A shelf is as tall as the first (tallest) sheet placed in it.
4. The result is the number of rolls started: `0` for no sheets.

Boundaries are inclusive: a shelf that is exactly `roll.width` wide is full but valid, and a roll that is
exactly `roll.length` long is used up completely but valid.
Throws `RangeError` if `roll.width` or `roll.length` is not a positive integer or a sheet's `wrap` or
`span` is not a positive integer. Example: roll 900 x 900 and 12 sheets `{ wrap: 450, span: 300 }`
-> 2 sheets per shelf, 3 shelves per roll -> 2 rolls; 13 sheets -> 3 rolls.

## `src/ribbon.js`

Constant: `BOW_MM = 250`.

### `ribbonLength(box, options?)`

Cross-wrap ribbon for a box `{ length, width, height }` (mm): one band around length and height, one
around width and height, plus the bow.

```text
2 * length + 2 * width + 4 * height + (bow ? 250 : 0)
```

`options.bow` defaults to `true`; `{ bow: false }` leaves out the 250 mm. Example: 300 x 200 x 100 gives 1650
(1400 without bow). Throws `RangeError` if a dimension is not a positive integer.

### `spoolsNeeded(lengths, spool)`

```js
spoolsNeeded(lengths: number[], spool: { length, cutWaste }) -> { count, spools: { pieces: number[], remaining: number }[] }
```

Cuts ribbon pieces (`lengths`, mm) from spools of `spool.length` mm using **first-fit decreasing**.
**Every piece, including the last one on a spool, uses up its own length plus `spool.cutWaste` mm.**

1. Process the pieces from longest to shortest; equal lengths keep input order.
2. Put each piece on the first spool (in creation order) whose `remaining` is at least `length + cutWaste`.
   If there is none, start a new spool with `remaining = spool.length`.
3. `pieces` holds **indices into the input array** in the order the pieces were cut; `remaining` is what is left
   of the spool in mm (never negative). `count` is the number of spools (`0` for no pieces).

Example: spool 1000, cutWaste 10, lengths `[400, 300, 500, 200]` gives
`{ count: 2, spools: [{ pieces: [2, 0], remaining: 80 }, { pieces: [1, 3], remaining: 480 }] }`.
A piece with `length + cutWaste > spool.length` can never be cut: `RangeError`. Also `RangeError` when a piece
is not a positive integer, `spool.length` is not a positive integer or `spool.cutWaste` is not a
non-negative integer. The `lengths` array is not modified.

## `src/pipeline.js`

### `dedupeById(items)`

```js
dedupeById(items: ManifestItem[]) -> { unique: ManifestItem[], errors: ManifestError[] }
```

Keeps the **first** item of every `id` (same objects, original order). Every later item with an id
that was already seen becomes an error `{ line: item.line, code: 'duplicate-id', column: 'id', message }`.
Ids are compared exactly: `'A'` and `'a'` are different ids. The input is not modified.

### `wrapOrder(manifestText, config)`

```js
wrapOrder(manifestText: string, config: {
  boxTypes: BoxType[],
  roll: { width, length },
  spool: { length, cutWaste },
  bow?: boolean,          // default true
}) -> {
  gifts:    { id, recipient, box, sheet, ribbon }[],
  rejected: { id, reason }[],
  errors:   ManifestError[],
  totals:   { gifts, rolls, spools, ribbonMm },
}
```

1. `parseManifest(manifestText)`, then `dedupeById` on the items.
2. `packGifts(unique, config.boxTypes)`.
3. For every packed gift, in manifest order: `box` is the box type's **name**; `sheet` is `sheetSize(boxType)`
   and `ribbon` is `ribbonLength(boxType, { bow })` where `bow` is `config.bow !== false`.
   Paper and ribbon are sized from the **box**, never from the gift's own dimensions.
   `recipient` comes from the manifest item.
4. `rejected` is `packGifts`' `unpackable` list (`{ id, reason }`, manifest order).
5. `errors` are the manifest errors and the duplicate-id errors together, **sorted by `line`** ascending.
6. `totals.gifts` is the number of entries in `gifts`; `totals.rolls` is
   `rollsNeeded(all sheets, config.roll)`; `totals.spools` is `spoolsNeeded(all ribbons, config.spool).count`;
   `totals.ribbonMm` is the sum of all `ribbon` values (mm).

A manifest without usable rows gives `{ gifts: [], rejected: [], errors: [], totals: { gifts: 0, rolls: 0, spools: 0, ribbonMm: 0 } }`
(with a valid `config`). `RangeError`s from `rollsNeeded` or `spoolsNeeded` (for example a sheet that does not fit the roll)
are not caught and propagate to the caller.

Worked example (boxes `small` 250 x 150 x 100 and `large` 400 x 300 x 200, reinforced; roll 1000 x 1200;
spool 3900 with cutWaste 25): a 200 x 100 x 50 gift goes into `small`, sheet `{ wrap: 520, span: 350 }`,
ribbon 1450; a fragile 300 x 200 x 100 gift weighing 6000 g needs 340 x 240 x 140 with padding and a
reinforced box, so it goes into `large`, sheet `{ wrap: 1020, span: 600 }`, ribbon 2450. That is 2 rolls
(the big sheet takes 1020 mm of the first roll, the small one does not fit in the remaining 180 mm),
2 spools (2475 + 1475 = 3950 mm of ribbon plus waste does not fit one 3900 mm spool) and 3900 mm of ribbon in total.
