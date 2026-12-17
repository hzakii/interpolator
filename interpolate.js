/* Interpolator math: reads the typed fields, checks them, interpolates.
   No screen code. Runs in the browser (window.Interpolate) and in Node (require). */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.Interpolate = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const FIELDS = ['x', 'y', 'x1', 'x2', 'y1', 'y2', 'c11', 'c12', 'c21', 'c22'];
  const CELLS = ['c11', 'c12', 'c21', 'c22'];
  const LABELS = {
    x: 'x', y: 'y',
    x1: 'first X', x2: 'second X', y1: 'first Y', y2: 'second Y',
    c11: 'top-left cell', c12: 'top-right cell', c21: 'bottom-left cell', c22: 'bottom-right cell',
  };

  // A number: optional sign, digits, optional decimal point (dot or comma), digits.
  const NUMBER = /^[+-]?(\d+[.,]?\d*|[.,]\d+)$/;
  // The start of a number still being typed: "-", "+", ".", "-." …
  const PARTIAL = /^[+-]?[.,]?$/;

  function parseToken(token) {
    if (NUMBER.test(token)) {
      const text = token.replace(',', '.');
      const dot = text.indexOf('.');
      return { value: Number(text), decimals: dot === -1 ? 0 : text.length - dot - 1 };
    }
    return PARTIAL.test(token) ? 'partial' : 'bad';
  }

  // → { state: 'empty' } | { state: 'partial' } | { state: 'bad', token } | { state: 'ok', numbers }
  function parseField(key, raw) {
    const text = String(raw == null ? '' : raw).trim();
    if (text === '') return { state: 'empty' };
    const tokens = text.split(/\s+/);
    if (!CELLS.includes(key) && tokens.length > 1) return { state: 'bad', token: text };
    const parsed = tokens.map(parseToken);
    const bad = parsed.indexOf('bad');
    if (bad !== -1) return { state: 'bad', token: tokens[bad] };
    if (parsed.includes('partial')) return { state: 'partial' };
    return { state: 'ok', numbers: parsed };
  }

  function format(value, decimals) {
    const text = value.toFixed(decimals);
    return Number(text) === 0 ? text.replace('-', '') : text;
  }

  function compute(fields) {
    const f = {};
    for (const key of FIELDS) {
      f[key] = parseField(key, fields[key]);
      if (f[key].state === 'bad') {
        return { error: `${LABELS[key]}: "${f[key].token}" is not a number`, field: key };
      }
    }
    const filled = (key) => f[key].state !== 'empty';
    const num = (key) => f[key].numbers[0].value;

    if (!FIELDS.some(filled)) return { incomplete: true, hint: 'Enter the values from the table' };

    const useX = ['x2', 'c21', 'c22'].some(filled);
    const useY = ['y2', 'c12', 'c22'].some(filled);
    if (!useX && !useY) return { incomplete: true, hint: 'Fill the second row or the second column' };

    const required = ['c11'];
    if (useX) required.push('x', 'x1', 'x2', 'c21');
    else if (filled('x')) required.push('x', 'x1');
    if (useY) required.push('y', 'y1', 'y2', 'c12');
    else if (filled('y')) required.push('y', 'y1');
    if (useX && useY) required.push('c22');

    const missing = FIELDS.filter((key) => required.includes(key) && f[key].state !== 'ok');
    if (missing.length) {
      return { incomplete: true, hint: 'Fill in: ' + missing.map((key) => LABELS[key]).join(', ') };
    }

    if (useX && num('x1') === num('x2')) return { error: 'The two X values are equal', field: 'x2' };
    if (useY && num('y1') === num('y2')) return { error: 'The two Y values are equal', field: 'y2' };

    function checkAxis(v, used, along, part) {
      if (used) {
        const lo = Math.min(num(v + '1'), num(v + '2'));
        const hi = Math.max(num(v + '1'), num(v + '2'));
        if (num(v) < lo || num(v) > hi) {
          return { error: `${v} ${num(v)} is outside ${lo}–${hi}`, field: v };
        }
      } else if (filled(v) && num(v) !== num(v + '1')) {
        return {
          error: `${v} ${num(v)} is not ${num(v + '1')}: fill the second ${part} to interpolate along ${along}`,
          field: v,
        };
      }
      return null;
    }
    const axisError = checkAxis('x', useX, 'X', 'row') || checkAxis('y', useY, 'Y', 'column');
    if (axisError) return axisError;

    const cells = CELLS.filter((key) => required.includes(key));
    const count = f.c11.numbers.length;
    const uneven = cells.find((key) => f[key].numbers.length !== count);
    if (uneven) {
      return {
        error: `Each cell needs the same number of values: ${LABELS.c11} has ${count}, ` +
          `${LABELS[uneven]} has ${f[uneven].numbers.length}`,
        field: uneven,
      };
    }

    const fraction = (v) => (num(v) - num(v + '1')) / (num(v + '2') - num(v + '1'));
    const tx = useX ? fraction('x') : 0;
    const ty = useY ? fraction('y') : 0;
    const weights = { c11: (1 - tx) * (1 - ty), c12: (1 - tx) * ty, c21: tx * (1 - ty), c22: tx * ty };

    const values = [];
    for (let i = 0; i < count; i++) {
      let value = 0;
      let decimals = 0;
      for (const key of cells) {
        value += weights[key] * f[key].numbers[i].value;
        decimals = Math.max(decimals, f[key].numbers[i].decimals);
      }
      values.push(format(value, decimals + 1));
    }
    return { values };
  }

  return { compute };
});
