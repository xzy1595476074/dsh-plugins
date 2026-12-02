/**
 * Turn visibility — Host half.
 *
 * DSH's session log is append-only and its turns cannot be removed from it.
 * What a reader can do is stop showing a turn. This half stores which turns
 * are hidden, one small sidecar file outside the session log:
 *
 *   <DSH_HOME>/turn-visibility/sessions.json
 *     { "version": 1, "sessions": { "<sessionId>": [3, 5] } }
 *
 * Nothing in a session is written, so hiding is fully reversible: deleting a
 * number from that file (or turning the plugin off) makes the turn visible
 * again. The model still receives hidden turns in its context; this plugin
 * only changes what the Web page draws.
 *
 * Two authenticated routes serve the Client half:
 *   GET  /api/turn-visibility/state  → every session's hidden turns
 *   POST /api/turn-visibility/set    → hide or reveal one turn
 */
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'

const STATE_ROUTE = '/api/turn-visibility/state'
const SET_ROUTE = '/api/turn-visibility/set'

/** A Session id is a plain string; this shape keeps it a safe attribute value. */
const SESSION_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,199}$/

/** Turns are small positive integers; a larger value is a bug, not a turn. */
const MAX_TURN = 1_000_000

/** `{ version, sessions }` behind the plugin, or `{}` when it does not exist yet. */
function emptyState () {
  return {}
}

/**
 * Normalize one recorded turn list: positive-ish integers, unique, ascending.
 * @param raw - value read from disk or a request.
 * @returns the normalized list.
 */
export function normalizeTurns (raw) {
  if (!Array.isArray(raw)) return []
  const seen = new Set()
  for (const value of raw) {
    if (!Number.isSafeInteger(value) || value < 0 || value > MAX_TURN) continue
    seen.add(value)
  }
  return [...seen].sort((left, right) => left - right)
}

/**
 * Read the sidecar file.
 * @param file - absolute path.
 * @returns session ids mapped to hidden turns; missing file yields `{}`.
 * @throws when the file exists but cannot be parsed (caller reports it).
 */
export async function readState (file) {
  let text
  try {
    text = await readFile(file, 'utf8')
  } catch (error) {
    if (error !== null && typeof error === 'object' && error.code === 'ENOENT') return emptyState()
    throw error
  }
  let parsed
  try {
    parsed = JSON.parse(text)
  } catch (error) {
    throw new Error(`turn-visibility: '${file}' is not valid JSON: ${error instanceof Error ? error.message : String(error)}`)
  }
  const sessions = emptyState()
  const raw = parsed !== null && typeof parsed === 'object' && parsed.sessions !== null
    && typeof parsed.sessions === 'object' ? parsed.sessions : {}
  for (const [sessionId, turns] of Object.entries(raw)) {
    if (!SESSION_ID.test(sessionId)) continue
    const clean = normalizeTurns(turns)
    if (clean.length > 0) sessions[sessionId] = clean
  }
  return sessions
}

/**
 * Replace the sidecar file atomically (write, then rename over the old file).
 * @param file - absolute path.
 * @param sessions - the complete state to store.
 */
export async function writeState (file, sessions) {
  await mkdir(dirname(file), { recursive: true })
  const temp = `${file}.tmp`
  await writeFile(temp, `${JSON.stringify({ version: 1, sessions }, null, 2)}\n`, 'utf8')
  await rename(temp, file)
}

/**
 * Hide or reveal one turn in a state value.
 * @param sessions - current state.
 * @param sessionId - owning session.
 * @param turn - turn number.
 * @param hidden - target visibility.
 * @returns the new state, or the same object when nothing changes.
 */
export function applyVisibility (sessions, sessionId, turn, hidden) {
  const current = sessions[sessionId] ?? []
  const had = current.includes(turn)
  if (hidden === had) return sessions
  const turns = hidden
    ? normalizeTurns([...current, turn])
    : current.filter(value => value !== turn)
  const next = { ...sessions }
  if (turns.length === 0) delete next[sessionId]
  else next[sessionId] = turns
  return next
}

/** JSON response with no caching. */
function json (status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  })
}

/** `code` lets the Client half show a localized sentence; `message` is the fallback. */
function fail (status, code, message) {
  return json(status, { ok: false, code, message })
}

/** Default sidecar path under the Harness home directory. */
export function defaultStatePath () {
  const home = process.env.DSH_HOME !== undefined && process.env.DSH_HOME !== ''
    ? process.env.DSH_HOME
    : join(homedir(), '.dsh')
  return join(home, 'turn-visibility', 'sessions.json')
}

/**
 * Build the two route handlers. They depend on a file path, not on Cordis, so
 * they can be exercised without a running Harness.
 * @param options - sidecar path override, for tests.
 * @returns route handlers and the shared write chain.
 */
export function createHandlers (options = {}) {
  const file = options.statePath ?? defaultStatePath()
  let chain = Promise.resolve()

  /** Serialize read-modify-write so two clicks cannot lose each other. */
  const serialize = (operation) => {
    const run = chain.then(operation, operation)
    chain = run.then(() => undefined, () => undefined)
    return run
  }

  return {
    async state () {
      try {
        return json(200, { ok: true, sessions: await readState(file) })
      } catch (error) {
        return fail(500, 'failed', error instanceof Error ? error.message : String(error))
      }
    },

    async set (request) {
      let body
      try {
        body = await request.json()
      } catch {
        return fail(400, 'bad-request', 'the request body is not valid JSON')
      }
      const sessionId = body !== null && typeof body === 'object' && typeof body.sessionId === 'string'
        ? body.sessionId.trim()
        : ''
      const turn = body !== null && typeof body === 'object' ? body.turn : undefined
      const hidden = body !== null && typeof body === 'object' ? body.hidden : undefined
      if (!SESSION_ID.test(sessionId)) return fail(400, 'bad-request', 'sessionId is not a valid session id')
      if (!Number.isSafeInteger(turn) || turn < 0 || turn > MAX_TURN) {
        return fail(400, 'bad-request', 'turn must be a non-negative integer')
      }
      if (typeof hidden !== 'boolean') return fail(400, 'bad-request', 'hidden must be a boolean')

      try {
        const sessions = await serialize(async () => {
          const current = await readState(file)
          const next = applyVisibility(current, sessionId, turn, hidden)
          if (next !== current) await writeState(file, next)
          return next
        })
        return json(200, { ok: true, sessionId, turns: sessions[sessionId] ?? [] })
      } catch (error) {
        return fail(500, 'failed', error instanceof Error ? error.message : String(error))
      }
    },
  }
}

/**
 * Register the routes.
 * @param ctx - Host plugin context.
 * @param config - the row's `config`; `enabled: false` turns the plugin off.
 */
export function apply (ctx, config) {
  const settings = config !== null && typeof config === 'object' ? config : {}
  if (settings.enabled === false) return

  const handlers = createHandlers()
  ctx.inject(['connection'], (child) => {
    const connection = child.connection
    if (connection === undefined || connection === null || typeof connection.fetch?.register !== 'function') return
    child.effect(() => connection.fetch.register({
      path: STATE_ROUTE,
      methods: ['GET'],
      requestBody: 'buffered',
      fetch: () => handlers.state(),
    }), 'turn-visibility: state route')
    child.effect(() => connection.fetch.register({
      path: SET_ROUTE,
      methods: ['POST'],
      requestBody: 'buffered',
      fetch: request => handlers.set(request),
    }), 'turn-visibility: set route')
  })
}
