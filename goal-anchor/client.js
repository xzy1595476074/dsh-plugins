/**
 * Client half of the goal-anchor bundle.
 *
 * One session-scoped entry renders two surfaces from a single fetch:
 *   - a floating main-goal panel, draggable and resizable;
 *   - a collapsed "finished" bar under the composer that expands into the
 *     archived goals and subgoals in completion order.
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
    const ARCHIVE_KEY = 'goal-anchor:archive-open'
    const BOX_KEY = 'goal-anchor:box'
    const POLL_MS = 2000
    const DEFAULT_BOX = { x: null, y: 96, w: 340, h: null }
    const COLLAPSED_MAX_WIDTH = 220

    let host = null

    /**
     * The floating panel sits in a slot that carries the session id; the
     * finished bar sits under the composer, which may not. The panel publishes
     * what it fetched so the bar renders the same conversation.
     */
    const shared = { sessionId: null, state: null, listeners: new Set() }

    function publish(sessionId, body) {
      shared.sessionId = sessionId ?? null
      shared.state = body?.state ?? null
      for (const listener of shared.listeners) listener()
    }

    function subscribe(listener) {
      shared.listeners.add(listener)
      return () => shared.listeners.delete(listener)
    }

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

    function readJson(key) {
      try {
        const raw = window.localStorage.getItem(key)
        return raw === null ? null : JSON.parse(raw)
      } catch {
        return null
      }
    }

    function writeJson(key, value) {
      try {
        window.localStorage.setItem(key, JSON.stringify(value))
      } catch {
        /* storage may be unavailable */
      }
    }

    function readFlag(key) {
      try {
        return window.localStorage.getItem(key) === '1'
      } catch {
        return false
      }
    }

    function writeFlag(key, value) {
      try {
        window.localStorage.setItem(key, value ? '1' : '0')
      } catch {
        /* storage may be unavailable */
      }
    }

    function viewport() {
      return {
        width: Math.min(window.innerWidth || 1280, window.screen?.availWidth || 1280),
        height: Math.min(window.innerHeight || 800, window.screen?.availHeight || 800),
      }
    }

    function initialBox() {
      const stored = readJson(BOX_KEY)
      const bounds = viewport()
      const fallback = {
        x: Math.max(0, bounds.width - DEFAULT_BOX.w - 16),
        y: DEFAULT_BOX.y,
        w: DEFAULT_BOX.w,
        h: null,
      }
      if (stored === null || typeof stored !== 'object') return fallback
      return {
        x: Number.isFinite(stored.x) ? stored.x : fallback.x,
        y: Number.isFinite(stored.y) ? stored.y : fallback.y,
        w: Number.isFinite(stored.w) ? Math.max(260, stored.w) : fallback.w,
        h: Number.isFinite(stored.h) ? Math.max(120, stored.h) : null,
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
      panel: {
        position: 'fixed',
        zIndex: 2147483000,
        pointerEvents: 'auto',
        boxSizing: 'border-box',
        borderRadius: '10px',
        border: '1px solid var(--dsw-alias-border-l2, rgba(0,0,0,0.35))',
        background: 'var(--dsw-alias-bg-overlay, #ffffff)',
        color: 'var(--dsw-alias-label-primary, #1f1f1f)',
        boxShadow: '0 10px 30px rgba(0,0,0,0.28)',
        font: '12px/1.5 system-ui, -apple-system, "Segoe UI", sans-serif',
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
      },
      header: {
        display: 'flex',
        alignItems: 'center',
        gap: '8px',
        padding: '8px 10px',
        borderBottom: '1px solid var(--dsw-alias-border-l1, rgba(128,128,128,0.2))',
        cursor: 'grab',
        userSelect: 'none',
        flex: '0 0 auto',
      },
      pill: {
        display: 'flex',
        alignItems: 'center',
        gap: '8px',
        padding: '8px 10px',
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
      body: { flex: '1 1 auto', overflowY: 'auto', minHeight: 0 },
      goal: {
        padding: '8px 10px 8px 9px',
        margin: '6px 8px 0',
        borderLeft: '3px solid var(--dsw-alias-brand-primary, #247bbf)',
        borderRadius: '0 6px 6px 0',
        background: 'var(--dsw-alias-bg-layer-1, rgba(36,123,191,0.05))',
        fontWeight: 600,
        fontSize: '13px',
        whiteSpace: 'pre-wrap',
        wordBreak: 'break-word',
      },
      goalOneLine: { flex: '1 1 auto', minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' },
      list: {
        margin: '2px 10px 6px 20px',
        paddingLeft: '6px',
        borderLeft: '2px solid var(--dsw-alias-border-l1, rgba(128,128,128,0.35))',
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
      rowText: { flex: '1 1 auto', wordBreak: 'break-word' },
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
      empty: { padding: '6px', color: 'var(--dsw-alias-label-secondary, #666666)' },
      footer: {
        display: 'flex',
        alignItems: 'center',
        gap: '8px',
        padding: '6px 10px',
        borderTop: '1px solid var(--dsw-alias-border-l1, rgba(128,128,128,0.2))',
        flex: '0 0 auto',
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
      },
      error: { margin: '0 10px 8px', color: 'var(--dsw-alias-state-error-primary, #c62828)' },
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
      resize: {
        position: 'absolute',
        right: '0',
        bottom: '0',
        width: '14px',
        height: '14px',
        cursor: 'nwse-resize',
      },
      popover: {
        position: 'absolute',
        left: '8px',
        right: '8px',
        bottom: '38px',
        maxHeight: '240px',
        display: 'flex',
        flexDirection: 'column',
        borderRadius: '8px',
        border: '1px solid var(--dsw-alias-border-l2, rgba(0,0,0,0.3))',
        background: 'var(--dsw-alias-bg-overlay, #ffffff)',
        boxShadow: '0 8px 24px rgba(0,0,0,0.22)',
        overflow: 'hidden',
        zIndex: 2,
      },
      popoverHead: {
        display: 'flex',
        alignItems: 'center',
        gap: '8px',
        padding: '5px 8px',
        borderBottom: '1px solid var(--dsw-alias-border-l1, rgba(128,128,128,0.2))',
      },
      popoverBody: { overflowY: 'auto', padding: '4px 8px 6px' },
      grow: { flex: '1 1 auto' },
      muted: { color: 'var(--dsw-alias-label-secondary, #666666)' },
      bar: {
        boxSizing: 'border-box',
        width: '100%',
        marginTop: '6px',
        borderRadius: '8px',
        border: '1px solid var(--dsw-alias-border-l1, rgba(128,128,128,0.28))',
        background: 'var(--dsw-alias-bg-layer-1, #ffffff)',
        color: 'var(--dsw-alias-label-primary, #1f1f1f)',
        font: '12px/1.5 system-ui, -apple-system, "Segoe UI", sans-serif',
        overflow: 'hidden',
      },
      barHead: {
        display: 'flex',
        alignItems: 'center',
        gap: '8px',
        padding: '6px 10px',
        cursor: 'pointer',
        userSelect: 'none',
      },
      barList: {
        maxHeight: '220px',
        overflowY: 'auto',
        borderTop: '1px solid var(--dsw-alias-border-l1, rgba(128,128,128,0.2))',
        padding: '4px 8px 8px',
      },
      archiveGoal: {
        padding: '5px 0 2px',
        fontWeight: 600,
        wordBreak: 'break-word',
      },
      archiveSub: {
        padding: '2px 0 2px 18px',
        color: 'var(--dsw-alias-label-secondary, #666666)',
        wordBreak: 'break-word',
      },
    }

    function useBoxControl(box, setBox) {
      const drag = React.useRef(null)
      const dragged = React.useRef(false)
      const startDrag = (event) => {
        if (event.button !== 0) return
        const rect = event.currentTarget.getBoundingClientRect()
        dragged.current = false
        drag.current = {
          mode: 'move',
          offsetX: event.clientX - rect.left,
          offsetY: event.clientY - rect.top,
          startX: event.clientX,
          startY: event.clientY,
          base: box,
        }
      }
      const startResize = (event) => {
        if (event.button !== 0) return
        event.stopPropagation()
        drag.current = {
          mode: 'resize',
          startX: event.clientX,
          startY: event.clientY,
          base: box,
        }
      }
      const move = (event) => {
        const current = drag.current
        if (current === null) return
        if (!dragged.current
          && (Math.abs(event.clientX - current.startX) > 3 || Math.abs(event.clientY - current.startY) > 3)) {
          dragged.current = true
        }
        const bounds = viewport()
        if (current.mode === 'move') {
          setBox({
            ...current.base,
            x: Math.max(0, Math.min(bounds.width - 80, current.base.x + (event.clientX - current.startX))),
            y: Math.max(0, Math.min(bounds.height - 40, current.base.y + (event.clientY - current.startY))),
          })
          return
        }
        setBox({
          ...current.base,
          w: Math.max(260, Math.min(bounds.width - 20, current.base.w + (event.clientX - current.startX))),
          h: Math.max(120, Math.min(bounds.height - 20, (current.base.h ?? 320) + (event.clientY - current.startY))),
        })
      }
      const end = () => {
        if (drag.current === null) return
        drag.current = null
        setBox((previous) => {
          writeJson(BOX_KEY, previous)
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
      return { startDrag, startResize, wasDragged: () => dragged.current }
    }

    function GoalAnchor(props) {
      const sessionId = props.sessionId
      const [data, setData] = React.useState(null)
      const [collapsed, setCollapsed] = React.useState(() => readFlag(COLLAPSED_KEY))
      const [archiveOpen, setArchiveOpen] = React.useState(() => readFlag(ARCHIVE_KEY))
      const [box, setBox] = React.useState(initialBox)
      const [editing, setEditing] = React.useState(false)
      const [draft, setDraft] = React.useState('')
      const [error, setError] = React.useState('')
      const [busy, setBusy] = React.useState(false)
      const [confirmFinish, setConfirmFinish] = React.useState(false)

      const { startDrag, startResize, wasDragged } = useBoxControl(box, setBox)

      const load = React.useCallback(async () => {
        if (typeof sessionId !== 'string' || sessionId === '') return
        try {
          const response = await fetch(endpoint({ sessionId }), { headers: { accept: 'application/json' } })
          const body = await response.json()
          if (body !== null && typeof body === 'object' && body.ok === true) {
            setData(body)
            publish(sessionId, body)
            setError('')
          } else if (body !== null && typeof body === 'object' && typeof body.error === 'string') {
            setError(body.error)
          }
        } catch {
          /* keep the last known panel */
        }
      }, [sessionId])

      React.useEffect(() => {
        report('bound', String(sessionId ?? 'none'))
        setData(null)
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
      const archive = Array.isArray(state?.archive) ? state.archive : []
      const pending = state?.pending ?? null

      React.useEffect(() => {
        if (goal === '' && confirmFinish) setConfirmFinish(false)
      }, [goal, confirmFinish])

      const toggle = () => {
        setCollapsed((previous) => {
          writeFlag(COLLAPSED_KEY, !previous)
          return !previous
        })
      }

      const toggleArchive = () => {
        setArchiveOpen((previous) => {
          writeFlag(ARCHIVE_KEY, !previous)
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

      const confirmComplete = async () => {
        const ok = await post({ action: 'complete-goal' })
        if (ok) setConfirmFinish(false)
      }

      const jump = (target) => {
        if (typeof target !== 'string' || target === '') {
          setError(localized('这条子任务没有记录会话', 'This subgoal has no session'))
          return
        }
        try {
          const api = host?.uiWorkspace
          if (api === undefined || typeof api.openSession !== 'function') {
            setError(localized('当前页面拿不到会话跳转能力', 'Session navigation is unavailable'))
            report('jump-unavailable', String(typeof api))
            return
          }
          api.openSession(target)
          setError('')
        } catch (cause) {
          setError(`${localized('跳转失败', 'Jump failed')}: ${String(cause?.message ?? cause)}`)
          report('jump-threw', cause)
        }
      }

      const panelStyle = {
        ...styles.panel,
        left: `${String(box.x)}px`,
        top: `${String(box.y)}px`,
        width: `${String(box.w)}px`,
        ...(box.h === null ? {} : { height: `${String(box.h)}px` }),
      }

      // A collapsed pill hugs its own content and ignores the expanded box's
      // width, so a wide editor layout does not leave a long empty bar. It stays
      // anchored to the panel's right edge while dragging moves the panel itself.
      const bounds = viewport()
      const collapsedStyle = {
        ...panelStyle,
        left: 'auto',
        right: `${String(Math.max(0, bounds.width - (box.x + box.w)))}px`,
        width: 'auto',
        maxWidth: `${String(COLLAPSED_MAX_WIDTH)}px`,
        height: 'auto',
        minHeight: 0,
      }

      const panel = collapsed
        ? h('div', { key: 'panel', style: collapsedStyle, role: 'status', 'aria-label': localized('主目标', 'Main goal') },
          h('div', {
            style: styles.pill,
            onPointerDown: startDrag,
            onClick: () => {
              if (wasDragged()) return
              toggle()
            },
            title: goal === '' ? localized('点击展开，拖动可移动', 'Click to expand, drag to move') : goal,
          },
          h('span', { style: { color: 'var(--dsw-alias-brand-primary, #247bbf)' } }, '◎'),
          h('span', { style: styles.goalOneLine }, goal === '' ? localized('未设置主目标', 'No main goal yet') : goal),
          subgoals.length === 0 ? null : h('span', { style: styles.muted }, String(subgoals.length)),
          h('span', { style: styles.muted }, '▸')))
        : h('div', { key: 'panel', style: panelStyle, role: 'region', 'aria-label': localized('主目标', 'Main goal') },
          h('div', {
            style: styles.header,
            onPointerDown: startDrag,
            onClick: () => {
              if (wasDragged()) return
              toggle()
            },
          },
            h('span', { style: styles.title }, localized('主目标', 'Main goal')),
            h('span', { style: styles.grow }),
            h('button', {
              type: 'button',
              style: styles.button,
              onPointerDown: (event) => { event.stopPropagation() },
              onClick: (event) => { event.stopPropagation(); toggle() },
              title: localized('折叠', 'Collapse'),
            }, '▾')),

          h('div', { style: styles.body },
            editing
              ? h('div', { style: { padding: '8px 10px' } },
                h('textarea', {
                  style: styles.textarea,
                  value: draft,
                  onChange: (event) => setDraft(event.target.value),
                  placeholder: localized('写出这个对话要达成的最终结果', 'State the outcome this conversation must reach'),
                }),
                h('div', { style: { display: 'flex', gap: '6px', marginTop: '6px' } },
                  h('button', { type: 'button', style: styles.primary, disabled: busy, onClick: () => { void saveEdit() } }, localized('保存', 'Save')),
                  h('button', { type: 'button', style: styles.button, onClick: () => { setEditing(false); setError('') } }, localized('取消', 'Cancel'))))
              : h('div', { style: styles.goal, title: goal === '' ? undefined : goal, onDoubleClick: startEdit },
                goal === '' ? localized('未设置主目标，点下方“编辑”写入。', 'No main goal yet. Use Edit below.') : goal),

            error === '' ? null : h('div', { style: styles.error }, error),

            pending === null
              ? null
              : h('div', { style: styles.pending },
                h('div', { style: styles.muted }, localized('组织者请求修改主目标', 'The organizer requests a goal change')),
                h('div', { style: { margin: '4px 0', whiteSpace: 'pre-wrap', wordBreak: 'break-word' } }, pending.goal),
                pending.reason === '' ? null : h('div', { style: styles.muted }, pending.reason),
                h('div', { style: { display: 'flex', gap: '6px', marginTop: '6px' } },
                  h('button', { type: 'button', style: styles.primary, disabled: busy, onClick: () => { void post({ action: 'approve' }) } }, localized('批准', 'Approve')),
                  h('button', { type: 'button', style: styles.button, disabled: busy, onClick: () => { void post({ action: 'reject' }) } }, localized('驳回', 'Reject')))),

            h('div', { style: styles.list },
              subgoals.length === 0
                ? h('div', { style: styles.empty }, localized('还没有子任务', 'No subgoals yet'))
                : subgoals.map((entry, index) => h('button', {
                  key: `${entry.sessionId}:${String(index)}`,
                  type: 'button',
                  style: styles.row,
                  title: `${entry.relation === '' ? entry.title : entry.relation}\n${localized('点击跳到组织者会话', 'Click to open the organizer session')}`,
                  onClick: () => jump(entry.sessionId),
                },
                h('span', { style: styles.rowText }, entry.title),
                h('span', { style: styles.chip }, entry.agent))))),

          confirmFinish && goal !== ''
            ? h('div', { style: styles.footer },
              h('span', { style: styles.grow }, localized('把当前主目标标记为完成？', 'Mark the current main goal as finished?')),
              h('button', {
                key: 'confirm-finish',
                type: 'button',
                style: styles.primary,
                disabled: busy,
                onClick: () => { void confirmComplete() },
              }, localized('确认完成', 'Confirm')),
              h('button', {
                key: 'cancel-finish',
                type: 'button',
                style: styles.button,
                onClick: () => setConfirmFinish(false),
              }, localized('取消', 'Cancel')))
            : h('div', { style: styles.footer },
              h('button', { type: 'button', style: styles.button, onClick: startEdit }, localized('编辑', 'Edit')),
              h('button', {
                type: 'button',
                style: styles.button,
                onClick: toggleArchive,
                title: localized('查看已完成的目标和子任务', 'Show finished goals and subgoals'),
              }, `${localized('已完成', 'Finished')} ${String(archive.length)}`),
              goal === '' ? null : h('button', {
                type: 'button',
                style: styles.button,
                disabled: busy,
                onClick: () => setConfirmFinish(true),
              }, localized('完成目标', 'Finish goal')),
              h('span', { style: styles.grow }),
              h('span', { style: styles.muted },
                `${String(subgoals.length)} / 5 · ${localized('修订', 'rev')} ${String(state?.revision ?? 0)} · ${String(data?.sessionId ?? '').slice(-6)}`)),

          archiveOpen
            ? h('div', { style: styles.popover, role: 'dialog', 'aria-label': localized('已完成', 'Finished') },
              h('div', { style: styles.popoverHead },
                h('span', { style: { fontWeight: 600 } }, localized('已完成', 'Finished')),
                h('span', { style: styles.grow }),
                h('button', { type: 'button', style: styles.button, onClick: toggleArchive }, '×')),
              h('div', { style: styles.popoverBody },
                archive.length === 0
                  ? h('div', { style: styles.empty }, localized('还没有完成的目标或子任务', 'Nothing finished yet'))
                  : archive.map((entry, index) => h('div', {
                    key: `${String(index)}:${entry.completedAt}`,
                    style: entry.kind === 'goal' ? styles.archiveGoal : styles.archiveSub,
                    title: entry.completedAt === 0 ? undefined : new Date(entry.completedAt).toLocaleString(),
                  }, entry.kind === 'goal'
                    ? `「${entry.title}」`
                    : `${entry.title}${entry.agent === '' ? '' : ` — ${entry.agent}`}`))))
            : null,
          h('div', { style: styles.resize, title: localized('拖动调整大小', 'Drag to resize'), onPointerDown: startResize }))

      if (createPortal !== null && typeof document !== 'undefined' && document.body !== undefined) {
        return createPortal(panel, document.body)
      }
      return panel
    }

    function Entry(props) {
      return h(GoalAnchor, props)
    }

    return {
      inject: ['slots', 'uiWorkspace', 'locale'],
      apply(ctx) {
        try {
          host = ctx
          ctx.slots.inject('conversation.input.overlay', () => ctx.slots.register({
            name: 'conversation.input.overlay',
            id: 'goal-anchor-panel',
            order: 20,
            label: () => localized('主目标', 'Main goal'),
          }, Entry))
          report('apply-registered')
        } catch (cause) {
          report('apply-threw', cause)
          throw cause
        }
      },
    }
  },
})
