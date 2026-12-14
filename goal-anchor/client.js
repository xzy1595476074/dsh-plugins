/**
 * Client half of the goal-anchor bundle.
 *
 * Renders a draggable main-goal panel into the frame-wide overlay and posts
 * user decisions to the Host route. Clicking a subgoal opens the organizer
 * Session that wrote it.
 */
window.__ModuleLoader__.load({
  id: '@local/dsh-goal-anchor',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    let createPortal = null
    try {
      createPortal = require('react-dom').createPortal
    } catch {
      createPortal = null
    }

    const ROUTE = 'api/goal-anchor/state'
    const COLLAPSED_KEY = 'goal-anchor:collapsed'
    const POSITION_KEY = 'goal-anchor:position'
    const POLL_MS = 2000

    /** Report a client-side failure to the Host log; never throws. */
    function report(stage, cause) {
      try {
        const url = new URL(ROUTE, document.baseURI)
        const message = cause === undefined || cause === null
          ? ''
          : String(cause.stack ?? cause.message ?? cause)
        void fetch(url.href, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ action: 'diag', stage, message }),
        })
      } catch {
        /* diagnostics are best effort */
      }
    }

    window.addEventListener('error', (event) => {
      report('window-error', event?.error ?? event?.message)
    })
    window.addEventListener('unhandledrejection', (event) => {
      report('unhandled-rejection', event?.reason)
    })

    /** Host Context captured by apply; the widget reads services from it. */
    let host = null

    function readCollapsed() {
      try {
        return window.localStorage.getItem(COLLAPSED_KEY) === '1'
      } catch {
        return false
      }
    }

    function writeCollapsed(value) {
      try {
        window.localStorage.setItem(COLLAPSED_KEY, value ? '1' : '0')
      } catch {
        /* storage may be unavailable */
      }
    }

    function readPosition() {
      try {
        const raw = window.localStorage.getItem(POSITION_KEY)
        if (raw === null) return null
        const parsed = JSON.parse(raw)
        if (parsed !== null && typeof parsed === 'object'
          && Number.isFinite(parsed.x) && Number.isFinite(parsed.y)) {
          return { x: parsed.x, y: parsed.y }
        }
        return null
      } catch {
        return null
      }
    }

    function writePosition(position) {
      try {
        window.localStorage.setItem(POSITION_KEY, JSON.stringify(position))
      } catch {
        /* storage may be unavailable */
      }
    }

    /**
     * Visible viewport bounds. A maximized window can be wider than the display,
     * and a right-anchored element would then sit off-screen; clamp to the
     * screen so the panel starts somewhere reachable.
     */
    function viewportBounds() {
      const width = Math.min(
        window.innerWidth || 1280,
        window.screen?.availWidth || 1280,
      )
      const height = Math.min(
        window.innerHeight || 800,
        window.screen?.availHeight || 800,
      )
      return { width, height }
    }

    function defaultPosition() {
      const bounds = viewportBounds()
      return {
        x: Math.max(0, bounds.width - 356),
        y: 96,
      }
    }

    function endpoint(query) {
      const url = new URL(ROUTE, document.baseURI)
      if (query !== undefined) {
        for (const key of Object.keys(query)) {
          const value = query[key]
          if (value !== undefined && value !== null && value !== '') url.searchParams.set(key, value)
        }
      }
      return url.href
    }

    function localized(zh, en) {
      try {
        const id = host?.locale?.getLocale?.()?.id
        return typeof id === 'string' && id.startsWith('en') ? en : zh
      } catch {
        return zh
      }
    }

    const styles = {
      root: {
        position: 'fixed',
        top: '88px',
        right: '16px',
        zIndex: 2147483000,
        pointerEvents: 'auto',
        maxWidth: '340px',
        width: '340px',
        boxSizing: 'border-box',
        borderRadius: '10px',
        border: '1px solid var(--dsw-alias-border-l2, rgba(0,0,0,0.35))',
        background: 'var(--dsw-alias-bg-overlay, #ffffff)',
        color: 'var(--dsw-alias-label-primary, #1f1f1f)',
        boxShadow: '0 10px 30px rgba(0,0,0,0.28), 0 0 0 1px rgba(255,255,255,0.6) inset',
        font: '12px/1.5 system-ui, -apple-system, "Segoe UI", sans-serif',
        overflow: 'hidden',
      },
      pill: {
        display: 'flex',
        alignItems: 'center',
        gap: '8px',
        padding: '8px 10px',
        cursor: 'grab',
        userSelect: 'none',
      },
      header: {
        display: 'flex',
        alignItems: 'center',
        gap: '8px',
        padding: '8px 10px',
        borderBottom: '1px solid var(--dsw-alias-border-l1, rgba(128,128,128,0.2))',
        cursor: 'grab',
        userSelect: 'none',
      },
      title: {
        fontSize: '11px',
        fontWeight: 600,
        letterSpacing: '0.04em',
        color: 'var(--dsw-alias-label-secondary, #666666)',
        textTransform: 'uppercase',
        flex: '1 1 auto',
      },
      goal: {
        padding: '8px 10px',
        whiteSpace: 'pre-wrap',
        wordBreak: 'break-word',
        display: '-webkit-box',
        WebkitLineClamp: 4,
        WebkitBoxOrient: 'vertical',
        overflow: 'hidden',
      },
      goalSingle: {
        flex: '1 1 auto',
        whiteSpace: 'nowrap',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
      },
      list: {
        maxHeight: '160px',
        overflowY: 'auto',
        padding: '4px 6px 6px',
        borderTop: '1px solid var(--dsw-alias-border-l1, rgba(128,128,128,0.2))',
      },
      row: {
        display: 'flex',
        alignItems: 'flex-start',
        gap: '6px',
        width: '100%',
        textAlign: 'left',
        padding: '5px 6px',
        border: 'none',
        borderRadius: '6px',
        background: 'transparent',
        color: 'inherit',
        font: 'inherit',
        cursor: 'pointer',
      },
      rowText: {
        flex: '1 1 auto',
        wordBreak: 'break-word',
      },
      chip: {
        flex: '0 0 auto',
        padding: '0 6px',
        borderRadius: '999px',
        border: '1px solid var(--dsw-alias-border-l1, rgba(128,128,128,0.3))',
        color: 'var(--dsw-alias-label-secondary, #666666)',
        fontSize: '10px',
        lineHeight: '16px',
        whiteSpace: 'nowrap',
      },
      empty: {
        padding: '6px',
        color: 'var(--dsw-alias-label-secondary, #666666)',
      },
      footer: {
        display: 'flex',
        alignItems: 'center',
        gap: '8px',
        padding: '6px 10px',
        borderTop: '1px solid var(--dsw-alias-border-l1, rgba(128,128,128,0.2))',
      },
      button: {
        padding: '3px 10px',
        borderRadius: '6px',
        border: '1px solid var(--dsw-alias-border-l2, rgba(128,128,128,0.4))',
        background: 'transparent',
        color: 'var(--dsw-alias-label-primary, #1f1f1f)',
        font: 'inherit',
        cursor: 'pointer',
      },
      primary: {
        padding: '3px 10px',
        borderRadius: '6px',
        border: '1px solid var(--dsw-alias-brand-primary, #247bbf)',
        background: 'var(--dsw-alias-brand-primary, #247bbf)',
        color: '#ffffff',
        font: 'inherit',
        cursor: 'pointer',
      },
      pending: {
        margin: '0 10px 8px',
        padding: '6px 8px',
        borderRadius: '6px',
        border: '1px solid var(--dsw-alias-state-warn-primary, #b8860b)',
        color: 'var(--dsw-alias-label-primary, #1f1f1f)',
      },
      error: {
        margin: '0 10px 8px',
        color: 'var(--dsw-alias-state-error-primary, #c62828)',
      },
      textarea: {
        width: '100%',
        boxSizing: 'border-box',
        minHeight: '64px',
        padding: '6px',
        borderRadius: '6px',
        border: '1px solid var(--dsw-alias-border-l2, rgba(128,128,128,0.4))',
        background: 'var(--dsw-alias-bg-layer-1, #ffffff)',
        color: 'inherit',
        font: 'inherit',
        resize: 'vertical',
      },
      grow: { flex: '1 1 auto' },
      muted: { color: 'var(--dsw-alias-label-secondary, #666666)' },
    }

    /** Drag state shared by the collapsed pill and the expanded header. */
    function useDrag(position, setPosition) {
      const drag = React.useRef(null)
      const start = (event) => {
        if (event.button !== 0) return
        const rect = event.currentTarget.getBoundingClientRect()
        drag.current = {
          offsetX: event.clientX - rect.left,
          offsetY: event.clientY - rect.top,
        }
      }
      const move = (event) => {
        const current = drag.current
        if (current === null) return
        const bounds = viewportBounds()
        const x = Math.max(0, Math.min(bounds.width - 80, event.clientX - current.offsetX))
        const y = Math.max(0, Math.min(bounds.height - 40, event.clientY - current.offsetY))
        setPosition({ x, y })
      }
      const end = () => {
        if (drag.current === null) return
        drag.current = null
        setPosition((previous) => {
          if (previous !== null) writePosition(previous)
          return previous
        })
      }
      React.useEffect(() => {
        window.addEventListener('pointermove', move)
        window.addEventListener('pointerup', end)
        return () => {
          window.removeEventListener('pointermove', move)
          window.removeEventListener('pointerup', end)
        }
      })
      return start
    }

    function GoalAnchor(props) {
      const sessionId = props.sessionId
      const [data, setData] = React.useState(null)
      const [collapsed, setCollapsed] = React.useState(readCollapsed)
      const [editing, setEditing] = React.useState(false)
      const [draft, setDraft] = React.useState('')
      const [error, setError] = React.useState('')
      const [busy, setBusy] = React.useState(false)
      const [position, setPosition] = React.useState(() => readPosition() ?? defaultPosition())

      const onDragStart = useDrag(position, setPosition)

      const load = React.useCallback(async () => {
        try {
          const response = await fetch(endpoint({ sessionId }), { headers: { accept: 'application/json' } })
          const body = await response.json()
          if (body !== null && typeof body === 'object' && body.ok === true) {
            setData(body)
            setError('')
          } else if (body !== null && typeof body === 'object' && typeof body.error === 'string') {
            setError(body.error)
          }
        } catch {
          /* a transient fetch failure keeps the last known panel */
        }
      }, [sessionId])

      React.useEffect(() => {
        void load()
        const timer = setInterval(() => {
          if (!document.hidden) void load()
        }, POLL_MS)
        const onVisible = () => {
          if (!document.hidden) void load()
        }
        document.addEventListener('visibilitychange', onVisible)
        return () => {
          clearInterval(timer)
          document.removeEventListener('visibilitychange', onVisible)
        }
      }, [load])

      const post = React.useCallback(async (payload) => {
        setBusy(true)
        try {
          const response = await fetch(endpoint(), {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ ...payload, sessionId }),
          })
          const body = await response.json()
          if (body !== null && typeof body === 'object' && body.ok === true) {
            setData(body)
            setError('')
            return true
          }
          setError(body !== null && typeof body === 'object' && typeof body.error === 'string' ? body.error : localized('操作失败', 'Action failed'))
          return false
        } catch {
          setError(localized('无法连接到插件后台', 'Cannot reach the plugin Host'))
          return false
        } finally {
          setBusy(false)
        }
      }, [sessionId])

      const state = data?.state ?? null
      const goal = typeof state?.goal === 'string' ? state.goal : ''
      const subgoals = Array.isArray(state?.subgoals) ? state.subgoals : []
      const pending = state?.pending ?? null

      const rootStyle = position === null
        ? styles.root
        : { ...styles.root, left: `${String(position.x)}px`, top: `${String(position.y)}px`, right: 'auto' }

      const toggle = () => {
        setCollapsed((previous) => {
          writeCollapsed(!previous)
          return !previous
        })
      }

      const startEdit = () => {
        setDraft(goal)
        setEditing(true)
      }

      const saveEdit = async () => {
        const ok = await post({ action: 'set-goal', goal: draft })
        if (ok) setEditing(false)
      }

      const jump = (target) => {
        if (typeof target !== 'string' || target === '') return
        try {
          const api = host?.uiWorkspace
          if (api === undefined || typeof api.openSession !== 'function') {
            setError(localized('当前页面不支持跳转', 'This page cannot open sessions'))
            return
          }
          api.openSession(target)
        } catch (cause) {
          setError(`${localized('跳转失败', 'Jump failed')}: ${String(cause?.message ?? cause)}`)
        }
      }

      if (collapsed) {
        return h('div', { style: rootStyle, 'data-goal-anchor': 'panel', role: 'status', 'aria-label': localized('主目标', 'Main goal') },
          h('div', {
            style: styles.pill,
            onPointerDown: onDragStart,
            onClick: toggle,
            title: goal === '' ? localized('点击展开，拖动可移动', 'Click to expand, drag to move') : `${goal}\n${localized('点击展开，拖动可移动', 'Click to expand, drag to move')}`,
          },
          h('span', { style: { color: 'var(--dsw-alias-brand-primary, #247bbf)' } }, '◎'),
          h('span', { style: styles.goalSingle }, goal === '' ? localized('未设置主目标', 'No main goal yet') : goal),
          subgoals.length === 0 ? null : h('span', { style: styles.muted }, String(subgoals.length)),
          h('span', { style: styles.muted }, '▸')))
      }

      return h('div', { style: rootStyle, 'data-goal-anchor': 'panel', role: 'region', 'aria-label': localized('主目标', 'Main goal') },
        h('div', { style: styles.header, onPointerDown: onDragStart },
          h('span', { style: styles.title }, localized('主目标', 'Main goal')),
          h('span', { style: styles.grow }),
          h('button', {
            type: 'button',
            style: styles.button,
            onPointerDown: (event) => { event.stopPropagation() },
            onClick: toggle,
            title: localized('折叠', 'Collapse'),
          }, '▾')),

        editing
          ? h('div', { style: { padding: '8px 10px' } },
            h('textarea', {
              style: styles.textarea,
              value: draft,
              onChange: (event) => setDraft(event.target.value),
              placeholder: localized('写出这次任务要达成的最终结果', 'State the outcome this task must reach'),
            }),
            h('div', { style: { display: 'flex', gap: '6px', marginTop: '6px' } },
              h('button', {
                type: 'button',
                style: styles.primary,
                disabled: busy,
                onClick: () => { void saveEdit() },
              }, localized('保存', 'Save')),
              h('button', {
                type: 'button',
                style: styles.button,
                onClick: () => { setEditing(false); setError('') },
              }, localized('取消', 'Cancel'))))
          : h('div', {
            style: styles.goal,
            title: goal === '' ? undefined : goal,
            onDoubleClick: startEdit,
          }, goal === '' ? localized('未设置主目标，点下方“编辑”写入。', 'No main goal yet. Use Edit below.') : goal),

        error === '' ? null : h('div', { style: styles.error }, error),

        pending === null
          ? null
          : h('div', { style: styles.pending },
            h('div', { style: styles.muted }, localized('组织者请求修改主目标', 'The organizer requests a goal change')),
            h('div', { style: { margin: '4px 0', whiteSpace: 'pre-wrap', wordBreak: 'break-word' } }, pending.goal),
            pending.reason === '' ? null : h('div', { style: styles.muted }, pending.reason),
            h('div', { style: { display: 'flex', gap: '6px', marginTop: '6px' } },
              h('button', {
                type: 'button',
                style: styles.primary,
                disabled: busy,
                onClick: () => { void post({ action: 'approve' }) },
              }, localized('批准', 'Approve')),
              h('button', {
                type: 'button',
                style: styles.button,
                disabled: busy,
                onClick: () => { void post({ action: 'reject' }) },
              }, localized('驳回', 'Reject')))),

        h('div', { style: styles.list },
          subgoals.length === 0
            ? h('div', { style: styles.empty }, localized('还没有子任务', 'No subgoals yet'))
            : subgoals.map((entry, index) => h('button', {
              key: `${entry.sessionId}:${String(index)}`,
              type: 'button',
              style: styles.row,
              title: entry.relation === '' ? entry.title : entry.relation,
              onClick: () => jump(entry.sessionId),
            },
            h('span', { style: styles.rowText }, entry.title),
            h('span', { style: styles.chip }, entry.agent)))),

        h('div', { style: styles.footer },
          h('button', { type: 'button', style: styles.button, onClick: startEdit }, localized('编辑', 'Edit')),
          h('span', { style: styles.grow }),
          h('span', { style: styles.muted },
            `${String(subgoals.length)} / 5 · ${localized('修订', 'rev')} ${String(state?.revision ?? 0)}`)))
    }

    /**
     * Keeps one broken panel from blanking the whole slot entry. Only built when
     * the module table exposes a real React.Component; a minimal React facade
     * would otherwise throw while the module is being created.
     */
    const ReactComponent = React.Component
    const Boundary = typeof ReactComponent === 'function'
      ? class Boundary extends ReactComponent {
        constructor(props) {
          super(props)
          this.state = { failed: false }
        }

        static getDerivedStateFromError() {
          return { failed: true }
        }

        componentDidCatch(cause) {
          report('panel-crashed', cause)
        }

        render() {
          return this.state.failed ? null : this.props.children
        }
      }
      : null

    function Overlay(props) {
      // Registered inside the shell's own overlay layer, which already sits above
      // every column; portaling to the body would put the panel *below* the app
      // surfaces that also stack on the body.
      const node = h(GoalAnchor, props)
      return Boundary === null ? node : h(Boundary, null, node)
    }

    return {
      inject: ['slots', 'uiWorkspace', 'locale'],
      apply(ctx) {
        try {
          host = ctx
          report('apply-entered', createPortal === null ? 'portal-missing' : 'portal-ok')
          ctx.slots.inject('shell.overlay', () => ctx.slots.register({
            name: 'shell.overlay',
            id: 'goal-anchor',
            order: 10,
            label: () => localized('主目标', 'Main goal'),
          }, Overlay))
          report('apply-registered')
        } catch (cause) {
          report('apply-threw', cause)
          throw cause
        }
      },
    }
  },
})
