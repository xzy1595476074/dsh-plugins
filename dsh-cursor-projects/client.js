/**
 * dsh-cursor-projects — browser half.
 *
 * A main-column panel: local Cursor projects on the left, their sessions or
 * task runs in the middle, and the selected transcript/run plus a task composer
 * on the right. Tasks are submitted as durable runs and polled by runId.
 */
window.__ModuleLoader__.load({
  id: 'dsh-cursor-projects',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const NS = 'cursor-projects'
    const API = '/plugins/dsh-cursor-projects/api'
    let localeRef = null

    const STRINGS = {
      en: {
        nav: 'Cursor projects',
        title: 'Cursor projects',
        subtitle: 'Local Cursor projects, sessions and durable Cursor tasks',
        projects: 'Projects',
        sessions: 'Sessions',
        tasks: 'Tasks',
        conversation: 'Conversation',
        search: 'Filter projects',
        refresh: 'Refresh',
        addWorkspace: 'Add workspace',
        addWorkspacePlaceholder: 'Absolute workspace path, e.g. F:\\Downloads\\sch',
        add: 'Add',
        cancel: 'Cancel',
        openInCursor: 'Open in Cursor',
        openedInCursor: 'Opened the project in Cursor.',
        setPath: 'Set path',
        pathPlaceholder: 'Absolute workspace path',
        save: 'Save',
        noProjects: 'No Cursor project sessions found.',
        noProjectsHint: 'Open a project in Cursor and start a chat, or register any workspace path above.',
        noSessions: 'No local Cursor sessions in this project.',
        noTasks: 'No Cursor tasks yet.',
        selectProject: 'Select a project',
        selectSession: 'Select a session to read its transcript.',
        selectRun: 'Select a task to inspect its state and result.',
        emptyConversation: 'Select a session or task, or submit a new task below.',
        composerLabel: 'Submit a task to this workspace',
        composerPlaceholder: 'Paste the full task or document. It is written to .cursor-tasks/<runId>/prompt.md; the CLI only receives a short instruction.',
        send: 'Submit task',
        submitting: 'Submitting…',
        mode: 'Mode',
        model: 'Model',
        modelPlaceholder: 'Optional model id',
        force: 'Allow shell (--force)',
        forceHint: 'Only for trusted workspaces. This lets Cursor run arbitrary commands on this machine.',
        trusted: 'Trusted',
        trust: 'Trust workspace',
        untrust: 'Untrust',
        trustRequired: 'Trust this workspace before enabling --force.',
        workspaceMissing: 'The workspace path is unknown. Set it before submitting.',
        taskNote: 'The run continues in the background; you can close this page and read result.md later.',
        runId: 'Run id',
        stateQueued: 'queued',
        stateRunning: 'running',
        stateFinished: 'finished',
        stateError: 'error',
        stateCancelled: 'cancelled',
        cancelTask: 'Cancel task',
        cancelling: 'Cancelling…',
        log: 'Output tail',
        result: 'Result',
        showResult: 'Show full result',
        hideResult: 'Hide result',
        noResult: 'result.md is not ready yet.',
        taskPath: 'Prompt file',
        resultPath: 'result.md',
        exitCode: 'Exit code',
        chatId: 'Chat id',
        started: 'Started',
        ended: 'Ended',
        elapsed: 'Elapsed',
        sourceWorkspace: 'registered workspace',
        cliFound: 'cursor-agent found',
        cliMissing: 'cursor-agent not found',
        authUnknown: 'Login not checked',
        authOk: 'CLI usable',
        authNeeded: 'CLI unavailable',
        probe: 'Check CLI',
        probing: 'Checking…',
        authHint: 'The Cursor CLI needs a working login and available models (agent login, or CURSOR_API_KEY). Tasks will fail until then.',
        pathUpdated: 'Workspace path saved.',
        sendFailed: 'Submit failed',
        errorPrefix: 'Error',
        justNow: 'just now',
        minutesAgo: 'm ago',
        hoursAgo: 'h ago',
        daysAgo: 'd ago',
        user: 'User',
        assistant: 'Cursor',
        toolCall: 'Tool',
        toolResult: 'Tool result',
        messages: 'messages',
        sessionCount: 'sessions',
        runCount: 'tasks',
        unknownPath: 'path unknown',
        workspaceBusy: 'This workspace already has an active task. Open it instead.',
        trustUpdated: 'Trust setting saved.',
      },
      zh: {
        nav: 'Cursor 项目',
        title: 'Cursor 项目',
        subtitle: '本机 Cursor 项目、会话与持久化 Cursor 任务',
        projects: '项目',
        sessions: '会话',
        tasks: '任务',
        conversation: '对话',
        search: '筛选项目',
        refresh: '刷新',
        addWorkspace: '登记工作区',
        addWorkspacePlaceholder: '工作区绝对路径，例如 F:\\Downloads\\sch',
        add: '登记',
        cancel: '取消',
        openInCursor: '在 Cursor 中打开',
        openedInCursor: '已在 Cursor 中打开项目。',
        setPath: '设置路径',
        pathPlaceholder: '工作区绝对路径',
        save: '保存',
        noProjects: '没有找到 Cursor 项目会话。',
        noProjectsHint: '在 Cursor 中打开项目并开始对话，或在上方登记任意工作区路径。',
        noSessions: '该项目还没有本地 Cursor 会话。',
        noTasks: '还没有 Cursor 任务。',
        selectProject: '选择一个项目',
        selectSession: '选择一个会话查看记录。',
        selectRun: '选择一个任务查看状态和结果。',
        emptyConversation: '选择会话或任务，或在下方提交一个新任务。',
        composerLabel: '向该工作区提交任务',
        composerPlaceholder: '粘贴完整任务或文档。它会被写入 .cursor-tasks/<runId>/prompt.md，CLI 只收到一句短指令。',
        send: '提交任务',
        submitting: '提交中…',
        mode: '模式',
        model: '模型',
        modelPlaceholder: '可选模型 id',
        force: '允许执行命令（--force）',
        forceHint: '仅对已信任工作区生效；这会让 Cursor 在本机执行任意命令。',
        trusted: '已信任',
        trust: '信任此工作区',
        untrust: '取消信任',
        trustRequired: '启用 --force 前需要先信任该工作区。',
        workspaceMissing: '尚未识别工作区路径，请先设置路径再提交。',
        taskNote: '任务在后台继续执行；可以关闭页面，之后读取 result.md。',
        runId: '任务 ID',
        stateQueued: '排队中',
        stateRunning: '运行中',
        stateFinished: '已完成',
        stateError: '失败',
        stateCancelled: '已取消',
        cancelTask: '取消任务',
        cancelling: '取消中…',
        log: '输出尾部',
        result: '结果',
        showResult: '查看完整结果',
        hideResult: '收起结果',
        noResult: 'result.md 尚未生成。',
        taskPath: 'Prompt 文件',
        resultPath: 'result.md',
        exitCode: '退出码',
        chatId: 'Chat id',
        started: '开始',
        ended: '结束',
        elapsed: '耗时',
        sourceWorkspace: '登记的工作区',
        cliFound: '已找到 cursor-agent',
        cliMissing: '未找到 cursor-agent',
        authUnknown: '尚未检测 CLI',
        authOk: 'CLI 可用',
        authNeeded: 'CLI 不可用',
        probe: '检测 CLI',
        probing: '检测中…',
        authHint: 'Cursor CLI 需要有效登录和可用模型（agent login 或 CURSOR_API_KEY），否则任务会失败。',
        pathUpdated: '工作区路径已保存。',
        sendFailed: '提交失败',
        errorPrefix: '错误',
        justNow: '刚刚',
        minutesAgo: ' 分钟前',
        hoursAgo: ' 小时前',
        daysAgo: ' 天前',
        user: '用户',
        assistant: 'Cursor',
        toolCall: '工具',
        toolResult: '工具结果',
        messages: '条消息',
        sessionCount: '个会话',
        runCount: '个任务',
        unknownPath: '路径未知',
        workspaceBusy: '该工作区已有进行中的任务，请直接打开它。',
        trustUpdated: '信任设置已保存。',
      },
    }

    function currentLocale() {
      try {
        return localeRef && localeRef.getSnapshot().active === 'zh' ? 'zh' : 'en'
      } catch {
        return 'en'
      }
    }

    function translate(key) {
      const locale = localeRef
      if (locale) {
        try {
          const value = locale.bind(NS)(key)
          if (typeof value === 'string' && value && value !== key) return value
        } catch {
          // fall through
        }
      }
      return STRINGS[currentLocale()][key] ?? STRINGS.en[key] ?? key
    }

    function useLocaleTick() {
      const [, force] = React.useState(0)
      React.useEffect(() => {
        const locale = localeRef
        if (!locale) return undefined
        return locale.subscribe(() => force((value) => value + 1))
      }, [])
    }

    function useT() {
      useLocaleTick()
      return translate
    }

    async function api(path, options) {
      const response = await fetch(`${API}${path}`, {
        headers: { 'content-type': 'application/json' },
        ...options,
      })
      const payload = await response.json().catch(() => ({}))
      if (!response.ok) {
        const error = new Error(payload.error || payload.message || response.statusText)
        error.payload = payload
        error.status = response.status
        throw error
      }
      return payload
    }

    function relativeTime(ms, t) {
      if (!ms) return ''
      const delta = Date.now() - ms
      if (delta < 60000) return t('justNow')
      const minutes = Math.floor(delta / 60000)
      if (minutes < 60) return `${minutes}${t('minutesAgo')}`
      const hours = Math.floor(minutes / 60)
      if (hours < 24) return `${hours}${t('hoursAgo')}`
      return `${Math.floor(hours / 24)}${t('daysAgo')}`
    }

    function formatBytes(bytes) {
      if (!Number.isFinite(bytes)) return ''
      if (bytes < 1024) return `${bytes} B`
      if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
      return `${(bytes / 1024 / 1024).toFixed(1)} MB`
    }

    function duration(run) {
      const start = run.startedAt ? new Date(run.startedAt).getTime() : run.createdAt
      const end = run.endedAt ? new Date(run.endedAt).getTime() : Date.now()
      if (!start) return ''
      const seconds = Math.max(0, Math.round((end - start) / 1000))
      if (seconds < 60) return `${seconds}s`
      return `${Math.floor(seconds / 60)}m ${seconds % 60}s`
    }

    function stateLabel(state, t) {
      if (state === 'queued') return t('stateQueued')
      if (state === 'running') return t('stateRunning')
      if (state === 'finished') return t('stateFinished')
      if (state === 'cancelled') return t('stateCancelled')
      return t('stateError')
    }

    function roleLabel(role, t) {
      if (role === 'user') return t('user')
      if (role === 'assistant') return t('assistant')
      return role
    }

    /* --------------------------------------------------------------- icon */

    function PanelIcon(props) {
      const size = props.size || 20
      const active = Boolean(props.active)
      return h(
        'svg',
        {
          width: size,
          height: size,
          viewBox: '0 0 24 24',
          fill: 'none',
          stroke: 'currentColor',
          strokeWidth: 1.8,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
          'aria-hidden': true,
          style: { display: 'block', opacity: active ? 1 : 0.82 },
        },
        h('rect', { x: 3, y: 3, width: 18, height: 18, rx: 5 }),
        h('path', { d: 'M7.5 8.5 11 12l-3.5 3.5' }),
        h('path', { d: 'M13 15.5h4' }),
      )
    }

    /* ---------------------------------------------------------- components */

    function MessageView(props) {
      const t = props.t
      const message = props.message
      return h(
        'div',
        { className: `cp-message cp-role-${message.role}` },
        h('div', { className: 'cp-message-role' }, roleLabel(message.role, t)),
        ...message.parts.map((part, index) => {
          if (part.type === 'text') return h('div', { key: index, className: 'cp-message-text' }, part.text)
          if (part.type === 'tool') {
            return h(
              'details',
              { key: index, className: 'cp-tool' },
              h('summary', null, `${t('toolCall')} · ${part.name}`),
              h('pre', null, part.input || '{}'),
            )
          }
          if (part.type === 'result') {
            return h(
              'details',
              { key: index, className: 'cp-tool cp-tool-result' },
              h('summary', null, t('toolResult')),
              h('pre', null, part.text || ''),
            )
          }
          return h('span', { key: index, className: 'cp-chip' }, part.label || 'block')
        }),
      )
    }

    function ProjectRow(props) {
      const t = props.t
      const project = props.project
      return h(
        'button',
        {
          type: 'button',
          className: `cp-project${props.active ? ' cp-active' : ''}`,
          onClick: props.onSelect,
          title: project.path || project.id,
        },
        h('span', { className: 'cp-project-name' }, project.name || project.id),
        h('span', { className: 'cp-project-path' }, project.path || t('unknownPath')),
        h(
          'span',
          { className: 'cp-project-meta' },
          h('span', null, project.source === 'workspace' ? t('sourceWorkspace') : `${project.sessions} ${t('sessionCount')}`),
          project.trusted ? h('span', { className: 'cp-trust' }, t('trusted')) : null,
        ),
      )
    }

    function SessionRow(props) {
      const t = props.t
      const session = props.session
      return h(
        'button',
        {
          type: 'button',
          className: `cp-session${props.active ? ' cp-active' : ''}`,
          onClick: props.onSelect,
          title: session.title,
        },
        h('span', { className: 'cp-session-title' }, session.title),
        h(
          'span',
          { className: 'cp-session-meta' },
          h('span', null, relativeTime(session.updatedAt, t)),
          h('span', null, formatBytes(session.bytes)),
        ),
      )
    }

    function RunRow(props) {
      const t = props.t
      const run = props.run
      return h(
        'button',
        {
          type: 'button',
          className: `cp-session cp-run-row${props.active ? ' cp-active' : ''}`,
          onClick: props.onSelect,
          title: run.runId,
        },
        h(
          'span',
          { className: 'cp-run-line' },
          h('span', { className: `cp-state-dot cp-state-${run.state}` }),
          h('span', { className: 'cp-run-title' }, run.title || run.runId),
        ),
        h(
          'span',
          { className: 'cp-session-meta' },
          h('span', { className: `cp-state-text cp-state-${run.state}` }, stateLabel(run.state, t)),
          h('span', null, relativeTime(run.createdAt, t)),
          run.exitCode !== null && run.exitCode !== undefined ? h('span', null, `exit ${run.exitCode}`) : null,
        ),
      )
    }

    function PathEditor(props) {
      const t = props.t
      const [value, setValue] = React.useState(props.initial || '')
      const [busy, setBusy] = React.useState(false)
      const [error, setError] = React.useState('')
      const save = async () => {
        setBusy(true)
        setError('')
        try {
          await api('/project-path', {
            method: 'POST',
            body: JSON.stringify({ projectId: props.projectId, path: value.trim() }),
          })
          props.onSaved(value.trim())
        } catch (caught) {
          setError(String(caught.message || caught))
        } finally {
          setBusy(false)
        }
      }
      return h(
        'div',
        { className: 'cp-path-editor' },
        h('input', {
          className: 'cp-input',
          value,
          placeholder: t('pathPlaceholder'),
          onChange: (event) => setValue(event.target.value),
          onKeyDown: (event) => {
            if (event.key === 'Enter') save()
            if (event.key === 'Escape') props.onCancel()
          },
        }),
        h(
          'div',
          { className: 'cp-row-actions' },
          h('button', { type: 'button', className: 'cp-button cp-primary', disabled: busy, onClick: save }, busy ? '…' : t('save')),
          h('button', { type: 'button', className: 'cp-button', onClick: props.onCancel }, t('cancel')),
        ),
        error ? h('div', { className: 'cp-error' }, error) : null,
      )
    }

    function TranscriptView(props) {
      const t = props.t
      if (props.state === 'loading') return h('div', { className: 'cp-empty' }, '…')
      if (props.state === 'error') return h('div', { className: 'cp-empty cp-error' }, props.error)
      if (!props.detail) return h('div', { className: 'cp-empty' }, t('selectSession'))
      return h(
        'div',
        { className: 'cp-transcript-inner' },
        h('div', { className: 'cp-transcript-title' }, props.detail.title),
        ...props.detail.messages.map((message, index) => h(MessageView, { key: index, t, message })),
      )
    }

    function RunDetail(props) {
      const t = props.t
      const [run, setRun] = React.useState(props.initialRun || null)
      const [error, setError] = React.useState('')
      const [result, setResult] = React.useState('')
      const [showResult, setShowResult] = React.useState(false)
      const [busy, setBusy] = React.useState(false)
      const [cancelling, setCancelling] = React.useState(false)
      const lastState = React.useRef('')

      const load = React.useCallback(async () => {
        try {
          const payload = await api(`/runs/${encodeURIComponent(props.runId)}?tail=60`)
          setRun(payload.run)
          setError('')
          if (payload.run.state !== lastState.current) {
            lastState.current = payload.run.state
            props.onChanged?.()
          }
        } catch (caught) {
          setError(String(caught.message || caught))
        }
      }, [props.runId])

      React.useEffect(() => {
        setRun(props.initialRun || null)
        setResult('')
        setShowResult(false)
        lastState.current = props.initialRun?.state || ''
      }, [props.runId])

      React.useEffect(() => {
        let cancelled = false
        let timer = null
        const tick = async () => {
          if (cancelled) return
          await load()
          const current = await api(`/runs/${encodeURIComponent(props.runId)}`).catch(() => null)
          if (!cancelled && current && (current.run.state === 'queued' || current.run.state === 'running')) {
            timer = setTimeout(tick, 1500)
          }
        }
        tick()
        return () => {
          cancelled = true
          if (timer) clearTimeout(timer)
        }
      }, [props.runId, load])

      const cancelRun = async () => {
        setCancelling(true)
        try {
          const payload = await api(`/runs/${encodeURIComponent(props.runId)}/cancel`, { method: 'POST', body: '{}' })
          setRun(payload.run)
          props.onChanged?.()
        } catch (caught) {
          setError(String(caught.message || caught))
        } finally {
          setCancelling(false)
        }
      }

      const loadResult = async () => {
        setBusy(true)
        try {
          const response = await fetch(`${API}/runs/${encodeURIComponent(props.runId)}/result`)
          if (!response.ok) throw new Error((await response.json().catch(() => ({}))).error || 'result_not_ready')
          setResult(await response.text())
          setShowResult(true)
        } catch (caught) {
          setError(String(caught.message || caught))
        } finally {
          setBusy(false)
        }
      }

      if (!run) return h('div', { className: 'cp-empty' }, error || '…')
      const active = run.state === 'queued' || run.state === 'running'
      return h(
        'div',
        { className: 'cp-run-detail' },
        h(
          'div',
          { className: 'cp-run-head' },
          h(
            'div',
            null,
            h('div', { className: 'cp-run-heading' }, run.title || run.runId),
            h('div', { className: 'cp-run-sub' }, `${t('runId')}: ${run.runId}`),
          ),
          h(
            'div',
            { className: 'cp-run-actions' },
            h('span', { className: `cp-state-badge cp-state-${run.state}` }, stateLabel(run.state, t)),
            h('span', { className: 'cp-run-duration' }, duration(run)),
            active
              ? h('button', { type: 'button', className: 'cp-button', disabled: cancelling, onClick: cancelRun }, cancelling ? t('cancelling') : t('cancelTask'))
              : null,
            h('button', { type: 'button', className: 'cp-button', onClick: load }, t('refresh')),
          ),
        ),
        error ? h('div', { className: 'cp-error' }, error) : null,
        h(
          'div',
          { className: 'cp-run-grid' },
          h('span', null, t('mode')),
          h('span', null, run.mode || 'agent'),
          h('span', null, t('model')),
          h('span', null, run.model || '(CLI default)'),
          h('span', null, t('exitCode')),
          h('span', null, run.exitCode === null || run.exitCode === undefined ? '—' : String(run.exitCode)),
          h('span', null, t('chatId')),
          h('span', null, run.chatId || '—'),
          h('span', null, t('started')),
          h('span', null, run.startedAt || '—'),
          h('span', null, t('taskPath')),
          h('span', { className: 'cp-mono' }, run.taskPath || '—'),
        ),
        run.error ? h('div', { className: 'cp-warning' }, `${t('errorPrefix')}: ${run.error}`) : null,
        h(
          'div',
          { className: 'cp-run-log-head' },
          h('span', null, t('log')),
          h('span', { className: 'cp-hint' }, t('taskNote')),
        ),
        h('pre', { className: 'cp-run-log' }, run.logTail || ''),
        h(
          'div',
          { className: 'cp-run-result-head' },
          h('span', null, t('result')),
          run.resultPreview
            ? h('button', { type: 'button', className: 'cp-link', disabled: busy, onClick: showResult ? () => setShowResult(false) : loadResult }, showResult ? t('hideResult') : t('showResult'))
            : h('span', { className: 'cp-hint' }, t('noResult')),
        ),
        showResult && result ? h('pre', { className: 'cp-run-result' }, result) : null,
      )
    }

    class ErrorBoundary extends React.Component {
      constructor(props) {
        super(props)
        this.state = { error: null }
      }

      static getDerivedStateFromError(error) {
        return { error }
      }

      render() {
        if (this.state.error) {
          return h(
            'div',
            { style: { padding: 16, color: 'var(--dsw-alias-state-error-primary)', fontSize: 12, lineHeight: 1.6 } },
            'Cursor projects failed to render: ',
            String(this.state.error?.message || this.state.error),
          )
        }
        return this.props.children
      }
    }

    function Panel() {
      return h(ErrorBoundary, null, h(Page))
    }

    function Page() {
      const t = useT()
      const [projects, setProjects] = React.useState([])
      const [projectsState, setProjectsState] = React.useState('loading')
      const [projectsError, setProjectsError] = React.useState('')
      const [filter, setFilter] = React.useState('')
      const [selectedProjectId, setSelectedProjectId] = React.useState(null)
      const [adding, setAdding] = React.useState(false)
      const [addPath, setAddPath] = React.useState('')
      const [addBusy, setAddBusy] = React.useState(false)
      const [addError, setAddError] = React.useState('')
      const [sessions, setSessions] = React.useState([])
      const [sessionsState, setSessionsState] = React.useState('idle')
      const [runs, setRuns] = React.useState([])
      const [runsState, setRunsState] = React.useState('idle')
      const [tab, setTab] = React.useState('sessions')
      const [selectedSessionId, setSelectedSessionId] = React.useState(null)
      const [detail, setDetail] = React.useState(null)
      const [detailState, setDetailState] = React.useState('idle')
      const [detailError, setDetailError] = React.useState('')
      const [selectedRunId, setSelectedRunId] = React.useState(null)
      const [selectedRun, setSelectedRun] = React.useState(null)
      const [editingPath, setEditingPath] = React.useState(false)
      const [notice, setNotice] = React.useState('')
      const [probe, setProbe] = React.useState(null)
      const [probing, setProbing] = React.useState(false)

      const selectedProject = projects.find((project) => project.id === selectedProjectId) || null

      const loadProjects = React.useCallback(async (refresh = false) => {
        setProjectsState('loading')
        setProjectsError('')
        try {
          const payload = await api(`/projects${refresh ? '?refresh=1' : ''}`)
          setProjects(payload.projects || [])
          setProjectsState('ready')
          setSelectedProjectId((current) => {
            if (current && payload.projects?.some((project) => project.id === current)) return current
            return payload.projects?.[0]?.id ?? null
          })
        } catch (caught) {
          setProjectsState('error')
          setProjectsError(String(caught.message || caught))
        }
      }, [])

      const loadSessions = React.useCallback(async (project) => {
        if (!project || project.source === 'workspace') {
          setSessions([])
          setSessionsState('ready')
          return
        }
        setSessionsState('loading')
        try {
          const payload = await api(`/sessions?project=${encodeURIComponent(project.id)}`)
          setSessions(payload.sessions || [])
          setSessionsState('ready')
        } catch (caught) {
          setSessions([])
          setSessionsState('error')
          setNotice(String(caught.message || caught))
        }
      }, [])

      const loadRuns = React.useCallback(async (project) => {
        if (!project) {
          setRuns([])
          setRunsState('idle')
          return
        }
        setRunsState('loading')
        try {
          const payload = await api(`/runs?projectId=${encodeURIComponent(project.id)}&limit=30`)
          setRuns(payload.runs || [])
          setRunsState('ready')
        } catch (caught) {
          setRuns([])
          setRunsState('error')
        }
      }, [])

      React.useEffect(() => {
        loadProjects()
        api('/probe', { method: 'POST', body: '{}' }).then(setProbe).catch(() => {})
      }, [loadProjects])

      React.useEffect(() => {
        setSelectedSessionId(null)
        setDetail(null)
        setSelectedRunId(null)
        setSelectedRun(null)
        setTab('sessions')
        if (!selectedProject) return
        loadSessions(selectedProject)
        loadRuns(selectedProject)
      }, [selectedProjectId, selectedProject?.path])

      React.useEffect(() => {
        if (!selectedProject || !selectedSessionId) {
          setDetail(null)
          setDetailState('idle')
          return
        }
        let cancelled = false
        setDetailState('loading')
        setDetailError('')
        api(`/session?project=${encodeURIComponent(selectedProject.id)}&id=${encodeURIComponent(selectedSessionId)}`)
          .then((payload) => {
            if (!cancelled) {
              setDetail(payload)
              setDetailState('ready')
            }
          })
          .catch((caught) => {
            if (!cancelled) {
              setDetailError(String(caught.message || caught))
              setDetailState('error')
            }
          })
        return () => {
          cancelled = true
        }
      }, [selectedProjectId, selectedSessionId])

      const visibleProjects = React.useMemo(() => {
        const query = filter.trim().toLowerCase()
        if (!query) return projects
        return projects.filter((project) => `${project.name} ${project.path} ${project.id}`.toLowerCase().includes(query))
      }, [projects, filter])

      const probeCli = async () => {
        setProbing(true)
        try {
          const result = await api('/probe', { method: 'POST', body: '{}' })
          setProbe(result)
        } catch (caught) {
          setNotice(String(caught.message || caught))
        } finally {
          setProbing(false)
        }
      }

      const registerWorkspace = async () => {
        const path = addPath.trim()
        if (!path) return
        setAddBusy(true)
        setAddError('')
        try {
          const payload = await api('/projects', { method: 'POST', body: JSON.stringify({ path }) })
          setAddPath('')
          setAdding(false)
          await loadProjects(true)
          if (payload.project?.id) setSelectedProjectId(payload.project.id)
        } catch (caught) {
          setAddError(String(caught.message || caught))
        } finally {
          setAddBusy(false)
        }
      }

      const setTrust = async (trusted) => {
        if (!selectedProject) return
        try {
          await api('/projects/trust', {
            method: 'POST',
            body: JSON.stringify({ projectId: selectedProject.id, trusted }),
          })
          setProjects((current) => current.map((project) => (project.id === selectedProject.id ? { ...project, trusted } : project)))
          setNotice(t('trustUpdated'))
        } catch (caught) {
          setNotice(String(caught.message || caught))
        }
      }

      const openInCursor = async () => {
        if (!selectedProject) return
        try {
          await api('/open', { method: 'POST', body: JSON.stringify({ projectId: selectedProject.id }) })
          setNotice(t('openedInCursor'))
        } catch (caught) {
          setNotice(String(caught.message || caught))
        }
      }

      const savePath = async (path) => {
        setEditingPath(false)
        setNotice(t('pathUpdated'))
        setProjects((current) => current.map((project) => (project.id === selectedProjectId ? { ...project, path, exists: true } : project)))
        await loadProjects(true)
      }

      const selectSession = (session) => {
        setSelectedRunId(null)
        setSelectedRun(null)
        setSelectedSessionId(session.id)
        setTab('sessions')
      }

      const selectRun = (run) => {
        setSelectedSessionId(null)
        setDetail(null)
        setSelectedRunId(run.runId)
        setSelectedRun(run)
        setTab('tasks')
      }

      const onSubmitted = async (run) => {
        setTab('tasks')
        setSelectedSessionId(null)
        setSelectedRunId(run.runId)
        setSelectedRun(run)
        if (selectedProject) await loadRuns(selectedProject)
      }

      return h(
        'div',
        { className: 'cp-root' },
        h('style', null, CSS),
        h(
          'header',
          { className: 'cp-header' },
          h(
            'div',
            null,
            h('div', { className: 'cp-title' }, t('title')),
            h('div', { className: 'cp-subtitle' }, t('subtitle')),
          ),
          h(
            'div',
            { className: 'cp-header-actions' },
            h(
              'span',
              { className: `cp-status cp-status-inline ${probe ? (probe.usable ? 'cp-ok-text' : 'cp-bad-text') : ''}` },
              probe ? `${probe.usable ? t('authOk') : t('authNeeded')} · models ${probe.models ?? 0}` : t('authUnknown'),
              h('button', { type: 'button', className: 'cp-link', onClick: probeCli, disabled: probing }, probing ? t('probing') : t('probe')),
            ),
            h(
              'button',
              { type: 'button', className: 'cp-button', onClick: () => loadProjects(true), disabled: projectsState === 'loading' },
              projectsState === 'loading' ? '…' : t('refresh'),
            ),
            selectedProject
              ? h('button', { type: 'button', className: 'cp-button', onClick: openInCursor }, t('openInCursor'))
              : null,
          ),
        ),
        notice
          ? h(
              'div',
              { className: 'cp-notice' },
              notice,
              h('button', { type: 'button', className: 'cp-link', onClick: () => setNotice('') }, '×'),
            )
          : null,
        probe && !probe.usable
          ? h('div', { className: 'cp-banner' }, t('authHint'))
          : null,
        h(
          'div',
          { className: 'cp-grid' },
          h(
            'section',
            { className: 'cp-column cp-projects' },
            h(
              'div',
              { className: 'cp-column-head' },
              h('span', null, t('projects')),
              h('span', { className: 'cp-count' }, projects.length),
            ),
            h('input', {
              className: 'cp-input cp-search',
              value: filter,
              placeholder: t('search'),
              onChange: (event) => setFilter(event.target.value),
            }),
            h(
              'div',
              { className: 'cp-add' },
              adding
                ? h(
                    'div',
                    { className: 'cp-add-form' },
                    h('input', {
                      className: 'cp-input cp-add-input',
                      value: addPath,
                      placeholder: t('addWorkspacePlaceholder'),
                      onChange: (event) => setAddPath(event.target.value),
                      onKeyDown: (event) => {
                        if (event.key === 'Enter') registerWorkspace()
                        if (event.key === 'Escape') {
                          setAdding(false)
                          setAddError('')
                        }
                      },
                    }),
                    h(
                      'div',
                      { className: 'cp-row-actions' },
                      h('button', { type: 'button', className: 'cp-button cp-primary', disabled: addBusy, onClick: registerWorkspace }, addBusy ? '…' : t('add')),
                      h('button', { type: 'button', className: 'cp-button', onClick: () => { setAdding(false); setAddError('') } }, t('cancel')),
                    ),
                    addError ? h('div', { className: 'cp-error' }, addError) : null,
                  )
                : h('button', { type: 'button', className: 'cp-link cp-add-toggle', onClick: () => setAdding(true) }, `+ ${t('addWorkspace')}`),
            ),
            h(
              'div',
              { className: 'cp-scroll' },
              projectsState === 'error' ? h('div', { className: 'cp-empty cp-error' }, projectsError) : null,
              projectsState === 'ready' && visibleProjects.length === 0
                ? h('div', { className: 'cp-empty' }, h('div', null, t('noProjects')), h('div', { className: 'cp-empty-hint' }, t('noProjectsHint')))
                : null,
              visibleProjects.map((project) =>
                h(ProjectRow, {
                  key: project.id,
                  t,
                  project,
                  active: project.id === selectedProjectId,
                  onSelect: () => {
                    setSelectedProjectId(project.id)
                    setEditingPath(false)
                    setNotice('')
                  },
                }),
              ),
            ),
          ),
          h(
            'section',
            { className: 'cp-column cp-sessions' },
            h(
              'div',
              { className: 'cp-column-head' },
              h('span', null, t('sessions')),
              h('span', { className: 'cp-count' }, tab === 'sessions' ? sessions.length : runs.length),
            ),
            selectedProject
              ? h(
                  'div',
                  { className: 'cp-project-summary' },
                  h('div', { className: 'cp-project-summary-name' }, selectedProject.name),
                  h('div', { className: 'cp-project-summary-path' }, selectedProject.path || t('unknownPath')),
                  h(
                    'div',
                    { className: 'cp-row-actions' },
                    selectedProject.path
                      ? h('button', { type: 'button', className: 'cp-link', onClick: () => setTrust(!selectedProject.trusted) }, selectedProject.trusted ? t('untrust') : t('trust'))
                      : null,
                    selectedProject.source !== 'workspace'
                      ? h('button', { type: 'button', className: 'cp-link', onClick: () => setEditingPath((value) => !value) }, t('setPath'))
                      : null,
                  ),
                  editingPath
                    ? h(PathEditor, {
                        t,
                        projectId: selectedProject.id,
                        initial: selectedProject.path,
                        onSaved: savePath,
                        onCancel: () => setEditingPath(false),
                      })
                    : null,
                  h(
                    'div',
                    { className: 'cp-tabs' },
                    h(
                      'button',
                      { type: 'button', className: `cp-tab${tab === 'sessions' ? ' cp-active' : ''}`, onClick: () => setTab('sessions') },
                      `${t('sessions')} ${sessions.length}`,
                    ),
                    h(
                      'button',
                      { type: 'button', className: `cp-tab${tab === 'tasks' ? ' cp-active' : ''}`, onClick: () => setTab('tasks') },
                      `${t('tasks')} ${runs.length}`,
                    ),
                  ),
                )
              : h('div', { className: 'cp-empty' }, t('selectProject')),
            h(
              'div',
              { className: 'cp-scroll' },
              tab === 'sessions'
                ? h(
                    React.Fragment,
                    null,
                    sessionsState === 'loading' ? h('div', { className: 'cp-empty' }, '…') : null,
                    sessionsState === 'ready' && sessions.length === 0 ? h('div', { className: 'cp-empty' }, t('noSessions')) : null,
                    sessions.map((session) =>
                      h(SessionRow, {
                        key: session.id,
                        t,
                        session,
                        active: session.id === selectedSessionId,
                        onSelect: () => selectSession(session),
                      }),
                    ),
                  )
                : h(
                    React.Fragment,
                    null,
                    runsState === 'loading' ? h('div', { className: 'cp-empty' }, '…') : null,
                    runsState === 'ready' && runs.length === 0 ? h('div', { className: 'cp-empty' }, t('noTasks')) : null,
                    runs.map((run) =>
                      h(RunRow, {
                        key: run.runId,
                        t,
                        run,
                        active: run.runId === selectedRunId,
                        onSelect: () => selectRun(run),
                      }),
                    ),
                  ),
            ),
          ),
          h(
            'section',
            { className: 'cp-column cp-conversation' },
            h(
              'div',
              { className: 'cp-column-head' },
              h('span', null, selectedRunId ? t('tasks') : t('conversation')),
              detail ? h('span', { className: 'cp-count' }, `${detail.messages?.length || 0} ${t('messages')}`) : null,
            ),
            h(
              'div',
              { className: 'cp-scroll cp-transcript' },
              selectedRunId
                ? h(RunDetail, {
                    key: selectedRunId,
                    t,
                    runId: selectedRunId,
                    initialRun: selectedRun,
                    onChanged: () => selectedProject && loadRuns(selectedProject),
                  })
                : selectedSessionId
                  ? h(TranscriptView, { t, state: detailState, detail, error: detailError })
                  : null,
              !selectedRunId && !selectedSessionId
                ? h('div', { className: 'cp-empty' }, selectedProject ? t('emptyConversation') : t('selectProject'))
                : null,
            ),
            selectedProject
              ? h(Composer, {
                  t,
                  project: selectedProject,
                  probe,
                  onSubmitted,
                })
              : null,
          ),
        ),
      )
    }

    function Composer(props) {
      const t = props.t
      const project = props.project
      const [prompt, setPrompt] = React.useState('')
      const [mode, setMode] = React.useState('agent')
      const [model, setModel] = React.useState('')
      const [force, setForce] = React.useState(false)
      const [submitting, setSubmitting] = React.useState(false)
      const [error, setError] = React.useState('')

      React.useEffect(() => {
        setForce(false)
        setError('')
      }, [project.id])

      const submit = async () => {
        const text = prompt.trim()
        if (!text || submitting) return
        if (!project.path) {
          setError(t('workspaceMissing'))
          return
        }
        setSubmitting(true)
        setError('')
        try {
          const payload = await api('/runs', {
            method: 'POST',
            body: JSON.stringify({
              projectId: project.id,
              prompt: text,
              mode,
              model: model.trim() || undefined,
              force: force && project.trusted,
            }),
          })
          setPrompt('')
          props.onSubmitted?.(payload.run)
        } catch (caught) {
          if (caught?.payload?.error === 'workspace_busy' && caught.payload.activeRunId) {
            setError(`${t('workspaceBusy')} (${caught.payload.activeRunId})`)
          } else if (caught?.payload?.error === 'workspace_not_trusted') {
            setError(t('trustRequired'))
          } else {
            setError(String(caught.message || caught))
          }
        } finally {
          setSubmitting(false)
        }
      }

      const cliUsable = props.probe ? Boolean(props.probe.usable) : null
      return h(
        'div',
        { className: 'cp-composer' },
        h(
          'div',
          { className: 'cp-composer-head' },
          h('span', { className: 'cp-composer-title' }, t('composerLabel')),
          h(
            'span',
            { className: 'cp-status' },
            h('span', { className: `cp-dot ${cliUsable === true ? 'cp-ok' : cliUsable === false ? 'cp-bad' : 'cp-idle'}` }),
            h('span', null, cliUsable === true ? t('authOk') : cliUsable === false ? t('authNeeded') : t('authUnknown')),
          ),
        ),
        h('textarea', {
          className: 'cp-textarea',
          value: prompt,
          placeholder: t('composerPlaceholder'),
          onChange: (event) => setPrompt(event.target.value),
          onKeyDown: (event) => {
            if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') submit()
          },
        }),
        h(
          'div',
          { className: 'cp-composer-actions' },
          h(
            'div',
            { className: 'cp-options' },
            h(
              'label',
              { className: 'cp-field' },
              h('span', null, t('mode')),
              h(
                'select',
                { className: 'cp-select', value: mode, onChange: (event) => setMode(event.target.value) },
                h('option', { value: 'agent' }, 'agent'),
                h('option', { value: 'plan' }, 'plan'),
                h('option', { value: 'ask' }, 'ask'),
              ),
            ),
            h(
              'label',
              { className: 'cp-field' },
              h('span', null, t('model')),
              h('input', {
                className: 'cp-input cp-model',
                value: model,
                placeholder: t('modelPlaceholder'),
                onChange: (event) => setModel(event.target.value),
              }),
            ),
            h(
              'label',
              { className: `cp-field cp-check${project.trusted ? '' : ' cp-disabled'}`, title: project.trusted ? t('forceHint') : t('trustRequired') },
              h('input', {
                type: 'checkbox',
                checked: force && project.trusted,
                disabled: !project.trusted,
                onChange: (event) => setForce(event.target.checked),
              }),
              h('span', null, t('force')),
            ),
          ),
          h(
            'div',
            { className: 'cp-send-side' },
            h('span', { className: 'cp-hint' }, t('taskNote')),
            h(
              'button',
              { type: 'button', className: 'cp-button cp-primary', disabled: submitting || !prompt.trim() || !project.path, onClick: submit },
              submitting ? t('submitting') : t('send'),
            ),
          ),
        ),
        force && !project.trusted ? h('div', { className: 'cp-warning' }, t('trustRequired')) : null,
        error ? h('div', { className: 'cp-error' }, `${t('sendFailed')}: ${error}`) : null,
      )
    }

    const CSS = `
.cp-root { display:flex; flex-direction:column; height:100%; min-height:0; color:var(--dsw-alias-label-primary); background:var(--dsw-alias-bg-base); font-family: system-ui, -apple-system, "Segoe UI", sans-serif; font-size:13px; }
.cp-header { display:flex; align-items:center; justify-content:space-between; gap:16px; padding:14px 18px 10px; border-bottom:1px solid var(--dsw-alias-border-l1); }
.cp-title { font-size:16px; font-weight:600; letter-spacing:.01em; }
.cp-subtitle { margin-top:2px; color:var(--dsw-alias-label-secondary); font-size:12px; }
.cp-header-actions { display:flex; align-items:center; gap:8px; flex-wrap:wrap; justify-content:flex-end; }
.cp-status { display:flex; align-items:center; gap:6px; color:var(--dsw-alias-label-secondary); font-size:11px; }
.cp-status-inline { padding:0 6px; }
.cp-ok-text { color:var(--dsw-alias-state-success-primary); }
.cp-bad-text { color:var(--dsw-alias-state-error-primary); }
.cp-grid { display:grid; grid-template-columns:minmax(210px, 24%) minmax(250px, 27%) minmax(0, 1fr); flex:1; min-height:0; }
.cp-column { display:flex; flex-direction:column; min-height:0; min-width:0; border-right:1px solid var(--dsw-alias-border-l1); }
.cp-column:last-child { border-right:0; }
.cp-column-head { display:flex; align-items:center; justify-content:space-between; gap:8px; padding:10px 12px 8px; color:var(--dsw-alias-label-secondary); font-size:11px; font-weight:600; letter-spacing:.06em; text-transform:uppercase; }
.cp-count { color:var(--dsw-alias-label-secondary); font-size:11px; font-weight:500; letter-spacing:0; text-transform:none; }
.cp-scroll { overflow:auto; min-height:0; flex:1; }
.cp-input { width:calc(100% - 24px); margin:0 12px 8px; box-sizing:border-box; padding:7px 9px; border:1px solid var(--dsw-alias-border-l1); border-radius:8px; background:var(--dsw-alias-bg-layer-2); color:var(--dsw-alias-label-primary); font:inherit; outline:none; }
.cp-input:focus { border-color:var(--dsw-alias-brand-primary); }
.cp-project, .cp-session { display:flex; flex-direction:column; align-items:stretch; width:calc(100% - 16px); margin:2px 8px; padding:8px 10px; border:1px solid transparent; border-radius:9px; background:transparent; color:inherit; text-align:left; cursor:pointer; font:inherit; }
.cp-project:hover, .cp-session:hover { background:var(--dsw-alias-bg-layer-2); }
.cp-project.cp-active, .cp-session.cp-active { background:var(--dsw-alias-bg-layer-2); border-color:var(--dsw-alias-border-l2); }
.cp-project-name, .cp-session-title, .cp-run-title { font-weight:600; font-size:12.5px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.cp-project-path, .cp-session-meta { margin-top:2px; color:var(--dsw-alias-label-secondary); font-size:11px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.cp-project-meta { display:flex; justify-content:space-between; gap:8px; margin-top:4px; color:var(--dsw-alias-label-secondary); font-size:10.5px; }
.cp-trust { color:var(--dsw-alias-state-success-primary); }
.cp-project-summary { padding:8px 12px 10px; border-bottom:1px solid var(--dsw-alias-border-l1); }
.cp-project-summary-name { font-weight:600; }
.cp-project-summary-path { margin-top:2px; color:var(--dsw-alias-label-secondary); font-size:11px; word-break:break-all; }
.cp-row-actions { display:flex; gap:8px; align-items:center; margin-top:6px; flex-wrap:wrap; }
.cp-tabs { display:flex; gap:4px; margin-top:10px; }
.cp-tab { border:1px solid var(--dsw-alias-border-l1); background:transparent; color:var(--dsw-alias-label-secondary); border-radius:7px; padding:4px 8px; font:inherit; font-size:11px; cursor:pointer; }
.cp-tab.cp-active { background:var(--dsw-alias-bg-layer-2); color:var(--dsw-alias-label-primary); border-color:var(--dsw-alias-border-l2); }
.cp-add { padding:0 12px 8px; }
.cp-add-toggle { font-size:11.5px; }
.cp-add-form .cp-input { width:100%; margin:0 0 6px; }
.cp-path-editor { margin-top:8px; }
.cp-path-editor .cp-input { width:100%; margin:0 0 6px; }
.cp-transcript { padding:0 16px; }
.cp-transcript-inner { padding:12px 0 20px; }
.cp-transcript-title { font-weight:600; font-size:13px; margin-bottom:10px; color:var(--dsw-alias-label-secondary); }
.cp-message { margin:0 0 14px; }
.cp-message-role { margin-bottom:4px; font-size:10.5px; font-weight:600; letter-spacing:.06em; text-transform:uppercase; color:var(--dsw-alias-label-secondary); }
.cp-role-user .cp-message-role { color:var(--dsw-alias-brand-primary); }
.cp-message-text { white-space:pre-wrap; word-break:break-word; line-height:1.6; font-size:12.5px; }
.cp-tool { margin:6px 0; border:1px solid var(--dsw-alias-border-l1); border-radius:8px; background:var(--dsw-alias-bg-layer-1); padding:6px 8px; font-size:11.5px; }
.cp-tool summary { cursor:pointer; color:var(--dsw-alias-label-secondary); }
.cp-tool pre { margin:6px 0 0; max-height:220px; overflow:auto; white-space:pre-wrap; word-break:break-word; font-size:11px; color:var(--dsw-alias-label-secondary); }
.cp-chip { display:inline-block; margin:2px 4px 2px 0; padding:2px 6px; border:1px solid var(--dsw-alias-border-l1); border-radius:999px; font-size:10.5px; color:var(--dsw-alias-label-secondary); }
.cp-composer { border-top:1px solid var(--dsw-alias-border-l1); padding:10px 12px 12px; display:flex; flex-direction:column; gap:8px; background:var(--dsw-alias-bg-base); }
.cp-composer-head { display:flex; align-items:center; justify-content:space-between; gap:12px; flex-wrap:wrap; }
.cp-composer-title { font-size:12px; font-weight:600; }
.cp-dot { width:7px; height:7px; border-radius:50%; background:var(--dsw-alias-state-idle-primary); display:inline-block; }
.cp-dot.cp-ok { background:var(--dsw-alias-state-success-primary); }
.cp-dot.cp-bad { background:var(--dsw-alias-state-error-primary); }
.cp-textarea { width:100%; box-sizing:border-box; min-height:84px; max-height:260px; resize:vertical; padding:8px 10px; border:1px solid var(--dsw-alias-border-l1); border-radius:9px; background:var(--dsw-alias-bg-layer-2); color:var(--dsw-alias-label-primary); font:inherit; line-height:1.5; outline:none; }
.cp-textarea:focus { border-color:var(--dsw-alias-brand-primary); }
.cp-composer-actions { display:flex; align-items:flex-end; justify-content:space-between; gap:10px; flex-wrap:wrap; }
.cp-options { display:flex; align-items:center; gap:10px; flex-wrap:wrap; }
.cp-field { display:flex; align-items:center; gap:5px; color:var(--dsw-alias-label-secondary); font-size:11px; }
.cp-select { border:1px solid var(--dsw-alias-border-l1); border-radius:7px; background:var(--dsw-alias-bg-layer-2); color:var(--dsw-alias-label-primary); padding:4px 6px; font:inherit; font-size:11px; }
.cp-model { width:150px; margin:0; padding:4px 7px; font-size:11px; }
.cp-check { gap:4px; cursor:pointer; }
.cp-check.cp-disabled { opacity:.55; cursor:default; }
.cp-send-side { display:flex; align-items:center; gap:10px; flex:1; justify-content:flex-end; }
.cp-hint { color:var(--dsw-alias-label-secondary); font-size:10.5px; max-width:460px; }
.cp-button { border:1px solid var(--dsw-alias-border-l1); border-radius:8px; background:var(--dsw-alias-bg-layer-2); color:var(--dsw-alias-label-primary); padding:5px 11px; font:inherit; font-size:12px; cursor:pointer; }
.cp-button:hover { border-color:var(--dsw-alias-border-l2); }
.cp-button:disabled { opacity:.5; cursor:default; }
.cp-button.cp-primary { background:var(--dsw-alias-brand-primary); border-color:var(--dsw-alias-brand-primary); color:var(--dsw-alias-bg-base); }
.cp-link { border:0; background:transparent; color:var(--dsw-alias-brand-primary); padding:0; font:inherit; font-size:11.5px; cursor:pointer; }
.cp-link:disabled { opacity:.5; cursor:default; }
.cp-warning, .cp-error { border-radius:8px; padding:6px 9px; font-size:11.5px; background:var(--dsw-alias-bg-layer-2); color:var(--dsw-alias-state-warn-primary); }
.cp-error { color:var(--dsw-alias-state-error-primary); }
.cp-banner { padding:7px 18px; border-bottom:1px solid var(--dsw-alias-border-l1); background:var(--dsw-alias-bg-layer-2); color:var(--dsw-alias-state-warn-primary); font-size:11.5px; }
.cp-notice { display:flex; align-items:center; justify-content:space-between; gap:12px; padding:7px 18px; border-bottom:1px solid var(--dsw-alias-border-l1); background:var(--dsw-alias-bg-layer-2); font-size:11.5px; color:var(--dsw-alias-label-secondary); }
.cp-empty { padding:18px 14px; color:var(--dsw-alias-label-secondary); font-size:12px; line-height:1.6; }
.cp-empty-hint { margin-top:6px; font-size:11px; opacity:.9; }
.cp-run-row { gap:2px; }
.cp-run-line { display:flex; align-items:center; gap:6px; min-width:0; }
.cp-run-title { min-width:0; }
.cp-state-dot { width:7px; height:7px; border-radius:50%; flex:none; background:var(--dsw-alias-state-idle-primary); }
.cp-state-dot.cp-state-running, .cp-state-text.cp-state-running { background:var(--dsw-alias-brand-primary); }
.cp-state-dot.cp-state-finished, .cp-state-text.cp-state-finished { background:var(--dsw-alias-state-success-primary); }
.cp-state-dot.cp-state-error, .cp-state-text.cp-state-error { background:var(--dsw-alias-state-error-primary); }
.cp-state-dot.cp-state-cancelled, .cp-state-text.cp-state-cancelled { background:var(--dsw-alias-state-warn-primary); }
.cp-state-text { color:var(--dsw-alias-label-secondary); background:none; }
.cp-state-running { color:var(--dsw-alias-brand-primary); }
.cp-state-finished { color:var(--dsw-alias-state-success-primary); }
.cp-state-error { color:var(--dsw-alias-state-error-primary); }
.cp-state-cancelled { color:var(--dsw-alias-state-warn-primary); }
.cp-run-detail { padding:12px 16px 24px; }
.cp-run-head { display:flex; align-items:flex-start; justify-content:space-between; gap:12px; flex-wrap:wrap; }
.cp-run-heading { font-weight:600; font-size:14px; }
.cp-run-sub { margin-top:2px; color:var(--dsw-alias-label-secondary); font-size:11px; word-break:break-all; }
.cp-run-actions { display:flex; align-items:center; gap:8px; flex-wrap:wrap; }
.cp-state-badge { border:1px solid var(--dsw-alias-border-l1); border-radius:999px; padding:2px 8px; font-size:11px; }
.cp-run-duration { color:var(--dsw-alias-label-secondary); font-size:11px; }
.cp-run-grid { display:grid; grid-template-columns:110px minmax(0, 1fr); gap:5px 10px; margin:12px 0; font-size:11.5px; }
.cp-run-grid span:nth-child(odd) { color:var(--dsw-alias-label-secondary); }
.cp-mono { font-family:var(--ds-font-family-code, monospace); word-break:break-all; }
.cp-run-log-head, .cp-run-result-head { display:flex; align-items:center; justify-content:space-between; gap:10px; margin:10px 0 5px; font-size:11.5px; font-weight:600; }
.cp-run-log, .cp-run-result { margin:0; padding:8px 10px; border:1px solid var(--dsw-alias-border-l1); border-radius:8px; background:var(--dsw-alias-bg-layer-1); max-height:260px; overflow:auto; white-space:pre-wrap; word-break:break-word; font-family:var(--ds-font-family-code, monospace); font-size:10.5px; line-height:1.5; }
.cp-run-result { max-height:520px; }
@media (max-width: 980px) {
  .cp-grid { grid-template-columns:1fr; grid-template-rows:minmax(150px, 24%) minmax(180px, 28%) minmax(0, 1fr); }
  .cp-column { border-right:0; border-bottom:1px solid var(--dsw-alias-border-l1); }
  .cp-column:last-child { border-bottom:0; }
}
`

    return {
      inject: ['slots'],
      apply(ctx) {
        const locale = ctx.get('locale')
        if (locale) {
          ctx.effect(() => {
            const disposers = []
            try {
              disposers.push(locale.register(NS, 'en', STRINGS.en))
            } catch {
              // already registered by another generation
            }
            try {
              disposers.push(locale.register(NS, 'zh', STRINGS.zh))
            } catch {
              // already registered by another generation
            }
            return () => {
              for (const dispose of disposers) {
                try {
                  dispose()
                } catch {
                  // already removed
                }
              }
            }
          })
          localeRef = locale
        }
        const label = () => translate('nav')
        ctx.slots.inject('sidebar.panellist', () =>
          ctx.slots.register({ name: 'sidebar.panellist', id: 'cursor-projects', order: 20, label }, PanelIcon),
        )
        ctx.slots.inject('main', () =>
          ctx.slots.register({ name: 'main', key: 'cursor-projects' }, Panel),
        )
      },
    }
  },
})
