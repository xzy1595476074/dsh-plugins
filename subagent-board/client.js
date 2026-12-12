/**
 * Subagent chain.
 *
 * Replaces the shipped session-header subagent entry with a level chain:
 * main agent › first level › second level, and so on. A click on a level opens
 * its own menu — open that conversation, its running children, or its settled
 * children — and the lists grow one column to the right per level, each row
 * carrying the same menu. One color per state.
 *
 * The shipped trigger and panel are hidden through their stable
 * `data-subagent-*` hooks; everything else here only reads Session projections
 * through the slot's own selector hooks.
 */

window.__ModuleLoader__.load({
  id: '@local/subagent-board',
  factory(require) {
    const React = require('react')
    const { createPortal } = require('react-dom')
    const h = React.createElement
    const NS = 'subagent-board'

    const DICT = {
      zh: {
        'count': '{count} 个子智能体',
        'status.running': '进行中',
        'status.completed': '已完成',
        'status.aborted': '已停止',
        'status.failed': '异常结束',
        'status.idle': '未运行',
        'status.external': '外部执行',
        'mode.oneShot': '一次性',
        'mode.continuable': '可继续',
        'mode.unknown': '未知模式',
        'mode.external': '外部',
        'tokens.plain': '{value} tok',
        'tokens.k': '{value}k tok',
        'tokens.m': '{value}M tok',
        'duration.hm': '{hours} 时 {minutes} 分',
        'duration.ms': '{minutes} 分 {seconds} 秒',
        'duration.s': '{seconds} 秒',
        'menu.open': '进入对话',
        'menu.children': '子智能体 {count}',
        'menu.inactive': '不活跃 {count}',
        'menu.aria': '{label} 的操作',
        'chain.mode.toMenu': '链段点击：改为弹菜单',
        'chain.mode.toColumns': '链段点击：改为展开列表',
        'chain.mode.title': '切换链段点击方式',
        'tree.head': '子智能体',
        'tree.back': '返回菜单',
        'tree.empty': '没有正在运行的子智能体',
        'chain.root': '主智能体',
        'chain.aria': '智能体层级导航',
        'column.empty': '没有子智能体',
        'column.loading': '正在读取…',
        'open.session': '打开会话',
      },
      en: {
        'count': '{count} subagents',
        'status.running': 'Running',
        'status.completed': 'Completed',
        'status.aborted': 'Stopped',
        'status.failed': 'Failed',
        'status.idle': 'Idle',
        'status.external': 'External run',
        'mode.oneShot': 'One-shot',
        'mode.continuable': 'Continuable',
        'mode.unknown': 'Unknown mode',
        'mode.external': 'External',
        'tokens.plain': '{value} tok',
        'tokens.k': '{value}k tok',
        'tokens.m': '{value}M tok',
        'duration.hm': '{hours}h {minutes}m',
        'duration.ms': '{minutes}m {seconds}s',
        'duration.s': '{seconds}s',
        'menu.open': 'Open conversation',
        'menu.children': 'Subagents {count}',
        'menu.inactive': 'Inactive {count}',
        'menu.aria': 'Actions for {label}',
        'chain.mode.toMenu': 'Chain click: show menu',
        'chain.mode.toColumns': 'Chain click: expand list',
        'chain.mode.title': 'Switch the chain click behavior',
        'tree.head': 'Subagents',
        'tree.back': 'Back to menu',
        'tree.empty': 'No subagent is running',
        'chain.root': 'Main agent',
        'chain.aria': 'Agent hierarchy navigation',
        'column.empty': 'No subagents',
        'column.loading': 'Loading…',
        'open.session': 'Open conversation',
      },
    }

    const HIDE_NATIVE = '[data-subagent-action]:has([data-subagent-count]){display:none!important}'

    const CSS = `
.sbb-empty{padding:4px 7px 8px;font-size:12px;color:var(--dsw-alias-label-tertiary,var(--dsw-alias-label-secondary))}
.sbb-dot-slot{flex:none;display:inline-flex;align-items:center;justify-content:center;width:14px;height:17px}
.sbb-dot{width:7px;height:7px;border-radius:50%}
.sbb-content{display:flex;flex:1;flex-direction:column;min-width:0}
.sbb-label{font-size:13px;font-weight:400;overflow-wrap:anywhere}
.sbb-sub{font-size:11px;line-height:15px;color:var(--dsw-alias-label-tertiary,var(--dsw-alias-label-secondary));overflow-wrap:anywhere}
.sbb-submenu{position:fixed;z-index:1001;display:flex;flex-direction:column;min-width:168px;padding:4px;background:var(--dsw-alias-bg-overlay);border:.5px solid var(--dsw-alias-border-l1);border-radius:var(--dsw-radius-md,10px);box-shadow:var(--dsw-elevation-prominent,0 8px 24px rgba(0,0,0,.16))}
.sbb-submenu-item{display:flex;align-items:center;width:100%;padding:6px 8px;border:0;border-radius:var(--dsw-radius-sm,6px);background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;line-height:17px;text-align:left;cursor:pointer;white-space:nowrap}
.sbb-submenu-item:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.05))}
.sbb-submenu-item:focus-visible{outline:none;background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.05))}
.sbb-submenu-item-disabled,.sbb-submenu-item[disabled]{color:var(--dsw-alias-label-tertiary,var(--dsw-alias-label-secondary));cursor:default;opacity:.6}
.sbb-submenu-item-disabled:hover,.sbb-submenu-item[disabled]:hover{background:transparent}
.sbb-submenu-wide{min-width:300px;max-width:min(420px,calc(100vw - 32px));max-height:min(440px,calc(100dvh - 160px));overflow:auto}
.sbb-submenu-head{display:flex;align-items:center;gap:6px;padding:2px 4px 6px}
.sbb-submenu-back{flex:none;display:inline-flex;align-items:center;justify-content:center;width:18px;height:18px;padding:0;border:0;border-radius:var(--dsw-radius-sm,6px);background:transparent;color:var(--dsw-alias-label-tertiary,var(--dsw-alias-label-secondary));font:inherit;cursor:pointer}
.sbb-submenu-back:hover{color:var(--dsw-alias-label-primary);background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.05))}
.sbb-submenu-title{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12px;color:var(--dsw-alias-label-secondary)}
.sbb-tree-row{display:flex;align-items:flex-start;gap:7px;box-sizing:border-box;width:100%;padding:4px 6px;border:0;border-radius:var(--dsw-radius-sm,6px);background:transparent;color:inherit;font:inherit;font-size:12px;line-height:17px;text-align:left;cursor:pointer}
.sbb-tree-row:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.05))}
.sbb-tree-row:focus-visible{outline:none;background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.05))}
.sbb-panel{position:fixed;z-index:1001;box-sizing:border-box;display:flex;flex-direction:column;padding:4px;background:var(--dsw-alias-bg-overlay);border:.5px solid var(--dsw-alias-border-l1);border-radius:var(--dsw-radius-md,10px);box-shadow:var(--dsw-elevation-prominent,0 8px 24px rgba(0,0,0,.16));overflow:hidden}
.sbb-panel-open{display:flex;align-items:center;flex:none;width:100%;padding:7px 8px;border:0;border-radius:var(--dsw-radius-sm,6px);background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;text-align:left;cursor:pointer}
.sbb-panel-open:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.05))}
.sbb-panel-open-disabled,.sbb-panel-open[disabled]{color:var(--dsw-alias-label-tertiary,var(--dsw-alias-label-secondary));cursor:default;opacity:.6}
.sbb-panel-open-disabled:hover,.sbb-panel-open[disabled]:hover{background:transparent}
.sbb-panel-sep{flex:none;height:.5px;margin:2px;background:var(--dsw-alias-border-l1)}
.sbb-panel-body{display:flex;flex-direction:column;min-height:0;overflow:auto}
.sbb-panel-inactive{display:flex;align-items:center;flex:none;width:100%;padding:7px 8px;border:0;border-radius:var(--dsw-radius-sm,6px);background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:12px;text-align:left;cursor:pointer}
.sbb-panel-inactive:hover{color:var(--dsw-alias-label-primary);background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.05))}
.sbb-panel-inactive-disabled,.sbb-panel-inactive[disabled]{color:var(--dsw-alias-label-tertiary,var(--dsw-alias-label-secondary));cursor:default;opacity:.6}
.sbb-panel-inactive-disabled:hover,.sbb-panel-inactive[disabled]:hover{background:transparent}
.sbb-tree-item{display:flex;align-items:flex-start;gap:2px;min-width:0}
.sbb-tree-item>.sbb-tree-row{flex:1 1 auto;min-width:0}
.sbb-tree-toggle,.sbb-tree-open{flex:none;display:inline-flex;align-items:center;justify-content:center;width:22px;height:28px;padding:0;margin-top:1px;border:0;border-radius:var(--dsw-radius-sm,6px);background:transparent;color:var(--dsw-alias-label-tertiary,var(--dsw-alias-label-secondary));cursor:pointer}
.sbb-tree-toggle:hover,.sbb-tree-open:hover{color:var(--dsw-alias-label-primary);background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.05))}
.sbb-tree-toggle svg{width:12px;height:12px;transition:transform 120ms ease}
.sbb-tree-toggle-open svg{transform:rotate(90deg)}
.sbb-tree-open svg{width:12px;height:12px}
.sbb-submenu-sep{height:.5px;margin:4px 2px;background:var(--dsw-alias-border-l1)}
.sbb-column-mode{flex:none;display:inline-flex;align-items:center;justify-content:center;width:20px;height:20px;padding:0;border:0;border-radius:var(--dsw-radius-sm,6px);background:transparent;color:var(--dsw-alias-label-tertiary,var(--dsw-alias-label-secondary));font:inherit;cursor:pointer}
.sbb-column-mode:hover{color:var(--dsw-alias-label-primary);background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.05))}
.sbb-chain{display:inline-flex;align-items:center;gap:2px;min-width:0;max-width:min(560px,48vw);overflow:hidden}
.sbb-chain-seg{display:inline-flex;align-items:center;gap:3px;flex:0 1 auto;min-width:0;max-width:170px;padding:1px 4px;border:0;border-radius:var(--dsw-radius-sm,6px);background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:12px;line-height:18px;cursor:pointer}
.sbb-chain-seg:hover{color:var(--dsw-alias-label-primary);background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.05))}
.sbb-chain-seg:focus-visible{outline:none;color:var(--dsw-alias-label-primary);background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.05))}
.sbb-chain-seg[aria-current=page]{color:var(--dsw-alias-label-primary);font-weight:500}
.sbb-chain-root{flex:none;color:var(--dsw-alias-label-tertiary,var(--dsw-alias-label-secondary));font-size:11px}
.sbb-chain-text{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.sbb-chain-sep{flex:none;padding:0 1px;color:var(--dsw-alias-label-tertiary,var(--dsw-alias-label-secondary));opacity:.75}
.sbb-chain-gap{flex:none;padding:1px 3px;color:var(--dsw-alias-label-tertiary,var(--dsw-alias-label-secondary))}
.sbb-columns{position:fixed;z-index:1001;display:flex;align-items:flex-start;padding:6px;background:var(--dsw-alias-bg-overlay);border:.5px solid var(--dsw-alias-border-l1);border-radius:var(--dsw-radius-md,10px);box-shadow:var(--dsw-elevation-prominent,0 8px 24px rgba(0,0,0,.16))}
.sbb-column{display:flex;flex-direction:column;width:252px;min-width:252px;max-height:min(440px,calc(100dvh - 180px));min-height:0;padding:0 4px}
.sbb-column+.sbb-column{border-left:.5px solid var(--dsw-alias-border-l1)}
.sbb-column-head{display:flex;align-items:baseline;gap:5px;padding:4px 6px 6px;font-size:11px;line-height:16px;color:var(--dsw-alias-label-tertiary,var(--dsw-alias-label-secondary))}
.sbb-column-title{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;padding:0;border:0;background:transparent;color:inherit;font:inherit;cursor:pointer;border-radius:var(--dsw-radius-sm,6px)}
.sbb-column-title:hover{color:var(--dsw-alias-label-primary)}
.sbb-column-count{flex:none;white-space:nowrap}
.sbb-column-body{display:flex;flex:1 1 auto;flex-direction:column;min-height:0;overflow:auto}
.sbb-column-row{display:flex;align-items:flex-start;gap:2px;border-radius:var(--dsw-radius-sm,6px);min-width:0}
.sbb-column-row:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.05))}
.sbb-column-row-active{background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.05))}
.sbb-column-main{display:flex;flex:1 1 auto;align-items:flex-start;gap:7px;min-width:0;padding:4px 4px 4px 6px;border:0;border-radius:inherit;background:transparent;color:inherit;font:inherit;text-align:left;cursor:pointer}
.sbb-column-main:focus-visible{outline:none;background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.05))}
.sbb-column-open{flex:none;display:inline-flex;align-items:center;justify-content:center;width:20px;height:26px;margin-top:2px;padding:0;border:0;background:transparent;color:var(--dsw-alias-label-tertiary,var(--dsw-alias-label-secondary));cursor:pointer;border-radius:var(--dsw-radius-sm,6px)}
.sbb-column-open:hover{color:var(--dsw-alias-label-primary)}
`

    const STATE_COLOR = {
      running: 'var(--dsw-alias-state-success-primary)',
      completed: 'var(--dsw-alias-state-idle-primary)',
      aborted: 'var(--dsw-alias-state-warn-primary)',
      failed: 'var(--dsw-alias-state-error-primary)',
      idle: 'var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary))',
      external: 'var(--dsw-alias-state-idle-primary)',
    }

    function tokenTotal(usage) {
      return usage === undefined || usage === null
        ? undefined
        : usage.uncachedInputTokens + usage.outputTokens + usage.cacheReadTokens + usage.cacheWriteTokens
    }

    function formatTokens(value, t) {
      const scaled = next => (next >= 100 ? String(Math.round(next)) : String(Math.round(next * 10) / 10))
      if (value < 1000) return t('tokens.plain', { value: String(value) })
      if (value < 1000000) return t('tokens.k', { value: scaled(value / 1000) })
      return t('tokens.m', { value: scaled(value / 1000000) })
    }

    function formatDuration(ms, t) {
      const totalSeconds = Math.floor(Math.max(0, ms) / 1000)
      const seconds = totalSeconds % 60
      const minutes = Math.floor(totalSeconds / 60) % 60
      const hours = Math.floor(totalSeconds / 3600)
      if (hours > 0) return t('duration.hm', { hours, minutes: String(minutes).padStart(2, '0') })
      if (totalSeconds >= 60) return t('duration.ms', { minutes, seconds: String(seconds).padStart(2, '0') })
      return t('duration.s', { seconds })
    }

    function statusOf(entry, summary, statuses) {
      if (entry.mode === 'external') return 'external'
      let runningNow
      if (statuses instanceof Map) runningNow = statuses.get(entry.id)?.running
      else if (statuses !== undefined && statuses !== null) runningNow = statuses[entry.id]?.running
      if (runningNow === undefined) runningNow = summary?.running
      if (runningNow === true) return 'running'
      const timing = summary?.projectionValues?.subagentTiming
      if (timing?.lastTurnCompleted === true) return 'completed'
      if (timing?.lastTurnCompleted === false) {
        // Only a real error is red; an interrupted or refused run stays amber.
        const kind = summary?.projectionValues?.subagentBoardOutcome?.kind
        return kind === 'error' ? 'failed' : 'aborted'
      }
      return 'idle'
    }

    function durationOf(summary, running, now) {
      const timing = summary?.projectionValues?.subagentTiming
      if (timing === undefined || timing === null) return undefined
      if (timing.active === undefined) return timing.settledMs
      const end = running ? now : timing.active.through
      return timing.settledMs + Math.max(0, end - timing.active.since)
    }

    /**
     * The agent name leads the row; the creation description it was spawned
     * with drops to the second line instead of standing in for the name.
     */
    function titleOf(entry, summary) {
      const description = entry.label === undefined || entry.label === ''
        ? summary?.title
        : entry.label
      if (entry.name !== undefined && entry.name !== '') {
        return {
          primary: entry.name,
          detail: description === entry.name ? undefined : description,
        }
      }
      if (description !== undefined && description !== '') {
        return { primary: description, detail: undefined }
      }
      return { primary: entry.id, detail: undefined }
    }

    function buildCatalogs(projections, summaries, statuses) {
      const out = {}
      if (projections === undefined || projections === null) return out
      for (const key of Object.keys(projections)) {
        const snapshot = projections[key]
        if (snapshot === undefined || snapshot === null) continue
        const projected = snapshot.values?.subagentCatalog
        const state = snapshot.state === 'idle'
          ? projected === undefined ? 'idle' : 'ready'
          : snapshot.state
        const list = Array.isArray(projected) ? projected : []
        out[key] = {
          state,
          entries: list.map(entry => ({
            ...entry,
            status: statusOf(entry, summaries?.[entry.id], statuses),
          })),
        }
      }
      return out
    }

    function Dot({ status }) {
      return h('span', {
        className: 'sbb-dot',
        style: { background: STATE_COLOR[status] ?? STATE_COLOR.idle },
        'aria-hidden': true,
      })
    }

    function modeLabel(entry, t) {
      if (entry.mode === 'external') return t('mode.external')
      if (entry.mode === 'one-shot') return t('mode.oneShot')
      if (entry.mode === 'unknown') return t('mode.unknown')
      return t('mode.continuable')
    }

    function statusLabel(status, t) {
      return t('status.' + status)
    }

    /** Whether any running session sits below `id` in the subagent tree. */
    function hasRunningDescendant(id, summaries) {
      if (summaries === undefined || summaries === null) return false
      for (const key of Object.keys(summaries)) {
        const summary = summaries[key]
        if (summary?.running !== true) continue
        let cursor = summary.parentId
        let guard = 0
        while (typeof cursor === 'string' && cursor !== '' && guard < 64) {
          if (cursor === id) return true
          const parent = summaries[cursor]
          if (parent?.origin !== 'subagent') break
          cursor = parent.parentId
          guard++
        }
      }
      return false
    }

    /** Direct child rows recorded for one parent Session. */
    function childRows(catalogs, parentId) {
      return catalogs[parentId]?.entries ?? []
    }

    /** Root-first ancestry, so every chain starts at the main agent. */
    function ancestryOf(sessionId, summaries) {
      const chain = []
      const guard = new Set()
      let cursor = sessionId
      while (typeof cursor === 'string' && cursor !== '' && !guard.has(cursor)) {
        guard.add(cursor)
        const summary = summaries?.[cursor]
        chain.unshift({ id: cursor, title: summary?.title ?? cursor })
        if (summary?.origin !== 'subagent'
          || typeof summary.parentId !== 'string'
          || summary.parentId === '') break
        cursor = summary.parentId
      }
      return chain
    }

    function Chevron() {
      return h('svg', { viewBox: '0 0 12 12', fill: 'none', width: 12, height: 12, 'aria-hidden': true },
        h('path', { d: 'M4.5 2.5 8 6l-3.5 3.5', stroke: 'currentColor', strokeWidth: '1.2', strokeLinecap: 'round', strokeLinejoin: 'round' }))
    }

    function OpenArrow() {
      return h('svg', { viewBox: '0 0 12 12', fill: 'none', width: 12, height: 12, 'aria-hidden': true },
        h('path', { d: 'M3 9 9 3M9 3H4.8M9 3v4.2', stroke: 'currentColor', strokeWidth: '1.2', strokeLinecap: 'round', strokeLinejoin: 'round' }))
    }

    /** Running first, then failures, settled, idle, and external rows last. */
    function statusRank(status) {
      if (status === 'running') return 0
      if (status === 'failed') return 1
      if (status === 'completed') return 2
      if (status === 'idle') return 3
      return 4
    }

    /**
     * Header agent chain: main agent, first level, second level, and so on.
     * Clicking a level opens one panel: that level's own conversation, its
     * running subtree, and its inactive children folded at the bottom.
     */
    const PANEL_WIDTH = 340

    function createChain(actions) {
      return function Chain(props) {
        const t = typeof props.t === 'function' ? props.t : (key) => key
        const sessionId = props.sessionId
        const projections = props.useSessions(state => state.projectionsBySession)
        const summaries = props.useSessions(state => state.byId)
        const statuses = typeof props.useSessionStatus === 'function'
          ? props.useSessionStatus(value => value)
          : undefined
        const catalogs = React.useMemo(
          () => buildCatalogs(projections, summaries, statuses),
          [projections, summaries, statuses],
        )
        const chain = React.useMemo(
          () => ancestryOf(sessionId, summaries),
          [sessionId, summaries],
        )
        const [panel, setPanel] = React.useState(null)
        const [inactiveOpen, setInactiveOpen] = React.useState(false)
        const [expanded, setExpanded] = React.useState(() => new Set())
        const [collapsed, setCollapsed] = React.useState(() => new Set())
        const [now, setNow] = React.useState(() => Date.now())
        const panelRef = React.useRef(null)
        const runningOf = id => childRows(catalogs, id)
          .filter(entry => entry.mode !== 'external' && entry.status === 'running')
        const settledOf = id => childRows(catalogs, id)
          .filter(entry => entry.mode !== 'external' && entry.status !== 'running')
        const ticking = panel !== null && runningOf(panel.id).length > 0
        React.useEffect(() => {
          if (!ticking) return undefined
          const timer = setInterval(() => { setNow(Date.now()) }, 1000)
          return () => { clearInterval(timer) }
        }, [ticking])
        React.useEffect(() => {
          if (panel === null) return undefined
          const close = event => {
            if (!(event.target instanceof Node)) return
            if (panelRef.current?.contains(event.target)) return
            setPanel(null)
          }
          const dismiss = event => {
            if (event.key !== 'Escape') return
            event.preventDefault()
            setPanel(null)
          }
          document.addEventListener('pointerdown', close)
          document.addEventListener('keydown', dismiss)
          return () => {
            document.removeEventListener('pointerdown', close)
            document.removeEventListener('keydown', dismiss)
          }
        }, [panel])
        // A subagent Session has no trigger until its own catalog arrives, so
        // load it on mount; opening a level refreshes the same catalog again.
        React.useEffect(() => {
          actions.refreshSession(sessionId)
        }, [sessionId])

        const ownEntries = childRows(catalogs, sessionId).filter(entry => entry.mode !== 'external')
        if (chain.length <= 1 && ownEntries.length === 0) return null

        const closeAll = () => {
          setPanel(null)
          setInactiveOpen(false)
          setExpanded(new Set())
          setCollapsed(new Set())
        }
        const openConversation = (parentId, entry) => {
          if (entry.mode === 'external') return
          actions.openChildSession({ parentSessionId: parentId, childSessionId: entry.id, mode: entry.mode })
          closeAll()
        }
        /**
         * Keep the panel inside the viewport: clamp horizontally, and flip it
         * above the trigger when it would overflow the bottom edge.
         */
        const placementOf = element => {
          const rect = element === undefined || element === null ? undefined : element.getBoundingClientRect()
          const width = Math.min(PANEL_WIDTH, window.innerWidth - 32)
          const maxHeight = Math.min(520, window.innerHeight - 32)
          const left = rect === undefined
            ? 16
            : Math.min(Math.max(16, rect.left), Math.max(16, window.innerWidth - width - 16))
          const below = rect === undefined ? 88 : rect.bottom + 4
          const top = rect !== undefined && below + maxHeight > window.innerHeight - 16
            ? Math.max(16, rect.top - maxHeight - 4)
            : below
          return { left, top, width, maxHeight }
        }
        const openPanel = (id, label, element, open) => {
          actions.refreshSession(id)
          setInactiveOpen(false)
          setExpanded(new Set())
          setCollapsed(new Set())
          setPanel({ id, label, ...placementOf(element), open })
        }
        /** The running subtree opens two levels by default; either side can be toggled. */
        const isOpen = (entry, depth, runningMode) => {
          if (!runningMode) return expanded.has(entry.id)
          if (collapsed.has(entry.id)) return false
          return depth + 1 < 2 || expanded.has(entry.id)
        }
        const toggleNode = (entry, depth, runningMode) => {
          const open = isOpen(entry, depth, runningMode)
          setExpanded(current => {
            const next = new Set(current)
            if (open) next.delete(entry.id)
            else next.add(entry.id)
            return next
          })
          setCollapsed(current => {
            const next = new Set(current)
            if (open && runningMode && depth + 1 < 2) next.add(entry.id)
            else next.delete(entry.id)
            return next
          })
          actions.refreshSession(entry.id)
        }
        const openLevel = (node, element) => {
          openPanel(node.id, node.title, element, () => {
            if (node.id !== sessionId) actions.openSession(node.id)
          })
        }

        const limit = 4
        const shown = chain.length > limit
          ? [chain[0], null, ...chain.slice(-2)]
          : chain
        const segments = shown.map((node, index) => {
          const separator = index === 0
            ? null
            : h('span', { className: 'sbb-chain-sep', 'aria-hidden': true }, '\u203A')
          const busy = node !== null && hasRunningDescendant(node.id, summaries)
          const body = node === null
            ? h('span', { className: 'sbb-chain-gap' }, '\u2026')
            : h('button', {
              type: 'button',
              className: 'sbb-chain-seg',
              'aria-current': node.id === sessionId ? 'page' : undefined,
              'aria-haspopup': 'menu',
              'aria-expanded': panel !== null && panel.id === node.id,
              title: node.title,
              onClick: event => { openLevel(node, event.currentTarget) },
            },
            busy && h('span', {
              className: 'sbb-dot',
              style: { background: STATE_COLOR.running },
              'aria-hidden': true,
            }),
            index === 0 && h('span', { className: 'sbb-chain-root' }, t('chain.root')),
            h('span', { className: 'sbb-chain-text' }, node.title))
          return h(React.Fragment, { key: node === null ? 'gap' : node.id }, separator, body)
        })

        const canOpen = panel !== null && panel.id !== sessionId
        const settledCount = panel === null ? 0 : settledOf(panel.id).length
        /** One row of the panel: a dot, its title and metrics, then its own controls. */
        const rowOf = (entry, parentId, depth, runningMode) => {
          const summary = summaries?.[entry.id]
          const titled = titleOf(entry, summary)
          const parts = []
          if (titled.detail !== undefined) parts.push(titled.detail)
          parts.push(modeLabel(entry, t))
          parts.push(statusLabel(entry.status, t))
          const tokens = tokenTotal(summary?.projectionValues?.tokenUsage)
          if (tokens !== undefined) parts.push(formatTokens(tokens, t))
          const ms = durationOf(summary, entry.status === 'running', now)
          if (ms !== undefined) parts.push(formatDuration(ms, t))
          const kids = runningMode
            ? runningOf(entry.id)
            : childRows(catalogs, entry.id).filter(item => item.mode !== 'external')
          const canExpand = kids.length > 0
          const open = canExpand && isOpen(entry, depth, runningMode)
          const primary = () => {
            if (!runningMode && canExpand) {
              toggleNode(entry, depth, runningMode)
              return
            }
            openConversation(parentId, entry)
          }
          return h('div', {
            key: (runningMode ? 'r:' : 's:') + entry.id,
            className: 'sbb-tree-item',
            style: { paddingLeft: 2 + depth * 14 },
          },
          h('button', {
            type: 'button',
            role: 'menuitem',
            className: 'sbb-tree-row',
            onClick: primary,
          },
          h('span', { className: 'sbb-dot-slot' }, h(Dot, { status: entry.status })),
          h('span', { className: 'sbb-content' },
            h('span', { className: 'sbb-label' }, titled.primary),
            h('span', { className: 'sbb-sub' }, parts.join(' \u00B7 ')))),
          canExpand && h('button', {
            type: 'button',
            className: 'sbb-tree-toggle' + (open ? ' sbb-tree-toggle-open' : ''),
            'aria-label': t(open ? 'tree.collapse' : 'tree.expand', { label: titled.primary }),
            title: t(open ? 'tree.collapse' : 'tree.expand', { label: titled.primary }),
            onClick: () => { toggleNode(entry, depth, runningMode) },
          }, h(Chevron)),
          !runningMode && h('button', {
            type: 'button',
            className: 'sbb-tree-open',
            'aria-label': t('open.session'),
            title: t('open.session'),
            onClick: () => { openConversation(parentId, entry) },
          }, h(OpenArrow)))
        }
        // Running subtree: two levels by default, deeper on demand.
        const runningRows = panel === null ? [] : (() => {
          const out = []
          const guard = new Set([panel.id])
          const walk = (parentId, depth) => {
            for (const entry of runningOf(parentId)) {
              if (guard.has(entry.id)) continue
              guard.add(entry.id)
              out.push(rowOf(entry, parentId, depth, true))
              if (isOpen(entry, depth, true)) walk(entry.id, depth + 1)
            }
          }
          walk(panel.id, 0)
          return out
        })()
        // Inactive children stay folded until requested; their own subtree stays
        // closed until that row is toggled.
        const settledRows = panel === null || !inactiveOpen ? [] : (() => {
          const out = []
          const guard = new Set([panel.id])
          const walk = (parentId, depth) => {
            for (const entry of childRows(catalogs, parentId).filter(item => item.mode !== 'external')) {
              if (guard.has(entry.id)) continue
              if (depth === 0 && entry.status === 'running') continue
              guard.add(entry.id)
              out.push(rowOf(entry, parentId, depth, false))
              if (isOpen(entry, depth, false)) walk(entry.id, depth + 1)
            }
          }
          walk(panel.id, 0)
          return out
        })()
        const panelOverlay = panel === null ? null : createPortal(
          h('div', {
            ref: panelRef,
            className: 'sbb-panel',
            role: 'dialog',
            'aria-label': t('menu.aria', { label: panel.label }),
            style: {
              left: panel.left,
              top: panel.top,
              width: panel.width,
              maxHeight: panel.maxHeight,
            },
          },
          h('button', {
            type: 'button',
            className: 'sbb-panel-open' + (canOpen ? '' : ' sbb-panel-open-disabled'),
            disabled: !canOpen,
            onClick: () => { if (canOpen) panel.open() },
          }, t('menu.open')),
          h('div', { className: 'sbb-panel-sep' }),
          h('div', { className: 'sbb-panel-body', role: 'menu' },
            runningRows.length === 0
              ? h('p', { className: 'sbb-empty' }, t('tree.empty'))
              : runningRows,
            h('div', { className: 'sbb-panel-sep' }),
            h('button', {
              type: 'button',
              className: 'sbb-panel-inactive' + (settledCount === 0 ? ' sbb-panel-inactive-disabled' : ''),
              disabled: settledCount === 0,
              onClick: () => { if (settledCount > 0) setInactiveOpen(value => !value) },
            }, t('menu.inactive', { count: settledCount })),
            settledRows.length > 0 && h('div', { role: 'menu' }, settledRows))),
          document.body,
        )

        return h(React.Fragment, null,
          h('style', { 'data-subagent-board': 'hide-native' }, HIDE_NATIVE),
          h('nav', { className: 'sbb-chain', 'aria-label': t('chain.aria') }, segments),
          panelOverlay,
        )
      }
    }

    return {
      // The page provides these services; declaring them makes activation wait
      // for them instead of reaching an undefined handle at click time.
      inject: ['slots', 'locale', 'uiWorkspace', 'sessions'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, DICT), 'subagent-board: dictionaries')
        ctx.effect(() => {
          const style = document.createElement('style')
          style.dataset.subagentBoard = 'panel'
          style.textContent = CSS
          document.head.appendChild(style)
          return () => { style.remove() }
        }, 'subagent-board: panel styles')
      const serviceOf = name => {
        try {
          const viaGet = typeof ctx.get === 'function' ? ctx.get(name) : undefined
          if (viaGet !== undefined && viaGet !== null) return viaGet
        } catch {
          // Not exposed through get(); fall back to the context property below.
        }
        try {
          return ctx[name]
        } catch {
          return undefined
        }
      }
      const openChildSession = address => {
        const workspace = serviceOf('uiWorkspace')
        if (workspace === undefined || workspace === null || typeof workspace.openSession !== 'function') {
          console.error('[subagent-board] the navigation service is unavailable', address)
          return
        }
        try {
          workspace.openSession(address)
        } catch (error) {
          console.error('[subagent-board] failed to open the child session by address:', error)
          try {
            workspace.openSession(address.childSessionId)
          } catch (fallbackError) {
            console.error('[subagent-board] failed to open the child session by id:', fallbackError)
          }
        }
      }
      const refreshSession = id => {
        const sessions = serviceOf('sessions')
        if (sessions === undefined || sessions === null || typeof sessions.refreshProjections !== 'function') return
        const refreshOne = async childId => {
          try {
            await sessions.refreshProjections(childId)
          } catch (error) {
            console.error('[subagent-board] failed to refresh the subagent catalog:', error)
          }
        }
        // Read one level, then warm each direct child so its own expansion
        // needle appears; deeper levels repeat the same step on demand.
        void (async () => {
          await refreshOne(id)
          const snapshot = sessions.list?.getSnapshot?.()
          const parent = snapshot?.projectionsBySession?.[id]
          if (parent?.state !== 'ready') return
          for (const entry of parent.values?.subagentCatalog ?? []) {
            if (entry.mode === 'external') continue
            await refreshOne(entry.id)
          }
        })()
      }
      const openSessionById = id => {
        const workspace = serviceOf('uiWorkspace')
        if (workspace === undefined || workspace === null || typeof workspace.openSession !== 'function') {
          console.error('[subagent-board] the navigation service is unavailable', id)
          return
        }
        try {
          workspace.openSession(id)
        } catch (error) {
          console.error('[subagent-board] failed to open the session:', error)
        }
      }
      const Chain = createChain({ openChildSession, refreshSession, openSession: openSessionById })
      ctx.slots.inject('conversation.session.header.utilities', () => ctx.slots.register({
        name: 'conversation.session.header.utilities',
        id: 'subagent-chain',
        // The chain replaces the shipped subagent entry; a click on a level
        // opens its own menu, and the lists grow out of that menu.
        order: -20,
        locale: NS,
      }, Chain))
      },
    }
  },
})
