/**
 * Host half of the goal-anchor bundle.
 *
 * Owns one record per working directory: the approved main goal, the
 * second-level subgoal list, and at most one pending request to change the
 * main goal. The Client module renders that record as a floating panel and
 * posts user decisions back through a same-origin route.
 *
 * The record in `.dsh/goal-anchor/state.json` is authoritative; `.dsh/main-goal.md`
 * is a human-readable mirror. Agents never write either file directly: they read
 * and write through the tools registered here, and a pre-execute guard refuses
 * direct writes to the main goal.
 *
 * This bundle imports no `@deepseek-ai/*` package: a workspace-linked bundle
 * cannot resolve them, so the tool definitions and user messages are built by
 * hand from the shapes the registry documents.
 */
import { randomUUID } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'

export const name = 'goal-anchor'
export const inject = ['connection', 'agents', 'tools', 'workingDirectory']

/** Exact route below `/api` that the floating panel reads and posts to. */
const ROUTE = '/api/goal-anchor/state'
const STATE_DIR = '.dsh/goal-anchor'
const STATE_FILE = 'state.json'
const MIRROR_FILE = '.dsh/main-goal.md'

const MAX_SUBGOALS = 5
const MAX_GOAL_CHARS = 4000
const MAX_TITLE_CHARS = 120
const MAX_RELATION_CHARS = 200

/** Render one tool value as the single text block the panel expects. */
function outputOf(schema) {
  return {
    schema,
    render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }],
  }
}

const STATE_OUTPUT = outputOf({
  type: 'object',
  properties: {},
  additionalProperties: true,
})

/** Absolute directory holding the record for one working directory. */
function stateDir(cwd) {
  return join(cwd, STATE_DIR)
}

function statePath(cwd) {
  return join(stateDir(cwd), STATE_FILE)
}

function mirrorPath(cwd) {
  return join(cwd, '.dsh', 'main-goal.md')
}

/** Coerce a stored record into the shape this plugin relies on. */
function normalizeState(raw) {
  const source = raw !== null && typeof raw === 'object' ? raw : {}
  const subgoals = Array.isArray(source.subgoals) ? source.subgoals : []
  const pending = source.pending !== null && typeof source.pending === 'object' ? source.pending : null
  return {
    goal: typeof source.goal === 'string' ? source.goal : '',
    revision: Number.isSafeInteger(source.revision) ? source.revision : 0,
    updatedAt: Number.isFinite(source.updatedAt) ? source.updatedAt : 0,
    subgoals: subgoals
      .filter((entry) => entry !== null && typeof entry === 'object')
      .slice(0, MAX_SUBGOALS)
      .map((entry) => ({
        title: typeof entry.title === 'string' ? entry.title : '',
        relation: typeof entry.relation === 'string' ? entry.relation : '',
        agent: typeof entry.agent === 'string' ? entry.agent : '',
        sessionId: typeof entry.sessionId === 'string' ? entry.sessionId : '',
      })),
    pending: pending !== null && typeof pending.goal === 'string'
      ? {
        goal: pending.goal,
        reason: typeof pending.reason === 'string' ? pending.reason : '',
        requestedAt: Number.isFinite(pending.requestedAt) ? pending.requestedAt : 0,
        sessionId: typeof pending.sessionId === 'string' ? pending.sessionId : '',
      }
      : null,
  }
}

async function readState(cwd) {
  try {
    return normalizeState(JSON.parse(await readFile(statePath(cwd), 'utf8')))
  } catch {
    return normalizeState(null)
  }
}

/** Render the human-readable mirror next to the authoritative record. */
function mirrorText(state) {
  const lines = [
    '# 主目标',
    '',
    state.goal === '' ? '（尚未设置）' : state.goal,
    '',
    `修订号：${String(state.revision)}`,
    '',
    '## 二级子任务',
  ]
  if (state.subgoals.length === 0) {
    lines.push('', '（暂无）')
  } else {
    for (const entry of state.subgoals) {
      lines.push('', `- ${entry.title}（负责子智能体：${entry.agent}）`)
    }
  }
  lines.push('', '> 本文件由 goal-anchor 插件根据已批准的记录生成，直接编辑不会生效。')
  return `${lines.join('\n')}\n`
}

