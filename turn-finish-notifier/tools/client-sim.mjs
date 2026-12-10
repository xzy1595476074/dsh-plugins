/**
 * Client-half simulation: no browser, no Harness. It reproduces the reported
 * failure — the shell restoring the previously open Session after our jump —
 * and asserts that the hold loop puts the target back and acknowledges it.
 *
 * Run: node client-sim.mjs
 */
import { fileURLToPath, pathToFileURL } from 'node:url'
import { dirname, resolve } from 'node:path'

const HERE = dirname(fileURLToPath(import.meta.url))

const state = {
  current: 'session-old',
  opens: 0,
  acks: [],
  pending: { sessionId: 'session-target', nonce: 'nonce-1', at: Date.now() },
  acked: false,
}

const server = {
  fetch: async (url) => {
    const target = String(url)
    if (target.includes('ack=')) {
      const params = new URLSearchParams(target.split('?')[1] ?? '')
      state.acks.push(params.get('ack'))
      state.acked = true
      return { status: 204, json: async () => ({}) }
    }
    if (state.pending === null) return { status: 204, json: async () => ({}) }
    return { status: 200, json: async () => state.pending }
  },
}

let loaded = null
const timers = new Set()

globalThis.window = {
  __ModuleLoader__: { load: (definition) => { loaded = definition } },
  fetch: server.fetch,
  focus: () => {},
  setTimeout: (fn, ms, ...rest) => {
    const id = setTimeout(() => { timers.delete(id); fn(...rest) }, ms)
    timers.add(id)
    return id
  },
  setInterval: (fn, ms) => {
    const id = setInterval(fn, ms)
    timers.add(id)
    return id
  },
  clearInterval: (id) => { timers.delete(id); clearInterval(id) },
}

const workspace = {
  openSession (sessionId) {
    state.current = sessionId
    state.opens += 1
  },
  selection: { getSnapshot: () => ({ sessionId: state.current }) },
}

const ctx = {
  get: (name) => (name === 'uiWorkspace' ? workspace : undefined),
  effect: (fn) => {
    const dispose = fn()
    return () => { dispose?.() }
  },
}

await import(pathToFileURL(resolve(HERE, '..', 'client.js')).href)
if (loaded === null || typeof loaded.factory !== 'function') throw new Error('client module did not register')
const plugin = loaded.factory(() => { throw new Error('no requires expected') })
plugin.apply(ctx)

const wait = (ms) => new Promise((r) => setTimeout(r, ms))

// The shell finishes its own startup restoration well after our first attempt.
setTimeout(() => { state.current = 'session-old' }, 1300)

await wait(400)
console.log('after first poll ->', JSON.stringify({ current: state.current, opens: state.opens }))

await wait(1500)
console.log('after forced restore ->', JSON.stringify({ current: state.current, opens: state.opens }))

await wait(9000)
console.log('after hold window ->', JSON.stringify({ current: state.current, opens: state.opens, acks: state.acks, acked: state.acked }))

const ok = state.current === 'session-target' && state.acked && state.acks.includes('nonce-1')
console.log(ok ? 'PASS' : 'FAIL')
for (const id of timers) clearInterval(id)
process.exit(ok ? 0 : 1)
