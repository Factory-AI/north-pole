# Naughty List

The Closer's department. The Naughty List office closes the books on every child
before the sleigh leaves: it matches messy names, merges duplicate records,
scores niceness from the year's deeds, answers filter queries and prints the
final ranked report.

The department is lit when every test in `test/` passes. Tests and this README are
the specification. Do not edit the tests.

```text
src/names.js    name normalization, edit distance, similarity
src/dedupe.js   merging duplicate child records
src/scoring.js  niceness score with decaying, capped deeds
src/query.js    the filter language (QueryError, getField, compile)
src/report.js   classification, ranking, pagination, closeTheBooks
```

`report.js` uses the other four modules, so fix the lower modules first when a
report test fails.

## Conventions

- Plain JavaScript ES modules, no dependencies, no clock, no randomness.
- Behaviour must not depend on the machine time zone. Every timestamp is an
  ISO-8601 string with an explicit `Z` or numeric offset and is compared as an
  instant (`Date.parse`).
- "Compare text" means plain JavaScript `<` / `>` on strings (UTF-16 code unit
  order), never `localeCompare`.
- Functions never modify their arguments.

### Records

A child record, as the other modules see it:

| Field | Type | Notes |
| --- | --- | --- |
| `id` | string | unique per record |
| `name` | string | free text, may contain accents, case and punctuation noise |
| `birthdate` | string, `null` or missing | `YYYY-MM-DD`, compared as plain text |
| `region` | string, `null` or missing | |
| `updatedAt` | string or missing | ISO-8601 instant |
| `deeds` | array or missing | missing means no deeds |

A deed is `{ id, category, points, at }`: `points` is a number (negative for
naughty deeds) and `at` is an ISO-8601 instant.

## names.js

### `normalizeName(name) -> string`

Reduces a name to a canonical form. Apply these steps in order:

1. Unicode compatibility decomposition (`normalize('NFKD')`).
2. Remove every combining mark (Unicode category `M`). This removes accents
   (`Zoë` becomes `Zoe`).
3. Lower-case.
4. Replace `ß` with `ss`. (`ẞ` becomes `ß` when lower-cased, so it also becomes `ss`.)
5. Replace every dash punctuation character (Unicode category `Pd`, for example
   `-` and `–`) and every underscore with a single space.
6. Delete every remaining character that is not a letter, a number or
   whitespace (apostrophes, periods, symbols, emoji, ...). `O'Brien` becomes `obrien`.
7. Collapse every run of whitespace (spaces, tabs, newlines, ...) into one space
   and trim both ends.

Letters with no decomposition stay as they are: `Søren` normalizes to `søren`
(not `soren`), `Æ` to `æ`.

Examples: `"  Mary-Jane\t O'Brien-Smythe  "` becomes `"mary jane obrien smythe"`,
`"Greta Strauß"` becomes `"greta strauss"`, `"?!"` becomes `""`.

Throws `TypeError` when `name` is not a string.

### `levenshtein(a, b) -> number`

Classic edit distance: insertions, deletions and substitutions cost 1 each.
Swapping two neighbouring characters is not a single edit (`ab` to `ba` is 2). Strings
are compared exactly as given: no normalization, case matters (`A` to `a` is 1,
`é` to `e` is 1). Characters are **Unicode code points**, so a character outside
the Basic Multilingual Plane (an emoji, `𠮷`) counts as one character, not two.

### `similarity(a, b) -> number`

Normalizes both names with `normalizeName`, then returns
`(maxLength - distance) / maxLength`, where `distance` is the `levenshtein` distance of the
normalized names and `maxLength` is the length in code points of the longer one. The
result is between 0 and 1. When both normalized names are empty the similarity is 1.

### `namesMatch(a, b, threshold = DEFAULT_THRESHOLD) -> boolean`

`true` when `similarity(a, b) >= threshold` (a similarity exactly equal to the
threshold matches). A name that normalizes to the empty string never matches
anything, not even another empty name. `DEFAULT_THRESHOLD` is exported and is `0.85`.

