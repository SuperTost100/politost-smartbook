import { test } from 'node:test';
import assert from 'node:assert/strict';
import { evalExprAtX } from './safeMathExpr.ts';

test('evalExprAtX evaluates polynomials', () => {
  assert.equal(evalExprAtX('x^2', 3), 9);
  assert.equal(evalExprAtX('2*x + 1', 4), 9);
});

test('evalExprAtX accepts the math functions and constants graphs use', () => {
  assert.equal(evalExprAtX('sin(x)', Math.PI / 2), 1);
  assert.equal(evalExprAtX('Math.cos(x)', 0), 1);
  assert.equal(evalExprAtX('exp(-x) * sqrt(4)', 0), 2);
  assert.equal(evalExprAtX('2*pi*x', 1), 2 * Math.PI);
  assert.equal(evalExprAtX('e^x', 1), Math.E);
  assert.equal(evalExprAtX('max(x, 2)', 5), 5);
  assert.equal(evalExprAtX('1.5e2 + x', 1), 151);
});

test('evalExprAtX rejects unsafe expressions', () => {
  assert.ok(Number.isNaN(evalExprAtX('alert(1)', 1)));
  assert.ok(Number.isNaN(evalExprAtX('constructor', 1)));
  assert.ok(Number.isNaN(evalExprAtX('sin.constructor', 1)));
  assert.ok(Number.isNaN(evalExprAtX('toString(x)', 1)));
  assert.ok(Number.isNaN(evalExprAtX('y + 1', 1)));
  assert.ok(Number.isNaN(evalExprAtX('sin', 1)));
});

test('a power binds tighter than a leading minus, as in maths and Python', () => {
  assert.equal(evalExprAtX('-x^2', 2), -4);
  assert.equal(evalExprAtX('-2^2', 0), -4);
  assert.equal(evalExprAtX('exp(-x^2)', 1), Math.exp(-1));
  assert.equal(evalExprAtX('2^-1', 0), 0.5);
  assert.equal(evalExprAtX('2^-x^2', 1), 0.5);
  assert.equal(evalExprAtX('(-x)^2', 2), 4);
  assert.equal(evalExprAtX('2^3^2', 0), 512);
  assert.equal(evalExprAtX('--x', 3), 3);
});

test('arrays are not part of a graph expression', () => {
  assert.ok(Number.isNaN(evalExprAtX('[1, 2]', 1)));
});

test('a point where the function is undefined stays a gap, even under a zero power', () => {
  // NaN ** 0 and Math.pow(NaN, 0) are 1 in JavaScript.
  assert.ok(Number.isNaN(evalExprAtX('sqrt(x)^ceil(x)', -0.5)));
  assert.ok(Number.isNaN(evalExprAtX('pow(sqrt(x), 0)', -1)));
  assert.ok(Number.isNaN(evalExprAtX('log(x)^0', -1)));
  assert.equal(evalExprAtX('sqrt(x)^ceil(x)', 4), 16);
});

test('Math. reaches only the graph functions, not what every object inherits', () => {
  assert.ok(Number.isNaN(evalExprAtX('Math.toString(x)^0', 1)));
  assert.ok(Number.isNaN(evalExprAtX('Math.constructor(x)', 1)));
  assert.ok(Number.isNaN(evalExprAtX('Math.valueOf(x)', 1)));
  assert.equal(evalExprAtX('Math.max(x, 2)', 1), 2);
});
