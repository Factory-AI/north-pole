import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GraphError } from '../src/graph.js';
import { schedule, scheduleWithCrew } from '../src/schedule.js';

const job = (id, duration, ...deps) => ({ id, duration, deps });

function deepFreeze(value) {
  for (const inner of Object.values(value)) {
    if (typeof inner === 'object' && inner !== null) deepFreeze(inner);
  }
  return Object.freeze(value);
}

const row = (id, start, finish, lateStart, lateFinish, slack) => ({
  id,
  start,
  finish,
  lateStart,
  lateFinish,
  slack,
});

const slot = (id, start, finish) => ({ id, start, finish });

const diamond = () => [job('a', 3), job('b', 2, 'a'), job('c', 4, 'a'), job('d', 1, 'b', 'c')];

test('an empty plan has nothing to do', () => {
  assert.deepEqual(schedule([]), { makespan: 0, tasks: [], criticalPath: [] });
});

test('schedule computes start, finish, late times, slack and the critical path of a diamond', () => {
  const result = schedule(deepFreeze(diamond()));
  assert.deepEqual(result, {
    makespan: 8,
    tasks: [
      row('a', 0, 3, 0, 3, 0),
      row('b', 3, 5, 5, 7, 2),
      row('c', 3, 7, 3, 7, 0),
      row('d', 7, 8, 7, 8, 0),
    ],
    criticalPath: ['a', 'c', 'd'],
  });
});

test('slack is measured against the end of the whole project, not the end of a branch', () => {
  const tasks = [job('setup', 1), job('carve', 6, 'setup'), job('wrap', 2, 'setup'), job('ship', 1, 'wrap')];
  assert.deepEqual(schedule(tasks), {
    makespan: 7,
    tasks: [
      row('setup', 0, 1, 0, 1, 0),
      row('carve', 1, 7, 1, 7, 0),
      row('wrap', 1, 3, 4, 6, 3),
      row('ship', 3, 4, 6, 7, 3),
    ],
    criticalPath: ['setup', 'carve'],
  });
});

test('equally critical branches resolve to the dependency listed first', () => {
  const first = schedule([job('a', 2), job('b', 3, 'a'), job('c', 3, 'a'), job('d', 1, 'b', 'c')]);
  assert.deepEqual(first.criticalPath, ['a', 'b', 'd']);
  assert.ok(first.tasks.every(({ slack }) => slack === 0));

  const second = schedule([job('a', 2), job('b', 3, 'a'), job('c', 3, 'a'), job('d', 1, 'c', 'b')]);
  assert.deepEqual(second.criticalPath, ['a', 'c', 'd']);
});

test('zero-duration milestones take no time and may sit at either end of the plan', () => {
  const tasks = [job('kickoff', 0), job('build', 4, 'kickoff'), job('done', 0, 'build')];
  assert.deepEqual(schedule(tasks), {
    makespan: 4,
    tasks: [row('kickoff', 0, 0, 0, 0, 0), row('build', 0, 4, 0, 4, 0), row('done', 4, 4, 4, 4, 0)],
    criticalPath: ['kickoff', 'build', 'done'],
  });
});

test('a milestone in the middle of a plan with parallel branches', () => {
  const tasks = [job('a', 3), job('gate', 0, 'a'), job('b', 2, 'gate'), job('c', 5, 'gate'), job('d', 1, 'a')];
  assert.deepEqual(schedule(tasks), {
    makespan: 8,
    tasks: [
      row('a', 0, 3, 0, 3, 0),
      row('gate', 3, 3, 3, 3, 0),
      row('b', 3, 5, 6, 8, 3),
      row('c', 3, 8, 3, 8, 0),
      row('d', 3, 4, 7, 8, 4),
    ],
    criticalPath: ['a', 'gate', 'c'],
  });
});

test('schedule lists tasks in topoSort order', () => {
  const result = schedule([job('d', 1, 'a'), job('a', 1), job('b', 1)]);
  assert.deepEqual(
    result.tasks.map(({ id }) => id),
    ['a', 'd', 'b'],
  );
  assert.equal(result.makespan, 2);
  assert.deepEqual(result.criticalPath, ['a', 'd']);
});

test('schedule rejects durations that are not non-negative integers', () => {
  for (const duration of [-1, 1.5, Number.NaN, '3', undefined, null]) {
    assert.throws(() => schedule([job('a', duration)]), RangeError, `duration ${String(duration)}`);
  }
});

test('schedule reports graph problems as GraphError before it looks at durations', () => {
  const cyclic = [job('a', 1, 'b'), job('b', 1, 'a')];
  assert.throws(() => schedule(cyclic), (error) => error instanceof GraphError && error.code === 'CYCLE');
  assert.throws(
    () => schedule([job('a', -1, 'ghost')]),
    (error) => error instanceof GraphError && error.code === 'MISSING_DEPENDENCY',
  );
});

test('scheduleWithCrew serves the task with the smallest late start first, then the earlier listed', () => {
  const tasks = [job('a', 2), job('b', 3), job('c', 1), job('d', 1)];
  assert.deepEqual(scheduleWithCrew(tasks, 1), {
    makespan: 7,
    tasks: [slot('a', 3, 5), slot('b', 0, 3), slot('c', 5, 6), slot('d', 6, 7)],
  });
});

test('scheduleWithCrew with one worker serialises a diamond', () => {
  assert.deepEqual(scheduleWithCrew(deepFreeze(diamond()), 1), {
    makespan: 10,
    tasks: [slot('a', 0, 3), slot('b', 7, 9), slot('c', 3, 7), slot('d', 9, 10)],
  });
});

test('scheduleWithCrew with enough workers matches the unlimited plan', () => {
  const expected = {
    makespan: 8,
    tasks: [slot('a', 0, 3), slot('b', 3, 5), slot('c', 3, 7), slot('d', 7, 8)],
  };
  assert.deepEqual(scheduleWithCrew(diamond(), 2), expected);
  assert.deepEqual(scheduleWithCrew(diamond(), 50), expected);
});

test('scheduleWithCrew releases a milestone at once and then lets its dependents compete for the crew', () => {
  const tasks = [job('a', 2), job('gate', 0, 'a'), job('b', 3, 'gate'), job('c', 3, 'gate')];
  assert.deepEqual(scheduleWithCrew(tasks, 1), {
    makespan: 8,
    tasks: [slot('a', 0, 2), slot('gate', 2, 2), slot('b', 2, 5), slot('c', 5, 8)],
  });
});

test('scheduleWithCrew starts a milestone even while every worker is busy', () => {
  const tasks = [job('x', 4), job('y', 4), job('m', 0)];
  assert.deepEqual(scheduleWithCrew(tasks, 1), {
    makespan: 8,
    tasks: [slot('x', 0, 4), slot('y', 4, 8), slot('m', 0, 0)],
  });
});

test('scheduleWithCrew rejects a crew size that is not a positive integer', () => {
  for (const crewSize of [0, -1, 1.5, '2', Number.NaN, undefined]) {
    assert.throws(() => scheduleWithCrew(diamond(), crewSize), RangeError, `crew ${String(crewSize)}`);
  }
});
