# Interpolator Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A home-screen web app that bilinearly (or linearly) interpolates values typed from a printed table, and works offline.

**Architecture:** Static files, no build step. `interpolate.js` holds all the math as one pure function `compute(fields)`, loaded both by the page and by Node tests. `app.js` wires the inputs to it and renders the outcome. `sw.js` caches every file for offline use.

**Tech Stack:** HTML, CSS, plain JavaScript; Node's built-in test runner (`node --test`); Python + Pillow for drawing icons; GitHub Pages for hosting.

Spec: `docs/superpowers/specs/2026-12-17-interpolator-design.md`

---

## File map

| File | Responsibility |
|---|---|
| `interpolate.js` | Parse fields, validate, interpolate, round. No DOM. UMD export (`window.Interpolate` / `module.exports`). |
| `tests/interpolate.test.js` | Tests for `compute`. |
| `index.html` | The screen: x, y, 2×2 grid, result, message, Clear, offline status. |
| `style.css` | Layout, grey optional fields, light/dark colours. |
| `app.js` | Reads inputs on every keystroke, renders outcome, saves/restores fields, registers the service worker. |
| `sw.js` | Precache all files, serve cache-first, delete old caches. |
| `manifest.webmanifest` | App name, icons, standalone display. |
| `tools/make_icons.py` | Draws `icons/icon-180.png`, `icon-192.png`, `icon-512.png`. |
| `.gitignore` | `.DS_Store`, `.claude/`, `__pycache__/`. |

### `compute(fields)` contract

Input: an object with string values for `x y x1 x2 y1 y2 c11 c12 c21 c22` (missing keys count as empty).
Output, exactly one of:

- `{ values: ['68.39', '366.8', '171.4'] }`
- `{ error: 'x 23.4 is outside 22–23', field: 'x' }` (`field` names the input to outline red)
- `{ incomplete: true, hint: 'Fill in: bottom-right cell' }`

---

### Task 1: Repository

**Files:** Create `.gitignore`

- [ ] **Step 1: Create the repository and ignore file**

```bash
cd /Users/zakariahani/Desktop/interpolator
git init -b main
printf '.DS_Store\n.claude/\n__pycache__/\n' > .gitignore
```

- [ ] **Step 2: Commit the docs**

```bash
git add .gitignore docs
git commit -m "docs: interpolator design and plan"
```

---

### Task 2: Math module, test-first

**Files:**
- Create: `tests/interpolate.test.js`
- Create: `interpolate.js`

- [ ] **Step 1: Write the failing tests**

`tests/interpolate.test.js`:

```js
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
```

- [ ] **Step 2: Run the tests to see them fail**

Run: `node --test tests/`
Expected: FAIL, `Cannot find module '../interpolate.js'`

- [ ] **Step 3: Write `interpolate.js`**

```js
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
```

- [ ] **Step 4: Run the tests to see them pass**

Run: `node --test tests/`
Expected: all tests pass, 0 failures.

- [ ] **Step 5: Commit**

```bash
git add interpolate.js tests
git commit -m "feat: interpolation math with tests"
```

---

### Task 3: Screen

**Files:**
- Create: `index.html`, `style.css`, `app.js`

- [ ] **Step 1: Write `index.html`**

