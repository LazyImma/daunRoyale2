'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

/* cards.js is a classic browser script that publishes window.DaunCards.
 * Load it in Node with a minimal `window` shim (pure data, no DOM). */
function loadDaunCards() {
  const file = path.join(__dirname, '..', 'cards.js');
  const code = fs.readFileSync(file, 'utf8');
  const sandbox = { window: {} };
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox, { filename: 'cards.js' });
  return sandbox.window.DaunCards;
}

module.exports = loadDaunCards();
