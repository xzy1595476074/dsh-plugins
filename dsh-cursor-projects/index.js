/**
 * dsh-cursor-projects — host half.
 *
 * Two jobs:
 *  1. browse the local Cursor project store and its agent transcripts;
 *  2. submit long tasks to the local Cursor CLI as durable, detached runs.
 *
 * A run writes prompt.md under <workspace>/.cursor-tasks/<runId>/, passes only a
 * short instruction on the command line, and keeps events/result/meta in
 * %LOCALAPPDATA%/dsh-cursor-projects/runs/<runId>/ so the HTTP caller can
 * disconnect and the result can be read later.
 */
import { spawn } from 'node:child_process'
import { existsSync, promises as fsp, readdirSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const name = 'dsh-cursor-projects'
export const inject = ['webServer', 'tools']

const VERSION = '0.2.0'
const ROUTE = '/plugins/dsh-cursor-projects/api'
const PLUGIN_DIR = path.dirname(fileURLToPath(import.meta.url))
const RUNNER_PATH = path.join(PLUGIN_DIR, 'runner.mjs')
const TASKS_DIR = '.cursor-tasks'
const HOME = os.homedir()
const PROJECTS_DIR = path.join(HOME, '.cursor', 'projects')
const LOCAL_APP_DATA = process.env.LOCALAPPDATA || path.join(HOME, 'AppData', 'Local')
const STATE_DIR = path.join(LOCAL_APP_DATA, 'dsh-cursor-projects')
const STATE_FILE = path.join(STATE_DIR, 'state.json')
const RUNS_ROOT = path.join(STATE_DIR, 'runs')

let projectsCache = null
let projectsCacheAt = 0
let globalPathsCache = null
let globalPathsCacheAt = 0
let createChain = Promise.resolve()

/* ------------------------------------------------------------------ state */

function defaultState() {
  return { paths: {}, chats: {}, workspaces: {}, trusted: [], updatedAt: 0 }
}

async function loadState() {
  try {
    const data = JSON.parse(await fsp.readFile(STATE_FILE, 'utf8'))
    return {
      paths: data && typeof data.paths === 'object' && data.paths ? data.paths : {},
      chats: data && typeof data.chats === 'object' && data.chats ? data.chats : {},
      workspaces: data && typeof data.workspaces === 'object' && data.workspaces ? data.workspaces : {},
      trusted: Array.isArray(data?.trusted) ? data.trusted.filter((item) => typeof item === 'string') : [],
      updatedAt: Number(data?.updatedAt) || 0,
    }
  } catch {
    return defaultState()
  }
}

async function saveState(state) {
  await fsp.mkdir(STATE_DIR, { recursive: true })
  state.updatedAt = Date.now()
  const tmp = `${STATE_FILE}.${process.pid}.tmp`
  await fsp.writeFile(tmp, JSON.stringify(state, null, 2), 'utf8')
  await fsp.rename(tmp, STATE_FILE)
}

/* ------------------------------------------------------------- path logic */

function normalizeWindowsPath(input) {
  let value = String(input || '').trim().replace(/\//g, '\\')
  value = value.replace(/^["']+|["']+$/g, '').trim()
  return value.replace(/\\+$/, '')
}

function pathKey(input) {
  const normalized = path.normalize(path.resolve(normalizeWindowsPath(input)))
  return normalized.replace(/[\\/]+$/, '').toLowerCase()
}

function samePath(left, right) {
  if (!left || !right) return false
  return pathKey(left) === pathKey(right)
}

function encodePath(input) {
  let value = normalizeWindowsPath(input)
  value = value.replace(/^([A-Za-z]):\\?/, (_, drive) => `${drive.toLowerCase()}-`)
  return value.replace(/\\/g, '-').replace(/\s+/g, '-')
}

function prefixesOf(input) {
  const parts = normalizeWindowsPath(input).split('\\').filter(Boolean)
  const out = []
  for (let index = 1; index <= parts.length; index += 1) out.push(parts.slice(0, index).join('\\'))
  return out
}

function commonDirectory(paths) {
  if (!paths.length) return ''
  const split = (value) => normalizeWindowsPath(value).split('\\').filter(Boolean)
  let prefix = split(paths[0])
  for (const candidate of paths.slice(1)) {
    const parts = split(candidate)
    let index = 0
    while (index < prefix.length && index < parts.length && prefix[index].toLowerCase() === parts[index].toLowerCase()) index += 1
    prefix = prefix.slice(0, index)
  }
  if (!prefix.length) return ''
  const joined = prefix.join('\\')
  return /^[A-Za-z]:$/.test(joined) ? `${joined}\\` : joined
}

function collectPathStrings(value, out) {
  if (typeof value === 'string') {
    const re = /([A-Za-z]:[\\/][^"'\r\n\t<>|]+)/g
    let match
    while ((match = re.exec(value)) !== null) {
      const candidate = normalizeWindowsPath(match[1].replace(/[.,;:)\]}]+$/, ''))
      if (candidate && !/\\\.cursor\\|\\AppData\\|\\node_modules\\/i.test(candidate)) out.push(candidate)
    }
    return
  }
  if (Array.isArray(value)) {
    for (const item of value) collectPathStrings(item, out)
    return
  }
  if (value && typeof value === 'object') {
    for (const item of Object.values(value)) collectPathStrings(item, out)
  }
}

async function globalPathCandidates() {
  if (globalPathsCache && Date.now() - globalPathsCacheAt < 60000) return globalPathsCache
  const paths = []
  try {
    const state = JSON.parse(await fsp.readFile(path.join(HOME, '.cursor', 'ide_state.json'), 'utf8'))
    for (const file of state.recentlyViewedFiles || []) {
      if (typeof file?.absolutePath === 'string') paths.push(normalizeWindowsPath(file.absolutePath))
    }
  } catch {
    // no IDE state
  }
  try {
    const state = JSON.parse(await fsp.readFile(path.join(HOME, '.cursor', 'agent-cli-state.json'), 'utf8'))
    for (const name of Object.keys(state.workerIdsByDisplayName || {})) {
      const match = name.match(/^(.*?) @ /)
      if (match) paths.push(normalizeWindowsPath(match[1]))
    }
  } catch {
    // no CLI state
  }
  globalPathsCache = paths
  globalPathsCacheAt = Date.now()
  return paths
}

async function deriveWorkspacePath(projectDir, encodedName) {
  const candidates = []
  try {
    const terminalDir = path.join(projectDir, 'terminals')
    const files = await fsp.readdir(terminalDir)
    for (const file of files.slice(0, 20)) {
      const text = await fsp.readFile(path.join(terminalDir, file), 'utf8')
      const lines = text.split(/\r?\n/)
      for (let index = 0; index < lines.length; index += 1) {
        const match = lines[index].match(/^cwd:\s*(?:\|\s*)?(.*)$/)
        if (!match) continue
        const sameLine = normalizeWindowsPath(match[1])
        if (sameLine) candidates.push(sameLine)
        else if (lines[index + 1] && lines[index + 1].trim()) candidates.push(normalizeWindowsPath(lines[index + 1]))
      }
    }
  } catch {
    // no terminal snapshots
  }
  if (!candidates.length) {
    try {
      const transcriptDir = path.join(projectDir, 'agent-transcripts')
      const entries = await fsp.readdir(transcriptDir, { withFileTypes: true })
      const first = entries.find(isSessionEntry)
      if (first) {
        const file = await sessionFile(transcriptDir, first.name)
        if (file) {
          const text = (await fsp.readFile(file, 'utf8')).slice(0, 262144)
          for (const line of text.split(/\r?\n/)) {
            if (!line.trim()) continue
            try {
              collectPathStrings(JSON.parse(line), candidates)
            } catch {
              // ignore malformed line
            }
          }
        }
      }
    } catch {
      // no transcripts
    }
  }
  for (const candidate of await globalPathCandidates()) candidates.push(candidate)

  const target = String(encodedName || '').toLowerCase()
  let best = ''
  for (const candidate of candidates) {
    for (const prefix of prefixesOf(candidate)) {
      if (encodePath(prefix).toLowerCase() !== target) continue
      if (prefix.length > best.length) best = prefix
    }
  }
  if (best) return normalizeWindowsPath(best)

  const dirs = candidates.map((candidate) => {
    try {
      const normalized = normalizeWindowsPath(candidate)
      return path.extname(normalized) ? path.dirname(normalized) : normalized
    } catch {
      return ''
    }
  }).filter(Boolean)
  return commonDirectory(dirs)
}

/* ---------------------------------------------------------------- sessions */

async function sessionFile(transcriptDir, sessionId) {
  const dir = path.join(transcriptDir, sessionId)
  try {
    const stat = await fsp.stat(dir)
    if (stat.isDirectory()) {
      const preferred = path.join(dir, `${sessionId}.jsonl`)
      if (existsSync(preferred)) return preferred
      const entries = await fsp.readdir(dir, { withFileTypes: true })
      const file = entries.find((entry) => entry.isFile())
      if (file) return path.join(dir, file.name)
    } else if (stat.isFile()) {
      return sessionId.endsWith('.jsonl') ? dir : null
    }
  } catch {
    // try flat layouts below
  }
  const withExtension = path.join(transcriptDir, `${sessionId}.jsonl`)
  if (existsSync(withExtension)) return withExtension
  const bare = path.join(transcriptDir, sessionId)
  if (existsSync(bare)) {
    const stat = await fsp.stat(bare).catch(() => null)
    if (stat?.isFile()) return bare
  }
  return null
}

function isSessionEntry(entry) {
  return entry.isDirectory() || (entry.isFile() && entry.name.endsWith('.jsonl'))
}

function stripUserTags(text) {
  return String(text || '')
    .replace(/<timestamp>[\s\S]*?<\/timestamp>/gi, ' ')
    .replace(/<\/?user_query>/gi, '')
    .trim()
}

function cleanTitle(text) {
  return stripUserTags(text)
    .replace(/<[^>\n]{0,80}>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function textOfContent(content) {
  if (typeof content === 'string') return content
  if (Array.isArray(content)) {
    return content
      .map((part) => {
        if (typeof part === 'string') return part
        if (part && part.type === 'text') return String(part.text ?? '')
        return ''
      })
      .filter(Boolean)
      .join('\n')
  }
  return ''
}

function titleFromTranscriptText(text) {
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue
    try {
      const record = JSON.parse(line)
      if (record.role !== 'user') continue
      const content = record.message?.content ?? record.content
      const value = cleanTitle(textOfContent(content))
      if (value) return value.slice(0, 120)
    } catch {
      // ignore
    }
  }
  return ''
}

function parseTranscript(text) {
  const messages = []
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue
    let record
    try {
      record = JSON.parse(line)
    } catch {
      continue
    }
    const role = record.role || record.type || 'unknown'
    const content = record.message?.content ?? record.content ?? []
    const parts = []
    if (typeof content === 'string') {
      const value = role === 'user' ? stripUserTags(content) : content
      parts.push({ type: 'text', text: value.slice(0, 12000) })
    } else if (Array.isArray(content)) {
      for (const block of content) {
        if (typeof block === 'string') {
          parts.push({ type: 'text', text: block.slice(0, 12000) })
          continue
        }
        if (!block || typeof block !== 'object') continue
        if (block.type === 'text') {
          const raw = String(block.text ?? '')
          parts.push({ type: 'text', text: (role === 'user' ? stripUserTags(raw) : raw).slice(0, 12000) })
        } else if (block.type === 'tool_use') {
          let input = ''
          try {
            input = JSON.stringify(block.input ?? {}).slice(0, 4000)
          } catch {
            input = ''
          }
          parts.push({ type: 'tool', name: String(block.name ?? 'tool'), input })
        } else if (block.type === 'tool_result') {
          parts.push({ type: 'result', text: textOfContent(block.content).slice(0, 4000) })
        } else {
          parts.push({ type: 'other', label: String(block.type ?? 'block') })
        }
      }
    }
    if (!parts.length) continue
    messages.push({ role: String(role), parts })
    if (messages.length >= 600) break
  }
  return messages
}

/* ---------------------------------------------------------------- projects */

async function scanCursorProjects(state) {
  let entries = []
  try {
    entries = await fsp.readdir(PROJECTS_DIR, { withFileTypes: true })
  } catch {
    return []
  }
  const projects = []
  for (const entry of entries) {
    if (!entry.isDirectory()) continue
    const projectDir = path.join(PROJECTS_DIR, entry.name)
    const transcriptDir = path.join(projectDir, 'agent-transcripts')
    let sessionEntries = []
    try {
      sessionEntries = (await fsp.readdir(transcriptDir, { withFileTypes: true })).filter(isSessionEntry)
    } catch {
      continue
    }
    if (!sessionEntries.length) continue

    let latest = 0
    let sessions = 0
    for (const sessionEntry of sessionEntries) {
      try {
        const file = await sessionFile(transcriptDir, sessionEntry.name)
        if (!file) continue
        sessions += 1
        const stat = await fsp.stat(file)
        if (stat.mtimeMs > latest) latest = stat.mtimeMs
      } catch {
        // ignore one unreadable session
      }
    }
    if (!sessions) continue

    let workspace = typeof state.paths[entry.name] === 'string' ? normalizeWindowsPath(state.paths[entry.name]) : ''
    if (!workspace) workspace = await deriveWorkspacePath(projectDir, entry.name)
    const display = workspace ? path.basename(workspace) || workspace : entry.name
    projects.push({
      id: entry.name,
      name: display,
      path: workspace,
      sessions,
      updatedAt: latest,
      exists: workspace ? existsSync(workspace) : false,
      source: 'cursor',
    })
  }
  projects.sort((left, right) => right.updatedAt - left.updatedAt)
  return projects
}

async function listProjects(force = false) {
  const state = await loadState()
  if (!force && projectsCache && Date.now() - projectsCacheAt < 15000) return withTrust(projectsCache, state)
  const scanned = await scanCursorProjects(state)
  projectsCache = mergeProjects(scanned, state)
  projectsCacheAt = Date.now()
  return withTrust(projectsCache, state)
}

function mergeProjects(scanned, state) {
  const byPath = new Map()
  const merged = []
  for (const project of scanned) {
    if (project.path) byPath.set(pathKey(project.path), project)
    merged.push(project)
  }
  for (const workspace of Object.values(state.workspaces || {})) {
    if (!workspace || typeof workspace.path !== 'string') continue
    const key = pathKey(workspace.path)
    const existing = byPath.get(key)
    if (existing) {
      existing.registered = true
      continue
    }
    const project = {
      id: `ws-${hashPath(workspace.path)}`,
      name: workspace.title || path.basename(workspace.path) || workspace.path,
      path: normalizeWindowsPath(workspace.path),
      sessions: 0,
      updatedAt: Number(workspace.addedAt) || 0,
      exists: existsSync(workspace.path),
      source: 'workspace',
      registered: true,
    }
    byPath.set(key, project)
    merged.push(project)
  }
  merged.sort((left, right) => (right.updatedAt || 0) - (left.updatedAt || 0))
  return merged
}

function withTrust(projects, state) {
  return projects.map((project) => ({
    ...project,
    trusted: Boolean(project.path && state.trusted.some((item) => samePath(item, project.path))),
  }))
}

function hashPath(value) {
  let hash = 2166136261
  const text = pathKey(value)
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index)
    hash = Math.imul(hash, 16777619)
  }
  return (hash >>> 0).toString(16).padStart(8, '0')
}

async function getProject(projectId) {
  const projects = await listProjects()
  return projects.find((project) => project.id === projectId) || null
}

async function registerWorkspace(input) {
  const workspace = normalizeWindowsPath(input)
  if (!workspace) throw httpError(400, 'workspace_required')
  const absolute = path.isAbsolute(workspace) ? workspace : path.resolve(workspace)
  let stat
  try {
    stat = await fsp.stat(absolute)
  } catch {
    throw httpError(400, 'workspace_not_found')
  }
  if (!stat.isDirectory()) throw httpError(400, 'workspace_not_directory')
  const state = await loadState()
  const key = pathKey(absolute)
  const existing = state.workspaces[key]
  if (!existing) {
    state.workspaces[key] = { path: absolute, title: path.basename(absolute) || absolute, addedAt: Date.now() }
    await saveState(state)
    projectsCache = null
  }
  return (await listProjects(true)).find((project) => project.path && samePath(project.path, absolute)) || {
    id: `ws-${hashPath(absolute)}`,
    name: path.basename(absolute) || absolute,
    path: absolute,
    sessions: 0,
    updatedAt: Date.now(),
    exists: true,
    source: 'workspace',
    registered: true,
    trusted: state.trusted.some((item) => samePath(item, absolute)),
  }
}

async function setTrusted(input, trusted) {
  const workspace = normalizeWindowsPath(input)
  if (!workspace) throw httpError(400, 'workspace_required')
  const absolute = path.isAbsolute(workspace) ? workspace : path.resolve(workspace)
  const state = await loadState()
  const key = pathKey(absolute)
  if (trusted) {
    if (!state.trusted.some((item) => samePath(item, absolute))) state.trusted.push(absolute)
  } else {
    state.trusted = state.trusted.filter((item) => !samePath(item, absolute))
  }
  if (!state.workspaces[key]) {
    state.workspaces[key] = { path: absolute, title: path.basename(absolute) || absolute, addedAt: Date.now() }
  }
  await saveState(state)
  projectsCache = null
  return { path: absolute, trusted: Boolean(trusted) }
}

async function listSessions(project) {
  const transcriptDir = path.join(PROJECTS_DIR, project.id, 'agent-transcripts')
  const entries = await fsp.readdir(transcriptDir, { withFileTypes: true })
  const sessions = []
  for (const entry of entries) {
    if (!isSessionEntry(entry)) continue
    const full = await sessionFile(transcriptDir, entry.name)
    if (!full) continue
    const stat = await fsp.stat(full)
    let title = ''
    try {
      const handle = await fsp.open(full, 'r')
      try {
        const buffer = Buffer.alloc(Math.min(8192, stat.size))
        const read = await handle.read(buffer, 0, buffer.length, 0)
        title = titleFromTranscriptText(buffer.subarray(0, read.bytesRead).toString('utf8'))
      } finally {
        await handle.close()
      }
    } catch {
      // ignore
    }
    const id = entry.name.replace(/\.jsonl$/, '')
    sessions.push({ id, title: title || id, updatedAt: stat.mtimeMs, bytes: stat.size })
  }
  sessions.sort((left, right) => right.updatedAt - left.updatedAt)
  return sessions
}

async function readSession(project, sessionId) {
  const safe = path.basename(String(sessionId || ''))
  if (!/^[A-Za-z0-9._-]+$/.test(safe)) throw httpError(400, 'invalid_session')
  const transcriptDir = path.join(PROJECTS_DIR, project.id, 'agent-transcripts')
  const file = await sessionFile(transcriptDir, safe)
  if (!file) throw httpError(404, 'unknown_session')
  const stat = await fsp.stat(file)
  const text = await fsp.readFile(file, 'utf8')
  return {
    id: safe,
    title: titleFromTranscriptText(text) || safe,
    updatedAt: stat.mtimeMs,
    bytes: stat.size,
    messages: parseTranscript(text),
  }
}

/* -------------------------------------------------------------------- CLI */

function findCursorAgent() {
  const localDir = path.join(LOCAL_APP_DATA, 'cursor-agent')
  const versionsDir = path.join(localDir, 'versions')
  try {
    if (existsSync(versionsDir)) {
      const versions = readdirSync(versionsDir)
        .filter((name) => existsSync(path.join(versionsDir, name, 'index.js')) && existsSync(path.join(versionsDir, name, 'node.exe')))
        .sort()
        .reverse()
      if (versions.length) {
        const root = path.join(versionsDir, versions[0])
        return { kind: 'node', command: path.join(root, 'node.exe'), prefix: [path.join(root, 'index.js')] }
      }
    }
  } catch {
    // fall through
  }
  const ps1 = path.join(localDir, 'cursor-agent.ps1')
  if (existsSync(ps1)) {
    const powershell = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
    if (existsSync(powershell)) {
      return { kind: 'ps1', command: powershell, prefix: ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', ps1] }
    }
  }
  const cmd = path.join(localDir, 'cursor-agent.cmd')
  if (existsSync(cmd)) return { kind: 'cmd', command: cmd, prefix: [] }
  const onPath = findOnPath('cursor-agent.cmd') || findOnPath('cursor-agent.exe') || findOnPath('cursor-agent')
  if (onPath) return { kind: 'path', command: onPath, prefix: [] }
  return null
}

function findOnPath(name) {
  for (const dir of String(process.env.PATH || '').split(path.delimiter)) {
    if (!dir) continue
    const candidate = path.join(dir, name)
    if (existsSync(candidate)) return candidate
  }
  return null
}

function findNodeExecutable() {
  const explicit = process.env.CURSOR_PROJECTS_NODE
  if (explicit && existsSync(explicit)) return { command: explicit, env: {} }
  const onPath = findOnPath('node.exe') || findOnPath('node')
  if (onPath) return { command: onPath, env: {} }
  const cli = findCursorAgent()
  if (cli?.kind === 'node') return { command: cli.command, env: {} }
  return { command: process.execPath, env: { ELECTRON_RUN_AS_NODE: '1' } }
}

function findCursorApp() {
  const candidates = []
  if (process.env.CURSOR_EXE) candidates.push(process.env.CURSOR_EXE)
  candidates.push(
    path.join(LOCAL_APP_DATA, 'Programs', 'cursor', 'Cursor.exe'),
    path.join(LOCAL_APP_DATA, 'Programs', 'cursor', 'cursor.exe'),
    path.join('C:\\Program Files', 'Cursor', 'Cursor.exe'),
    path.join('C:\\Program Files (x86)', 'Cursor', 'Cursor.exe'),
    path.join(LOCAL_APP_DATA, 'Cursor', 'Cursor.exe'),
  )
  for (const letter of 'CDEFGHIJKLMNOPQRSTUVWXYZ') {
    candidates.push(`${letter}:\\cursor\\Cursor.exe`)
    candidates.push(`${letter}:\\Cursor\\Cursor.exe`)
  }
  for (const candidate of candidates) {
    if (existsSync(candidate)) {
      const cli = path.join(path.dirname(candidate), 'resources', 'app', 'bin', 'cursor.cmd')
      return { kind: 'exe', command: candidate, cli: existsSync(cli) ? cli : null }
    }
  }
  const cli = path.join(LOCAL_APP_DATA, 'Programs', 'cursor', 'resources', 'app', 'bin', 'cursor.cmd')
  if (existsSync(cli)) return { kind: 'cmd', command: cli, cli }
  return null
}

async function probeCli() {
  const cli = findCursorAgent()
  if (!cli) return { found: false, authenticated: false, usable: false, models: 0, message: 'cursor-agent was not found' }
  const statusInvocation = cliInvocation(cli, ['status', '--format', 'json'])
  const statusResult = await runCapture(statusInvocation.command, statusInvocation.args, 12000)
  let parsed = null
  try {
    parsed = JSON.parse(statusResult.stdout.trim())
  } catch {
    parsed = null
  }
  const modelInvocation = cliInvocation(cli, ['--list-models'])
  const modelResult = await runCapture(modelInvocation.command, modelInvocation.args, 12000)
  const modelLines = String(modelResult.stdout || '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !/^no models available/i.test(line))
  const authFailure = /authentication required|cursor_api_key/i.test(`${statusResult.stderr}\n${modelResult.stderr}\n${modelResult.stdout}`)
  return {
    found: true,
    authenticated: Boolean(parsed?.isAuthenticated) && !authFailure,
    usable: modelLines.length > 0 && !authFailure,
    models: modelLines.length,
    status: parsed?.status ?? null,
    message: parsed?.message ?? (modelResult.error ? modelResult.stderr : ''),
    exitCode: modelResult.code,
    timedOut: Boolean(modelResult.timedOut),
  }
}

function cliInvocation(cli, args) {
  if (cli.kind === 'node') return { command: cli.command, args: [...cli.prefix, ...args] }
  if (cli.kind === 'ps1') return { command: cli.command, args: [...cli.prefix, ...args] }
  if (cli.kind === 'cmd') {
    return {
      command: process.env.ComSpec || 'cmd.exe',
      args: ['/d', '/s', '/c', `"${cli.command}" ${args.map(quoteCmdArg).join(' ')}`],
      shell: false,
    }
  }
  return { command: cli.command, args, shell: true }
}

function quoteCmdArg(value) {
  const text = String(value ?? '')
  if (!/[\s"&|<>^]/.test(text)) return text
  return `"${text.replace(/"/g, '\\"')}"`
}

async function runCapture(command, args, timeoutMs = 15000) {
  return new Promise((resolve) => {
    let stdout = ''
    let stderr = ''
    let settled = false
    const child = spawn(command, args, { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env } })
    const timer = setTimeout(() => {
      if (settled) return
      settled = true
      try { child.kill() } catch { /* ignore */ }
      resolve({ code: null, stdout, stderr, timedOut: true })
    }, timeoutMs)
    child.stdout?.setEncoding('utf8')
    child.stderr?.setEncoding('utf8')
    child.stdout?.on('data', (chunk) => { stdout += chunk })
    child.stderr?.on('data', (chunk) => { stderr += chunk })
    child.on('error', (error) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolve({ code: null, stdout, stderr: String(error?.message || error), error: true })
    })
    child.on('close', (code) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolve({ code, stdout, stderr })
    })
  })
}

/* --------------------------------------------------------------- run store */

function runDirOf(runId) {
  return path.join(RUNS_ROOT, runId)
}

function runMetaPath(runId) {
  return path.join(runDirOf(runId), 'meta.json')
}

async function readRunMeta(runId) {
  try {
    return JSON.parse(await fsp.readFile(runMetaPath(runId), 'utf8'))
  } catch {
    return null
  }
}

async function writeRunMeta(runId, meta) {
  const file = runMetaPath(runId)
  const tmp = `${file}.${process.pid}.tmp`
  await fsp.writeFile(tmp, JSON.stringify(meta, null, 2), 'utf8')
  await fsp.rename(tmp, file)
}

async function updateRunMeta(runId, patch) {
  const current = (await readRunMeta(runId)) || { runId }
  const next = { ...current, ...patch, updatedAt: Date.now() }
  await writeRunMeta(runId, next)
  return next
}

function compactRun(meta) {
  if (!meta) return null
  return {
    runId: meta.runId,
    state: meta.state,
    workspace: meta.workspace,
    projectId: meta.projectId || '',
    title: meta.title || '',
    mode: meta.mode,
    model: meta.model || '',
    force: Boolean(meta.force),
    createdAt: meta.createdAt || 0,
    startedAt: meta.startedAt || '',
    endedAt: meta.endedAt || '',
    exitCode: meta.exitCode ?? null,
    chatId: meta.chatId || '',
    error: meta.error || '',
    taskRelative: meta.taskRelative || '',
    resultPath: meta.resultPath || '',
    logPath: meta.logPath || '',
    source: meta.source || '',
  }
}

async function listRunMetas() {
  let entries = []
  try {
    entries = await fsp.readdir(RUNS_ROOT, { withFileTypes: true })
  } catch {
    return []
  }
  const metas = []
  for (const entry of entries) {
    if (!entry.isDirectory()) continue
    const meta = await readRunMeta(entry.name)
    if (meta) metas.push(meta)
  }
  metas.sort((left, right) => (right.createdAt || 0) - (left.createdAt || 0))
  return metas
}

function pidAlive(pid) {
  if (!pid || !Number.isInteger(Number(pid))) return false
  try {
    process.kill(Number(pid), 0)
    return true
  } catch (error) {
    return error?.code === 'EPERM'
  }
}

function isStaleQueued(meta) {
  return Boolean(meta && meta.state === 'queued' && !meta.runnerPid && Date.now() - (Number(meta.createdAt) || 0) > 120000)
}

async function findActiveRun(workspace) {
  const lockPath = path.join(workspace, TASKS_DIR, 'active.json')
  try {
    const lock = JSON.parse(await fsp.readFile(lockPath, 'utf8'))
    if (lock?.runId) {
      const meta = await readRunMeta(lock.runId)
      if (meta && (meta.state === 'queued' || meta.state === 'running')) {
        if (isStaleQueued(meta) || (meta.runnerPid && !pidAlive(meta.runnerPid))) {
          await updateRunMeta(meta.runId, { state: 'error', error: 'runner_exited', endedAt: new Date().toISOString() })
          await fsp.unlink(lockPath).catch(() => {})
        } else {
          return meta
        }
      } else {
        await fsp.unlink(lockPath).catch(() => {})
      }
    }
  } catch {
    // no lock
  }
  const metas = await listRunMetas()
  for (const meta of metas) {
    if (!meta.workspace || !samePath(meta.workspace, workspace)) continue
    if (meta.state !== 'queued' && meta.state !== 'running') continue
    if (isStaleQueued(meta) || (meta.runnerPid && !pidAlive(meta.runnerPid))) {
      await updateRunMeta(meta.runId, { state: 'error', error: 'runner_exited', endedAt: new Date().toISOString() })
      continue
    }
    return meta
  }
  return null
}

function withCreateLock(operation) {
  const next = createChain.then(operation, operation)
  createChain = next.catch(() => {})
  return next
}

function makeRunId() {
  const now = new Date()
  const pad = (value) => String(value).padStart(2, '0')
  const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`
  return `${stamp}-${Math.random().toString(16).slice(2, 6)}`
}

async function resolveWorkspace(input, state) {
  if (typeof input.workspace === 'string' && input.workspace.trim()) {
    const workspace = normalizeWindowsPath(input.workspace)
    const absolute = path.isAbsolute(workspace) ? workspace : path.resolve(workspace)
    const stat = await fsp.stat(absolute).catch(() => null)
    if (!stat || !stat.isDirectory()) throw httpError(400, 'workspace_not_found')
    const key = pathKey(absolute)
    if (!state.workspaces[key]) {
      state.workspaces[key] = { path: absolute, title: path.basename(absolute) || absolute, addedAt: Date.now() }
      await saveState(state)
      projectsCache = null
    }
    return { workspace: absolute, projectId: `ws-${hashPath(absolute)}` }
  }
  if (typeof input.projectId === 'string' && input.projectId.trim()) {
    const project = await getProject(input.projectId)
    if (!project) throw httpError(404, 'unknown_project')
    if (!project.path || !existsSync(project.path)) throw httpError(409, 'workspace_missing')
    return { workspace: normalizeWindowsPath(project.path), projectId: project.id }
  }
  throw httpError(400, 'workspace_required')
}

async function resolvePrompt(input, workspace) {
  if (typeof input.prompt === 'string' && input.prompt.trim()) {
    return { text: input.prompt, source: 'inline' }
  }
  if (typeof input.promptFile === 'string' && input.promptFile.trim()) {
    const raw = normalizeWindowsPath(input.promptFile)
    const file = path.isAbsolute(raw) ? raw : path.resolve(workspace, raw)
    const stat = await fsp.stat(file).catch(() => null)
    if (!stat || !stat.isFile()) throw httpError(400, 'prompt_file_not_found')
    if (stat.size > 2 * 1024 * 1024) throw httpError(413, 'prompt_too_large')
    return { text: await fsp.readFile(file, 'utf8'), source: file }
  }
  throw httpError(400, 'prompt_required')
}

async function createRun(input) {
  return withCreateLock(async () => {
    const state = await loadState()
    const cli = findCursorAgent()
    if (!cli) throw httpError(409, 'cli_not_found')
    const { workspace, projectId } = await resolveWorkspace(input, state)
    const prompt = await resolvePrompt(input, workspace)
    const mode = ['agent', 'plan', 'ask'].includes(input.mode) ? input.mode : 'agent'
    const model = typeof input.model === 'string' ? input.model.trim().slice(0, 120) : ''
    const force = Boolean(input.force)
    if (force && !state.trusted.some((item) => samePath(item, workspace))) {
      throw httpError(403, 'workspace_not_trusted')
    }
    const timeoutSeconds = Math.max(60, Math.min(Number(input.timeoutSeconds) || 7200, 14400))
    const active = await findActiveRun(workspace)
    if (active) {
      const error = httpError(409, 'workspace_busy')
      error.activeRunId = active.runId
      throw error
    }

    const runId = makeRunId()
    const runDir = runDirOf(runId)
    const taskDir = path.join(workspace, TASKS_DIR, runId)
    const taskRelative = `${TASKS_DIR}/${runId}`
    await fsp.mkdir(runDir, { recursive: true })
    await fsp.mkdir(taskDir, { recursive: true })
    await fsp.writeFile(path.join(taskDir, 'prompt.md'), prompt.text, 'utf8')

    const instruction = `Read and execute the task in ${taskRelative}/prompt.md. When finished, write the final answer and verification notes to ${taskRelative}/result.md.`
    const job = {
      runId,
      workspace,
      runDir,
      taskDir,
      taskRelative,
      instruction,
      mode,
      model,
      force,
      timeoutMs: timeoutSeconds * 1000,
      cli,
    }
    const jobPath = path.join(runDir, 'job.json')
    await fsp.writeFile(jobPath, JSON.stringify(job, null, 2), 'utf8')

    const createdAt = Date.now()
    const meta = {
      runId,
      state: 'queued',
      workspace,
      projectId,
      title: typeof input.title === 'string' ? input.title.slice(0, 200) : '',
      mode,
      model,
      force,
      timeoutSeconds,
      createdAt,
      taskRelative,
      taskDir,
      runDir,
      promptSource: prompt.source,
      promptPath: path.join(taskDir, 'prompt.md'),
      resultPath: '',
      logPath: path.join(runDir, 'events.jsonl'),
      stderrPath: path.join(runDir, 'stderr.log'),
      chatId: '',
      exitCode: null,
      error: '',
      source: typeof input.source === 'string' ? input.source : 'http',
    }
    await writeRunMeta(runId, meta)
    await fsp.writeFile(
      path.join(workspace, TASKS_DIR, 'active.json'),
      JSON.stringify({ runId, pid: 0, workspace, startedAt: '', updatedAt: new Date().toISOString() }, null, 2),
      'utf8',
    )

    const node = findNodeExecutable()
    let child
    try {
      child = spawn(node.command, [RUNNER_PATH, jobPath], {
        cwd: workspace,
        detached: true,
        windowsHide: true,
        stdio: 'ignore',
        env: { ...process.env, ...node.env },
      })
      child.unref()
      if (!child.pid) throw new Error('runner_pid_missing')
    } catch (error) {
      await updateRunMeta(runId, { state: 'error', error: String(error?.message || error), endedAt: new Date().toISOString() })
      await fsp.unlink(path.join(workspace, TASKS_DIR, 'active.json')).catch(() => {})
      throw httpError(500, 'runner_spawn_failed')
    }
    await updateRunMeta(runId, { runnerPid: child.pid || null })
    return {
      ...compactRun(await readRunMeta(runId)),
      taskPath: path.join(taskDir, 'prompt.md'),
      taskResultPath: path.join(taskDir, 'result.md'),
      workspaceResultPath: path.join(taskDir, 'result.md'),
    }
  })
}

async function readTail(file, lines) {
  try {
    const text = await fsp.readFile(file, 'utf8')
    const all = text.split(/\r?\n/)
    return all.slice(Math.max(0, all.length - lines)).join('\n')
  } catch {
    return ''
  }
}

async function tailRunLog(runId, lines = 40) {
  const dir = runDirOf(runId)
  const parts = []
  const eventTail = await readTail(path.join(dir, 'events.jsonl'), lines)
  if (eventTail) parts.push('--- events.jsonl (tail) ---', eventTail)
  const stderrTail = await readTail(path.join(dir, 'stderr.log'), Math.min(lines, 40))
  if (stderrTail) parts.push('--- stderr.log (tail) ---', stderrTail)
  return parts.join('\n').slice(-200000)
}

async function getRunStatus(runId, options = {}) {
  const meta = await readRunMeta(runId)
  if (!meta) throw httpError(404, 'unknown_run')
  const result = await fsp.readFile(path.join(runDirOf(runId), 'result.md'), 'utf8').catch(() => '')
  const status = {
    ...compactRun(meta),
    runnerPid: meta.runnerPid || null,
    cliPid: meta.cliPid || null,
    runnerAlive: pidAlive(meta.runnerPid || meta.pid),
    timeoutSeconds: meta.timeoutSeconds || 0,
    taskPath: meta.taskRelative ? path.join(meta.workspace, meta.taskRelative, 'prompt.md') : '',
    taskResultPath: meta.taskRelative ? path.join(meta.workspace, meta.taskRelative, 'result.md') : '',
    logTail: options.tail === false ? '' : await tailRunLog(runId, Number(options.tailLines) || 40),
    resultPreview: result ? result.slice(0, 4000) : '',
  }
  if (options.result === true) status.result = result
  return status
}

async function listRuns(filter = {}) {
  const metas = await listRunMetas()
  let items = metas
  if (filter.workspace) items = items.filter((meta) => meta.workspace && samePath(meta.workspace, filter.workspace))
  if (filter.projectId) items = items.filter((meta) => meta.projectId === filter.projectId)
  const limit = Math.max(1, Math.min(Number(filter.limit) || 20, 100))
  return items.slice(0, limit).map(compactRun)
}

async function readRunResult(runId) {
  const meta = await readRunMeta(runId)
  if (!meta) throw httpError(404, 'unknown_run')
  try {
    return { ...compactRun(meta), result: await fsp.readFile(path.join(runDirOf(runId), 'result.md'), 'utf8') }
  } catch {
    throw httpError(404, 'result_not_ready')
  }
}

function killPidTree(pid) {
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
    process.kill(Number(pid), 'SIGTERM')
  } catch {
    // ignore
  }
}

async function cancelRun(runId) {
  const meta = await readRunMeta(runId)
  if (!meta) throw httpError(404, 'unknown_run')
  if (meta.state !== 'queued' && meta.state !== 'running') return compactRun(meta)
  await fsp.writeFile(path.join(runDirOf(runId), 'cancel.requested'), 'cancel', 'utf8')
  for (let attempt = 0; attempt < 12; attempt += 1) {
    await delay(500)
    const current = await readRunMeta(runId)
    if (!current || (current.state !== 'queued' && current.state !== 'running')) {
      if (current?.workspace) await removeActiveLock(current.workspace, runId)
      return compactRun(current)
    }
  }
  const current = (await readRunMeta(runId)) || meta
  killPidTree(current.cliPid || current.runnerPid || current.pid)
  await delay(800)
  const final = (await readRunMeta(runId)) || current
  if (final.state === 'queued' || final.state === 'running') {
    final.state = 'cancelled'
    final.error = 'cancelled'
    final.endedAt = new Date().toISOString()
    await writeRunMeta(runId, final)
  }
  await removeActiveLock(final.workspace || meta.workspace, runId)
  return compactRun(final)
}

async function removeActiveLock(workspace, runId) {
  const lockPath = path.join(workspace, TASKS_DIR, 'active.json')
  try {
    const lock = JSON.parse(await fsp.readFile(lockPath, 'utf8'))
    if (lock?.runId === runId) await fsp.unlink(lockPath)
  } catch {
    // no lock
  }
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/* ------------------------------------------------------------- Cursor app */

function openProjectInCursor(project) {
  const app = findCursorApp()
  if (!app) return false
  const child = app.kind === 'cmd'
    ? spawn(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', `"${app.command}" "${project.path}"`], {
        windowsHide: true,
        detached: true,
        stdio: 'ignore',
      })
    : spawn(app.command, [project.path], { windowsHide: true, detached: true, stdio: 'ignore' })
  child.unref()
  return true
}

function openPromptDeeplink(prompt) {
  const url = `cursor://anysphere.cursor-deeplink/prompt?text=${encodeURIComponent(String(prompt || ''))}`
  const child = spawn(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', 'start', '""', `"${url}"`], {
    windowsHide: true,
    detached: true,
    stdio: 'ignore',
  })
  child.unref()
  return url
}

/* ------------------------------------------------------------------- HTTP */

function httpError(status, code) {
  const error = new Error(code)
  error.status = status
  error.code = code
  return error
}

function json(res, status, body) {
  res.statusCode = status
  res.setHeader('content-type', 'application/json; charset=utf-8')
  res.setHeader('cache-control', 'no-store')
  res.end(JSON.stringify(body))
}

function text(res, status, body) {
  res.statusCode = status
  res.setHeader('content-type', 'text/plain; charset=utf-8')
  res.setHeader('cache-control', 'no-store')
  res.end(body)
}

function readBody(req, limit = 4 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0
    const chunks = []
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > limit) {
        reject(httpError(413, 'body_too_large'))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
    req.on('error', (error) => reject(error))
  })
}

