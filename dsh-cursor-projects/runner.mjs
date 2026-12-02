/**
 * One detached Cursor task runner.
 *
 * The host writes job.json, then spawns this file with Node and returns. This
 * process owns the cursor-agent child, appends its stream-json output to
 * events.jsonl, and writes result.md + meta.json when the run ends. It is
 * detached so an HTTP disconnect or a DSH restart does not kill the task.
 */
import { spawn } from 'node:child_process'
import { createWriteStream, existsSync, promises as fsp } from 'node:fs'
import path from 'node:path'

const jobPath = process.argv[2]
if (!jobPath) {
  process.stderr.write('usage: runner.mjs <job.json>\n')
  process.exit(2)
}

const job = JSON.parse((await fsp.readFile(jobPath, 'utf8')).replace(/^\uFEFF/, ''))
const {
  runId,
  workspace,
  runDir,
  taskDir,
  taskRelative,
  instruction,
  mode,
  model,
  force,
  timeoutMs,
  cli,
} = job

const metaPath = path.join(runDir, 'meta.json')
const eventsPath = path.join(runDir, 'events.jsonl')
const stderrPath = path.join(runDir, 'stderr.log')
const resultPath = path.join(runDir, 'result.md')
const cancelPath = path.join(runDir, 'cancel.requested')
const activePath = path.join(workspace, '.cursor-tasks', 'active.json')

const startedAt = new Date().toISOString()
let child = null
let cancelled = false
let timedOut = false
let exitCode = null
let exitSignal = null
let chatId = ''
let lastEventAt = ''
let resultText = ''
let partialText = ''
const assistantTexts = []
const toolCalls = []
const recentLines = []
let stdoutBuffer = ''
let stderrBuffer = ''

function nowIso() {
  return new Date().toISOString()
}

async function writeAtomic(file, text) {
  const tmp = `${file}.${process.pid}.tmp`
  await fsp.writeFile(tmp, text, 'utf8')
  await fsp.rename(tmp, file)
}

async function updateMeta(patch) {
  let current = {}
  try {
    current = JSON.parse(await fsp.readFile(metaPath, 'utf8'))
  } catch {
    current = {}
  }
  const next = { ...current, ...patch, updatedAt: nowIso() }
  await writeAtomic(metaPath, JSON.stringify(next, null, 2))
  return next
}

function textOf(value, depth = 0) {
  if (depth > 5 || value === null || value === undefined) return ''
  if (typeof value === 'string') return value
  if (Array.isArray(value)) {
    return value.map((item) => textOf(item, depth + 1)).filter(Boolean).join('\n')
  }
  if (typeof value !== 'object') return ''
  if (typeof value.text === 'string') return value.text
  if (typeof value.result === 'string') return value.result
  if (value.message) {
    const nested = textOf(value.message, depth + 1)
    if (nested) return nested
  }
  if (value.content) {
    const nested = textOf(value.content, depth + 1)
    if (nested) return nested
  }
  return ''
}

function findChatId(value, depth = 0) {
  if (depth > 5 || value === null || typeof value !== 'object') return ''
  for (const [key, item] of Object.entries(value)) {
    if (/^(chat_?id|session_?id|conversation_?id)$/i.test(key) && typeof item === 'string' && item.length > 0) {
      return item
    }
    if (item && typeof item === 'object') {
      const nested = findChatId(item, depth + 1)
      if (nested) return nested
    }
  }
  return ''
}

function addToolCall(name, input) {
  if (!name) return
  let rendered = ''
  try {
    rendered = typeof input === 'string' ? input : JSON.stringify(input ?? {})
  } catch {
    rendered = ''
  }
  rendered = rendered.slice(0, 1200)
  const key = `${name}\u0000${rendered}`
  if (toolCalls.some((item) => item.key === key)) return
  toolCalls.push({ key, name, input: rendered })
}