## dedupe.js

### `mergeRecords(records, { threshold } = {}) -> mergedRecords`

Collapses duplicate records into one record per person.

**Linking.** Two records are linked when both have a non-null, non-undefined
`birthdate`, the two birthdates are equal, and `namesMatch(a.name, b.name,
threshold)` is true (`threshold` defaults as in `namesMatch` when omitted). Linking is
**transitive**: if A is linked to B and B to C, all three are one person even when A
and C are not linked to each other, regardless of input order.

**Output order.** One merged record per group, ordered by the input position of the
group's earliest record. A record that is linked to nothing becomes a merged record on its own.

**Recency.** Within a group, records are ranked by `updatedAt` as instants. A missing
or unparsable `updatedAt` is older than every valid one. When two records have the same
instant (or are both undated), the one that appears **earlier in the input** is the newer.

**Fields.** The merged record has every top-level field that appears in any record of the
group except `deeds`. For each field the value comes from the most recent record whose
value is neither `null` nor `undefined`; a field that is `null`/`undefined` everywhere is
left out. So the merged `id`, `name`, `updatedAt` and so on come from the most recent
record, except where it has gaps that an older record fills (for example a `null`
`region`).

**Deeds.** `deeds` is the union of all deeds of the group by deed `id`. When several
records carry a deed with the same id, the copy from the most recent record is used.
Missing `deeds` count as empty. The merged `deeds` is a new array of new deed objects,
sorted by `at` (as an instant, oldest first), ties by deed `id` (compare text).
An unparsable `at` sorts before valid ones.

**`mergedIds`.** The merged record also has `mergedIds`: the `id` of every record
of the group, in input order (a lone record gets `[its id]`).

The input array, its records and its deeds are never modified, and the result shares
no arrays or deed objects with the input.

## scoring.js

### Constants

`BASE_SCORE = 50`, `DEFAULT_HALF_LIFE_DAYS = 90`, and `DEFAULT_CAPS = { chores: 30,
kindness: 25, homework: 20 }`.

### `decayWeight(days, halfLifeDays) -> number`

`0.5 ** (days / halfLifeDays)`: 1 at day 0, 0.5 after one half-life, 0.125 after three.
Throws `RangeError` when `halfLifeDays` is not a positive finite number.

### `niceness(deeds, asOf, { halfLifeDays, caps } = {}) -> number`

Score of one child at the instant `asOf`. `halfLifeDays` defaults to
`DEFAULT_HALF_LIFE_DAYS`, `caps` to `DEFAULT_CAPS`.

1. Each deed's age is the **exact** elapsed time between `deed.at` and `asOf` in days,
   fractional (36 hours is 1.5 days). Never use calendar dates or whole days.
2. A deed **after** `asOf` is ignored. A deed exactly at `asOf` has age 0 and counts in full.
3. A deed's contribution is `points * decayWeight(age, halfLifeDays)` (negative points
   subtract).
4. Contributions are summed **per category**, then each category total is capped:
   a category that has an own entry in `caps` contributes `Math.min(total, cap)`. The cap
   applies to the **decayed** total (not the raw points) and only from above: negative totals are
   never raised or limited. Categories without a cap entry are uncapped. Only the caps' own
   properties count (a category called `toString` or `constructor` is uncapped). A `caps` option
   replaces the defaults entirely: `{}` means no caps at all.
5. `score = BASE_SCORE + sum of the category contributions`, clamped into `[0, 100]`.
6. The result is rounded half up to 2 decimals, defined as `Math.round(score * 100) / 100`
   (so a score of 50.025 is 50.03 and 50.035 is 50.04; `toFixed(2)` gives different answers
   for such values).

Throws `RangeError` when `asOf` or any deed's `at` cannot be parsed, or when
`halfLifeDays` is not a positive finite number (checked even when `deeds` is empty).

## query.js

The filter language: small boolean expressions over a record, such as

```text
score >= 50 AND (region = 'EU' OR deeds.count > 3) AND NOT name ~ 'bob'
```

### `QueryError`