```html
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <title>Interpolator</title>
  <meta name="theme-color" content="#ffffff" media="(prefers-color-scheme: light)">
  <meta name="theme-color" content="#000000" media="(prefers-color-scheme: dark)">
  <meta name="mobile-web-app-capable" content="yes">
  <meta name="apple-mobile-web-app-capable" content="yes">
  <meta name="apple-mobile-web-app-title" content="Interpolator">
  <link rel="manifest" href="manifest.webmanifest">
  <link rel="icon" href="icons/icon-192.png">
  <link rel="apple-touch-icon" href="icons/icon-180.png">
  <link rel="stylesheet" href="style.css">
  <script src="interpolate.js" defer></script>
  <script src="app.js" defer></script>
</head>
<body>
  <main>
    <h1>Interpolator</h1>

    <div class="point">
      <label for="x">x =</label>
      <input id="x" inputmode="decimal" autocomplete="off" spellcheck="false">
      <label for="y">y =</label>
      <input id="y" inputmode="decimal" autocomplete="off" spellcheck="false">
    </div>

    <div class="table">
      <div class="axis axis-y">Y</div>
      <input id="y1" aria-label="first Y" inputmode="decimal" autocomplete="off" spellcheck="false">
      <input id="y2" aria-label="second Y" class="optional" inputmode="decimal" autocomplete="off" spellcheck="false">
      <div class="axis axis-x">X</div>
      <input id="x1" aria-label="first X" inputmode="decimal" autocomplete="off" spellcheck="false">
      <input id="c11" aria-label="top-left cell" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false">
      <input id="c12" aria-label="top-right cell" class="optional" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false">
      <input id="x2" aria-label="second X" class="optional" inputmode="decimal" autocomplete="off" spellcheck="false">
      <input id="c21" aria-label="bottom-left cell" class="optional" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false">
      <input id="c22" aria-label="bottom-right cell" class="optional" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false">
    </div>

    <div class="result">
      <span class="result-label">Result =</span>
      <output id="result" aria-live="polite">—</output>
    </div>
    <p id="message" class="message"></p>

    <button id="clear" type="button">Clear</button>

    <p id="offline" class="offline">Open once with internet to use offline</p>
  </main>
</body>
</html>
```

- [ ] **Step 2: Write `style.css`**

```css
:root {
  color-scheme: light dark;
  --text: #111;
  --muted: #6b6b6b;
  --page: #fff;
  --field: #e2efda;
  --field-border: #6d8f5a;
  --optional: #f1f1f1;
  --optional-border: #c8c8c8;
  --accent: #1f3a5f;
  --error: #c62828;
  --ok: #2e7d32;
}

@media (prefers-color-scheme: dark) {
  :root {
    --text: #ececec;
    --muted: #9a9a9a;
    --page: #000;
    --field: #1d2b18;
    --field-border: #6f8f5c;
    --optional: #161616;
    --optional-border: #3c3c3c;
    --accent: #8fb3e0;
    --error: #ff6b6b;
    --ok: #7bc67e;
  }
}

* { box-sizing: border-box; }

html { -webkit-text-size-adjust: 100%; }

body {
  margin: 0;
  background: var(--page);
  color: var(--text);
  font-family: -apple-system, system-ui, "Segoe UI", Roboto, sans-serif;
  font-size: 17px; /* 16px or more stops iOS zooming in on focus */
}

main {
  max-width: 480px;
  margin: 0 auto;
  padding: calc(16px + env(safe-area-inset-top)) calc(16px + env(safe-area-inset-right))
    calc(16px + env(safe-area-inset-bottom)) calc(16px + env(safe-area-inset-left));
}

h1 { margin: 0 0 20px; font-size: 20px; color: var(--accent); }

input {
  width: 100%;
  min-width: 0;
  padding: 10px 8px;
  font: inherit;
  font-variant-numeric: tabular-nums;
  color: var(--text);
  background: var(--field);
  border: 1px solid var(--field-border);
  border-radius: 6px;
  -webkit-appearance: none;
  appearance: none;
}
input:focus { outline: 2px solid var(--accent); outline-offset: 1px; }
input.optional:not(.filled) { background: var(--optional); border-color: var(--optional-border); }
input.invalid { border-color: var(--error); box-shadow: 0 0 0 2px var(--error); }

.point {
  display: grid;
  grid-template-columns: 2.5rem 8rem;
  gap: 6px;
  align-items: center;
  margin-bottom: 24px;
}
.point label { font-weight: 600; }

.table {
  display: grid;
  grid-template-columns: 1.5rem 4.75rem 1fr 1fr;
  gap: 6px;
  align-items: center;
}
.axis { font-weight: 600; text-align: center; }
.axis-y { grid-column: 3 / 5; grid-row: 1; }
.axis-x { grid-column: 1; grid-row: 3 / 5; }
#y1 { grid-column: 3; grid-row: 2; }
#y2 { grid-column: 4; grid-row: 2; }
#x1 { grid-column: 2; grid-row: 3; }
#c11 { grid-column: 3; grid-row: 3; }
#c12 { grid-column: 4; grid-row: 3; }
#x2 { grid-column: 2; grid-row: 4; }
#c21 { grid-column: 3; grid-row: 4; }
#c22 { grid-column: 4; grid-row: 4; }

.result { display: flex; align-items: baseline; gap: 12px; margin-top: 28px; }
.result-label { font-weight: 600; white-space: nowrap; }
#result {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 18px;
  font-size: 24px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.message { min-height: 1.4em; margin: 8px 0 0; font-size: 15px; color: var(--muted); }
.message.error { color: var(--error); }

#clear {
  margin-top: 16px;
  padding: 10px 22px;
  font: inherit;
  color: var(--accent);
  background: none;
  border: 1px solid currentColor;
  border-radius: 6px;
}

.offline { margin-top: 32px; font-size: 13px; color: var(--muted); }
.offline.ready { color: var(--ok); }
.offline.ready::before { content: "✓ "; }
```