function ingest(event) {
  if (!event || typeof event !== 'object') return
  lastEventAt = nowIso()
  const found = findChatId(event)
  if (found && !chatId) chatId = found

  const type = String(event.type || event.kind || '')
  if (type === 'result') {
    const text = textOf(event.result ?? event.message ?? event)
    if (text) resultText = text
  }
  if (type === 'stream_partial_output' || type === 'text-delta' || type === 'text_delta') {
    const text = textOf(event.text ?? event.delta ?? event.content ?? '')
    if (text) partialText += text
  }

  const message = event.message && typeof event.message === 'object' ? event.message : event
  const content = Array.isArray(message.content) ? message.content : Array.isArray(event.content) ? event.content : null
  if (content) {
    for (const block of content) {
      if (!block || typeof block !== 'object') continue
      if (block.type === 'text' && typeof block.text === 'string') {
        assistantTexts.push(block.text)
      } else if (block.type === 'tool_use' || block.type === 'tool_call' || block.type === 'tool-call') {
        addToolCall(block.name || block.tool || 'tool', block.input ?? block.arguments ?? {})
      }
    }
  }
  if (type === 'tool_call' || type === 'tool-call') {
    addToolCall(event.name || event.tool || 'tool', event.input ?? event.arguments ?? {})
  }
  if (type === 'assistant' && typeof event.text === 'string') assistantTexts.push(event.text)
}

function cliArgs() {
  const args = ['-p', '--trust', '--workspace', workspace, '--output-format', 'stream-json', '--stream-partial-output']
  if (mode === 'plan' || mode === 'ask') args.push('--mode', mode)
  if (model) args.push('--model', model)
  if (force) args.push('--force')
  args.push(instruction)
  return args
}

