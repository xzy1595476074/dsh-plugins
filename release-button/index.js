/**
 * Host half of the release button.
 *
 * Two operations are exposed to the browser half:
 *   - check: read the work tree, validate the changed plugin files, and propose a patch bump;
 *   - publish: write the chosen versions, commit and push the code, regenerate the market
 *     index, push it, then wait until the published index lists the new versions.
 *
 * Nothing here knows about the UI; the routes are plain JSON over the connection fetch seam.
 */
import { execFile } from 'node:child_process'
import { copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { dirname, join } from 'node:path'

const DEFAULTS = {
  repoPath: 'F:\\Downloads\\dsh-work',
  branch: 'main',
  remote: 'origin',
  indexUrl: 'https://xzy1595476074.github.io/dsh-plugins/market/index.json',
  credentialsFile: '',
  pagesTimeoutMs: 10 * 60 * 1000,
  pagesPollMs: 15000,
  stepTimeoutMs: 180000,
}

const STATUS_ROUTE = '/api/release/status'
const CHECK_ROUTE = '/api/release/check'
const PUBLISH_ROUTE = '/api/release/publish'
const PROGRESS_ROUTE = '/api/release/progress'
const UPDATES_ROUTE = '/api/release/updates'
const UPGRADE_ROUTE = '/api/release/upgrade'

/** This package; it cannot update itself because the operation would unload its own routes. */
const SELF_NAME = '@local/release-button'

/** The published index, cached briefly so one page load reads it once. */
let indexCache = { at: 0, value: null }

/** Directories that never hold a plugin. */
const SKIP_DIRS = new Set(['.git', 'node_modules', 'market', 'scripts', 'tools', 'backup', 'dist', 'dsh-migration'])

/** Files we treat as text when looking for byte-order marks and secrets. */
const TEXT_FILE = /\.(js|mjs|cjs|json|ya?ml|md|txt|ps1|cmd|svg)$/i

/** A secret-shaped token, for the extra pass over changed files. */
const SECRET_SHAPE = /sk-[A-Za-z0-9]{20,}|oc_[A-Za-z0-9]{20,}|gh[pousr]_[A-Za-z0-9]{20,}|Bearer\s+[A-Za-z0-9._-]{24,}/g

/** Resolves the installed `yaml` package from the running Harness, then parses one file. */
const YAML_HELPER = `
const { createRequire } = require('node:module')
const fs = require('node:fs')
const file = process.argv[1]
if (typeof file !== 'string' || file === '') { console.error('no file'); process.exit(4) }
const anchors = [process.env.DSH_INSTALL_DIR, process.env.RELEASE_YAML_ANCHOR].filter(Boolean)
let parsed
for (const anchor of anchors) {
  try {
    const require2 = createRequire(anchor + '/package.json')
    const YAML = require2('yaml')
    parsed = YAML.parse(fs.readFileSync(file, 'utf8'))
    break
  } catch (error) {
    if (error && error.code === 'MODULE_NOT_FOUND') continue
    console.error('yaml parse failed: ' + (error && error.message))
    process.exit(2)
  }
}
if (parsed === undefined) { console.error('yaml package not found'); process.exit(3) }
console.log('ok')
`

/** Live operation state shown by the panel. */
let progress = { running: false, phase: 'idle', steps: [], log: [], finishedAt: null, ok: null }

/** Where the running Harness keeps its packages, used to resolve the `yaml` dependency. */
function defaultAnchor () {
  const fromEnv = process.env.DSH_INSTALL_DIR
  if (typeof fromEnv === 'string' && fromEnv !== '') return fromEnv
  const resources = process.resourcesPath
  if (typeof resources === 'string' && resources !== '') {
    return join(resources, 'app.asar', 'dsh', 'node_modules', '@deepseek-ai', 'dsh')
  }
  return ''
}

function settings (config) {
  const merged = { ...DEFAULTS, ...(config ?? {}) }
  if (!merged.credentialsFile) merged.credentialsFile = join(homedir(), '.dsh', '.credentials.yaml')
  if (!merged.yamlAnchor) merged.yamlAnchor = defaultAnchor()
  return merged
}

/** Run one child process and capture its output; never throws. */
function run (command, args, options = {}) {
  return new Promise((resolve) => {
    execFile(command, args, {
      cwd: options.cwd,
      env: { ...process.env, ...options.env },
      timeout: options.timeoutMs ?? DEFAULTS.stepTimeoutMs,
      maxBuffer: 16 * 1024 * 1024,
      windowsHide: true,
      encoding: 'utf8',
    }, (error, stdout, stderr) => {
      resolve({
        ok: error === null,
        code: error?.code ?? 0,
        stdout: stdout ?? '',
        stderr: stderr ?? '',
        message: error?.message ?? '',
      })
    })
  })
}

/** Git in the release repository. Network commands add the gh credential helper. */
function git (s, args, extra = {}) {
  const base = ['-C', s.repoPath]
  const credentials = extra.network
    ? ['-c', 'credential.helper=', '-c', 'credential.helper=!gh auth git-credential']
    : []
  return run('git', [...base, ...credentials, ...args], { env: { GIT_TERMINAL_PROMPT: '0' } })
}

/** Spawn the bundled Node through the Electron binary for a syntax or script run. */
function nodeRun (s, args) {
  return run(process.execPath, args, {
    env: { ELECTRON_RUN_AS_NODE: '1', DSH_INSTALL_DIR: s.yamlAnchor ?? '' },
  })
}

/** Text of a file, or undefined when it cannot be read as UTF-8 text. */
function textOf (path) {
  try {
    return readFileSync(path, 'utf8')
  } catch {
    return undefined
  }
}

/** Whether the file starts with a UTF-8 byte-order mark. */
function hasBom (path) {
  try {
    const bytes = readFileSync(path)
    return bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf
  } catch {
    return false
  }
}

/** Every secret-looking value in the credentials file; never returned to the browser. */
function secretValues (s) {
  const text = textOf(s.credentialsFile)
  if (text === undefined) return []
  const values = new Set()
  for (const line of text.split(/\r?\n/)) {
    const match = /^\s*(?:[A-Za-z0-9_.-]+|["'][^"']+["'])\s*:\s*(\S+)\s*$/.exec(line)
    if (match === null) continue
    const value = match[1].replace(/^["']|["']$/g, '')
    if (value.length >= 16) values.add(value)
  }
  return [...values]
}

/** Plugin directories: a package whose manifest declares a bundle patch. */
function listPlugins (s) {
  const plugins = []
  let entries
  try {
    entries = readdirSync(s.repoPath, { withFileTypes: true })
  } catch {
    return plugins
  }
  for (const entry of entries) {
    if (!entry.isDirectory() || SKIP_DIRS.has(entry.name)) continue
    const dir = join(s.repoPath, entry.name)
    const manifestPath = join(dir, 'package.json')
    if (!existsSync(manifestPath)) continue
    try {
      const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
      if (manifest?.dsh?.bundle?.patch === undefined) continue
      plugins.push({
        dir: entry.name,
        path: dir,
        name: typeof manifest.name === 'string' ? manifest.name : entry.name,
        version: typeof manifest.version === 'string' ? manifest.version : '0.0.0',
      })
    } catch {
      continue
    }
  }
  return plugins.sort((left, right) => left.dir.localeCompare(right.dir))
}

/** Bumped patch version, or the same string when it is not plain SemVer. */
function bumpPatch (version) {
  const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(version)
  if (match === null) return version
  return `${match[1]}.${match[2]}.${Number(match[3]) + 1}`
}

/** Changed paths from `git status --porcelain`, with rename targets kept. */
function changedPaths (porcelain) {
  const paths = []
  for (const line of porcelain.split(/\r?\n/)) {
    if (line.trim() === '') continue
    const raw = line.slice(3).trim()
    const arrow = raw.indexOf(' -> ')
    paths.push(arrow === -1 ? raw.replace(/^"|"$/g, '') : raw.slice(arrow + 4).replace(/^"|"$/g, ''))
  }
  return paths
}

/** The plugin directory a repo-relative path belongs to, when that plugin is known. */
function pluginOf (path, plugins) {
  const normalized = path.replace(/\\/g, '/')
  return plugins.find(plugin => normalized === plugin.dir || normalized.startsWith(`${plugin.dir}/`)) ?? null
}

/** Current repository facts for the panel. */
async function readStatus (s) {
  const branch = await git(s, ['rev-parse', '--abbrev-ref', 'HEAD'])
  const porcelain = await git(s, ['status', '--porcelain', '-uall'])
  const changed = changedPaths(porcelain.stdout)
  const plugins = listPlugins(s)
  const ahead = await git(s, ['rev-list', '--count', `origin/${s.branch}..HEAD`])
  const behind = await git(s, ['rev-list', '--count', `HEAD..origin/${s.branch}`])
  return {
    repoPath: s.repoPath,
    branch: branch.stdout.trim(),
    ahead: Number.parseInt(ahead.stdout.trim(), 10) || 0,
    behind: Number.parseInt(behind.stdout.trim(), 10) || 0,
    changed,
    plugins,
  }
}

/** Validate one changed file; returns blocking errors and advisory warnings for it. */
async function checkFile (s, absolute, relativePath, secrets) {
  const errors = []
  const warnings = []
  if (TEXT_FILE.test(absolute) && hasBom(absolute)) errors.push(`${relativePath}: 带 UTF-8 BOM`)
  if (/\.(js|mjs|cjs)$/i.test(absolute)) {
    const result = await nodeRun(s, ['--check', absolute])
    if (!result.ok) errors.push(`${relativePath}: 语法错误 — ${(result.stderr || result.message).split('\n')[0]}`)
  }
  if (/\.json$/i.test(absolute)) {
    try {
      JSON.parse(readFileSync(absolute, 'utf8').replace(/^\uFEFF/, ''))
    } catch (error) {
      errors.push(`${relativePath}: JSON 解析失败 — ${error.message}`)
    }
  }
  if (/\.ya?ml$/i.test(absolute)) {
    const result = await nodeRun(s, ['-e', YAML_HELPER, absolute])
    if (result.code === 2) errors.push(`${relativePath}: YAML 解析失败 — ${result.stderr.trim().split('\n')[0]}`)
    else if (result.code === 3) warnings.push(`${relativePath}: 找不到 yaml 包，跳过 YAML 校验`)
  }
  const text = textOf(absolute)
  if (text !== undefined) {
    for (const secret of secrets) {
      if (text.includes(secret)) errors.push(`${relativePath}: 命中凭据文件里的密钥`)
    }
    const shapes = text.match(SECRET_SHAPE)
    if (shapes !== null && shapes.length > 0) warnings.push(`${relativePath}: 出现 ${shapes.length} 处密钥形态的字符串`)
  }
  return { errors, warnings }
}

/** Read-only report for the check step. */
async function runCheck (s) {
  const status = await readStatus(s)
  const secrets = secretValues(s)
  const changedPlugins = new Map()
  for (const path of status.changed) {
    const plugin = pluginOf(path, status.plugins)
    if (plugin === null) continue
    if (!changedPlugins.has(plugin.dir)) changedPlugins.set(plugin.dir, plugin)
  }
  const problems = []
  const warnings = []
  const fileCount = status.changed.length
  for (const path of status.changed) {
    const absolute = join(s.repoPath, path)
    if (!existsSync(absolute)) continue
    let stats
    try {
      stats = statSync(absolute)
    } catch {
      continue
    }
    if (!stats.isFile()) continue
    const found = await checkFile(s, absolute, path, secrets)
    problems.push(...found.errors)
    warnings.push(...found.warnings)
  }
  const versions = [...changedPlugins.values()].map(plugin => ({
    dir: plugin.dir,
    name: plugin.name,
    current: plugin.version,
    next: bumpPatch(plugin.version),
  }))
  return {
    repoPath: s.repoPath,
    branch: status.branch,
    ahead: status.ahead,
    behind: status.behind,
    changed: status.changed,
    fileCount,
    plugins: versions,
    problems,
    warnings,
    ok: problems.length === 0 && fileCount > 0,
    empty: fileCount === 0,
  }
}

function setProgress (patch) {
  progress = { ...progress, ...patch }
}

function pushLog (line) {
  progress = { ...progress, log: [...progress.log, line].slice(-400) }
}

function step (id, label, status = 'pending', detail = '') {
  const steps = progress.steps.slice()
  const index = steps.findIndex(entry => entry.id === id)
  const next = { id, label, status, detail }
  if (index === -1) steps.push(next)
  else steps[index] = { ...steps[index], ...next }
  setProgress({ steps })
}

/** Write the chosen versions into the plugin manifests. */
function applyVersions (s, versions) {
  const written = []
  for (const [dir, version] of Object.entries(versions ?? {})) {
    if (typeof version !== 'string' || !/^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/.test(version)) {
      throw new Error(`版本号不合法：${dir} = ${String(version)}`)
    }
    const manifestPath = join(s.repoPath, dir, 'package.json')
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
    manifest.version = version
    writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8')
    written.push(`${manifest.name} ${version}`)
  }
  return written
}

/** Wait until the published index lists the expected versions, or the deadline passes. */
async function waitForIndex (s, expected) {
  const deadline = Date.now() + s.pagesTimeoutMs
  let last = '尚未拉取'
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`${s.indexUrl}?t=${Date.now()}`, { cache: 'no-store' })
      if (response.ok) {
        const index = await response.json()
        const listed = new Map((index?.plugins ?? []).map(entry => [entry.name, entry?.versions?.[0]?.version]))
        const missing = expected.filter(item => listed.get(item.name) !== item.version)
        if (missing.length === 0) return { ok: true, detail: '线上索引已更新' }
        last = missing.map(item => `${item.name} 期望 ${item.version}，线上 ${listed.get(item.name) ?? '未列出'}`).join('；')
      } else {
        last = `HTTP ${response.status}`
      }
    } catch (error) {
      last = `拉取失败：${error.message}`
    }
    await new Promise(resolve => setTimeout(resolve, s.pagesPollMs))
  }
  return { ok: false, detail: `等待超时：${last}` }
}

