/**
 * Host half of the goal-anchor bundle.
 *
 * One record per conversation: the approved main goal, its second-level
 * subgoals, at most one pending request to change the goal, and the archive of
 * finished goals and subgoals. Records live beside the working directory, so a
 * conversation keeps its history with the project it belongs to.
 *
 * The record in `.dsh/goal-anchor/sessions/<sessionId>.json` is authoritative;
 * the matching `.md` file is a human-readable mirror. Agents never write either
 * file directly: they read and write through the tools registered here, and a
 * pre-execute guard refuses direct writes.
 *
 * This bundle imports no `@deepseek-ai/*` package: a workspace-linked bundle
 * cannot resolve them, so tool definitions and user messages are built by hand
 * from the shapes the registry documents.
 */
import { randomUUID } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { isAbsolute, join, resolve } from 'node:path'

export const name = 'goal-anchor'
export const inject = ['connection', 'agents', 'tools', 'workingDirectory', 'subagents']

/** Exact route below `/api` that the panel reads and posts to. */
const ROUTE = '/api/goal-anchor/state'
const STATE_DIR = '.dsh/goal-anchor'
const SESSIONS_DIR = '.dsh/goal-anchor/sessions'

const MAX_SUBGOALS = 5
const MAX_GOAL_CHARS = 4000
const MAX_TITLE_CHARS = 120
const MAX_RELATION_CHARS = 200
const MAX_ARCHIVE = 500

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

function sessionDir(cwd) {
  return join(cwd, SESSIONS_DIR)
}

function statePath(cwd, sessionId) {
  return join(sessionDir(cwd), `${sessionId}.json`)
}

function mirrorPath(cwd, sessionId) {
  return join(sessionDir(cwd), `${sessionId}.md`)
}

function emptyState() {
  return {
    goal: '',
    revision: 0,
    updatedAt: 0,
    subgoals: [],
    pending: null,
    archive: [],
  }
}

function normalizeState(raw) {
  const source = raw !== null && typeof raw === 'object' ? raw : {}
  const subgoals = Array.isArray(source.subgoals) ? source.subgoals : []
  const pending = source.pending !== null && typeof source.pending === 'object' ? source.pending : null
  const archive = Array.isArray(source.archive) ? source.archive : []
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
        conversationId: typeof entry.conversationId === 'string' ? entry.conversationId : '',
      })),
    pending: pending !== null && typeof pending.goal === 'string'
      ? {
        goal: pending.goal,
        reason: typeof pending.reason === 'string' ? pending.reason : '',
        requestedAt: Number.isFinite(pending.requestedAt) ? pending.requestedAt : 0,
        sessionId: typeof pending.sessionId === 'string' ? pending.sessionId : '',
      }
      : null,
    archive: archive
      .filter((entry) => entry !== null && typeof entry === 'object')
      .slice(-MAX_ARCHIVE)
      .map((entry) => ({
        kind: entry.kind === 'goal' ? 'goal' : 'subgoal',
        title: typeof entry.title === 'string' ? entry.title : '',
        agent: typeof entry.agent === 'string' ? entry.agent : '',
        goalTitle: typeof entry.goalTitle === 'string' ? entry.goalTitle : '',
        completedAt: Number.isFinite(entry.completedAt) ? entry.completedAt : 0,
      })),
  }
}

async function readState(cwd, sessionId) {
  try {
    return normalizeState(JSON.parse(await readFile(statePath(cwd, sessionId), 'utf8')))
  } catch {
    return emptyState()
  }
}

function mirrorText(state) {
  const lines = [
    '# 主目标',
    '',
    state.goal === '' ? '（尚未设置）' : state.goal,
    '',
    `修订号：${String(state.revision)}`,
    '',
    '## 子任务',
  ]
  if (state.subgoals.length === 0) {
    lines.push('', '（暂无）')
  } else {
    for (const entry of state.subgoals) {
      lines.push('', `- ${entry.title}（负责子智能体：${entry.agent}）`)
    }
  }
  if (state.archive.length > 0) {
    lines.push('', '## 已完成')
    for (const entry of state.archive) {
      if (entry.kind === 'goal') lines.push('', `- 「${entry.title}」`)
      else lines.push(`  - ${entry.title}（${entry.agent}）`)
    }
  }
  lines.push('', '> 本文件由 goal-anchor 插件根据已批准的记录生成，直接编辑不会生效。')
  return `${lines.join('\n')}\n`
}

