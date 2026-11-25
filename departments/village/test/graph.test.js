import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GraphError, dependentsOf, findCycle, topoSort } from '../src/graph.js';

const task = (id, ...deps) => ({ id, deps });

function deepFreeze(value) {
  for (const inner of Object.values(value)) {
    if (typeof inner === 'object' && inner !== null) deepFreeze(inner);
  }
  return Object.freeze(value);
}

function expectGraphError(fn, code, details = {}) {
  assert.throws(fn, (error) => {
    assert.ok(error instanceof GraphError, 'expected a GraphError');
    assert.equal(error.code, code);
    for (const [key, value] of Object.entries(details)) {
      assert.deepEqual(error[key], value, `error.${key}`);
    }
    return true;
  });
}

test('topoSort lists every task after all of its dependencies', () => {
  const tasks = [task('roof', 'walls'), task('walls', 'foundation'), task('foundation')];
  assert.deepEqual(topoSort(tasks), ['foundation', 'walls', 'roof']);
});

test('topoSort takes the earliest-listed task whenever several are ready', () => {
  assert.deepEqual(topoSort([task('d', 'a'), task('a'), task('b')]), ['a', 'd', 'b']);
  assert.deepEqual(topoSort([task('a'), task('b', 'a'), task('c')]), ['a', 'b', 'c']);
});

test('topoSort accepts tasks without deps and repeated deps, and leaves its input alone', () => {
  const tasks = deepFreeze([{ id: 'a' }, { id: 'b', deps: ['a', 'a'] }]);
  assert.deepEqual(topoSort(tasks), ['a', 'b']);
});

test('topoSort rejects a duplicated task id', () => {
  expectGraphError(() => topoSort([task('a'), task('b'), task('a')]), 'DUPLICATE_ID', { id: 'a' });
});

test('topoSort rejects a task that depends on itself', () => {
  expectGraphError(() => topoSort([task('a'), task('b', 'a', 'b')]), 'SELF_DEPENDENCY', { id: 'b' });
});

test('topoSort rejects a dependency on an unknown task, even when a cycle exists elsewhere', () => {
  expectGraphError(() => topoSort([task('a'), task('b', 'a', 'ghost')]), 'MISSING_DEPENDENCY', {
    id: 'b',
    dependency: 'ghost',
  });
  const tasks = [task('x', 'y'), task('y', 'x'), task('z', 'nope')];
  expectGraphError(() => topoSort(tasks), 'MISSING_DEPENDENCY', { id: 'z', dependency: 'nope' });
});

test('a cycle error carries the cycle path and findCycle agrees', () => {
  const tasks = [task('a', 'c'), task('b', 'a'), task('c', 'b')];
  expectGraphError(() => topoSort(tasks), 'CYCLE', { cycle: ['a', 'c', 'b', 'a'] });
  assert.deepEqual(findCycle(tasks), ['a', 'c', 'b', 'a']);
  assert.equal(findCycle([task('a'), task('b', 'a')]), null);
});

test('the cycle path leaves out tasks that only depend on the cycle and follows the first stuck dependency', () => {
  const later = [task('ok'), task('use-ok', 'ok'), task('deploy', 'b'), task('b', 'c'), task('c', 'b')];
  expectGraphError(() => topoSort(later), 'CYCLE', { cycle: ['b', 'c', 'b'] });

  const mixed = [task('x'), task('a', 'x', 'b'), task('b', 'a')];
  assert.deepEqual(findCycle(mixed), ['a', 'b', 'a']);
});

test('dependentsOf returns every transitive dependent exactly once', () => {
  const tasks = [task('a'), task('b', 'a'), task('c', 'a'), task('d', 'b', 'c'), task('e')];
  assert.deepEqual(dependentsOf(tasks, 'a'), ['b', 'c', 'd']);
  assert.deepEqual(dependentsOf(tasks, 'b'), ['d']);
  assert.deepEqual(dependentsOf(tasks, 'd'), []);
  assert.deepEqual(dependentsOf(tasks, 'e'), []);
});

test('dependentsOf follows topoSort order', () => {
  const tasks = [task('root'), task('late', 'root', 'x'), task('x'), task('mid', 'root')];
  assert.deepEqual(topoSort(tasks), ['root', 'x', 'late', 'mid']);
  assert.deepEqual(dependentsOf(tasks, 'root'), ['late', 'mid']);
});

test('dependentsOf rejects an id that is not a task', () => {
  expectGraphError(() => dependentsOf([task('a')], 'zzz'), 'UNKNOWN_ID', { id: 'zzz' });
});