/** The publish pipeline. Progress is published through the progress route. */
async function runPublish (s, versions, message) {
  const expected = []
  try {
    setProgress({ running: true, phase: 'publish', steps: [], log: [], finishedAt: null, ok: null })

    step('versions', '写入版本号', 'running')
    const written = applyVersions(s, versions)
    for (const item of written) pushLog(`version: ${item}`)
    for (const [dir, version] of Object.entries(versions ?? {})) {
      const plugin = listPlugins(s).find(entry => entry.dir === dir)
      if (plugin !== undefined) expected.push({ name: plugin.name, version })
    }
    step('versions', '写入版本号', 'done', written.join('；'))

    step('commit', '提交代码', 'running')
    const add = await git(s, ['add', '-A'])
    if (!add.ok) throw new Error(`git add 失败：${add.stderr.trim()}`)
    const commit = await git(s, ['commit', '-m', message || 'Release'])
    const commitOut = `${commit.stdout}${commit.stderr}`
    pushLog(commitOut.trim())
    if (!commit.ok && !/nothing to commit/i.test(commitOut)) throw new Error(`git commit 失败：${commitOut.trim()}`)
    step('commit', '提交代码', 'done', commit.ok ? '已提交' : '没有新改动')

    step('push', '推送代码', 'running')
    const push = await git(s, ['push', s.remote, s.branch], { network: true })
    if (!push.ok) throw new Error(`git push 失败：${(push.stderr || push.message).trim().split('\n').slice(-2).join(' ')}`)
    pushLog(`${push.stdout}${push.stderr}`.trim())
    step('push', '推送代码', 'done')

    step('index', '重建索引', 'running')
    const script = join(s.repoPath, 'scripts', 'market-index.mjs')
    const indexRun = await nodeRun(s, [script])
    pushLog(`${indexRun.stdout}${indexRun.stderr}`.trim())
    if (!indexRun.ok) throw new Error(`索引生成失败：${(indexRun.stderr || indexRun.message).trim()}`)
    const addIndex = await git(s, ['add', 'market/index.json'])
    if (!addIndex.ok) throw new Error(`git add 索引失败：${addIndex.stderr.trim()}`)
    const commitIndex = await git(s, ['commit', '-m', `Publish ${written.join(', ')} in the market index`])
    if (!commitIndex.ok && !/nothing to commit/i.test(`${commitIndex.stdout}${commitIndex.stderr}`)) {
      throw new Error(`索引提交失败：${commitIndex.stderr.trim()}`)
    }
    const pushIndex = await git(s, ['push', s.remote, s.branch], { network: true })
    if (!pushIndex.ok) throw new Error(`推送索引失败：${(pushIndex.stderr || pushIndex.message).trim()}`)
    step('index', '重建索引', 'done')

    step('pages', '等待线上索引', 'running')
    const pages = await waitForIndex(s, expected)
    pushLog(`pages: ${pages.detail}`)
    step('pages', '等待线上索引', pages.ok ? 'done' : 'warn', pages.detail)

    setProgress({ running: false, phase: 'done', ok: true, finishedAt: new Date().toISOString() })
    return { ok: true, expected, pages }
  } catch (error) {
    const messageText = error instanceof Error ? error.message : String(error)
    pushLog(`错误：${messageText}`)
    const failed = progress.steps.find(entry => entry.status === 'running')
    if (failed !== undefined) step(failed.id, failed.label, 'fail', messageText)
    setProgress({ running: false, phase: 'failed', ok: false, finishedAt: new Date().toISOString() })
    return { ok: false, message: messageText }
  }
}