- [ ] **Step 3: Write `app.js`**

```js
/* Interpolator screen: reads the fields on every keystroke, shows the result,
   remembers the last entry, and prepares offline use. */
(function () {
  'use strict';

  const FIELDS = ['x', 'y', 'x1', 'x2', 'y1', 'y2', 'c11', 'c12', 'c21', 'c22'];
  const STORAGE_KEY = 'interpolator-fields';

  const inputs = {};
  for (const key of FIELDS) inputs[key] = document.getElementById(key);
  const result = document.getElementById('result');
  const message = document.getElementById('message');
  const offline = document.getElementById('offline');

  function readFields() {
    const fields = {};
    for (const key of FIELDS) fields[key] = inputs[key].value;
    return fields;
  }

  function save(fields) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(fields));
    } catch (e) {
      // Storage unavailable (private browsing): the entry just isn't remembered.
    }
  }

  function restore() {
    let saved = null;
    try {
      saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    } catch (e) {
      saved = null;
    }
    if (!saved) return;
    for (const key of FIELDS) {
      if (typeof saved[key] === 'string') inputs[key].value = saved[key];
    }
  }

  function render(outcome) {
    result.replaceChildren();
    message.textContent = '';
    message.classList.remove('error');
    if (outcome.values) {
      for (const value of outcome.values) {
        const span = document.createElement('span');
        span.textContent = value;
        result.append(span);
      }
      return;
    }
    result.textContent = '—';
    message.textContent = outcome.error || outcome.hint;
    if (outcome.error) {
      message.classList.add('error');
      if (outcome.field) inputs[outcome.field].classList.add('invalid');
    }
  }

  function update() {
    const fields = readFields();
    for (const key of FIELDS) {
      inputs[key].classList.toggle('filled', fields[key].trim() !== '');
      inputs[key].classList.remove('invalid');
    }
    save(fields);
    render(Interpolate.compute(fields));
  }

  function clearAll() {
    for (const key of FIELDS) inputs[key].value = '';
    update();
  }

  async function prepareOffline() {
    if (!('serviceWorker' in navigator)) {
      offline.textContent = 'This browser cannot keep the app offline';
      return;
    }
    try {
      await navigator.serviceWorker.register('sw.js');
      await navigator.serviceWorker.ready; // resolves once every file is stored
      offline.textContent = 'Ready offline';
      offline.classList.add('ready');
    } catch (e) {
      offline.textContent = 'Open once with internet to use offline';
    }
  }

  restore();
  for (const key of FIELDS) inputs[key].addEventListener('input', update);
  document.getElementById('clear').addEventListener('click', clearAll);
  update();
  prepareOffline();
})();
```

- [ ] **Step 4: Commit**

```bash
git add index.html style.css app.js
git commit -m "feat: calculator screen"
```

---

### Task 4: Offline support and icons

**Files:**
- Create: `tools/make_icons.py`, `icons/icon-180.png`, `icons/icon-192.png`, `icons/icon-512.png`
- Create: `manifest.webmanifest`, `sw.js`

- [ ] **Step 1: Write `tools/make_icons.py`**

