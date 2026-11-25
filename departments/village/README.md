# Village (The Foreman)

The village has to be built before Christmas: a pile of tasks that depend on each other, a workshop that turns raw materials into toys, and a budget to split between the elves' guilds. This department plans all of it.

Run the tests from the repository root:

```bash
npm run test:village
```

The source is in `src/`, the tests in `test/`. A department is lit when every test passes. Do not edit the tests; they and this file are the specification.

## Conventions

- Plain JavaScript ES modules, no dependencies. Everything is deterministic: the same input always gives the same output, in the same order.
- None of the functions modify their arguments.
- Task ids and item names are strings. Compare and sort them with plain `<` / `>` (UTF-16 code-unit order), never with `localeCompare`: `"Zinc"` sorts before `"brass"`.
- Errors: `GraphError` (from `graph.js`) for a malformed task graph, `RangeError` for an argument value that is not allowed. Exact conditions are listed per function.

## Modules

`graph.js`, `schedule.js`, `materials.js` and `ledger.js`. `schedule.js` and `materials.js` use `graph.js`.

### graph.js

A **task** is `{ id: string, deps?: string[] }`. `deps` lists the ids of tasks that must come first. A missing `deps` means no dependencies. Listing the same id twice in `deps` counts once.

#### `class GraphError extends Error`

Has `name === 'GraphError'`, a string `code`, and extra properties per code (below). `message` is free text and is not tested.

| `code` | When | Extra properties |
| --- | --- | --- |
| `DUPLICATE_ID` | two tasks share an id | `id` |
| `SELF_DEPENDENCY` | a task lists its own id in `deps` | `id` |
| `MISSING_DEPENDENCY` | a task lists an id that is not a task | `id` (the task), `dependency` (the unknown id) |
| `CYCLE` | the dependencies form a cycle | `cycle` (see `findCycle`) |
| `UNKNOWN_ID` | `dependentsOf` is asked about an id that is not a task | `id` |

#### `topoSort(tasks): string[]`

Returns the task ids in a valid build order: every task comes after all of its dependencies.

Ordering rule (exact): repeat until every task is placed; among the tasks whose dependencies are all already placed, take the one that is listed **earliest in `tasks`**. Example: `[d(deps a), a, b]` gives `a, d, b` (after `a`, task `d` is ready and is listed before `b`).

Validation, in this order, before any sorting:

1. `DUPLICATE_ID`: the first id that appears a second time.
2. Then going through the tasks in input order, and each task's `deps` in order: `SELF_DEPENDENCY` or `MISSING_DEPENDENCY` for the first offending entry.
3. Only when all of that passes: `CYCLE`.

So an unknown dependency is reported even when a cycle exists somewhere else in the graph.

#### `findCycle(tasks): string[] | null`

Returns `null` when the graph has no cycle, otherwise one cycle as an array `[x, ..., x]` that starts and ends with the same id and where each id depends on the next one. It throws the same `DUPLICATE_ID` / `SELF_DEPENDENCY` / `MISSING_DEPENDENCY` errors as `topoSort`. `topoSort` throws `CYCLE` with this same array as `error.cycle`.

Which cycle (exact rule): let *stuck* be the tasks that cannot be placed by the ordering above (the cycle members plus every task that depends, directly or not, on a cycle). Start at the stuck task listed first in `tasks`. Repeatedly move to the first id in the current task's `deps` (in listed order) that is itself stuck, until you reach a task you have already visited. The cycle is the part of the walk from that task's first visit to the end, followed by that task again. Tasks that merely depend on the cycle are not part of the result.

Example: `a deps [c]`, `b deps [a]`, `c deps [b]` gives `['a', 'c', 'b', 'a']`. Example: `deploy deps [b]`, `b deps [c]`, `c deps [b]` (listed in that order) gives `['b', 'c', 'b']`, not `deploy`.

#### `dependentsOf(tasks, id): string[]`

Every task that directly or transitively depends on `id` (what slips if `id` slips), each once, `id` itself excluded, in `topoSort` order. Throws `UNKNOWN_ID` when `id` is not a task, and any error `topoSort` throws for the graph (those are checked first).