/** Compare two plain SemVer versions; a prerelease sorts before its release. */
function compareVersions (left, right) {
  const parse = (value) => {
    const [core, pre] = String(value).split('-')
    return { nums: core.split('.').map(part => Number.parseInt(part, 10) || 0), pre: pre ?? '' }
  }
  const a = parse(left)
  const b = parse(right)
  for (let index = 0; index < 3; index += 1) {
    const x = a.nums[index] ?? 0
    const y = b.nums[index] ?? 0
    if (x !== y) return x > y ? 1 : -1
  }
  if (a.pre === b.pre) return 0
  if (a.pre === '') return 1
  if (b.pre === '') return -1
  return a.pre > b.pre ? 1 : -1
}

/** The pnpm spec a market entry installs from, built the same way the market builds it. */
function entrySpec (entry) {
  const version = entry?.versions?.[0]
  const source = version?.source
  if (version === undefined || source === undefined) return undefined
  if (source.type === 'npm') return `${entry.name}@${version.version}`
  const url = source.url.endsWith('.git') ? source.url : `${source.url}.git`
  return `git+${url}#${source.commit}${source.path === undefined ? '' : `&path:/${source.path}`}`
}

/** The published index, re-read at most once a minute. */
async function readIndex (s) {
  if (indexCache.value !== null && Date.now() - indexCache.at < 60000) return indexCache.value
  const response = await fetch(`${s.indexUrl}?t=${Date.now()}`, { cache: 'no-store' })
  if (!response.ok) throw new Error(`索引返回 HTTP ${response.status}`)
  const value = await response.json()
  indexCache = { at: Date.now(), value }
  return value
}

