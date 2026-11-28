import assert from 'node:assert/strict';
import test from 'node:test';
import ts from 'typescript';
import { analyzeComparison, runExercise } from '../../src/analysis/exercise.mjs';

test('reports both outcomes of an isolated function branch', () => {
  const code = 'if (n > 0) return n * 2; return 0;';
  const exercise = { names: ['n'] };
  assert.deepEqual(runExercise(ts, exercise, code, [3]), {
    result: 6,
    branches: [{ condition: 'n > 0', passed: true }],
  });
  assert.deepEqual(runExercise(ts, exercise, code, [-1]), {
    result: 0,
    branches: [{ condition: 'n > 0', passed: false }],
  });
});

test('rejects unsupported code outside the exercise interpreter', () => {
  assert.throws(() => runExercise(ts, { names: [] }, 'while (true) {}', []));
});

test('evaluates the demo comparison using the supplied seat counts', () => {
  const code = 'return disponibili >= richiesti;';
  assert.equal(analyzeComparison(ts, code, { disponibili: 4, richiesti: 3 }).accepted, true);
  assert.equal(analyzeComparison(ts, code, { disponibili: 2, richiesti: 3 }).accepted, false);
});