function isLoopback(address) {
  return address === '127.0.0.1' || address === '::1' || address === '::ffff:127.0.0.1'
}

function admitted(req) {
  if (!isLoopback(req.socket?.remoteAddress)) return false
  const origin = req.headers.origin
  if (origin) {
    try {
      const parsed = new URL(origin)
      if (parsed.host !== req.headers.host) return false
    } catch {
      return false
    }
  }
  if (String(req.headers['sec-fetch-site'] || '').toLowerCase() === 'cross-site') return false
  return true
}

function requireJson(req) {
  if (String(req.headers['content-type'] || '').toLowerCase().indexOf('application/json') < 0) {
    throw httpError(415, 'json_required')
  }
}

async function handler(req, res) {
  if (!admitted(req)) return json(res, 403, { error: 'forbidden' })
  const url = new URL(req.url, 'http://127.0.0.1')
  const sub = url.pathname.slice(ROUTE.length) || '/'
  const parts = sub.split('/').filter(Boolean)
  try {
    if (req.method === 'GET' && sub === '/projects') {
      return json(res, 200, { projects: await listProjects(url.searchParams.get('refresh') === '1') })
    }
    if (req.method === 'POST' && sub === '/projects') {
      requireJson(req)
      const body = JSON.parse(await readBody(req))
      return json(res, 200, { ok: true, project: await registerWorkspace(body.path || body.workspace) })
    }
    if (req.method === 'POST' && sub === '/projects/trust') {
      requireJson(req)
      const body = JSON.parse(await readBody(req))
      let workspace = body.path || body.workspace
      if (!workspace && body.projectId) {
        const project = await getProject(body.projectId)
        workspace = project?.path
      }
      if (!workspace) return json(res, 400, { error: 'workspace_required' })
      return json(res, 200, { ok: true, ...(await setTrusted(workspace, Boolean(body.trusted))) })
    }
    if (req.method === 'GET' && sub === '/status') {
      const cli = findCursorAgent()
      const app = findCursorApp()
      return json(res, 200, {
        version: VERSION,
        cli: cli ? { found: true, kind: cli.kind } : { found: false },
        cursorApp: app ? { found: true, kind: app.kind } : { found: false },
        projectsDir: PROJECTS_DIR,
        runsRoot: RUNS_ROOT,
        tools: true,
      })
    }
    if (req.method === 'POST' && sub === '/probe') {
      return json(res, 200, await probeCli())
    }
    if (req.method === 'GET' && sub === '/sessions') {
      const project = await getProject(String(url.searchParams.get('project') || ''))
      if (!project) return json(res, 404, { error: 'unknown_project' })
      if (project.source === 'workspace') return json(res, 200, { project, sessions: [] })
      return json(res, 200, { project, sessions: await listSessions(project) })
    }
    if (req.method === 'GET' && sub === '/session') {
      const project = await getProject(String(url.searchParams.get('project') || ''))
      if (!project) return json(res, 404, { error: 'unknown_project' })
      return json(res, 200, await readSession(project, url.searchParams.get('id') || ''))
    }
    if (req.method === 'POST' && sub === '/project-path') {
      requireJson(req)
      const body = JSON.parse(await readBody(req))
      const projectId = String(body.projectId || '')
      const project = await getProject(projectId)
      if (!project) return json(res, 404, { error: 'unknown_project' })
      const candidate = normalizeWindowsPath(body.path || '')
      if (!candidate) return json(res, 400, { error: 'path_not_found' })
      const stat = await fsp.stat(candidate).catch(() => null)
      if (!stat || !stat.isDirectory()) return json(res, 400, { error: 'path_not_found' })
      const state = await loadState()
      state.paths[projectId] = candidate
      await saveState(state)
      projectsCache = null
      return json(res, 200, { ok: true, project: { ...project, path: candidate, exists: true } })
    }
    if (req.method === 'POST' && sub === '/open') {
      requireJson(req)
      const body = JSON.parse(await readBody(req))
      const project = await getProject(String(body.projectId || ''))
      if (!project) return json(res, 404, { error: 'unknown_project' })
      if (!project.path || !existsSync(project.path)) return json(res, 409, { error: 'workspace_missing' })
      if (!findCursorApp()) return json(res, 409, { error: 'cursor_app_not_found' })
      openProjectInCursor(project)
      return json(res, 200, { ok: true })
    }
    if (req.method === 'POST' && sub === '/runs') {
      requireJson(req)
      const body = JSON.parse(await readBody(req))
      const run = await createRun(body)
      return json(res, 202, { ok: true, run })
    }
    if (req.method === 'GET' && sub === '/runs') {
      return json(res, 200, {
        runs: await listRuns({
          workspace: url.searchParams.get('workspace') || '',
          projectId: url.searchParams.get('projectId') || '',
          limit: url.searchParams.get('limit') || 20,
        }),
      })
    }
    if (parts[0] === 'runs' && parts.length >= 2) {
      const runId = decodeURIComponent(parts[1])
      if (req.method === 'GET' && parts.length === 2) {
        return json(res, 200, { run: await getRunStatus(runId, { tailLines: url.searchParams.get('tail') || 40 }) })
      }
      if (req.method === 'GET' && parts[2] === 'log') {
        const meta = await readRunMeta(runId)
        if (!meta) return json(res, 404, { error: 'unknown_run' })
        return text(res, 200, await tailRunLog(runId, Math.min(Number(url.searchParams.get('tail')) || 200, 2000)))
      }
      if (req.method === 'GET' && parts[2] === 'result') {
        const run = await readRunResult(runId)
        return text(res, 200, run.result)
      }
      if (req.method === 'POST' && parts[2] === 'cancel') {
        requireJson(req)
        return json(res, 200, { ok: true, run: await cancelRun(runId) })
      }
    }
    if (req.method === 'POST' && sub === '/send') {
      return json(res, 410, {
        error: 'gone',
        message: 'POST /runs now returns a durable runId; poll GET /runs/:id and read GET /runs/:id/result.',
      })
    }
    return json(res, 404, { error: 'not_found' })
  } catch (error) {
    const status = error?.status || 500
    const body = { error: error?.code || 'internal_error', message: String(error?.message || error) }
    if (error?.activeRunId) body.activeRunId = error.activeRunId
    return json(res, status, body)
  }
}

