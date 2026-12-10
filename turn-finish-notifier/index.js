/**
 * Turn-finish notifier.
 *
 * Watches the committed session log and, when a turn closes, raises a Windows
 * toast plus a taskbar flash for the Harness window. The signal is the durable
 * `turn/end` event, so it fires once per turn, after the answer is on disk,
 * and it keeps working while the page is minimized, in the background, or
 * closed entirely.
 *
 * Delivery is one `powershell.exe` process running `notify.ps1`; the process is
 * detached from the agent loop, so a slow or failing shell never delays the
 * conversation.
 *
 * Clicking the toast cannot reach the page directly, so the protocol handler
 * leaves a request file and the Client half polls `/turn-notifier/pending` for
 * it; this half owns that route and hands each request out once.
 */
import { spawn } from 'node:child_process'
import { appendFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const SCRIPT_PATH = join(HERE, 'notify.ps1')
const HANDLER_PATH = join(HERE, 'open-session.ps1')
const ICON_PATH = join(HERE, 'icon.png')

/** The URI scheme Windows calls when the user clicks one of our toasts. */
const SCHEME = 'dsh-turn-notifier'
/** Where the protocol handler records a click for the page to pick up. */
const PENDING_PATH = join(tmpdir(), 'dsh-turn-notifier', 'pending.json')
/** The path the Client half polls; forwarded unchanged by the desktop shell. */
const PENDING_ROUTE = '/turn-notifier/pending'
/** How long a click stays actionable; a page that boots slowly still finds it. */
const PENDING_TTL_MS = 120000


const STATUS_LABELS = {
  completed: '已完成',
  error: '出错',
  'max-tokens': '达到输出上限',
  blocked: '被阻断',
  aborted: '已中止',
  interrupted: '已中断',
  forked: '已分叉',
}

const DEFAULTS = {
  enabled: true,
  notifyOn: ['completed', 'error', 'max-tokens', 'blocked'],
  toast: true,
  sound: true,
  flashTaskbar: true,
  flashCount: 6,
  openSession: true,
  appId: 'com.deepseek.dsh',
  senderName: 'DeepSeek Harness',
  processName: 'DeepSeek Harness',
  includeSubagents: false,
  notifyOnQuestion: true,
  notifyOnApproval: true,
  stickyAttention: true,
  previewChars: 160,
  settleMs: 1500,
  traceFile: '',
}

/** Resolve the row's partial config against defaults, tolerating bad values. */
function resolveOptions (config) {
  const raw = config !== null && typeof config === 'object' ? config : {}
  const flag = (key) => (raw[key] === undefined ? DEFAULTS[key] : raw[key] === true)
  const text = (key, fallback) => {
    const value = raw[key]
    return typeof value === 'string' && value.length > 0 ? value : fallback
  }
  const count = (key, fallback, min, max) => {
    const value = Number(raw[key])
    if (!Number.isFinite(value)) return fallback
    return Math.min(max, Math.max(min, Math.trunc(value)))
  }
  const notifyOn = Array.isArray(raw.notifyOn)
    ? raw.notifyOn.filter((kind) => typeof kind === 'string')
    : DEFAULTS.notifyOn.slice()

  return {
    enabled: flag('enabled'),
    notifyOn,
    toast: flag('toast'),
    sound: flag('sound'),
    flashTaskbar: flag('flashTaskbar'),
    flashCount: count('flashCount', DEFAULTS.flashCount, 1, 60),
    openSession: flag('openSession'),
    appId: text('appId', DEFAULTS.appId),
    senderName: text('senderName', DEFAULTS.senderName),
    processName: text('processName', DEFAULTS.processName),
    includeSubagents: flag('includeSubagents'),
    notifyOnQuestion: flag('notifyOnQuestion'),
    notifyOnApproval: flag('notifyOnApproval'),
    stickyAttention: flag('stickyAttention'),
    previewChars: count('previewChars', DEFAULTS.previewChars, 0, 400),
    settleMs: count('settleMs', DEFAULTS.settleMs, 0, 30000),
    traceFile: text('traceFile', DEFAULTS.traceFile),
  }
}

/** Append one JSON line to the optional trace file; never throws. */
function trace (options, event, payload) {
  if (!options.traceFile) return
  try {
    appendFileSync(options.traceFile, JSON.stringify({ at: new Date().toISOString(), event, ...payload }) + '\n')
  } catch {
    // A trace sink must never break notification delivery.
  }
}

/** One line of assistant prose from the durable stream records of a message. */
function textOfStream (records) {
  if (!Array.isArray(records)) return ''
  let text = ''
  for (const record of records) {
    if (record !== null && typeof record === 'object' && record.type === 'text-chunks' && Array.isArray(record.texts)) {
      text += record.texts.join('')
    }
  }
  return text.trim()
}

/** Collapse whitespace and cut to `limit` UTF-16 units without splitting a word. */
function preview (text, limit) {
  if (!text || limit <= 0) return ''
  const flat = text.replace(/\s+/g, ' ').trim()
  if (flat.length <= limit) return flat
  return flat.slice(0, limit).replace(/[\s,，、;；:：.。]+$/, '') + '…'
}

function formatDuration (ms) {
  if (!Number.isFinite(ms) || ms < 1000) return ''
  const seconds = Math.round(ms / 1000)
  if (seconds < 60) return `${seconds} 秒`
  const minutes = Math.floor(seconds / 60)
  const rest = seconds % 60
  if (minutes < 60) return rest === 0 ? `${minutes} 分` : `${minutes} 分 ${rest} 秒`
  const hours = Math.floor(minutes / 60)
  return `${hours} 小时 ${minutes % 60} 分`
}

function formatClock (time) {
  const date = new Date(time)
  const pad = (value) => String(value).padStart(2, '0')
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`
}

/** Subagent sessions are noise for a completion alarm unless asked for. */
function isSubagent (session) {
  const header = session?.header
  if (header === null || typeof header !== 'object') return false
  return header.origin === 'subagent' || header.parentSession !== undefined
}

function titleOf (session) {
  const header = session?.header
  const cwd = header !== null && typeof header === 'object' && typeof header.cwd === 'string'
    ? header.cwd.split(/[\\/]+/).filter(Boolean).pop()
    : ''
  return cwd || 'DeepSeek Harness'
}

/** Stable short tag for one Session's attention notice; Windows tags cap at 16 characters. */
function tagOf (sessionId) {
  let hash = 5381
  for (let index = 0; index < sessionId.length; index += 1) {
    hash = ((hash * 33) ^ sessionId.charCodeAt(index)) >>> 0
  }
  return 'ask' + hash.toString(36)
}

/** Pick one localized string out of a `{ en, [locale]: string }` display record. */
function localized (record) {
  if (record === null || typeof record !== 'object') return ''
  const value = record.zh ?? record['zh-CN'] ?? record.en
  return typeof value === 'string' ? value : ''
}

/** Title and body for a pending user question, taken from its first item. */
function questionNotice (request, sessionTitle, limit) {
  const questions = Array.isArray(request?.questions) ? request.questions : []
  const first = questions[0]
  if (first === null || typeof first !== 'object') {
    return { title: `需要你选择：${sessionTitle}`, body: '有一项选择在等你处理' }
  }
  const heading = typeof first.header === 'string' && first.header.length > 0 ? `${first.header}：` : ''
  const ask = localized(first.intent?.display?.question) || String(first.question ?? '')
  const lines = [preview(`${heading}${ask}`, limit) || '有一项选择在等你处理']

  const labels = Array.isArray(first.options)
    ? first.options.map((option) => option?.label).filter((label) => typeof label === 'string' && label.length > 0)
    : []
  if (labels.length > 0) lines.push(preview(labels.join(' / '), limit))
  if (questions.length > 1) lines.push(`一共 ${questions.length} 个问题在等`)

  return { title: `需要你选择：${sessionTitle}`, body: lines.join('\n') }
}

/** Title and body for a pending approval request. */
function approvalNotice (request, sessionTitle, limit) {
  const tool = typeof request?.toolName === 'string' && request.toolName.length > 0 ? request.toolName : '工具调用'
  const reason = localized(request?.displayReason) || String(request?.reason ?? '')
  const lines = [`工具：${tool}`]
  if (reason.length > 0) lines.push(preview(reason, limit))
  return { title: `需要你批准：${sessionTitle}`, body: lines.join('\n') }
}

/** Run notify.ps1 once; resolves with the script's output, never rejects. */
function runNotifier (env) {
  return new Promise((resolve) => {
    let child
    try {
      child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', SCRIPT_PATH], {
        env: { ...process.env, ...env },
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
      })
    } catch (error) {
      resolve({ ok: false, output: String(error?.message ?? error) })
      return
    }

    let output = ''
    const guard = setTimeout(() => {
      try { child.kill() } catch { /* already gone */ }
    }, 20000)
    guard.unref?.()

    child.stdout?.on('data', (chunk) => { output += String(chunk) })
    child.stderr?.on('data', (chunk) => { output += String(chunk) })
    child.on('error', (error) => {
      clearTimeout(guard)
      resolve({ ok: false, output: String(error?.message ?? error) })
    })
    child.on('close', (code) => {
      clearTimeout(guard)
      const settled = output.includes('toast-ok') || output.includes('removed')
      resolve({ ok: code === 0 && settled, code, output: output.trim() })
    })
  })
}

export function apply (ctx, config) {
  const options = resolveOptions(config)
  if (!options.enabled) return
  if (process.platform !== 'win32') return

  const sessionTitle = ctx.get('sessionTitle')
  const sessions = ctx.get('sessions')

  /** Per-session turn bookkeeping, discarded when the session goes away. */
  const turns = new Map()
  const timers = new Map()

  const stateOf = (id) => {
    let state = turns.get(id)
    if (state === undefined) {
      state = { startedAt: 0, preview: '' }
      turns.set(id, state)
    }
    return state
  }

  const cancelTimer = (id) => {
    const timer = timers.get(id)
    if (timer !== undefined) {
      clearTimeout(timer)
      timers.delete(id)
    }
  }

  const forget = (id) => {
    cancelTimer(id)
    turns.delete(id)
  }

  ctx.effect(() => () => {
    for (const timer of timers.values()) clearTimeout(timer)
    timers.clear()
    turns.clear()
  })

  // A toast click is handled outside the page, so the handler records the
  // session on disk and the Client half polls here for it. The request stays
  // readable until the page acknowledges it, so a page that is still booting
  // (or reloads mid-jump) keeps getting the same target instead of losing it.
  const readPending = () => {
    try {
      const parsed = JSON.parse(readFileSync(PENDING_PATH, 'utf8'))
      if (parsed === null || typeof parsed !== 'object') return undefined
      const { sessionId, nonce, at } = parsed
      if (typeof sessionId !== 'string' || sessionId.length === 0) return undefined
      if (typeof nonce !== 'string' || typeof at !== 'number') return undefined
      if (Date.now() - at > PENDING_TTL_MS) return undefined
      return { sessionId, nonce, at }
    } catch {
      // No request yet, or a half-written one; either way there is nothing to hand out.
      return undefined
    }
  }

  const clearPending = () => {
    try {
      rmSync(PENDING_PATH, { force: true })
    } catch {
      // A vanished file is the same outcome we wanted.
    }
  }

  const answerPending = (request) => {
    let ack = ''
    let observable = ''
    try {
      const search = new URL(request.url).searchParams
      ack = search.get('ack') ?? ''
      observable = search.get('obs') ?? ''
    } catch {
      // A request without a parsable URL carries no acknowledgement.
    }

    if (ack.length > 0) {
      const pending = readPending()
      if (pending !== undefined && pending.nonce === ack) {
        clearPending()
        trace(options, 'acked', { sessionId: pending.sessionId, observed: observable === '1' })
      }
      return new Response(null, { status: 204 })
    }

    const pending = readPending()
    if (pending === undefined) return new Response(null, { status: 204 })
    trace(options, 'clicked', { sessionId: pending.sessionId })
    return new Response(JSON.stringify(pending), {
      status: 200,
      headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
    })
  }

  // The webserver can activate after this plugin, so sampling `ctx.get` once at
  // activation silently loses the route. An injected child plugin waits for the
  // service and re-registers whenever it comes back.
  const bindPendingRoute = (host) => {
    const server = host.webServer ?? host.get?.('webServer')
    if (server === undefined || typeof server.register !== 'function') {
      trace(options, 'route-failed', { message: 'webServer is missing' })
      return () => {}
    }
    try {
      return server.register({ kind: 'exact', path: PENDING_ROUTE, resource: answerPending })
    } catch (error) {
      trace(options, 'route-failed', { message: String(error?.message ?? error) })
      return () => {}
    }
  }

  if (typeof ctx.inject === 'function') {
    ctx.inject(['webServer'], (inner) => {
      inner.effect(() => bindPendingRoute(inner))
    })
  } else if (ctx.get('webServer') !== undefined) {
    ctx.effect(() => bindPendingRoute(ctx))
  }

  const resolveTitle = (session) => {
    try {
      const snapshot = sessionTitle?.get?.(session)
      if (snapshot !== null && typeof snapshot === 'object' && typeof snapshot.title === 'string' && snapshot.title.length > 0) {
        return snapshot.title
      }
    } catch {
      // A disposed or replaying session may not answer; fall through.
    }
    return titleOf(session)
  }

  /** Human line describing how the turn ended, and the answer's opening text. */
  const noteFor = (kind, reason, state) => {
    if (kind === 'error') {
      const message = reason?.error?.message ?? '未知错误'
      return preview(`错误：${message}`, options.previewChars)
    }
    if (kind === 'max-tokens') return '输出达到上限，本轮被截断'
    if (kind === 'blocked') return '本轮被阻断'
    const opening = preview(state.preview, options.previewChars)
    if (opening) return opening
    return kind === 'completed' ? '本轮没有文本输出' : (STATUS_LABELS[kind] ?? kind)
  }

  /**
   * One notification, whatever the reason: turn finished, question pending,
   * approval pending. `tag` lets a later call remove the same notice again;
   * `sticky` keeps it on screen and in the notification center.
   */
  const pushNotice = async ({ kind, sessionId, title, body, tag = '', sticky = false }) => {
    if (!options.toast && !options.flashTaskbar) return
    const env = {
      DSH_NOTIFY_TITLE: title,
      DSH_NOTIFY_BODY: body,
      DSH_NOTIFY_APPID: options.appId,
      DSH_NOTIFY_SENDER: options.senderName,
      DSH_NOTIFY_ICON: ICON_PATH,
      DSH_NOTIFY_PROCESS: options.processName,
      DSH_NOTIFY_SILENT: options.sound ? '0' : '1',
      DSH_NOTIFY_FLASH: options.flashTaskbar ? '1' : '0',
      DSH_NOTIFY_TOAST: options.toast ? '1' : '0',
      DSH_NOTIFY_FLASH_COUNT: String(options.flashCount),
      DSH_NOTIFY_SCHEME: options.openSession ? SCHEME : '',
      DSH_NOTIFY_HANDLER: HANDLER_PATH,
      DSH_NOTIFY_PENDING: PENDING_PATH,
      DSH_NOTIFY_LAUNCH: options.openSession ? `${SCHEME}:open?session=${encodeURIComponent(sessionId)}` : '',
      DSH_NOTIFY_SCENARIO: sticky ? 'reminder' : '',
      DSH_NOTIFY_TAG: tag,
      DSH_NOTIFY_MODE: 'show',
    }

    const result = await runNotifier(env)
    trace(options, 'delivered', { sessionId, kind, title, body, tag, ...result })
  }

  /** Take an attention notice back once the question or approval was answered. */
  const dropNotice = async (sessionId, tag) => {
    if (!options.toast || tag.length === 0) return
    const result = await runNotifier({
      DSH_NOTIFY_APPID: options.appId,
      DSH_NOTIFY_MODE: 'remove',
      DSH_NOTIFY_TAG: tag,
    })
    trace(options, 'withdrawn', { sessionId, tag, ...result })
  }

  const deliver = async (session, kind, turn) => {
    const label = STATUS_LABELS[kind] ?? kind
    const title = `${label}：${resolveTitle(session)}`

    const span = turn.endedAt - turn.startedAt
    const elapsed = turn.startedAt > 0 && span > 0 && span < 86400000 ? formatDuration(span) : ''
    const tail = [elapsed, formatClock(turn.endedAt)].filter(Boolean).join(' · ')

    const details = [turn.note]
    if (tail) details.push(tail)

    await pushNotice({
      kind,
      sessionId: String(session.id),
      title,
      body: details.join('\n'),
    })
  }

  const schedule = (session, kind, reason) => {
    const id = String(session.id)
    cancelTimer(id)
    const state = stateOf(id)
    const turn = {
      startedAt: state.startedAt,
      endedAt: Date.now(),
      note: noteFor(kind, reason, state),
    }
    const timer = setTimeout(() => {
      timers.delete(id)
      deliver(session, kind, turn).catch((error) => {
        trace(options, 'failed', { sessionId: id, message: String(error?.message ?? error) })
      })
    }, options.settleMs)
    timer.unref?.()
    timers.set(id, timer)
    trace(options, 'scheduled', { sessionId: id, kind, settleMs: options.settleMs })
  }

  ctx.on('session/event', (session, event) => {
    try {
      const id = String(session.id)
      switch (event?.type) {
        case 'turn/start':
          cancelTimer(id)
          stateOf(id).startedAt = event.time
          stateOf(id).preview = ''
          break
        case 'assistant/message':
          stateOf(id).preview = textOfStream(event.data?.stream)
          break
        case 'turn/end': {
          const reason = event.data?.reason
          const kind = reason?.kind ?? 'completed'
          if (!options.notifyOn.includes(kind)) return
          if (!options.includeSubagents && isSubagent(session)) return
          schedule(session, kind, reason)
          break
        }
        default:
          break
      }
    } catch (error) {
      trace(options, 'error', { message: String(error?.message ?? error) })
    }
  })

  ctx.on('session/disposed', (session) => {
    try {
      forget(String(session.id))
    } catch {
      // Nothing to clean up.
    }
  })

  /** The live Session behind an event's Agent, when the store still has it. */
  const sessionOfAgent = (agent) => {
    try {
      const id = agent?.id
      if (id === undefined || id === null) return undefined
      return sessions?.get?.(id)
    } catch {
      return undefined
    }
  }

  /**
   * Tell the user, exactly once, that a request is parked on them, and take
   * this Session's notice back when the request settles. The listener never
   * answers: it always delegates with `next()`.
   */
  const announceAttention = (kind, request, next) => {
    let sessionId = ''
    let tag = ''
    let shown
    try {
      const session = sessionOfAgent(request?.agent)
      const raw = request?.agent?.id ?? session?.id
      sessionId = raw === undefined || raw === null ? '' : String(raw)
      const skip = sessionId.length === 0 || (!options.includeSubagents && isSubagent(session))
      if (!skip) {
        const sessionLabel = resolveTitle(session)
        const notice = kind === 'question'
          ? questionNotice(request, sessionLabel, options.previewChars)
          : approvalNotice(request, sessionLabel, options.previewChars)
        tag = tagOf(sessionId)
        shown = pushNotice({
          kind,
          sessionId,
          title: notice.title,
          body: notice.body,
          tag,
          sticky: options.stickyAttention,
        }).catch((error) => trace(options, 'failed', { sessionId, message: String(error?.message ?? error) }))
      }
    } catch (error) {
      trace(options, 'error', { kind, message: String(error?.message ?? error) })
    }

    const settled = next()
    if (tag.length > 0 && settled !== null && typeof settled?.then === 'function') {
      // Wait for the toast to exist before taking it back, so a fast answer
      // cannot race the show and leave a stale notice behind.
      const withdraw = () => {
        void Promise.resolve(shown).finally(() => dropNotice(sessionId, tag).catch(() => {}))
      }
      settled.then(withdraw, withdraw)
    }
    return settled
  }

  // A pending question parks the turn: no `turn/end` will follow, so this is
  // the only moment at which the conversation can be reported as waiting.
  ctx.on('user-questions/request', (request, next) => {
    if (!options.notifyOnQuestion) return next()
    return announceAttention('question', request, next)
  })

  ctx.on('approval/request', (request, next) => {
    if (!options.notifyOnApproval) return next()
    return announceAttention('approval', request, next)
  })
}