async function writeState(cwd, state) {
  await mkdir(stateDir(cwd), { recursive: true })
  await writeFile(statePath(cwd), `${JSON.stringify(state, null, 2)}\n`, 'utf8')
  await mkdir(join(cwd, '.dsh'), { recursive: true })
  await writeFile(mirrorPath(cwd), mirrorText(state), 'utf8')
}

/** Whether one tool call targets a file this plugin owns. */
function isOwnedTarget(cwd, candidate) {
  if (typeof candidate !== 'string' || candidate === '') return false
  const absolute = resolve(cwd, candidate)
  return absolute === mirrorPath(cwd) || absolute === statePath(cwd)
}

/** One short sentence: no newline and at most one terminator, at the end. */
function isSingleSentence(text) {
  const trimmed = text.trim()
  if (trimmed === '') return false
  const body = trimmed.replace(/[。．.!！?？]+$/u, '')
  return !/[。．.!！?？\n]/u.test(body)
}

function httpJson(value, status = 200) {
  return new Response(JSON.stringify(value), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  })
}

/** Deep-freeze a message the way the LLM package does before publication. */
function freezeDeep(value) {
  if (value === null || typeof value !== 'object') return value
  for (const key of Object.keys(value)) freezeDeep(value[key])
  return Object.freeze(value)
}

/** Build one user message without importing the LLM package. */
function userMessage(text) {
  return freezeDeep({
    id: randomUUID(),
    role: 'user',
    content: [{ type: 'text', text }],
    source: { kind: 'user' },
  })
}

/** Working directory the floating panel was last shown for. */
let lastKnownCwd

/** Resolve the working directory one request is about. */
function requestCwd(ctx, sessionId, explicit) {
  if (typeof explicit === 'string' && explicit.trim() !== '') {
    const cwd = resolve(explicit.trim())
    lastKnownCwd = cwd
    return cwd
  }
  if (typeof sessionId === 'string' && sessionId !== '') {
    const agent = ctx.agents.get(sessionId)
    if (agent !== undefined) {
      try {
        const cwd = ctx.workingDirectory.get(agent.session)
        lastKnownCwd = cwd
        return cwd
      } catch {
        /* fall through */
      }
    }
  }
  // The panel lives in the frame-wide overlay, which carries no session, so the
  // last directory seen wins; otherwise take the first live agent's directory.
  if (lastKnownCwd !== undefined) return lastKnownCwd
  try {
    for (const agent of ctx.agents.list()) {
      try {
        const cwd = ctx.workingDirectory.get(agent.session)
        lastKnownCwd = cwd
        return cwd
      } catch {
        /* try the next live agent */
      }
    }
  } catch {
    /* fall through to the default directory */
  }
  return ctx.workingDirectory.defaultDirectory
}

/** Wake the subagent-tree root so the total organizer re-reads an updated main goal. */
function wakeRoot(ctx, sessionId, text) {
  const agent = typeof sessionId === 'string' ? ctx.agents.get(sessionId) : undefined
  if (agent === undefined) return
  let root = agent
  try {
    const subagents = ctx.get('subagents')
    if (subagents !== undefined) root = subagents.rootOf(agent)
  } catch {
    /* keep the calling agent */
  }
  try {
    root.followup(userMessage(text))
  } catch {
    /* a closed driver must not fail the write */
  }
}