`class QueryError extends Error`; `name` is `'QueryError'`; `new QueryError(message,
position)` sets `error.position` and puts `message` in the error message.

### `getField(record, path) -> unknown`

`path` is a dot-separated list of segments. Start at `record`; for each segment the
current value must be a non-null object (plain object or array) with an **own**
property of that name, otherwise the result is `undefined`. Array indexes and `length`
are own properties of arrays. Strings are not traversed (`name.length` is `undefined`),
and inherited properties are never followed (`constructor`, `__proto__`).

### `compile(source) -> predicate`

Parses `source` once and returns `predicate(record) -> boolean` that can be reused for any
number of records. `predicate` never throws, whatever `record` is (`null`, numbers,
strings: such records simply have every field missing) and always returns a real
boolean. `compile` throws `TypeError` when `source` is not a string and
`QueryError` for every lexical or syntax error.

#### Tokens

Whitespace (space, tab, CR, LF) separates tokens and is otherwise ignored.

- **Number**: optional `-`, digits, optionally `.` and digits (`5`, `-5`, `2.5`). No
  exponent, no leading `+`, no `.5`.
- **String**: delimited by `'` or `"`. Inside, a backslash must be followed by
  another backslash, `'` or `"` and stands for that character; any other escape is an error. Any other
  character, including newlines and the other quote, is taken literally.
- **Word**: a letter or underscore, then letters/digits/underscores, then any number of
  `.segment` groups where a segment is one or more letters, digits or underscores
  (`score`, `deeds.count`, `tags.0`). A word is a **keyword** only when it has no dot and,
  in any letter case, is one of `AND`, `OR`, `NOT`, `IN`. It is a **literal** when it is
  exactly `true`, `false` or `null` (lower case, no dot). Any other word is a **field path**
  (so `order`, `input`, `android`, `not.x` and `True` are field paths).
- **Operators and punctuation**: `=` `!=` `<` `<=` `>` `>=` `~` `(` `)` `[` `]` `,`.
  A lone `!` is not a token.

#### Grammar

```text
expression := or
or         := and ( OR and )*
and        := not ( AND not )*
not        := NOT not | primary
primary    := '(' expression ')' | comparison
comparison := path op value
            | path IN list
op         := '=' | '!=' | '<' | '<=' | '>' | '>=' | '~'
list       := '[' [ value ( ',' value )* ] ']'
value      := number | string | true | false | null
```

Precedence, tightest first: `NOT`, then `AND`, then `OR`; parentheses override. `AND` and
`OR` are left-associative and `NOT` may be repeated. The left side of a comparison must be
a field path and the right side a literal value: paths on the right are an error. The
right side of `~` must be a string. A trailing comma in a list is an error; `[]` is
fine. The whole source must be consumed.

#### Semantics

The field is looked up with `getField`; a missing field is `undefined`.

- `=`: when the literal is `null`, true if the field is `null` or `undefined`; otherwise true
  if the field is strictly equal (`===`) to the literal. `5` never equals `'5'`.
- `!=`: exactly the negation of `=` (so it is true for a missing field unless the literal
  is `null`).
- `<` `<=` `>` `>=`: only when the field and the literal are both numbers or both strings
  (strings compare by UTF-16 code unit order, so `'Zed' < 'a'`); in every other case,
  including a missing field, `null` or a boolean, the result is false.
- `~`: true only when the field is a string that contains the literal, ignoring case
  (`toLowerCase` on both). The empty string is contained in every string.
- `IN`: true when the field equals any listed value under the `=` rule (so
  `x IN [null]` matches a missing `x`; an empty list is always false).
- `AND`, `OR`, `NOT`: ordinary boolean logic.

#### Errors

`QueryError.position` is a zero-based index into `source` (a JavaScript string index).

- A **syntax error** is reported at the start of the first token the parser cannot accept,
  or at `source.length` when the input ends too early. Examples: `''` fails at 0,
  `'score >='` at 8, `'score >= 5 6'` at 11 (the stray `6`), `'(score > 1'` at 10,
  `'score > 1)'` at 9, `"name ~ 5"` at 7, `'a = b'` at 4, `'a = True'` at 4.