function quoteCmd(value) {
  const text = String(value ?? '')
  if (!/[\s"&|<>^]/.test(text)) return text
  return `"${text.replace(/"/g, '\\"')}"`
}

function spawnCli() {
  const args = cliArgs()
  const options = {
    cwd: workspace,
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env },
  }
  if (cli.kind === 'node' || cli.kind === 'ps1') {
    return spawn(cli.command, [...(cli.prefix || []), ...args], options)
  }
  if (cli.kind === 'cmd') {
    return spawn(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', `"${cli.command}" ${args.map(quoteCmd).join(' ')}`], options)
  }
  return spawn(cli.command, args, { ...options, shell: true })
}

function killTree(pid) {
  if (!pid) return
  if (process.platform === 'win32') {
    try {
      spawn('taskkill', ['/PID', String(pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' })
    } catch {
      // ignore
    }
    return
  }
  try {
    process.kill(-pid, 'SIGTERM')
  } catch {
    try {
      process.kill(pid, 'SIGTERM')
    } catch {
      // ignore
    }
  }
}

async function readCursorResult() {
  try {
    return await fsp.readFile(path.join(taskDir, 'result.md'), 'utf8')
  } catch {
    return ''
  }
}

function buildResult(cursorResult, stderrTail) {
  const reply = resultText || assistantTexts.join('\n\n') || partialText
  const durationSeconds = Math.max(0, Math.round((Date.now() - new Date(startedAt).getTime()) / 1000))
  const sections = [
    `# Cursor task ${runId}`,
    '',
    `- State: **${cancelled ? 'cancelled' : timedOut ? 'error' : exitCode === 0 ? 'finished' : 'error'}**`,
    `- Exit code: ${exitCode === null ? '—' : exitCode}${exitSignal ? ` (signal ${exitSignal})` : ''}`,
    `- Workspace: \`${workspace}\``,
    `- Mode: ${mode}`,
    `- Model: ${model || '(CLI default)'}`,
    `- Chat id: ${chatId || '—'}`,
    `- Duration: ${durationSeconds}s`,
    `- Prompt: \`${taskRelative}/prompt.md\``,
  ]
  if (timedOut) sections.push('- Error: timed out')
  if (cancelled) sections.push('- Error: cancelled')
  if (!timedOut && !cancelled && exitCode !== 0) sections.push(`- Error: exit ${exitCode}`)
  sections.push('', '## Final reply', '', reply || '_No final assistant text was extracted. See events.jsonl._')
  if (toolCalls.length) {
    sections.push('', '## Tool calls')
    for (const call of toolCalls) {
      sections.push('', `### ${call.name}`, '', '```json', call.input, '```')
    }
  }
  if (cursorResult) {
    sections.push('', '## Result written by Cursor', '', cursorResult.slice(0, 120000))
  }
  if (stderrTail) {
    sections.push('', '## Error output', '', '```text', stderrTail.slice(-8000), '```')
  }
  return sections.join('\n')
}

async function finish() {
  clearInterval(cancelTimer)
  clearTimeout(timeoutTimer)
  if (stdoutBuffer.trim()) {
    const line = stdoutBuffer.trim()
    stdoutBuffer = ''
    try {
      ingest(JSON.parse(line))
    } catch {
      // non-JSON trailing output
    }
  }
  const cursorResult = await readCursorResult()
  const result = buildResult(cursorResult, stderrBuffer.trim())
  await writeAtomic(resultPath, result)
  const state = cancelled ? 'cancelled' : timedOut ? 'error' : exitCode === 0 ? 'finished' : 'error'
  const error = timedOut ? 'timeout' : cancelled ? 'cancelled' : exitCode === 0 ? '' : `exit ${exitCode ?? 'unknown'}`
  await updateMeta({
    state,
    exitCode,
    signal: exitSignal,
    endedAt: nowIso(),
    chatId,
    resultPath,
    resultBytes: Buffer.byteLength(result, 'utf8'),
    logPath: eventsPath,
    stderrPath,
    error,
    lastEventAt,
    lastLine: recentLines[recentLines.length - 1] || '',
  })
  try {
    const active = JSON.parse(await fsp.readFile(activePath, 'utf8'))
    if (active.runId === runId) await fsp.unlink(activePath)
  } catch {
    // already gone or belongs to another run
  }
  process.exit(0)
}

await updateMeta({ state: 'running', startedAt, pid: process.pid, chatId: '' })
try {
  await fsp.writeFile(activePath, JSON.stringify({ runId, pid: process.pid, startedAt, updatedAt: nowIso() }, null, 2), 'utf8')
} catch {
  // the runner still owns the run; the lock is only a fast path
}

const eventsOut = createWriteStream(eventsPath, { flags: 'a' })
const stderrOut = createWriteStream(stderrPath, { flags: 'a' })

try {
  child = spawnCli()
} catch (error) {
  await updateMeta({ state: 'error', error: String(error?.message || error), endedAt: nowIso() })
  process.exit(1)
}
if (!child || !child.pid) {
  await updateMeta({ state: 'error', error: 'spawn_failed', endedAt: nowIso() })
  process.exit(1)
}
await updateMeta({ cliPid: child.pid })

child.stdout?.setEncoding('utf8')
child.stderr?.setEncoding('utf8')
child.stdout?.on('data', (chunk) => {
  eventsOut.write(chunk)
  stdoutBuffer += chunk
  let index
  while ((index = stdoutBuffer.indexOf('\n')) >= 0) {
    const line = stdoutBuffer.slice(0, index)
    stdoutBuffer = stdoutBuffer.slice(index + 1)
    if (!line.trim()) continue
    recentLines.push(line.slice(0, 2000))
    if (recentLines.length > 200) recentLines.shift()
    try {
      ingest(JSON.parse(line))
    } catch {
      // keep raw output; extraction can still use the final result event
    }
  }
})
child.stderr?.on('data', (chunk) => {
  stderrOut.write(chunk)
  stderrBuffer += chunk
  if (stderrBuffer.length > 200000) stderrBuffer = stderrBuffer.slice(-100000)
})
child.on('error', (error) => {
  stderrOut.write(`runner: ${String(error?.message || error)}\n`)
  exitCode = null
})
child.on('close', async (code, signal) => {
  exitCode = code
  exitSignal = signal || null
  eventsOut.end()
  stderrOut.end()
  await finish()
})

const cancelTimer = setInterval(() => {
  if (!existsSync(cancelPath)) return
  if (cancelled) return
  cancelled = true
  killTree(child?.pid)
}, 700)
const timeoutTimer = setTimeout(() => {
  if (cancelled) return
  timedOut = true
  killTree(child?.pid)
}, Math.max(60000, Math.min(Number(timeoutMs) || 7200000, 14400000)))