async function writeState(cwd, sessionId, state) {
  await mkdir(sessionDir(cwd), { recursive: true })
  await writeFile(statePath(cwd, sessionId), `${JSON.stringify(state, null, 2)}\n`, 'utf8')
  await writeFile(mirrorPath(cwd, sessionId), mirrorText(state), 'utf8')
}

/** Whether one tool call targets a file this plugin owns. */
function isOwnedTarget(cwd, candidate) {
  if (typeof candidate !== 'string' || candidate === '') return false
  const absolute = resolve(cwd, candidate)
  const dir = sessionDir(cwd)
  return absolute.startsWith(dir)
}

function isSingleSentence(text) {
  const trimmed = text.trim()
  if (trimmed === '') return false
  const body = trimmed.replace(/[。．.!！?？]+$/u, '')
  return !/[。．.!！?？\n]/u.test(body)
}

/**
 * Whether a settled subagent run delivered a DONE receipt. A normal stop alone
 * is not delivery: the final line must start with `DONE <absolute path>`.
 */
function deliveredDone(info) {
  if (info === null || typeof info !== 'object' || info.stopReason !== 'completed') return false
  const blocks = info.lastAssistantMessage
  if (!Array.isArray(blocks)) return false
  const text = blocks
    .filter((block) => block !== null && typeof block === 'object' && block.type === 'text' && typeof block.text === 'string')
    .map((block) => block.text)
    .join('\n')
  const lines = text.split(/\r?\n/).map((line) => line.trim()).filter((line) => line !== '')
  const last = lines[lines.length - 1]
  if (last === undefined) return false
  const match = /^DONE\s+(\S.*)$/.exec(last)
  if (match === null) return false
  return isAbsolute(match[1].split(/\s+/)[0])
}

function httpJson(value, status = 200) {
  return new Response(JSON.stringify(value), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  })
}

function freezeDeep(value) {
  if (value === null || typeof value !== 'object') return value
  for (const key of Object.keys(value)) freezeDeep(value[key])
  return Object.freeze(value)
}

function userMessage(text) {
  return freezeDeep({
    id: randomUUID(),
    role: 'user',
    content: [{ type: 'text', text }],
    source: { kind: 'user' },
  })
}

/** The conversation (root session) an agent belongs to. */
function conversationOf(ctx, agent) {
  try {
    const subagents = ctx.get('subagents')
    if (subagents !== undefined) return subagents.rootOf(agent)
  } catch {
    /* fall back to the agent itself */
  }
  return agent
}

/** Resolve cwd + conversation for one live session id. */
function contextOf(ctx, sessionId) {
  const agent = typeof sessionId === 'string' ? ctx.agents.get(sessionId) : undefined
  if (agent === undefined) return undefined
  try {
    const cwd = ctx.workingDirectory.get(agent.session)
    const conversation = conversationOf(ctx, agent)
    return { cwd, conversationId: String(conversation.id) }
  } catch {
    return undefined
  }
}

/** Append the session id a panel request came from, once per change. */
async function recordSeen(ctx, sessionId) {
  try {
    const cwd = ctx.workingDirectory.defaultDirectory
    const file = join(cwd, STATE_DIR, 'seen.log')
    await mkdir(join(cwd, STATE_DIR), { recursive: true })
    let previous = ''
    try {
      const text = await readFile(file, 'utf8')
      const lines = text.trim().split('\n')
      previous = lines[lines.length - 1] ?? ''
    } catch {
      previous = ''
    }
    if (previous.endsWith(` ${sessionId}`) || previous.endsWith(` ${sessionId}\r`)) return
    await writeFile(file, `${new Date().toISOString()} ${sessionId}\n`, { encoding: 'utf8', flag: 'a' })
  } catch {
    /* best effort */
  }
}

