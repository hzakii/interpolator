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