### schedule.js

A **job** is `{ id: string, duration: number, deps?: string[] }`. `duration` is a whole number of days; `0` is a **milestone** (a gate, a sign-off). Times are whole days counted from day 0. Intervals are half-open: a job with `start: 3` and `duration: 2` has `finish: 5` and occupies days 3 and 4.

#### `schedule(tasks)`

Plans the jobs assuming as many workers as needed. Returns:

```js
{
  makespan,      // the day the whole project is finished
  tasks: [       // one entry per job, in topoSort order
    { id, start, finish, lateStart, lateFinish, slack },
  ],
  criticalPath,  // array of ids, see below
}
```

- `start` (earliest start): 0 for a job without dependencies, otherwise the largest `finish` among its dependencies. `finish = start + duration`.
- `makespan`: the largest `finish` over all jobs (0 for an empty plan).
- `lateFinish`: the latest day the job may finish without delaying the project. A job that nothing depends on has `lateFinish = makespan`; otherwise it is the smallest `lateStart` among the jobs that depend on it. `lateStart = lateFinish - duration`.
- `slack = lateStart - start` (equal to `lateFinish - finish`). A job with slack 0 is critical.
- `criticalPath` (exact rule): start from the job that is listed first in `tasks` among those that **no other job depends on** and that have `finish === makespan`. Then repeatedly step to the **first id in the current job's `deps`** (in listed order) whose `finish` equals the current job's `start`, until the job has no such dependency. Return the ids from the first job of the chain to the last. An empty plan gives `[]`.

Example: `a(3)`, `b(2) after a`, `c(4) after a`, `d(1) after b and c` gives `makespan: 8`, `b` has `start 3, finish 5, lateStart 5, lateFinish 7, slack 2`, and `criticalPath: ['a', 'c', 'd']`.

Errors: any `GraphError` that `topoSort` would throw is thrown first. Then every `duration` must be an integer `>= 0`, otherwise `RangeError` (so `-1`, `1.5`, `NaN`, `'3'`, `undefined` and `null` are all rejected, and `0` is fine).

#### `scheduleWithCrew(tasks, crewSize)`

Plans the same jobs when only `crewSize` workers are available. Returns:

```js
{
  makespan,                       // largest finish (0 for an empty plan)
  tasks: [{ id, start, finish }], // one entry per job, in topoSort order
}
```

Rules:

- A job with `duration > 0` occupies exactly one worker from `start` until `finish`. A worker is free again at the day its job finishes (a job finishing at day 5 frees its worker for a job starting at day 5).
- A milestone (`duration 0`) needs no worker: it can start the moment its dependencies are finished, even when every worker is busy, and it finishes at once.
- A job is **ready** at time `t` when it has not started and every dependency has `finish <= t`.
- Simulation (exact): set `t = 0`. Repeat: among the ready jobs that can start now (a milestone always can; any other job only when fewer than `crewSize` workers are busy at `t`), pick the one with the highest priority and start it at `t`. When no job can start, advance `t` to the earliest `finish` that is greater than `t` among the jobs that have already started. Stop when every job has started. After each start the set of ready jobs is looked at again, so a milestone started at `t` can make its dependents ready at the same `t`.
- Priority: the smaller `lateStart` in the unlimited-crew `schedule(tasks)` first; equal `lateStart`s go to the job listed earlier in `tasks`.

Example with a single worker: `a(3)`, `b(2) after a`, `c(4) after a`, `d(1) after b and c`. At day 3 both `b` (lateStart 5) and `c` (lateStart 3) are ready, so `c` goes first: `a 0-3`, `c 3-7`, `b 7-9`, `d 9-10`, `makespan 10`. With two workers the plan equals the unlimited one (`makespan 8`).

Errors: `RangeError` unless `crewSize` is an integer `>= 1`; then everything `schedule(tasks)` throws.

### materials.js

