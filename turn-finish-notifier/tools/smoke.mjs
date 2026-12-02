/**
 * Wiring smoke test: drives the plugin with a fake Cordis context so the
 * turn-end, pending-question, and pending-approval paths can be checked
 * without a live Harness turn.
 */
import { readFileSync, rmSync } from 'node:fs'
import { apply } from '../index.js'

const TRACE = 'F:\\Downloads\\dsh-work\\turn-finish-notifier\\tools\\trace.jsonl'
rmSync(TRACE, { force: true })

const handlers = new Map()
const cleanups = []

const root = { id: 'session-1', header: { cwd: 'F:\\Downloads\\dsh-work' } }
const child = { id: 'session-2', header: { cwd: 'F:\\Downloads\\dsh-work', parentSession: 'session-1', origin: 'subagent' } }
const live = new Map([['session-1', root], ['session-2', child]])

const ctx = {
  get (name) {
    if (name === 'sessionTitle') return { get: (session) => ({ title: session?.id === 'session-1' ? '通话完成通知插件开发' : '子任务' }) }
    if (name === 'sessions') return { get: (id) => live.get(id) }
    return undefined
  },
  on (name, fn) {
    handlers.set(name, fn)
    return () => {}
  },
  effect (fn) {
    const cleanup = fn()
    if (typeof cleanup === 'function') cleanups.push(cleanup)
    return () => { cleanup?.() }
  },
}

apply(ctx, { settleMs: 40, traceFile: TRACE })

const emit = (session, event) => handlers.get('session/event')?.(session, event)
const waterfall = (name, request) => {
  let delegated = false
  const next = async () => { delegated = true; return { answers: [] } }
  const result = handlers.get(name)?.(request, next)
  return Promise.resolve(result).then(() => delegated)
}
const at = (ms, fn) => setTimeout(fn, ms)

// A: a real turn that answered text -> one completion notification
at(0, () => {
  const start = Date.now()
  emit(root, { type: 'turn/start', time: start - 74000 })
  emit(root, { type: 'assistant/message', data: { stream: [{ type: 'text-chunks', texts: ['插件装好了', '，这一轮结束后你会看到提醒。'] }] } })
  emit(root, { type: 'turn/end', data: { turn: 1, reason: { kind: 'completed' } } })
})

// B: a subagent turn must stay silent
at(300, () => {
  emit(child, { type: 'turn/start', time: Date.now() })
  emit(child, { type: 'turn/end', data: { turn: 1, reason: { kind: 'completed' } } })
})

// C: an auto-continued turn must not alert for its first round
at(400, () => {
  emit(root, { type: 'turn/start', time: Date.now() })
  emit(root, { type: 'turn/end', data: { turn: 2, reason: { kind: 'completed' } } })
})
at(430, () => {
  emit(root, { type: 'turn/start', time: Date.now() })
  emit(root, { type: 'turn/end', data: { turn: 3, reason: { kind: 'aborted', reason: { kind: 'user' } } } })
})

// D: an errored turn is reported with the failure message
at(600, () => {
  emit(root, { type: 'turn/end', data: { turn: 4, reason: { kind: 'error', error: { message: 'rate limited by provider', code: 'rate_limit' } } } })
})

// E: a pending question alerts, and its notice is withdrawn once answered
at(1200, () => {
  void waterfall('user-questions/request', {
    agent: { id: 'session-1' },
    questions: [{
      id: 'q1',
      header: '插件范围',
      question: '提醒要不要也覆盖子会话？',
      options: [{ label: '覆盖' }, { label: '不覆盖' }],
    }],
  }).then((delegated) => console.log('question delegated:', delegated))
})

// F: a pending approval alerts too
at(2000, () => {
  void waterfall('approval/request', {
    agent: { id: 'session-1' },
    toolName: 'bash',
    reason: 'rm -rf build/',
  }).then((delegated) => console.log('approval delegated:', delegated))
})

// G: a subagent question stays silent above the configured floor
at(2500, () => {
  void waterfall('user-questions/request', { agent: { id: 'session-2' }, questions: [{ id: 'q2', question: '子会话里的问题' }] })
})

at(5000, () => {
  const lines = readFileSync(TRACE, 'utf8').trim().split('\n').map((line) => JSON.parse(line))
  const byEvent = {}
  for (const line of lines) byEvent[line.event] = (byEvent[line.event] ?? 0) + 1
  console.log('events:', JSON.stringify(byEvent))
  for (const line of lines) {
    if (line.event === 'delivered') console.log('delivered ->', JSON.stringify({ kind: line.kind, sessionId: line.sessionId, title: line.title, body: line.body, tag: line.tag, ok: line.ok, output: line.output }))
    if (line.event === 'withdrawn') console.log('withdrawn ->', JSON.stringify({ tag: line.tag, ok: line.ok, output: line.output }))
  }
  for (const cleanup of cleanups) cleanup()
  process.exit(0)
})