/** Every plugin the index lists, joined with what this profile has installed. */
async function readUpdates (s, ctx) {
  const index = await readIndex(s)
  const manager = ctx.get('pluginManager')
  if (manager === undefined || manager === null) return { ok: false, message: '插件管理服务不可用' }
  const bundles = await manager.listBundles()
  const installed = new Map()
  for (const bundle of bundles ?? []) installed.set(bundle.name, bundle)
  const rows = []
  for (const entry of index?.plugins ?? []) {
    const latest = entry?.versions?.[0]
    if (latest === undefined) continue
    const local = installed.get(entry.name)
    const localVersion = typeof local?.version === 'string' ? local.version : undefined
    let kind = 'missing'
    if (local !== undefined) kind = localVersion !== undefined && compareVersions(latest.version, localVersion) > 0 ? 'update' : 'current'
    rows.push({
      name: entry.name,
      title: entry.title ?? entry.name,
      latest: latest.version,
      installed: localVersion,
      source: typeof local?.source === 'string' ? local.source : undefined,
      link: typeof local?.source === 'string' && local.source.startsWith('link:'),
      kind,
      spec: entrySpec(entry),
      self: entry.name === SELF_NAME,
    })
  }
  return { ok: true, rows }
}

/** Copy back every file the replacement removed from the source directory. */
function restoreMissing (backup, target) {
  let restored = 0
  const walk = (dir, relative) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const from = join(dir, entry.name)
      const to = join(target, relative, entry.name)
      if (entry.isDirectory()) {
        if (!existsSync(to)) mkdirSync(to, { recursive: true })
        walk(from, join(relative, entry.name))
      } else if (!existsSync(to)) {
        mkdirSync(dirname(to), { recursive: true })
        copyFileSync(from, to)
        restored += 1
      }
    }
  }
  if (existsSync(backup)) {
    if (!existsSync(target)) mkdirSync(target, { recursive: true })
    walk(backup, '')
  }
  return restored
}