```python
"""Draws the app icons. Run from anywhere: python3 tools/make_icons.py"""
from pathlib import Path

from PIL import Image, ImageDraw

BACKGROUND = (31, 58, 95)   # #1f3a5f
GRID = (226, 239, 218)      # #e2efda, the field green
DOT = (255, 183, 77)        # amber: the interpolated point
SCALE = 4                   # draw large, then shrink, for smooth edges
OUT = Path(__file__).resolve().parent.parent / "icons"


def draw(size):
    s = size * SCALE
    img = Image.new("RGB", (s, s), BACKGROUND)
    d = ImageDraw.Draw(img)
    # 2 x 2 grid kept inside the middle 56%, the safe zone for Android masks.
    lo, hi = s * 0.22, s * 0.78
    mid = (lo + hi) / 2
    width = round(s * 0.035)
    d.rounded_rectangle([lo, lo, hi, hi], radius=s * 0.04, outline=GRID, width=width)
    d.line([mid, lo, mid, hi], fill=GRID, width=width)
    d.line([lo, mid, hi, mid], fill=GRID, width=width)
    cx, cy, r = s * 0.62, s * 0.40, s * 0.075
    d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=DOT)
    return img.resize((size, size), Image.Resampling.LANCZOS)


OUT.mkdir(exist_ok=True)
for size in (180, 192, 512):
    draw(size).save(OUT / f"icon-{size}.png")
    print(f"icons/icon-{size}.png")
```

- [ ] **Step 2: Draw the icons**

Run: `python3 tools/make_icons.py`
Expected: prints the three icon paths; files exist in `icons/`.

- [ ] **Step 3: Write `manifest.webmanifest`**

```json
{
  "name": "Interpolator",
  "short_name": "Interpolator",
  "start_url": "./",
  "scope": "./",
  "display": "standalone",
  "background_color": "#ffffff",
  "theme_color": "#ffffff",
  "icons": [
    { "src": "icons/icon-192.png", "sizes": "192x192", "type": "image/png" },
    { "src": "icons/icon-512.png", "sizes": "512x512", "type": "image/png" },
    { "src": "icons/icon-512.png", "sizes": "512x512", "type": "image/png", "purpose": "maskable" }
  ]
}
```

- [ ] **Step 4: Write `sw.js`**

```js
// Offline support: stores every app file on the phone and serves it from there.
// Change CACHE (v1 → v2 …) whenever any app file changes, so phones fetch the new version.
const CACHE = 'interpolator-v1';
const FILES = [
  './',
  './index.html',
  './style.css',
  './app.js',
  './interpolate.js',
  './manifest.webmanifest',
  './icons/icon-180.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(FILES.map((file) => new Request(file, { cache: 'reload' }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((key) => key.startsWith('interpolator-') && key !== CACHE).map((key) => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  event.respondWith(
    caches.match(event.request, { ignoreSearch: true }).then((cached) => cached || fetch(event.request))
  );
});
```

- [ ] **Step 5: Commit**

```bash
git add tools icons manifest.webmanifest sw.js
git commit -m "feat: offline support and app icons"
```

---

### Task 5: Check in a browser at phone size

- [ ] **Step 1: Serve the folder** with `python3 -m http.server 8123` (via `.claude/launch.json`, ignored by git) and open `http://localhost:8123/` at 375×812.
- [ ] **Step 2: Layout** — matches the sketch; second row and column grey while empty, normal once typed in.
- [ ] **Step 3: Example** — type the 22.1 t / FL80 values; result shows `68.39 366.8 171.4` while typing completes.
- [ ] **Step 4: Messages** — `x = 23.4` gives the red out-of-range message and outlines x; emptying a cell gives a grey "Fill in" hint.
- [ ] **Step 5: Memory and Clear** — reload keeps the fields; Clear empties them and reload stays empty.
- [ ] **Step 6: Offline** — status says "Ready offline"; stop the server, reload, and the app still loads and computes.
- [ ] **Step 7: Dark mode** — switch the colour scheme to dark and check contrast.
- [ ] **Step 8: Commit any fixes** with a message describing them.
