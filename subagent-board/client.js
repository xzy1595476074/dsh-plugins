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
     * Clicking a level opens its own menu — open that conversation, its running
     * subagents, or its inactive subagents — and a row inside a column carries
     * the same menu one level down.
     */
    const CHAIN_MODE_KEY = 'dsh.subagent-board.chainClick'

    /** Chain-segment click behavior: expand the running children, or open the menu first. */
    function readChainMode() {
      try {
        return window.localStorage.getItem(CHAIN_MODE_KEY) === 'menu' ? 'menu' : 'columns'
      } catch {
        return 'columns'
      }
    }

    function writeChainMode(mode) {
      try { window.localStorage.setItem(CHAIN_MODE_KEY, mode) } catch { /* storage is optional */ }
    }

    function createChain(actions) {
      return function Chain(props) {
        const t = typeof props.t === 'function' ? props.t : (key) => key
        const sessionId = props.sessionId
        const [chainMode, setChainMode] = React.useState(readChainMode)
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
        const [menu, setMenu] = React.useState(null)
        const [columns, setColumns] = React.useState(null)
        const [now, setNow] = React.useState(() => Date.now())
        const menuRef = React.useRef(null)
        const columnsRef = React.useRef(null)
        const stack = columns === null ? [] : columns.stack
        const ticking = stack.some(column => childRows(catalogs, column.parentId)
          .some(entry => entry.status === 'running'))
        React.useEffect(() => {
          if (!ticking) return undefined
          const timer = setInterval(() => { setNow(Date.now()) }, 1000)
          return () => { clearInterval(timer) }
        }, [ticking])
        // The level menu and the columns never stack; a click outside both
        // closes whichever one is open.
        React.useEffect(() => {
          if (menu === null && columns === null) return undefined
          const close = event => {
            if (!(event.target instanceof Node)) return
            if (menuRef.current?.contains(event.target)) return
            if (columnsRef.current?.contains(event.target)) return
            setMenu(null)
            setColumns(null)
          }
          const dismiss = event => {
            if (event.key !== 'Escape') return
            event.preventDefault()
            setMenu(null)
            setColumns(null)
          }
          document.addEventListener('pointerdown', close)
          document.addEventListener('keydown', dismiss)
          return () => {
            document.removeEventListener('pointerdown', close)
            document.removeEventListener('keydown', dismiss)
          }
        }, [menu, columns])
        // A subagent Session has no trigger until its own catalog arrives, so
        // load it on mount; opening a level refreshes the same catalog again.
        React.useEffect(() => {
          actions.refreshSession(sessionId)
        }, [sessionId])

        const ownEntries = childRows(catalogs, sessionId).filter(entry => entry.mode !== 'external')
        if (chain.length <= 1 && ownEntries.length === 0) return null

        const countsOf = id => {
          const rows = childRows(catalogs, id).filter(entry => entry.mode !== 'external')
          return {
            running: rows.filter(entry => entry.status === 'running').length,
            settled: rows.filter(entry => entry.status !== 'running').length,
          }
        }
        const anchorOf = element => {
          const rect = element === undefined || element === null
            ? undefined
            : element.getBoundingClientRect()
          if (rect === undefined) return { left: 16, top: 88 }
          return {
            left: Math.max(16, Math.min(rect.left, window.innerWidth - 220)),
            top: rect.bottom + 4,
          }
        }
        const closeAll = () => {
          setMenu(null)
          setColumns(null)
        }
        const openConversation = (parentId, entry) => {
          if (entry.mode === 'external') return
          actions.openChildSession({ parentSessionId: parentId, childSessionId: entry.id, mode: entry.mode })
          closeAll()
        }
        /**
         * One menu shape for a chain level and for a row in a column: jump to
         * that conversation, or grow its running or settled children one column
         * further right. A column row remembers its index so the new column
         * replaces the ones to its right instead of the whole overlay.
         */
        const openLevelMenu = (id, label, element, option) => {
          actions.refreshSession(id)
          const point = anchorOf(element)
          setMenu({
            id,
            label,
            left: point.left,
            top: point.top,
            columnIndex: option?.columnIndex,
            open: option?.open,
            origin: option?.origin,
            tree: false,
          })
        }
        const openLevel = (node, element) => {
          actions.refreshSession(node.id)
          if (chainMode === 'columns') {
            const point = anchorOf(element)
            setMenu(null)
            setColumns({ left: point.left, top: point.top, stack: [{ parentId: node.id, mode: 'running' }] })
            return
          }
          openLevelMenu(node.id, node.title, element, {
            origin: 'chain',
            open: () => { if (node.id !== sessionId) actions.openSession(node.id) },
          })
        }
        const openRow = (columnIndex, parentId, entry, element) => {
          openLevelMenu(entry.id, titleOf(entry, summaries?.[entry.id]).primary, element, {
            open: () => openConversation(parentId, entry),
            columnIndex,
            origin: 'row',
          })
        }
        const showColumn = mode => {
          if (menu === null) return
          const next = { parentId: menu.id, mode }
          const anchor = { left: menu.left, top: menu.top }
          const index = menu.columnIndex
          setMenu(null)
          setColumns(previous => previous === null || index === undefined
            ? { ...anchor, stack: [next] }
            : { ...previous, stack: [...previous.stack.slice(0, index + 1), next] })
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
              'aria-expanded': menu !== null && menu.id === node.id,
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

        const counts = menu === null ? null : countsOf(menu.id)
        const canOpen = menu !== null && menu.id !== sessionId
        // The active subtree shown inside the menu: direct children and their
        // own running children, two levels deep, each row jumping to itself.
        const treeRows = menu === null || menu.tree !== true ? [] : (() => {
          const out = []
          const guard = new Set([menu.id])
          const walk = (parentId, depth) => {
            if (depth >= 2) return
            for (const entry of childRows(catalogs, parentId)) {
              if (entry.mode === 'external' || entry.status !== 'running' || guard.has(entry.id)) continue
              guard.add(entry.id)
              out.push({ entry, parentId, depth })
              walk(entry.id, depth + 1)
            }
          }
          walk(menu.id, 0)
          return out
        })()
        const menuOverlay = menu === null ? null : createPortal(
          h('div', {
            ref: menuRef,
            className: 'sbb-submenu' + (menu.tree === true ? ' sbb-submenu-wide' : ''),
            role: 'menu',
            'aria-label': t('menu.aria', { label: menu.label }),
            style: { left: menu.left, top: menu.top },
          },
          menu.tree === true
            ? [
              h('div', { key: 'head', className: 'sbb-submenu-head' },
                h('button', {
                  type: 'button',
                  className: 'sbb-submenu-back',
                  'aria-label': t('tree.back'),
                  title: t('tree.back'),
                  onClick: () => setMenu({ ...menu, tree: false }),
                }, '\u2039'),
                h('span', { className: 'sbb-submenu-title' }, `${menu.label} \u203A ${t('tree.head')}`)),
              treeRows.length === 0
                ? h('p', { key: 'empty', className: 'sbb-empty' }, t('tree.empty'))
                : treeRows.map(item => {
                  const summary = summaries?.[item.entry.id]
                  const titled = titleOf(item.entry, summary)
                  const parts = []
                  if (titled.detail !== undefined) parts.push(titled.detail)
                  parts.push(modeLabel(item.entry, t))
                  parts.push(statusLabel(item.entry.status, t))
                  const tokens = tokenTotal(summary?.projectionValues?.tokenUsage)
                  if (tokens !== undefined) parts.push(formatTokens(tokens, t))
                  const ms = durationOf(summary, item.entry.status === 'running', now)
                  if (ms !== undefined) parts.push(formatDuration(ms, t))
                  return h('button', {
                    key: item.entry.id,
                    type: 'button',
                    role: 'menuitem',
                    className: 'sbb-tree-row',
                    style: { paddingLeft: 6 + item.depth * 14 },
                    onClick: () => { openConversation(item.parentId, item.entry) },
                  },
                  h('span', { className: 'sbb-dot-slot' }, h(Dot, { status: item.entry.status })),
                  h('span', { className: 'sbb-content' },
                    h('span', { className: 'sbb-label' }, titled.primary),
                    h('span', { className: 'sbb-sub' }, parts.join(' \u00B7 '))))
                }),
            ]
            : [
              h('button', {
                key: 'open',
                type: 'button',
                role: 'menuitem',
                className: 'sbb-submenu-item' + (canOpen ? '' : ' sbb-submenu-item-disabled'),
                disabled: !canOpen,
                onClick: () => { if (canOpen) menu.open() },
              }, t('menu.open')),
              h('button', {
                key: 'children',
                type: 'button',
                role: 'menuitem',
                className: 'sbb-submenu-item' + (counts.running > 0 ? '' : ' sbb-submenu-item-disabled'),
                disabled: counts.running === 0,
                onClick: () => { if (counts.running > 0) setMenu({ ...menu, tree: true }) },
              }, t('menu.children', { count: counts.running })),
              h('button', {
                key: 'inactive',
                type: 'button',
                role: 'menuitem',
                className: 'sbb-submenu-item' + (counts.settled > 0 ? '' : ' sbb-submenu-item-disabled'),
                disabled: counts.settled === 0,
                onClick: () => { if (counts.settled > 0) showColumn('settled') },
              }, t('menu.inactive', { count: counts.settled })),
              menu.origin === 'chain' && chainMode === 'menu' && h(React.Fragment, { key: 'mode' },
                h('div', { className: 'sbb-submenu-sep' }),
                h('button', {
                  type: 'button',
                  role: 'menuitem',
                  className: 'sbb-submenu-item',
                  onClick: () => {
                    writeChainMode('columns')
                    setChainMode('columns')
                    closeAll()
                  },
                }, t('chain.mode.toColumns'))),
            ],
          ),
          document.body,
        )

        const columnsOverlay = columns === null ? null : createPortal(
          h('div', {
            ref: columnsRef,
            className: 'sbb-columns',
            role: 'dialog',
            'aria-label': t('chain.aria'),
            style: {
              left: Math.max(16, Math.min(columns.left, window.innerWidth - (stack.length * 260 + 14) - 16)),
              top: columns.top,
            },
          },
          stack.map((column, columnIndex) => {
            const rows = childRows(catalogs, column.parentId)
              .filter(entry => entry.mode !== 'external')
              .filter(entry => column.mode === 'running'
                ? entry.status === 'running'
                : entry.status !== 'running')
              .slice()
              .sort((left, right) => statusRank(left.status) - statusRank(right.status))
            const parentTitle = summaries?.[column.parentId]?.title ?? column.parentId
            const activeId = stack[columnIndex + 1]?.parentId
            return h('div', { key: column.parentId + ':' + String(columnIndex), className: 'sbb-column' },
              h('div', { className: 'sbb-column-head' },
                h('button', {
                  type: 'button',
                  className: 'sbb-column-title',
                  title: parentTitle,
                  onClick: () => {
                    if (column.parentId === sessionId) return
                    actions.openSession(column.parentId)
                    closeAll()
                  },
                }, parentTitle),
                h('span', { className: 'sbb-column-count' }, t('count', { count: rows.length })),
                columnIndex === 0 && h('button', {
                  type: 'button',
                  className: 'sbb-column-mode',
                  title: t('chain.mode.title'),
                  'aria-label': t('chain.mode.toMenu'),
                  onClick: () => {
                    writeChainMode('menu')
                    setChainMode('menu')
                    closeAll()
                  },
                }, '\u21C4')),
              h('div', { className: 'sbb-column-body', role: 'menu' },
                rows.length === 0
                  ? h('p', { className: 'sbb-empty' }, catalogs[column.parentId]?.state === 'loading' ? t('column.loading') : t('column.empty'))
                  : rows.map(entry => {
                    const summary = summaries?.[entry.id]
                    const titled = titleOf(entry, summary)
                    const secondary = []
                    if (titled.detail !== undefined) secondary.push(titled.detail)
                    secondary.push(modeLabel(entry, t))
                    secondary.push(statusLabel(entry.status, t))
                    const tokens = tokenTotal(summary?.projectionValues?.tokenUsage)
                    if (tokens !== undefined) secondary.push(formatTokens(tokens, t))
                    const ms = durationOf(summary, entry.status === 'running', now)
                    if (ms !== undefined) secondary.push(formatDuration(ms, t))
                    return h('div', {
                      key: entry.id,
                      className: 'sbb-column-row' + (activeId === entry.id ? ' sbb-column-row-active' : ''),
                    },
                    h('button', {
                      type: 'button',
                      className: 'sbb-column-main',
                      'aria-haspopup': 'menu',
                      onClick: event => { openRow(columnIndex, column.parentId, entry, event.currentTarget) },
                    },
                    h('span', { className: 'sbb-dot-slot' }, h(Dot, { status: entry.status })),
                    h('span', { className: 'sbb-content' },
                      h('span', { className: 'sbb-label' }, titled.primary),
                      h('span', { className: 'sbb-sub' }, secondary.join(' \u00B7 ')))),
                    h('button', {
                      type: 'button',
                      className: 'sbb-column-open',
                      'aria-label': t('open.session'),
                      title: t('open.session'),
                      onClick: () => { openConversation(column.parentId, entry) },
                    }, h(OpenArrow)))
                  })),
            )
          })),
          document.body,
        )

        return h(React.Fragment, null,
          h('style', { 'data-subagent-board': 'hide-native' }, HIDE_NATIVE),
          h('nav', { className: 'sbb-chain', 'aria-label': t('chain.aria') }, segments),
          menuOverlay,
          columnsOverlay,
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