/**
 * Replace a directory copy with the indexed one while keeping its source directory whole.
 * The profile entry is a junction, so the package manager follows it when replacing the entry;
 * the source is copied aside first and every file it removed is put back afterwards.
 */
async function replaceLinkedCopy (manager, name, sourcePath, spec, version) {
  const backupRoot = mkdtempSync(join(tmpdir(), 'release-link-'))
  const backup = join(backupRoot, 'source')
  let backedUp = false
  try {
    if (existsSync(sourcePath)) {
      cpSync(sourcePath, backup, { recursive: true })
      backedUp = true
    }
    const removed = await manager.removeBundle(name)
    if (removed?.application === 'failed') {
      return { ok: false, status: 'remove-failed', message: removed?.error?.diagnostic ?? '卸载旧版本失败', detail: removed }
    }
    const installed = await manager.installBundle(spec, { expected: { name, version } })
    const ok = installed?.application === 'applied'
    const restored = backedUp ? restoreMissing(backup, sourcePath) : 0
    return {
      ok,
      status: 'installed',
      message: ok
        ? `已安装 ${version}；${restored > 0 ? `源目录补回 ${restored} 个文件` : '源目录未受影响'}`
        : (installed?.error?.diagnostic ?? '安装失败'),
      detail: { installed, restored },
    }
  } finally {
    rmSync(backupRoot, { recursive: true, force: true })
  }
}

