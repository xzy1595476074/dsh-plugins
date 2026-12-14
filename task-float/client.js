/**
 * Client half of the task-float bundle.
 *
 * Draws the open session's todo checklist as a draggable floating panel in the
 * frame-wide overlay. Every value comes from the `todos` session projection, so
 * the panel follows `todo_write` calls without any Host route or polling of the
 * session log.
 */
window.__ModuleLoader__.load({
  id: '@local/task-float',
  factory(require) {
    const React = require('react')
    const h = React.createElement

    const POSITION_KEY = 'task-float:position'
    const COLLAPSED_KEY = 'task-float:collapsed'
    const STYLE_ID = 'task-float-style'
    const PANEL_WIDTH = 300
    const TICK_MS = 2000

    /** Host Context captured by apply; the panel reads services from it. */
    let host = null

    const STATUS_MARK = { completed: '✓', in_progress: '◐', pending: '○' }

    const CSS = `
      .tf-panel {
        position: fixed;
        z-index: 2147483000;
        width: ${String(PANEL_WIDTH)}px;
        box-sizing: border-box;
        border-radius: 10px;
        border: 1px solid var(--dsw-alias-border-l2, rgba(128,128,128,0.35));
        background: var(--dsw-alias-bg-overlay, #ffffff);
        color: var(--dsw-alias-label-primary, #1f1f1f);
        box-shadow: 0 10px 30px rgba(0, 0, 0, 0.24);
        font: 12px/1.5 system-ui, -apple-system, "Segoe UI", sans-serif;
        overflow: hidden;
        pointer-events: auto;
      }
      .tf-panel-pill { width: auto; max-width: 300px; }
      .tf-head {
        display: flex; align-items: center; gap: 8px;
        padding: 8px 10px;
        border-bottom: 1px solid var(--dsw-alias-border-l1, rgba(128,128,128,0.2));
        cursor: grab; user-select: none;
      }
      .tf-head:active { cursor: grabbing; }
      .tf-mark { color: var(--dsw-alias-brand-primary, #247bbf); flex: none; }
      .tf-title {
        font-size: 11px; font-weight: 600; letter-spacing: 0.04em;
        text-transform: uppercase; color: var(--dsw-alias-label-secondary, #666666);
        white-space: nowrap;
      }
      .tf-grow { flex: 1 1 auto; }
      .tf-count { color: var(--dsw-alias-label-secondary, #666666); font-variant-numeric: tabular-nums; }
      .tf-btn {
        box-sizing: border-box; padding: 0 5px; line-height: 20px;
        border: 1px solid transparent; border-radius: 6px;
        background: transparent; color: inherit; font: inherit; cursor: pointer;
      }
      .tf-btn:hover { background: var(--dsw-alias-bg-layer-2, rgba(128,128,128,0.15)); }
      .tf-btn:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary, #247bbf); outline-offset: -2px; }
      .tf-bar { height: 3px; background: var(--dsw-alias-bg-layer-2, rgba(128,128,128,0.15)); }
      .tf-bar > i { display: block; height: 100%; background: var(--dsw-alias-brand-primary, #247bbf); transition: width 240ms ease; }
      .tf-list { max-height: min(42vh, 320px); overflow-y: auto; padding: 4px 6px 6px; }
      .tf-item { display: flex; align-items: flex-start; gap: 6px; padding: 5px 6px; border-radius: 6px; }
      .tf-item:hover { background: var(--dsw-alias-bg-layer-2, rgba(128,128,128,0.12)); }
      .tf-ico { flex: none; width: 14px; text-align: center; color: var(--dsw-alias-state-idle-primary, #999999); }
      .tf-txt { flex: 1 1 auto; word-break: break-word; }
      .tf-item[data-status="in_progress"] .tf-txt { font-weight: 600; }
      .tf-item[data-status="in_progress"] .tf-ico { color: var(--dsw-alias-brand-primary, #247bbf); }
      .tf-item[data-status="completed"] .tf-ico { color: var(--dsw-alias-state-success-primary, #2e7d32); }
      .tf-item[data-status="completed"] .tf-txt {
        color: var(--dsw-alias-label-secondary, #666666);
        text-decoration: line-through;
        opacity: 0.8;
      }
      .tf-foot {
        display: flex; align-items: center; gap: 6px;
        padding: 6px 10px;
        border-top: 1px solid var(--dsw-alias-border-l1, rgba(128,128,128,0.2));
        color: var(--dsw-alias-label-secondary, #666666);
        font-size: 11px; white-space: nowrap;
      }
      .tf-sep { width: 1px; height: 10px; background: var(--dsw-alias-border-l1, rgba(128,128,128,0.25)); }
      .tf-pill {
        display: flex; align-items: center; gap: 8px;
        padding: 6px 10px;
        cursor: grab; user-select: none;
      }
      .tf-pill:active { cursor: grabbing; }
      .tf-pill-title { white-space: nowrap; }
      .tf-live {
        width: 6px; height: 6px; border-radius: 999px; flex: none;
        background: var(--dsw-alias-brand-primary, #247bbf);
      }
      .tf-chev { color: var(--dsw-alias-label-secondary, #666666); }
    `

    /** Install the stylesheet once; a failure only costs visual polish. */
    function ensureStyle() {
      try {
        if (document.getElementById(STYLE_ID) !== null) return
        const style = document.createElement('style')
        style.id = STYLE_ID
        style.textContent = CSS
        document.head.appendChild(style)
      } catch {
        /* the panel still renders with its inline geometry */
      }
    }

    function readStore(key) {
      try {
        return window.localStorage.getItem(key)
      } catch {
        return null
      }
    }

    function writeStore(key, value) {
      try {
        window.localStorage.setItem(key, value)
      } catch {
        /* storage may be unavailable */
      }
    }

    function readCollapsed() {
      return readStore(COLLAPSED_KEY) === '1'
    }

    function writeCollapsed(value) {
      writeStore(COLLAPSED_KEY, value ? '1' : '0')
    }

    function readPosition() {
      const raw = readStore(POSITION_KEY)
      if (raw === null) return null
      try {
        const parsed = JSON.parse(raw)
        if (parsed !== null && typeof parsed === 'object'
          && Number.isFinite(parsed.x) && Number.isFinite(parsed.y)) {
          return { x: parsed.x, y: parsed.y }
        }
      } catch {
        /* a corrupted entry falls back to the default corner */
      }
      return null
    }

    function writePosition(position) {
      writeStore(POSITION_KEY, JSON.stringify(position))
    }

    /**
     * Visible viewport bounds. A maximized window can be wider than the
     * display, so a right-anchored panel would otherwise sit off-screen.
     */
    function viewport() {
      return {
        width: Math.min(window.innerWidth || 1280, window.screen?.availWidth || 1280),
        height: Math.min(window.innerHeight || 800, window.screen?.availHeight || 800),
      }
    }

    function defaultPosition() {
      const bounds = viewport()
      return { x: Math.max(8, bounds.width - PANEL_WIDTH - 16), y: 96 }
    }

    function isEnglish() {
      try {
        const id = host?.locale?.getLocale?.()?.id
        return typeof id === 'string' && id.startsWith('en')
      } catch {
        return false
      }
    }

    /** Re-render on locale changes so the panel follows the app language. */
    function useEnglish() {
      const [en, setEn] = React.useState(isEnglish)
      React.useEffect(() => {
        const locale = host === null ? undefined : host.locale
        if (locale === undefined || locale === null || typeof locale.subscribe !== 'function') return
        setEn(isEnglish())
        return locale.subscribe(() => { setEn(isEnglish()) })
      }, [])
      return en
    }

    /** The session retained by the main chat view, i.e. the one on screen. */
    function currentSessionId(sessions) {
      try {
        const list = sessions.list.getSnapshot()
        for (const id of list.ids) {
          const row = list.byId[id]
          const retained = row === undefined || row === null ? 0 : (row.retainedBy?.mainView ?? 0)
          if (retained > 0) return id
        }
      } catch {
        /* treat an unreadable list as no current session */
      }
      return undefined
    }

    /**
     * Follow the open session. The retained-session check is cheap but driven
     * by list changes, so a slow tick covers transitions the list does not
     * announce (binding creation, connection reset).
     */
    function useCurrentSession(sessions) {
      const [sessionId, setSessionId] = React.useState(() => currentSessionId(sessions))
      React.useEffect(() => {
        const sync = () => { setSessionId(currentSessionId(sessions)) }
        sync()
        const unsubscribe = sessions.list.subscribe(sync)
        const timer = window.setInterval(sync, TICK_MS)
        return () => {
          unsubscribe()
          window.clearInterval(timer)
        }
      }, [sessions])
      return sessionId
    }

    /** Live `todos` projection value of one session (`undefined` while absent). */
    function useTodos(sessions, sessionId) {
      let face = null
      if (sessionId !== undefined) {
        try {
          const binding = sessions.binding(sessionId)
          if (binding !== undefined) face = binding.session.projections.faceOf('todos')
        } catch {
          face = null
        }
      }
      const [value, setValue] = React.useState(null)
      React.useEffect(() => {
        if (face === null) {
          setValue(null)
          return undefined
        }
        setValue(face.getSnapshot())
        return face.subscribe(() => { setValue(face.getSnapshot()) })
      }, [face])
      return value
    }

    /** Drag by the header; a real drag must not also toggle the panel. */
    function useDrag(setPosition) {
      const drag = React.useRef(null)
      const moved = React.useRef(false)

      const start = (event) => {
        if (event.button !== 0) return
        const rect = event.currentTarget.getBoundingClientRect()
        drag.current = {
          dx: event.clientX - rect.left,
          dy: event.clientY - rect.top,
        }
        moved.current = false
      }

      React.useEffect(() => {
        const move = (event) => {
          const current = drag.current
          if (current === null) return
          moved.current = true
          const bounds = viewport()
          const x = Math.max(0, Math.min(bounds.width - 80, event.clientX - current.dx))
          const y = Math.max(0, Math.min(bounds.height - 32, event.clientY - current.dy))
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
        window.addEventListener('pointermove', move)
        window.addEventListener('pointerup', end)
        return () => {
          window.removeEventListener('pointermove', move)
          window.removeEventListener('pointerup', end)
        }
      }, [setPosition])

      return { start, moved }
    }

    function normalize(items) {
      const list = []
      for (const item of items) {
        if (item === null || typeof item !== 'object') continue
        if (typeof item.content !== 'string' || item.content.trim() === '') continue
        const status = item.status === 'completed' || item.status === 'in_progress' ? item.status : 'pending'
        list.push({ content: item.content, status })
      }
      return list
    }

    function TaskPanel() {
      const sessions = host.sessions
      const sessionId = useCurrentSession(sessions)
      const todos = useTodos(sessions, sessionId)
      const [collapsed, setCollapsed] = React.useState(readCollapsed)
      const [position, setPosition] = React.useState(() => readPosition() ?? defaultPosition())
      const en = useEnglish()
      const drag = useDrag(setPosition)

      React.useEffect(() => {
        // Keep a remembered position reachable after the window shrinks.
        const bounds = viewport()
        setPosition((previous) => {
          if (previous === null) return previous
          const x = Math.min(previous.x, Math.max(0, bounds.width - 120))
          const y = Math.min(previous.y, Math.max(0, bounds.height - 60))
          if (x === previous.x && y === previous.y) return previous
          writePosition({ x, y })
          return { x, y }
        })
      }, [])

      const items = Array.isArray(todos) ? normalize(todos) : []
      if (items.length === 0) return null

      const total = items.length
      const completed = items.filter((item) => item.status === 'completed').length
      const active = items.filter((item) => item.status === 'in_progress').length
      const pending = total - completed - active
      const percent = Math.round((completed / total) * 100)

      const label = en ? 'Tasks' : '主任务'
      const row = sessionId === undefined ? undefined : sessions.list.getSnapshot().byId[sessionId]
      const sessionTitle = typeof row?.title === 'string' ? row.title : ''

      let left
      let top
      try {
        left = String(Math.round(position.x))
        top = String(Math.round(position.y))
      } catch {
        left = 'auto'
        top = '96px'
      }
      const style = { left: `${left}px`, top: `${top}px` }

      const toggle = () => {
        if (drag.moved.current) {
          drag.moved.current = false
          return
        }
        setCollapsed((previous) => {
          writeCollapsed(!previous)
          return !previous
        })
      }

      if (collapsed) {
        return h('div', {
          className: 'tf-panel tf-panel-pill',
          style,
          'data-task-float': 'panel',
          role: 'status',
          'aria-label': label,
        },
        h('div', {
          className: 'tf-pill',
          title: sessionTitle === '' ? label : sessionTitle,
          onPointerDown: drag.start,
          onClick: toggle,
        },
        h('span', { className: 'tf-mark' }, '▤'),
        h('span', { className: 'tf-pill-title' }, label),
        h('span', { className: 'tf-count' }, `${String(completed)}/${String(total)}`),
        active > 0 ? h('span', { className: 'tf-live', title: en ? 'in progress' : '进行中' }) : null,
        h('span', { className: 'tf-chev' }, '▸')))
      }

      return h('div', {
        className: 'tf-panel',
        style,
        'data-task-float': 'panel',
        role: 'region',
        'aria-label': label,
      },
      h('div', {
        className: 'tf-head',
        onPointerDown: drag.start,
        title: sessionTitle === '' ? label : sessionTitle,
      },
      h('span', { className: 'tf-mark' }, '▤'),
      h('span', { className: 'tf-title' }, label),
      h('span', { className: 'tf-grow' }),
      h('span', { className: 'tf-count' }, `${String(completed)}/${String(total)}`),
      h('button', {
        type: 'button',
        className: 'tf-btn',
        onPointerDown: (event) => { event.stopPropagation() },
        onClick: () => { setCollapsed((previous) => { writeCollapsed(!previous); return !previous }) },
        title: en ? 'Collapse' : '收起',
      }, '▾')),

      h('div', { className: 'tf-bar' }, h('i', { style: { width: `${String(percent)}%` } })),

      h('div', { className: 'tf-list' },
        items.map((item, index) => h('div', {
          key: String(index),
          className: 'tf-item',
          'data-status': item.status,
          title: item.content,
        },
        h('span', { className: 'tf-ico' }, STATUS_MARK[item.status] ?? '○'),
        h('span', { className: 'tf-txt' }, item.content)))),

      h('div', { className: 'tf-foot' },
        h('span', null, `${String(completed)} ${en ? 'done' : '已完成'}`),
        h('span', { className: 'tf-sep' }),
        h('span', null, `${String(active)} ${en ? 'active' : '进行中'}`),
        h('span', { className: 'tf-sep' }),
        h('span', null, `${String(pending)} ${en ? 'queued' : '待办'}`)))
    }

    /**
     * Keeps a broken panel from blanking the whole overlay entry. Only built
     * when the module table exposes a real React.Component.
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
          try {
            console.error('[task-float] panel crashed', cause)
          } catch {
            /* logging must not throw */
          }
        }

        render() {
          return this.state.failed ? null : this.props.children
        }
      }
      : null

    function Overlay() {
      const node = h(TaskPanel, null)
      return Boundary === null ? node : h(Boundary, null, node)
    }

    return {
      inject: ['slots', 'sessions', 'locale'],
      apply(ctx) {
        host = ctx
        ensureStyle()
        ctx.slots.inject('shell.overlay', () => ctx.slots.register({
          name: 'shell.overlay',
          id: 'task-float',
          order: 30,
          label: () => (isEnglish() ? 'Tasks' : '主任务'),
        }, Overlay))
      },
    }
  },
})
