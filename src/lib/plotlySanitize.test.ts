import { test } from 'node:test';
import assert from 'node:assert/strict';
import { functionGraphConfig, sanitizePlotlyConfig } from './plotlySanitize.ts';

test('plotly allowlist keeps a bar chart and drops unknown keys and HTML', () => {
  const cleaned = sanitizePlotlyConfig(
    [{
      type: 'bar',
      x: ['Lun'],
      y: [3],
      name: 'Ore',
      text: ['<b>Lun</b>'],
      onclick: 'alert(1)',
    }],
    { title: 'Esempio', updatemenus: [{ type: 'dropdown' }] },
  );
  assert.ok(cleaned);
  const trace = cleaned.data[0] as { text: string[]; onclick?: string };
  assert.deepEqual(trace.text, ['Lun']);
  assert.equal(trace.onclick, undefined);
  assert.equal((cleaned.layout as { updatemenus?: unknown }).updatemenus, undefined);
  assert.equal(cleaned.layout.title, 'Esempio');
});

test('plotly config outside the trace allowlist does not render', () => {
  assert.equal(sanitizePlotlyConfig([{ type: 'indicator', value: 1 }], {}), null);
  assert.equal(sanitizePlotlyConfig('nope', {}), null);
  const dropped = sanitizePlotlyConfig(
    [{ type: 'scatter', y: [1], marker: { size: 4, symbol: [() => 1] } }],
    {},
  );
  const marker = (dropped?.data[0] as { marker?: { symbol?: unknown } }).marker;
  assert.equal(marker?.symbol, undefined);
});

test('a scattergl trace draws as scatter, the bundled equivalent', () => {
  const cleaned = sanitizePlotlyConfig([{ type: 'scattergl', x: [1, 2], y: [3, 4] }], {});
  assert.ok(cleaned);
  assert.equal((cleaned.data[0] as { type: string }).type, 'scatter');
});

test('an axis keeps an equal scale, so a circle draws round', () => {
  const cleaned = sanitizePlotlyConfig([{ type: 'scatter', x: [1], y: [1] }], {
    xaxis: { range: [-2, 2] },
    yaxis: { scaleanchor: 'x', scaleratio: 1 },
  });
  assert.deepEqual(cleaned?.layout.yaxis, { scaleanchor: 'x', scaleratio: 1 });
  const second = sanitizePlotlyConfig([{ type: 'scatter', y: [1] }], { xaxis: { scaleanchor: 'y2', scaleratio: 0.5 } });
  assert.deepEqual(second?.layout.xaxis, { scaleanchor: 'y2', scaleratio: 0.5 });
});

test('a scale anchor that is not an axis id, or a ratio that is not a positive number, is dropped', () => {
  for (const scaleanchor of ['z', 'x0', 'x1', 'x02', 'xy', 'x 2', '<b>x</b>', 'x2; alert(1)', 1, true, ['x'], { id: 'x' }]) {
    const cleaned = sanitizePlotlyConfig([{ type: 'scatter', y: [1] }], { yaxis: { scaleanchor } });
    assert.deepEqual(cleaned?.layout.yaxis, {}, `scaleanchor ${JSON.stringify(scaleanchor)}`);
  }
  for (const scaleratio of [0, -1, '1', null, true, [1]]) {
    const cleaned = sanitizePlotlyConfig([{ type: 'scatter', y: [1] }], { yaxis: { scaleratio } });
    assert.deepEqual(cleaned?.layout.yaxis, {}, `scaleratio ${JSON.stringify(scaleratio)}`);
  }
  // JSON has no Infinity or NaN, but a config built in code can.
  for (const scaleratio of [Infinity, NaN]) {
    const cleaned = sanitizePlotlyConfig([{ type: 'scatter', y: [1] }], { yaxis: { scaleratio } });
    assert.deepEqual(cleaned?.layout.yaxis, {});
  }
});

test('scaleanchor and scaleratio count only on axes', () => {
  const cleaned = sanitizePlotlyConfig([{ type: 'scatter', y: [1], scaleanchor: 'x', marker: { scaleratio: 2 } }], {
    scaleanchor: 'x',
    legend: { scaleratio: 2 },
  });
  assert.equal((cleaned?.data[0] as { scaleanchor?: unknown }).scaleanchor, undefined);
  assert.deepEqual((cleaned?.data[0] as { marker?: unknown }).marker, {});
  assert.equal(cleaned?.layout.scaleanchor, undefined);
  assert.deepEqual(cleaned?.layout.legend, {});
});

test('a function graph without a valid xDomain or functions is not drawn', () => {
  const fn = [{ fn: 'x^2' }];
  assert.equal(functionGraphConfig(undefined), null);
  assert.equal(functionGraphConfig({ functions: fn }), null);
  assert.equal(functionGraphConfig({ functions: fn, xDomain: [1, 1] }), null);
  assert.equal(functionGraphConfig({ functions: fn, xDomain: [0, 'a'] }), null);
  assert.equal(functionGraphConfig({ functions: [], xDomain: [0, 1] }), null);
  assert.equal(functionGraphConfig({ functions: [{ fn: 3 }], xDomain: [0, 1] }), null);
});

test('a function graph keeps valid fields and drops a bad yDomain or label', () => {
  assert.deepEqual(functionGraphConfig({ functions: [{ fn: 'x', label: 'retta' }], xDomain: [-1, 1], yDomain: [2, 2], xLabel: 5, yLabel: 'y' }), {
    functions: [{ fn: 'x', label: 'retta' }], xDomain: [-1, 1], yDomain: undefined, xLabel: undefined, yLabel: 'y',
  });
});

test('a range from high to low reverses the axis, as Plotly draws it', () => {
  const cfg = functionGraphConfig({ functions: [{ fn: 'x' }], xDomain: [1, 0], yDomain: [2, -2] });
  assert.deepEqual(cfg?.xDomain, [1, 0]);
  assert.deepEqual(cfg?.yDomain, [2, -2]);
});

test('a blank function hides only its own line', () => {
  assert.deepEqual(functionGraphConfig({ functions: [{ fn: 'x' }, { fn: '' }, { fn: 3 }], xDomain: [0, 1] })?.functions, [{ fn: 'x', label: undefined }]);
  assert.equal(functionGraphConfig({ functions: [{ fn: ' ' }], xDomain: [0, 1] }), null);
});
