const test = require('node:test');
const assert = require('node:assert/strict');
const { compute } = require('../interpolate.js');

// Holding table, 22–23 t and FL50–FL100. Each cell is "TQ% KG/H/ENG IAS".
const EXAMPLE = {
  x: '22.1', y: '80',
  x1: '22', x2: '23', y1: '50', y2: '100',
  c11: '65.0 365 171', c12: '69.9 365 171',
  c21: '69.4 383 175', c22: '74.5 383 175',
};
const ROW_ONLY = { ...EXAMPLE, x: '', x2: '', c21: '', c22: '' };
const COLUMN_ONLY = { ...EXAMPLE, y: '', y2: '', c12: '', c22: '' };
const EMPTY = { x: '', y: '', x1: '', x2: '', y1: '', y2: '', c11: '', c12: '', c21: '', c22: '' };
const change = (base, changes) => ({ ...base, ...changes });

// Results

test('22.1 t at FL80 from the holding table', () => {
  assert.deepEqual(compute(EXAMPLE), { values: ['68.39', '366.8', '171.4'] });
});

test('an exact table point returns that cell', () => {
  assert.deepEqual(compute(change(EXAMPLE, { x: '23', y: '100' })), { values: ['74.50', '383.0', '175.0'] });
  assert.deepEqual(compute(change(EXAMPLE, { x: '22', y: '50' })), { values: ['65.00', '365.0', '171.0'] });
});

test('second row empty: linear along Y', () => {
  assert.deepEqual(compute(ROW_ONLY), { values: ['67.94', '365.0', '171.0'] });
  assert.deepEqual(compute(change(ROW_ONLY, { x: '22' })), { values: ['67.94', '365.0', '171.0'] });
});

test('second column empty: linear along X', () => {
  assert.deepEqual(compute(COLUMN_ONLY), { values: ['65.44', '366.8', '171.4'] });
});

test('axes in descending order', () => {
  const flipped = change(EXAMPLE, {
    x1: '23', x2: '22',
    c11: '69.4 383 175', c12: '74.5 383 175',
    c21: '65.0 365 171', c22: '69.9 365 171',
  });
  assert.deepEqual(compute(flipped), { values: ['68.39', '366.8', '171.4'] });
});

test('comma as decimal point, extra spaces', () => {
  const messy = change(EXAMPLE, { x: ' 22,1 ', c11: '  65,0   365 171 ' });
  assert.deepEqual(compute(messy), { values: ['68.39', '366.8', '171.4'] });
});

test('negative values, and zero is never shown as -0', () => {
  assert.deepEqual(compute(change(EMPTY, { y: '5', y1: '0', y2: '10', c11: '-10', c12: '10' })), { values: ['0.0'] });
  assert.deepEqual(compute(change(EMPTY, { y: '7', y1: '0', y2: '10', c11: '-7', c12: '3' })), { values: ['0.0'] });
});

// Errors (red)

test('a value that is not a number', () => {
  assert.deepEqual(compute(change(EXAMPLE, { c22: '74.5 abc 175' })),
    { error: 'bottom-right cell: "abc" is not a number', field: 'c22' });
  assert.deepEqual(compute(change(EXAMPLE, { x: '22 1' })),
    { error: 'x: "22 1" is not a number', field: 'x' });
});

test('x or y outside the table values: no extrapolation', () => {
  assert.deepEqual(compute(change(EXAMPLE, { x: '23.4' })), { error: 'x 23.4 is outside 22–23', field: 'x' });
  assert.deepEqual(compute(change(EXAMPLE, { y: '40' })), { error: 'y 40 is outside 50–100', field: 'y' });
});

test('equal axis values (reported before out of range)', () => {
  assert.deepEqual(compute(change(EXAMPLE, { x2: '22' })), { error: 'The two X values are equal', field: 'x2' });
  assert.deepEqual(compute(change(EXAMPLE, { y2: '50' })), { error: 'The two Y values are equal', field: 'y2' });
});

test('cells with different counts of values', () => {
  assert.deepEqual(compute(change(EXAMPLE, { c22: '74.5 383' })), {
    error: 'Each cell needs the same number of values: top-left cell has 3, bottom-right cell has 2',
    field: 'c22',
  });
});

test('x differs from first X while the second row is empty', () => {
  assert.deepEqual(compute(change(ROW_ONLY, { x: '22.1' })),
    { error: 'x 22.1 is not 22: fill the second row to interpolate along X', field: 'x' });
});

test('y differs from first Y while the second column is empty', () => {
  assert.deepEqual(compute(change(COLUMN_ONLY, { y: '80' })),
    { error: 'y 80 is not 50: fill the second column to interpolate along Y', field: 'y' });
});

test('an unreadable number is reported before other problems', () => {
  assert.deepEqual(compute(change(EXAMPLE, { x: '30', c11: 'zz' })),
    { error: 'top-left cell: "zz" is not a number', field: 'c11' });
});

// Incomplete (grey hint, not an error)

test('nothing typed yet', () => {
  assert.deepEqual(compute(EMPTY), { incomplete: true, hint: 'Enter the values from the table' });
  assert.deepEqual(compute({}), { incomplete: true, hint: 'Enter the values from the table' });
});

test('missing fields are listed', () => {
  assert.deepEqual(compute(change(EXAMPLE, { c22: '' })), { incomplete: true, hint: 'Fill in: bottom-right cell' });
  assert.deepEqual(compute(change(EXAMPLE, { x: '', c21: '' })), { incomplete: true, hint: 'Fill in: x, bottom-left cell' });
});

test('a number still being typed counts as missing', () => {
  assert.deepEqual(compute(change(EXAMPLE, { x: '-' })), { incomplete: true, hint: 'Fill in: x' });
  assert.deepEqual(compute(change(EXAMPLE, { c11: '65.0 365 .' })), { incomplete: true, hint: 'Fill in: top-left cell' });
});

test('x typed with the second row empty needs first X', () => {
  assert.deepEqual(compute(change(ROW_ONLY, { x: '22', x1: '' })), { incomplete: true, hint: 'Fill in: first X' });
});

test('only the first row and column filled', () => {
  const corner = change(EMPTY, { x: '22', y: '50', x1: '22', y1: '50', c11: '65.0' });
  assert.deepEqual(compute(corner), { incomplete: true, hint: 'Fill the second row or the second column' });
});