A **recipe book** maps an item name to `{ makes?: number, needs?: { [item: string]: number } }`. One batch of the recipe consumes the quantities in `needs` and produces `makes` units (default 1; `needs` defaults to `{}`). An item with no recipe is a **raw material**. Recipes may use other crafted items, so shared sub-assemblies are normal (many toys use the same wheels).

#### `explode(recipes, orders)`

`orders` maps an item name (crafted or raw) to the quantity wanted. Returns:

```js
{
  items: [{ item, demand, batches, produced, surplus }], // crafted items
  raw:   [{ item, quantity }],                           // raw materials
}
```

Both arrays are sorted by item name in plain code-unit order (see Conventions). Only items reachable from the orders appear.

- `demand`: the total units of the item needed: what is ordered directly plus what the batches of every other crafted item consume. This total is taken over the whole recipe tree **before** rounding.
- `batches = ceil(demand / makes)`, computed **once per item** from the total demand, never per use.
- `produced = batches * makes` and `surplus = produced - demand`. Surplus is only reported: it is not used for other items.
- Each batch consumes the full `needs` quantities, so the ingredients of an item are `needs[x] * batches`, regardless of surplus.
- A raw material's `quantity` is the total consumed by the batches of all crafted items plus anything ordered directly.

Example (see the tests for more): `wheel` makes 6 from 1 rubber and 2 axle-pins; 28 wheels are needed in total (20 for 5 trains and 8 for 2 cars): `batches 5`, `produced 30`, `surplus 2`, rubber 5, axle-pin 10. Rounding the 20 and the 8 separately (4 + 2 batches) would wrongly use 6 batches.

Errors:

- `RangeError` when an order quantity, a `makes` value or a `needs` quantity is not a positive integer. Only recipes reachable from the orders are checked.
- `GraphError` with `code: 'CYCLE'` and `cycle` (same format as `findCycle`) when reachable recipes depend on each other. Treat each item as a task whose `deps` are its ingredient names sorted in code-unit order, and the tasks as the reachable items sorted in code-unit order, to get the same cycle every time. A cycle among recipes that no order reaches is ignored.

### ledger.js

All money is integer cents.

#### `allocate(totalCents, weights): number[]`

Splits `totalCents` between parties in proportion to `weights` (largest remainder method). Returns one share per weight, in the same order; the shares are integers and add up to exactly `totalCents`.

- The exact share of party `i` is `|total| * weights[i] / sum(weights)`. Each party first gets the integer part of its exact share.
- The cents still unassigned are handed out one each to the parties with the largest fractional remainders. Remainders that are **mathematically** equal tie, and ties go to the lower index first. Do not compare floating-point fractions: totals and weights can be as large as `Number.MAX_SAFE_INTEGER`, and the arithmetic must be exact.
- A weight of 0 always gets 0.
- A negative `totalCents` is the mirror image: `allocate(-t, w)` is `allocate(t, w)` with every share negated. The result never contains `-0`. A total of 0 gives all zeros.

Examples: `allocate(100, [1, 1, 1])` is `[34, 33, 33]`; `allocate(7, [1, 1, 3])` is `[2, 1, 4]`; `allocate(5, [1, 4, 10])` is `[1, 1, 3]` (all three remainders are 1/3); `allocate(-100, [1, 1, 1])` is `[-34, -33, -33]`.

Throws `RangeError` when `totalCents` is not a safe integer, when `weights` is not a non-empty array, when a weight is not a non-negative safe integer, or when every weight is 0.

#### `costBill(rawLines, prices)`

Prices a bill of raw materials (for example `explode(...).raw`). `prices` maps an item name to `{ cents, per? }`: the price is `cents` for every `per` units (`per` defaults to 1). Returns:

```js
{ lines: [{ item, quantity, totalCents }], totalCents }
```

- `lines` keep the order of `rawLines`.
- A line costs `quantity * cents / per` rounded to a whole cent, halves rounding **up** (2.5 becomes 3). The bill's `totalCents` is the sum of the rounded lines, not a rounded sum.
- An empty bill costs 0.

Throws `RangeError` when an item has no own entry in `prices`, or when a price's `cents` is not a non-negative safe integer, or its `per` is not a positive safe integer.