- An unterminated string is reported at its **opening quote**; a bad escape at the
  **backslash**; any other character that starts no token (`&`, `!` alone, a `-` not followed
  by a digit, a dot that does not continue a word) at that character. `'a == 1'` fails at 3
  (the second `=` is a valid token but cannot start a value).
- Errors are found left to right: the **leftmost** problem is the one reported, so a syntax
  error that comes before a lexical error in the text wins (`"score >= >= 'x"` fails at 9,
  at the second `>=`).

## report.js

### `classify(score, { cutoff = 60, band = 5 } = {}) -> 'nice' | 'naughty' | 'review'`

- `score >= cutoff + band`: `'nice'`
- `score < cutoff - band`: `'naughty'`
- anything else (the review band `[cutoff - band, cutoff + band)`): `'review'`

With the defaults, 65 is nice, 64.99 and 55 are review, 54.99 is naughty.

### `rankEntries(entries) -> rankedEntries`

Takes entries with at least `id` and `score`. Returns a **new** array of new objects
(`{ ...entry, rank }`), sorted by `score` descending, ties by `id` ascending (compare text),
regardless of the input order. `rank` is the competition rank: entries with the same score
share the rank of the first of them, and the next score's rank skips ahead
(scores 80, 80, 70, 70, 60 have ranks 1, 1, 3, 3, 5).

### `paginate(entries, { limit = 10, cursor = null } = {}) -> { entries, nextCursor }`

`entries` must already be sorted by score descending, then id ascending.

- `limit` must be a positive integer, otherwise `RangeError` (including `'3'`, `1.5`,
  `NaN`, `0`).
- A cursor is the text `"<score>:<id>"` of the **last entry of the previous page**
  (`String(score)`, a colon, then the id; the id may itself contain colons: split at the first colon).
  The page starts at the first entry that sorts strictly **after** that
  position: score lower than the cursor's, or equal and `id` greater (compare text).
  This must work even if no entry with the cursor's id exists any more.
- A cursor that is not a string, has no colon, an empty score part, or a score part that is
  not a finite number throws `RangeError`.
- Returns at most `limit` entries. `nextCursor` is the cursor of the last returned entry when
  more entries follow, otherwise `null`.

### `closeTheBooks(records, asOf, options = {}) -> { entries, nextCursor, total, counts }`

Options: `cutoff`, `band` (as in `classify`), `limit`, `cursor` (as in `paginate`), `where` (a
filter expression for `compile`), `similarity` (the name-match threshold given to `mergeRecords`
as `threshold`), `halfLifeDays` and `caps` (given to `niceness`). Omitted options use the
defaults of the function they are forwarded to.

Steps:

1. If `where` is given, compile it (a `QueryError` propagates).
2. `mergeRecords` the input records.
3. For each merged record build an entry:
   `{ id, name, region, birthdate, score, status, deeds: { count, categories }, mergedIds }`
   where `score` is `niceness(record.deeds, asOf, ...)`, `status` is `classify(score, ...)`,
   `region` and `birthdate` are `null` when missing, `deeds.count` is the number of deeds of the
   merged record (future deeds included) and `deeds.categories` its distinct categories sorted
   (compare text).
4. `rankEntries` over all entries, so `rank` is the position among **all** children.
5. If `where` was given, keep the entries for which the predicate is true. The predicate sees the
   entry object, so a filter can use `score`, `status`, `rank`, `region`, `name`, `deeds.count`,
   `deeds.categories.0` and so on. Ranks are not recomputed.
6. `total` is the number of remaining entries, `counts` is `{ nice, naughty, review }` over those
   same entries (all pages, not only the returned one).
7. `paginate` the remaining entries with `limit` and `cursor`; `entries` and `nextCursor` come from there.

## Running the tests

From the repository root:

```bash
npm run test:naughty-list
```

or directly: `TZ=America/Los_Angeles node --test departments/naughty-list/test/*.test.js`.
