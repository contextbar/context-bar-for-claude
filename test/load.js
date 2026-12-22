// Loads files from src/ the way the browser does: plain scripts sharing one global.
const { readFileSync } = require('node:fs')
const { join } = require('node:path')
const vm = require('node:vm')

/** `saved` stands in for the extension's storage; `globals` adds page objects. */
module.exports = (files, { saved = {}, globals = {} } = {}) => {
  const local = {
    get: (k, done) => done(k == null ? { ...saved } : { [k]: saved[k] }),
    set: o => void Object.assign(saved, o),
    remove: keys => [].concat(keys).forEach(k => delete saved[k]),
  }
  const world = vm.createContext({ chrome: { storage: { local } }, URL, URLSearchParams, setTimeout, clearTimeout, console, document: { title: 'A page' }, ...globals })
  for (const f of files) vm.runInContext(readFileSync(join(__dirname, '../src', `${f}.js`), 'utf8'), world, { filename: `${f}.js` })
  return world
}