/* ------------------------------------------------------------------ tools */

function toolText(value) {
  return [{ type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value, null, 2) }]
}

function registerTools(ctx) {
  const output = { schema: { type: 'object', additionalProperties: true }, render: (_args, value) => toolText(value) }
  ctx.effect(() =>
    ctx.tools.register({
      name: 'cursor_task_submit',
      description:
        'Submit a long task to the local Cursor CLI for a workspace. The full prompt is written to <workspace>/.cursor-tasks/<runId>/prompt.md and only a short instruction goes on the command line, so prompt length is not limited by argv. Returns a runId immediately; poll with cursor_task_status. Requires a working Cursor CLI login and available models. force runs shell commands (--force) and is honored only for trusted workspaces.',
      parameters: {
        type: 'object',
        properties: {
          workspace: { type: 'string', description: 'Absolute workspace path (alternative to projectId).' },
          projectId: { type: 'string', description: 'Project id from the Cursor projects list.' },
          prompt: { type: 'string', description: 'Full task text. Long markdown is fine.' },
          promptFile: { type: 'string', description: 'Absolute or workspace-relative markdown file to submit.' },
          mode: { type: 'string', enum: ['agent', 'plan', 'ask'], description: 'Cursor mode; defaults to agent.' },
          model: { type: 'string', description: 'Optional Cursor model id.' },
          force: { type: 'boolean', description: 'Pass --force to allow shell execution; trusted workspaces only.' },
          timeoutSeconds: { type: 'integer', minimum: 60, maximum: 14400, description: 'Run timeout; defaults to 7200.' },
          title: { type: 'string', description: 'Optional short title.' },
        },
        additionalProperties: false,
      },
      output,
      timeoutMs: 30000,
      isConcurrencySafe: () => false,
      execute: async (args) => createRun({ ...(args || {}), source: 'tool' }),
    }),
  )
  ctx.effect(() =>
    ctx.tools.register({
      name: 'cursor_task_status',
      description:
        'Get one Cursor task run by runId, or list recent runs for a workspace/project. Returns state, exit code, chat id, a short log tail and a result preview. Use cursor_task_result for the full result.md.',
      parameters: {
        type: 'object',
        properties: {
          runId: { type: 'string', description: 'Exact run id; omit to list recent runs.' },
          workspace: { type: 'string', description: 'Filter listed runs by absolute workspace path.' },
          projectId: { type: 'string', description: 'Filter listed runs by project id.' },
          limit: { type: 'integer', minimum: 1, maximum: 100, description: 'List size; defaults to 20.' },
          tail: { type: 'integer', minimum: 0, maximum: 2000, description: 'Log tail lines for one run; defaults to 40.' },
        },
        additionalProperties: false,
      },
      output,
      timeoutMs: 30000,
      isConcurrencySafe: () => true,
      execute: async (args) => {
        const input = args || {}
        if (typeof input.runId === 'string' && input.runId.trim()) {
          return getRunStatus(input.runId.trim(), { tailLines: input.tail ?? 40 })
        }
        return { runs: await listRuns({ workspace: input.workspace, projectId: input.projectId, limit: input.limit }) }
      },
    }),
  )
  ctx.effect(() =>
    ctx.tools.register({
      name: 'cursor_task_cancel',
      description: 'Request cancellation of a running Cursor task. Writes a cancel flag and, if the CLI does not stop, kills its process tree.',
      parameters: {
        type: 'object',
        properties: { runId: { type: 'string', description: 'Exact run id.' } },
        required: ['runId'],
        additionalProperties: false,
      },
      output,
      timeoutMs: 30000,
      isConcurrencySafe: () => false,
      execute: async (args) => cancelRun(String(args?.runId || '')),
    }),
  )
  ctx.effect(() =>
    ctx.tools.register({
      name: 'cursor_task_result',
      description: 'Read the saved result.md of a finished (or failed) Cursor task run.',
      parameters: {
        type: 'object',
        properties: { runId: { type: 'string', description: 'Exact run id.' } },
        required: ['runId'],
        additionalProperties: false,
      },
      output,
      timeoutMs: 30000,
      isConcurrencySafe: () => true,
      execute: async (args) => {
        const run = await readRunResult(String(args?.runId || ''))
        return { ...run, result: run.result.slice(0, 200000) }
      },
    }),
  )
}

export function apply(ctx) {
  ctx.effect(() => ctx.webServer.register({ kind: 'prefix', path: ROUTE, handler }))
  registerTools(ctx)
}