/** Install one plugin from the published index, replacing whatever copy this profile holds. */
async function upgradeOne (s, ctx, name) {
  const manager = ctx.get('pluginManager')
  if (manager === undefined || manager === null) return { ok: false, message: '插件管理服务不可用' }
  if (name === SELF_NAME) {
    return { ok: false, message: '不能在这里更新自己：更新会卸载本插件，页面上的进度会断掉。请在插件页手动处理。' }
  }
  const index = await readIndex(s)
  const entry = (index?.plugins ?? []).find(item => item.name === name)
  if (entry === undefined) return { ok: false, message: '线上索引里没有这个插件' }
  const latest = entry.versions?.[0]
  const spec = entrySpec(entry)
  if (latest === undefined || spec === undefined) return { ok: false, message: '索引条目缺少安装信息' }
  const bundles = await manager.listBundles()
  const local = (bundles ?? []).find(item => item.name === name)
  if (local !== undefined && typeof local.version === 'string' && compareVersions(latest.version, local.version) <= 0) {
    return { ok: true, status: 'current', message: `已经是 ${local.version}` }
  }
  // A directory copy cannot be replaced without touching its source: the profile entry is a
  // junction, and package management follows it when it replaces the entry. Copy the source
  // aside first, then put back whatever the replacement removed.
  const localSource = typeof local?.source === 'string' ? local.source : ''
  if (localSource.startsWith('link:')) {
    return replaceLinkedCopy(manager, name, localSource.slice('link:'.length), spec, latest.version)
  }
  // A Git copy updates in place; a registry copy is removed and reinstalled.
  if (local?.update === 'git') {
    const result = await manager.updateBundle(name, latest.version, { spec })
    const ok = result?.result?.application === 'applied'
    return {
      ok,
      status: 'updated',
      message: ok ? `已更新到 ${latest.version}` : (result?.result?.error?.diagnostic ?? '更新失败'),
      detail: result,
    }
  }
  if (local !== undefined) {
    const removed = await manager.removeBundle(name)
    if (removed?.application === 'failed') {
      return { ok: false, status: 'remove-failed', message: removed?.error?.diagnostic ?? '卸载旧版本失败', detail: removed }
    }
  }
  const installed = await manager.installBundle(spec, { expected: { name, version: latest.version } })
  const ok = installed?.application === 'applied'
  return {
    ok,
    status: 'installed',
    message: ok ? `已安装 ${latest.version}` : (installed?.error?.diagnostic ?? '安装失败'),
    detail: installed,
  }
}