/** Wake the conversation root so the total organizer re-reads a changed goal. */function wakeRoot(ctx, sessionId, text) {
  const agent = typeof sessionId === 'string' ? ctx.agents.get(sessionId) : undefined
  if (agent === undefined) return
  const root = conversationOf(ctx, agent)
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
        const sessionId = url.searchParams.get('sessionId') ?? ''
        void recordSeen(ctx, sessionId)
        const context = contextOf(ctx, sessionId)
        if (context === undefined) return httpJson({ ok: false, error: '这个对话没有活动的智能体' }, 404)
        const state = await readState(context.cwd, context.conversationId)
        return httpJson({ ok: true, cwd: context.cwd, sessionId: context.conversationId, state })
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

      const sessionId = typeof body.sessionId === 'string' ? body.sessionId : ''
      const context = contextOf(ctx, sessionId)

      if (typeof body.action === 'string' && body.action === 'diag') {
        const stage = typeof body.stage === 'string' ? body.stage : 'unknown'
        const message = typeof body.message === 'string' ? body.message : ''
        const cwd = context?.cwd ?? ctx.workingDirectory.defaultDirectory
        try {
          await mkdir(join(cwd, STATE_DIR), { recursive: true })
          await writeFile(join(cwd, STATE_DIR, 'diag.log'), `${new Date().toISOString()} [${stage}] ${message}\n`, { encoding: 'utf8', flag: 'a' })
        } catch {
          /* diagnostics must never fail the caller */
        }
        return httpJson({ ok: true })
      }

      if (context === undefined) return httpJson({ ok: false, error: '这个对话没有活动的智能体' }, 404)
      const { cwd, conversationId } = context
      const state = await readState(cwd, conversationId)
      const action = typeof body.action === 'string' ? body.action : ''

      if (action === 'set-goal') {
        const goal = typeof body.goal === 'string' ? body.goal.trim() : ''
        if (goal === '') return httpJson({ ok: false, error: '主目标不能为空' }, 400)
        if (goal.length > MAX_GOAL_CHARS) return httpJson({ ok: false, error: `主目标超过 ${String(MAX_GOAL_CHARS)} 字` }, 400)
        const next = { ...state, goal, revision: state.revision + 1, updatedAt: Date.now(), pending: null }
        await writeState(cwd, conversationId, next)
        wakeRoot(ctx, sessionId, `用户更新了主目标，请重新校准当前计划：${goal}`)
        return httpJson({ ok: true, sessionId: conversationId, state: next })
      }

      if (action === 'approve') {
        if (state.pending === null) return httpJson({ ok: false, error: '没有待批准的修改' }, 409)
        const next = { ...state, goal: state.pending.goal, revision: state.revision + 1, updatedAt: Date.now(), pending: null }
        await writeState(cwd, conversationId, next)
        wakeRoot(ctx, sessionId ?? state.pending.sessionId, `用户批准了主目标修改，请按新的主目标校准计划：${next.goal}`)
        return httpJson({ ok: true, sessionId: conversationId, state: next })
      }

      if (action === 'reject') {
        if (state.pending === null) return httpJson({ ok: false, error: '没有待批准的修改' }, 409)
        const next = { ...state, pending: null, updatedAt: Date.now() }
        await writeState(cwd, conversationId, next)
        wakeRoot(ctx, sessionId ?? state.pending.sessionId, '用户驳回了主目标修改申请，请保持当前主目标不变。')
        return httpJson({ ok: true, sessionId: conversationId, state: next })
      }

      if (action === 'complete-goal') {
        if (state.goal === '') return httpJson({ ok: false, error: '还没有主目标' }, 409)
        const now = Date.now()
        const archived = [
          ...state.archive,
          { kind: 'goal', title: state.goal, agent: '', goalTitle: state.goal, completedAt: now },
          ...state.subgoals.map((entry) => ({
            kind: 'subgoal',
            title: entry.title,
            agent: entry.agent,
            goalTitle: state.goal,
            completedAt: now,
          })),
        ].slice(-MAX_ARCHIVE)
        const next = {
          ...state,
          goal: '',
          subgoals: [],
          pending: null,
          revision: state.revision + 1,
          updatedAt: now,
          archive: archived,
        }
        await writeState(cwd, conversationId, next)
        wakeRoot(ctx, sessionId, '用户把当前主目标标记为完成，请等待或询问新的主目标，不要再按旧目标推进。')
        return httpJson({ ok: true, sessionId: conversationId, state: next })
      }

      return httpJson({ ok: false, error: `未知操作：${action}` }, 400)
    },
  }

  ctx.effect(() => ctx.connection.fetch.register(route), 'goal-anchor: state route')

  // A settled organizer only counts as finished when it ended normally and its
  // final line is a DONE receipt. BLOCKED, errors and aborts stay in the active
  // list. Children below an organizer are not tracked, so only subgoals whose
  // writer is this exact session move to the archive.
  ctx.on('subagent/end', (info) => {
    void (async () => {
      const endedId = String(info?.id ?? '')
      if (endedId === '') return
      if (!deliveredDone(info)) return
      const agent = ctx.agents.get(endedId)
      if (agent === undefined) return
      let cwd
      let conversationId
      try {
        cwd = ctx.workingDirectory.get(agent.session)
        conversationId = String(conversationOf(ctx, agent).id)
      } catch {
        return
      }
      const state = await readState(cwd, conversationId)
      const done = state.subgoals.filter((entry) => entry.sessionId === endedId)
      if (done.length === 0) return
      const now = Date.now()
      const archive = [
        ...state.archive,
        ...done.map((entry) => ({
          kind: 'subgoal',
          title: entry.title,
          agent: entry.agent,
          goalTitle: state.goal,
          completedAt: now,
        })),
      ].slice(-MAX_ARCHIVE)
      const next = {
        ...state,
        subgoals: state.subgoals.filter((entry) => entry.sessionId !== endedId),
        archive,
        updatedAt: now,
      }
      await writeState(cwd, conversationId, next)
    })().catch(() => {
      /* archiving is best effort */
    })
  })

  ctx.effect(() => ctx.tools.register({
    name: 'goal_anchor_read',
    description: 'Read this conversation’s approved main goal, its subgoals, the pending goal-change request, and the archive of finished items.',
    parameters: { type: 'object', properties: {}, additionalProperties: false },
    output: STATE_OUTPUT,
    execute: async (_args, exec) => {
      if (exec.agent === undefined) throw new Error('goal_anchor_read 需要调用方 agent')
      const cwd = await ctx.workingDirectory.ensure(exec.agent)
      const conversationId = String(conversationOf(ctx, exec.agent).id)
      const state = await readState(cwd, conversationId)
      return {
        goal: state.goal,
        revision: state.revision,
        subgoals: state.subgoals,
        pending: state.pending,
        archive: state.archive,
      }
    },
    presentCall: () => ({ card: 'generic', title: 'Read main goal', kind: 'read' }),
  }), 'goal-anchor: read tool')

  ctx.effect(() => ctx.tools.register({
    name: 'goal_anchor_write_subgoals',
    description: 'Replace this conversation’s subgoal list shown in the floating panel. At most 5 entries, each a single '
      + 'short sentence that states what the subagent is doing and how it serves the main goal. Do not write a '
      + 'sub-subtask: entries below the second level never appear in the panel.',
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
      if (parsed.length > MAX_SUBGOALS) throw new Error(`子任务最多 ${String(MAX_SUBGOALS)} 条`)
      const cwd = await ctx.workingDirectory.ensure(exec.agent)
      const conversationId = String(conversationOf(ctx, exec.agent).id)
      const state = await readState(cwd, conversationId)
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
        return { title, relation, agent, sessionId: String(exec.agent.id), conversationId }
      })
      const next = { ...state, subgoals: entries, updatedAt: Date.now() }
      const counts = new Map()
      for (const entry of entries) counts.set(entry.agent, (counts.get(entry.agent) ?? 0) + 1)
      const duplicates = [...counts.entries()].filter(([, count]) => count > 1).map(([name]) => name)
      if (duplicates.length > 0) {
        throw new Error(`同一个子智能体在活动区只能有一条，这几个重复了：${duplicates.join('、')}`)
      }
      // Replacing the list only removes rows from the active list. Removed rows
      // are never archived here: archiving belongs solely to a successful DONE
      // delivery in the subagent/end handler.
      await writeState(cwd, conversationId, next)
      return { subgoals: next.subgoals }
    },
    presentCall: () => ({ card: 'generic', title: 'Update subgoals', kind: 'other' }),
  }), 'goal-anchor: subgoal tool')

  ctx.effect(() => ctx.tools.register({
    name: 'goal_anchor_propose_goal',
    description: 'Request a change to this conversation’s main goal. The change does not take effect until the user '
      + 'approves it in the floating panel. Use this instead of editing the goal file: direct edits are refused.',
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
      const conversationId = String(conversationOf(ctx, exec.agent).id)
      const state = await readState(cwd, conversationId)
      const next = {
        ...state,
        updatedAt: Date.now(),
        pending: { goal, reason, requestedAt: Date.now(), sessionId: String(exec.agent.id) },
      }
      await writeState(cwd, conversationId, next)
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
            reason: '主目标和子任务只能通过 goal_anchor_* 工具或用户在浮窗中的操作修改；直接写文件被拒绝。',
          }
        }
      }
    }
    return next()
  })
}
