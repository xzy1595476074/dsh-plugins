/**
 * Headless check of the Client half: loads client.js against a Loader stub,
 * asserts the module registers into the intended slot, and renders once with a
 * stub React so a first-paint crash shows up without opening the page.
 *
 * Run: node tools/check-client.mjs
 */
import { readFile } from 'node:fs/promises'

const source = await readFile(new URL('../client.js', import.meta.url), 'utf8')

const loads = []
const injects = []
const registrations = []

globalThis.fetch = async () => ({ ok: true, json: async () => ({ ok: true }) })

const fakeWindow = {
  __ModuleLoader__: { load: (spec) => { loads.push(spec) } },
  localStorage: { getItem: () => null, setItem: () => {} },
  addEventListener: () => {},
  removeEventListener: () => {},
  innerWidth: 1280,
  innerHeight: 800,
  screen: { availWidth: 1280, availHeight: 800 },
}

const fakeDocument = {
  baseURI: 'http://127.0.0.1:64499/',
  hidden: false,
  body: {},
  addEventListener: () => {},
  removeEventListener: () => {},
}

const FakeReact = {
  createElement: (...args) => ({ element: args }),
  useState: (value) => [typeof value === 'function' ? value() : value, () => {}],
  useEffect: () => {},
  useCallback: (fn) => fn,
  useRef: (value) => ({ current: value }),
  Fragment: 'Fragment',
  Component: class { constructor(props) { this.props = props } },
}

const fakeRequire = (name) => {
  if (name === 'react') return FakeReact
  if (name === 'react-dom') return { createPortal: (node) => node }
  throw new Error(`unexpected require: ${name}`)
}

const failures = []
const check = (condition, message) => {
  if (!condition) failures.push(message)
}

// eslint-disable-next-line no-new-func
const evaluate = new Function('window', 'document', 'require', source)
evaluate(fakeWindow, fakeDocument, fakeRequire)

check(loads.length === 1, `expected one module load, saw ${String(loads.length)}`)
const spec = loads[0]
check(spec?.id === '@local/dsh-goal-anchor', `module id is ${String(spec?.id)}`)
check(typeof spec?.factory === 'function', 'factory is not a function')

const module = spec?.factory?.(fakeRequire)
check(module !== undefined, 'factory returned nothing')
check(Array.isArray(module?.inject), 'inject is not an array')
for (const key of ['slots', 'uiWorkspace', 'locale']) {
  check(module?.inject?.includes(key) === true, `inject is missing ${key}`)
}

const ctx = {
  slots: {
    inject: (name, callback) => {
      injects.push(name)
      return callback()
    },
    register: (options, component) => {
      registrations.push({ options, component })
      return () => {}
    },
  },
}

try {
  module?.apply?.(ctx)
} catch (cause) {
  failures.push(`apply threw: ${String(cause?.message ?? cause)}`)
}

check(injects[0] === 'conversation.composer.dock', `injected slot: ${JSON.stringify(injects)}`)
check(registrations.length === 1, `expected one registration, saw ${String(registrations.length)}`)
const registration = registrations[0]
check(registration?.options?.name === 'conversation.composer.dock', `registration slot: ${String(registration?.options?.name)}`)
check(registration?.options?.id === 'goal-anchor', `registration id: ${String(registration?.options?.id)}`)
check(typeof registration?.component === 'function', 'registered component is not a function')

let rendered
try {
  rendered = registration.component({ sessionId: 'session-probe' })
} catch (cause) {
  failures.push(`first render threw: ${String(cause?.message ?? cause)}`)
}
check(rendered !== undefined && rendered !== null, 'first render returned nothing')

if (failures.length > 0) {
  console.error('CLIENT CHECK FAILED')
  for (const failure of failures) console.error(` - ${failure}`)
  process.exit(1)
}

console.log('CLIENT CHECK OK')
console.log(` id: ${String(spec?.id)}`)
console.log(` inject: ${JSON.stringify(module.inject)}`)
console.log(` slot: ${String(registration.options.name)} / ${String(registration.options.id)}`)