export function apply(ctx) {
  const route = {
    path: ROUTE,
    methods: ['GET', 'POST'],
    requestBody: 'buffered',
    fetch: async (request) => {
      const url = new URL(request.url)
      if (request.method === 'GET') {
        const sessionId = url.searchParams.get('sessionId') ?? undefined
        const cwd = requestCwd(ctx, sessionId, url.searchParams.get('cwd'))
        const state = await readState(cwd)
        return httpJson({ ok: true, cwd, state })
      }

      let body
      try {
        body = await request.json()
      } catch {
        return httpJson({ ok: false, error: '请求体不是合法 JSON' }, 400)
      }
      if (body === null || typeof body !== 'object') {
        return httpJson({ ok: false, error: '请求体必须是对象' }, 400)
      }
      const sessionId = typeof body.sessionId === 'string' ? body.sessionId : undefined
      const cwd = requestCwd(ctx, sessionId, body.cwd)
      const state = await readState(cwd)
      const action = typeof body.action === 'string' ? body.action : ''

      if (action === 'set-goal') {
        const goal = typeof body.goal === 'string' ? body.goal.trim() : ''
        if (goal === '') return httpJson({ ok: false, error: '主目标不能为空' }, 400)
        if (goal.length > MAX_GOAL_CHARS) return httpJson({ ok: false, error: `主目标超过 ${String(MAX_GOAL_CHARS)} 字` }, 400)
        const next = {
          ...state,
          goal,
          revision: state.revision + 1,
          updatedAt: Date.now(),
          pending: null,
        }
        await writeState(cwd, next)
        wakeRoot(ctx, sessionId, `用户更新了主目标，请重新校准当前计划：${goal}`)
        return httpJson({ ok: true, cwd, state: next })
      }

      if (action === 'approve') {
        if (state.pending === null) return httpJson({ ok: false, error: '没有待批准的修改' }, 409)
        const next = {
          ...state,
          goal: state.pending.goal,
          revision: state.revision + 1,
          updatedAt: Date.now(),
          pending: null,
        }
        await writeState(cwd, next)
        wakeRoot(ctx, sessionId ?? state.pending.sessionId, `用户批准了主目标修改，请按新的主目标校准计划：${next.goal}`)
        return httpJson({ ok: true, cwd, state: next })
      }

      if (action === 'reject') {
        if (state.pending === null) return httpJson({ ok: false, error: '没有待批准的修改' }, 409)
        const next = { ...state, pending: null, updatedAt: Date.now() }
        await writeState(cwd, next)
        wakeRoot(ctx, sessionId ?? state.pending.sessionId, '用户驳回了主目标修改申请，请保持当前主目标不变。')
        return httpJson({ ok: true, cwd, state: next })
      }

      if (action === 'diag') {
        const stage = typeof body.stage === 'string' ? body.stage : 'unknown'
        const message = typeof body.message === 'string' ? body.message : ''
        const line = `${new Date().toISOString()} [${stage}] ${message}\n`
        try {
          await mkdir(stateDir(cwd), { recursive: true })
          await writeFile(join(stateDir(cwd), 'diag.log'), line, { encoding: 'utf8', flag: 'a' })
        } catch {
          /* diagnostics must never fail the caller */
        }
        return httpJson({ ok: true })
      }

      return httpJson({ ok: false, error: `未知操作：${action}` }, 400)
    },
  }

  ctx.effect(() => ctx.connection.fetch.register(route), 'goal-anchor: state route')

  ctx.effect(() => ctx.tools.register({
    name: 'goal_anchor_read',
    description: 'Read the approved main goal, its second-level subgoals, and any pending goal-change request for the current working directory.',
    parameters: { type: 'object', properties: {}, additionalProperties: false },
    output: STATE_OUTPUT,
    execute: async (_args, exec) => {
      if (exec.agent === undefined) throw new Error('goal_anchor_read 需要调用方 agent')
      const cwd = await ctx.workingDirectory.ensure(exec.agent)
      lastKnownCwd = cwd
      const state = await readState(cwd)
      return {
        goal: state.goal,
        revision: state.revision,
        subgoals: state.subgoals,
        pending: state.pending,
      }
    },
    presentCall: () => ({ card: 'generic', title: 'Read main goal', kind: 'read' }),
  }), 'goal-anchor: read tool')

  ctx.effect(() => ctx.tools.register({
    name: 'goal_anchor_write_subgoals',
    description: 'Replace the second-level subgoal list shown in the floating panel. '
      + 'Only the organizer writes here, at most 5 entries, each a single short sentence that states what the '
      + 'subagent is doing and how it serves the main goal. Do not write a sub-subtask: entries below the '
      + 'second level never appear in the panel.',
    parameters: {
      type: 'object',
      properties: {
        subgoals: {
          type: 'string',
          description: 'JSON array of {"title": string, "relation": string, "agent": string}. '
            + 'title is the one-sentence statement, relation names the effect on the main goal, '
            + 'agent is the subagent name doing the work.',
        },
      },
      required: ['subgoals'],
      additionalProperties: false,
    },
    output: STATE_OUTPUT,
    execute: async (args, exec) => {
      if (exec.agent === undefined) throw new Error('goal_anchor_write_subgoals 需要调用方 agent')
      let parsed
      try {
        parsed = JSON.parse(String(args.subgoals))
      } catch {
        throw new Error('subgoals 必须是合法 JSON 数组')
      }
      if (!Array.isArray(parsed)) throw new Error('subgoals 必须是 JSON 数组')
      if (parsed.length > MAX_SUBGOALS) throw new Error(`二级子任务最多 ${String(MAX_SUBGOALS)} 条`)
      const entries = parsed.map((entry, index) => {
        if (entry === null || typeof entry !== 'object') throw new Error(`第 ${String(index + 1)} 条不是对象`)
        const title = typeof entry.title === 'string' ? entry.title.trim() : ''
        const relation = typeof entry.relation === 'string' ? entry.relation.trim() : ''
        const agent = typeof entry.agent === 'string' ? entry.agent.trim() : ''
        if (title === '') throw new Error(`第 ${String(index + 1)} 条缺少 title`)
        if (title.length > MAX_TITLE_CHARS) throw new Error(`第 ${String(index + 1)} 条超过 ${String(MAX_TITLE_CHARS)} 字`)
        if (!isSingleSentence(title)) throw new Error(`第 ${String(index + 1)} 条必须是一句话`)
        if (relation === '') throw new Error(`第 ${String(index + 1)} 条缺少 relation`)
        if (relation.length > MAX_RELATION_CHARS) throw new Error(`第 ${String(index + 1)} 条 relation 超过 ${String(MAX_RELATION_CHARS)} 字`)
        if (agent === '') throw new Error(`第 ${String(index + 1)} 条缺少 agent`)
        return { title, relation, agent, sessionId: String(exec.agent.id) }
      })
      const cwd = await ctx.workingDirectory.ensure(exec.agent)
      lastKnownCwd = cwd
      const state = await readState(cwd)
      const next = { ...state, subgoals: entries, updatedAt: Date.now() }
      await writeState(cwd, next)
      return { subgoals: next.subgoals }
    },
    presentCall: () => ({ card: 'generic', title: 'Update subgoals', kind: 'other' }),
  }), 'goal-anchor: subgoal tool')

  ctx.effect(() => ctx.tools.register({
    name: 'goal_anchor_propose_goal',
    description: 'Request a change to the main goal. The change does not take effect until the user approves it in the '
      + 'floating panel. Use this instead of editing the goal file: direct edits are refused.',
    parameters: {
      type: 'object',
      properties: {
        goal: { type: 'string', description: 'The proposed main goal text.' },
        reason: { type: 'string', description: 'Why the main goal should change, in one sentence.' },
      },
      required: ['goal', 'reason'],
      additionalProperties: false,
    },
    output: STATE_OUTPUT,
    execute: async (args, exec) => {
      if (exec.agent === undefined) throw new Error('goal_anchor_propose_goal 需要调用方 agent')
      const goal = String(args.goal).trim()
      const reason = String(args.reason).trim()
      if (goal === '') throw new Error('goal 不能为空')
      if (goal.length > MAX_GOAL_CHARS) throw new Error(`goal 超过 ${String(MAX_GOAL_CHARS)} 字`)
      if (reason === '') throw new Error('reason 不能为空')
      const cwd = await ctx.workingDirectory.ensure(exec.agent)
      lastKnownCwd = cwd
      const state = await readState(cwd)
      const next = {
        ...state,
        updatedAt: Date.now(),
        pending: { goal, reason, requestedAt: Date.now(), sessionId: String(exec.agent.id) },
      }
      await writeState(cwd, next)
      return { pending: next.pending }
    },
    presentCall: () => ({ card: 'generic', title: 'Propose main goal change', kind: 'other' }),
  }), 'goal-anchor: propose tool')

  ctx.on('tools/pre-execute', async (exec, next) => {
    const args = exec.arguments
    if (args !== null && typeof args === 'object') {
      const candidate = args.file_path ?? args.path
      if (typeof candidate === 'string' && exec.agent !== undefined) {
        let cwd
        try {
          cwd = ctx.workingDirectory.get(exec.agent.session)
        } catch {
          cwd = undefined
        }
        if (cwd !== undefined && isOwnedTarget(cwd, candidate)) {
          return {
            kind: 'deny',
            reason: '主目标和二级子任务只能通过 goal_anchor_* 工具或用户在浮窗中的操作修改；直接写文件被拒绝。',
          }
        }
      }
    }
    return next()
  })
}