function json (body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  })
}

/** Mount the routes on the connection fetch seam, which can activate after this plugin. */
function mountRoutes (ctx, config) {
  const s = settings(config)
  ctx.inject(['connection'], (child) => {
    const connection = child.connection
    if (connection === undefined || connection === null || typeof connection.fetch?.register !== 'function') return
    child.effect(() => connection.fetch.register({
      path: STATUS_ROUTE,
      methods: ['GET'],
      requestBody: 'buffered',
      fetch: async () => {
        try {
          return json({ ok: true, ...await readStatus(s) })
        } catch (error) {
          return json({ ok: false, message: error instanceof Error ? error.message : String(error) }, 500)
        }
      },
    }), 'release: status route')
    child.effect(() => connection.fetch.register({
      path: CHECK_ROUTE,
      methods: ['POST'],
      requestBody: 'buffered',
      fetch: async () => {
        try {
          return json({ ok: true, report: await runCheck(s) })
        } catch (error) {
          return json({ ok: false, message: error instanceof Error ? error.message : String(error) }, 500)
        }
      },
    }), 'release: check route')
    child.effect(() => connection.fetch.register({
      path: PUBLISH_ROUTE,
      methods: ['POST'],
      requestBody: 'buffered',
      fetch: async (request) => {
        if (progress.running) return json({ ok: false, message: '已有发布任务在执行' }, 409)
        let body = {}
        try {
          body = await request.json()
        } catch {
          body = {}
        }
        const versions = body?.versions ?? {}
        if (Object.keys(versions).length === 0) return json({ ok: false, message: '没有选择要发布的插件版本' }, 400)
        progress = { running: true, phase: 'publish', steps: [], log: [], finishedAt: null, ok: null }
        void runPublish(s, versions, body?.message)
        return json({ ok: true, started: true })
      },
    }), 'release: publish route')
    child.effect(() => connection.fetch.register({
      path: PROGRESS_ROUTE,
      methods: ['GET'],
      requestBody: 'buffered',
      fetch: async () => json({ ok: true, progress }),
    }), 'release: progress route')
    child.effect(() => connection.fetch.register({
      path: UPDATES_ROUTE,
      methods: ['GET'],
      requestBody: 'buffered',
      fetch: async () => {
        try {
          return json(await readUpdates(s, ctx))
        } catch (error) {
          return json({ ok: false, message: error instanceof Error ? error.message : String(error) }, 500)
        }
      },
    }), 'release: updates route')
    child.effect(() => connection.fetch.register({
      path: UPGRADE_ROUTE,
      methods: ['POST'],
      requestBody: 'buffered',
      fetch: async (request) => {
        let body = {}
        try {
          body = await request.json()
        } catch {
          body = {}
        }
        const name = typeof body?.name === 'string' ? body.name : ''
        if (name === '') return json({ ok: false, message: '缺少插件名' }, 400)
        try {
          return json(await upgradeOne(s, ctx, name))
        } catch (error) {
          return json({ ok: false, message: error instanceof Error ? error.message : String(error) }, 500)
        }
      },
    }), 'release: upgrade route')
  })
}

/** Host entry: the whole surface is the browser half. */
export function apply (ctx, config) {
  mountRoutes(ctx, config)
}

/** Test seam for tools/release-button-safe-update.mjs: the replacement helpers, nothing else. */
export const __test = { replaceLinkedCopy, restoreMissing }
