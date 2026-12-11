/**
 * Subagent panel rebuild.
 *
 * Replaces the shipped session-header subagent catalog with a view that keeps
 * running children on top and moves settled ones behind a second layer, with a
 * distinct color per state.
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
        'panel.title': '子智能体',
        'panel.finished': '已结束的子智能体',
        'panel.back': '返回正在运行的列表',
        'panel.empty': '当前没有正在运行的子智能体',
        'panel.emptyFinished': '还没有已结束的子智能体',
        'progress.running': '进行中 {count}',
        'progress.completed': '已完成 {count}',
        'progress.failed': '异常 {count}',
        'progress.idle': '未运行 {count}',
        'status.running': '进行中',
        'status.completed': '已完成',
        'status.failed': '异常结束',
        'status.idle': '未运行',
        'status.external': '外部执行',
        'mode.oneShot': '一次性',
        'mode.continuable': '可继续',
        'mode.unknown': '未知模式',
        'mode.external': '外部',
        'finished.button': '已结束 {count} 个',
        'tokens.plain': '{value} tok',
        'tokens.k': '{value}k tok',
        'tokens.m': '{value}M tok',
        'duration.hm': '{hours} 时 {minutes} 分',
        'duration.ms': '{minutes} 分 {seconds} 秒',
        'duration.s': '{seconds} 秒',
        'open': '打开会话',
        'expand': '展开 {label}',
        'collapse': '收起 {label}',
        'retry': '重试',
        'load.error': '读取子智能体目录失败',
        'lineage.aria': '智能体层级',
      },
      en: {
        'count': '{count} subagents',
        'panel.title': 'Subagents',
        'panel.finished': 'Finished subagents',
        'panel.back': 'Back to running subagents',
        'panel.empty': 'No subagent is running now',
        'panel.emptyFinished': 'No subagent has finished yet',
        'progress.running': '{count} running',
        'progress.completed': '{count} completed',
        'progress.failed': '{count} failed',
        'progress.idle': '{count} idle',
        'status.running': 'Running',
        'status.completed': 'Completed',
        'status.failed': 'Ended with an error',
        'status.idle': 'Idle',
        'status.external': 'External run',
        'mode.oneShot': 'One-shot',
        'mode.continuable': 'Continuable',
        'mode.unknown': 'Unknown mode',
        'mode.external': 'External',
        'finished.button': '{count} finished',
        'tokens.plain': '{value} tok',
        'tokens.k': '{value}k tok',
        'tokens.m': '{value}M tok',
        'duration.hm': '{hours}h {minutes}m',
        'duration.ms': '{minutes}m {seconds}s',
        'duration.s': '{seconds}s',
        'open': 'Open conversation',
        'expand': 'Expand {label}',
        'collapse': 'Collapse {label}',
        'retry': 'Retry',
        'load.error': 'Failed to read the subagent catalog',
        'lineage.aria': 'Agent hierarchy',
      },
    }

    const HIDE_NATIVE = '[data-subagent-action]:has([data-subagent-count]){display:none!important}'

    const CSS = `
.sbb-trigger{display:inline-flex;align-items:center;gap:4px;min-height:28px;padding:3px 2px;border:0;border-radius:var(--dsw-radius-sm,6px);background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:12px;line-height:18px;cursor:pointer}
.sbb-trigger:hover{color:var(--dsw-alias-label-primary)}
.sbb-trigger:focus-visible{color:var(--dsw-alias-label-primary);outline:none}
.sbb-trigger-dot{flex:none;width:7px;height:7px;border-radius:50%}
.sbb-menu{position:fixed;z-index:1000;box-sizing:border-box;display:flex;flex-direction:column;padding:6px;background:var(--dsw-alias-bg-overlay);border:.5px solid var(--dsw-alias-border-l1);border-radius:var(--dsw-radius-md,10px);box-shadow:var(--dsw-elevation-prominent,0 8px 24px rgba(0,0,0,.16));max-height:min(560px,calc(100dvh - 140px));overflow:hidden;font-size:12px;line-height:17px;color:var(--dsw-alias-label-primary)}
.sbb-body{display:flex;flex-direction:column;flex:1 1 auto;min-height:0;overflow:auto}
.sbb-head{display:flex;align-items:flex-start;gap:7px;padding:4px 7px 8px}
.sbb-head-button{flex:none;display:inline-flex;align-items:center;justify-content:center;width:18px;height:24px;padding:0;border:0;background:transparent;color:var(--dsw-alias-label-tertiary,var(--dsw-alias-label-secondary));cursor:pointer;border-radius:var(--dsw-radius-sm,6px)}
.sbb-head-button:hover{color:var(--dsw-alias-label-primary);background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.05))}
.sbb-title{flex:none;margin:0;font-size:13px;font-weight:500;line-height:24px}
.sbb-progress{flex:1 1 auto;min-width:0;padding-top:2px;font-size:13px;line-height:20px;color:var(--dsw-alias-label-tertiary,var(--dsw-alias-label-secondary));overflow-wrap:anywhere}
.sbb-empty{padding:4px 7px 8px;font-size:12px;color:var(--dsw-alias-label-tertiary,var(--dsw-alias-label-secondary))}
.sbb-node{position:relative;min-width:0}
.sbb-row{display:flex;align-items:flex-start;gap:7px;box-sizing:border-box;width:100%;min-height:40px;margin:0;padding:4px 6px 4px 8px;border:0;border-radius:var(--dsw-radius-md,10px);background:transparent;color:inherit;font:inherit;text-align:left;cursor:pointer}
.sbb-row:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.05))}
.sbb-row:focus-visible{outline:none;background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.05))}
.sbb-row-disabled{cursor:default;opacity:.72}
.sbb-disclosure{flex:none;display:inline-flex;align-items:center;justify-content:center;width:14px;height:17px;padding:0;border:0;background:transparent;color:var(--dsw-alias-label-tertiary,var(--dsw-alias-label-secondary));cursor:pointer}
.sbb-disclosure:hover{color:var(--dsw-alias-label-primary)}
.sbb-disclosure svg{width:12px;height:12px;transition:transform 120ms ease}
.sbb-disclosure-open svg{transform:rotate(90deg)}
.sbb-disclosure-space{flex:none;width:14px;height:17px}
.sbb-dot-slot{flex:none;display:inline-flex;align-items:center;justify-content:center;width:14px;height:17px}
.sbb-dot{width:7px;height:7px;border-radius:50%}
.sbb-content{display:flex;flex:1;flex-direction:column;min-width:0}
.sbb-label{font-size:13px;font-weight:400;overflow-wrap:anywhere}
.sbb-sub{font-size:11px;line-height:15px;color:var(--dsw-alias-label-tertiary,var(--dsw-alias-label-secondary));overflow-wrap:anywhere}
.sbb-metrics{flex:none;display:flex;flex-direction:column;align-items:flex-end;font-size:10px;line-height:15px;color:var(--dsw-alias-label-tertiary,var(--dsw-alias-label-secondary));font-variant-numeric:tabular-nums;white-space:nowrap}
.sbb-metrics span:first-child{line-height:17px}
.sbb-footer{display:flex;align-items:center;gap:6px;box-sizing:border-box;width:100%;margin-top:4px;padding:7px 8px 5px;border:0;border-top:.5px solid var(--dsw-alias-border-l1);background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:12px;text-align:left;cursor:pointer}
.sbb-footer svg{flex:none;width:12px;height:12px}
.sbb-footer-text{flex:1 1 auto;min-width:0}
.sbb-footer:hover{color:var(--dsw-alias-label-primary);background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.05))}
.sbb-footer:focus-visible{outline:none;background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.05))}
.sbb-error{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:8px 10px;font-size:11px;line-height:16px;color:var(--dsw-alias-state-error-primary)}
.sbb-error button{padding:3px 6px;border:0;border-radius:var(--dsw-radius-sm,6px);background:transparent;color:inherit;font:inherit;cursor:pointer}
.sbb-error button:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.05))}
.sbb-crumb{display:inline-flex;align-items:center;gap:1px;min-width:0;max-width:min(420px,40vw);font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary);overflow:hidden}
.sbb-crumb-sep{flex:none;padding:0 1px;color:var(--dsw-alias-label-tertiary,var(--dsw-alias-label-secondary));opacity:.75}
.sbb-crumb-gap{flex:none;padding:1px 3px;color:var(--dsw-alias-label-tertiary,var(--dsw-alias-label-secondary))}
.sbb-crumb-item{display:inline-flex;align-items:center;gap:3px;flex:0 1 auto;min-width:0;max-width:150px;padding:1px 4px;border:0;border-radius:var(--dsw-radius-sm,6px);background:transparent;color:inherit;font:inherit;cursor:pointer}
.sbb-crumb-dot{flex:none;width:6px;height:6px;border-radius:50%}
.sbb-crumb-text{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.sbb-crumb-item:hover{color:var(--dsw-alias-label-primary);background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.05))}
.sbb-crumb-item:focus-visible{outline:none;color:var(--dsw-alias-label-primary);background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.05))}
.sbb-crumb-item[aria-current=page]{color:var(--dsw-alias-label-primary);font-weight:500;cursor:default}
.sbb-crumb-item[disabled]:hover{background:transparent;color:var(--dsw-alias-label-primary)}
`

    const STATE_COLOR = {
      running: 'var(--dsw-alias-state-success-primary)',
      completed: 'var(--dsw-alias-state-idle-primary)',
      failed: 'var(--dsw-alias-state-error-primary)',
      idle: 'var(--dsw-alias-state-warn-primary)',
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
      if (timing?.lastTurnCompleted === false) return 'failed'
      return 'idle'
    }

    function durationOf(summary, running, now) {
      const timing = summary?.projectionValues?.subagentTiming
      if (timing === undefined || timing === null) return undefined
      if (timing.active === undefined) return timing.settledMs
      const end = running ? now : timing.active.through
      return timing.settledMs + Math.max(0, end - timing.active.since)
    }

    function entryName(entry) {
      return entry.name === undefined ? entry.id : entry.name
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

    function Chevron() {
      return h('svg', { viewBox: '0 0 12 12', fill: 'none', width: 12, height: 12, 'aria-hidden': true },
        h('path', { d: 'M4.5 2.5 8 6l-3.5 3.5', stroke: 'currentColor', strokeWidth: '1.2', strokeLinecap: 'round', strokeLinejoin: 'round' }))
    }

    function Back() {
      return h('svg', { viewBox: '0 0 12 12', fill: 'none', width: 12, height: 12, 'aria-hidden': true },
        h('path', { d: 'M7.5 2.5 4 6l3.5 3.5', stroke: 'currentColor', strokeWidth: '1.2', strokeLinecap: 'round', strokeLinejoin: 'round' }))
    }

    function Users() {
      return h('svg', { viewBox: '0 0 16 16', fill: 'none', width: 14, height: 14, 'aria-hidden': true },
        h('path', { d: 'M6 7.2a2.1 2.1 0 1 0 0-4.2 2.1 2.1 0 0 0 0 4.2Zm-3.4 4.6c0-1.7 1.5-3 3.4-3s3.4 1.3 3.4 3', stroke: 'currentColor', strokeWidth: '1.2', strokeLinecap: 'round' }),
        h('path', { d: 'M10.6 3.3a1.9 1.9 0 0 1 0 3.7M11.6 8.9c1.1.4 1.8 1.4 1.8 2.6', stroke: 'currentColor', strokeWidth: '1.2', strokeLinecap: 'round' }))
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

    function Row(props) {
      const {
        entry, level, filter, summaries, catalogs, expanded, now,
        onToggle, onOpen, t,
      } = props
      const summary = summaries[entry.id]
      const status = entry.status
      const name = entryName(entry)
      const description = entry.label === undefined || entry.label === '' ? summary?.title : entry.label
      const primary = description === undefined || description === '' ? name : description
      const secondaryParts = []
      if (primary !== name) secondaryParts.push(name)
      secondaryParts.push(modeLabel(entry, t))
      secondaryParts.push(statusLabel(status, t))
      const tokens = tokenTotal(summary?.projectionValues?.tokenUsage)
      const ms = durationOf(summary, status === 'running', now)
      const childCatalog = catalogs[entry.id]
      const childEntries = (childCatalog?.entries ?? []).filter(item => filter === 'running'
        ? item.status === 'running'
        : item.status !== 'running')
      const canExpand = entry.mode !== 'external' && childEntries.length > 0
      const isExpanded = canExpand && expanded.has(entry.id)
      const external = entry.mode === 'external'
      const disabled = external
      const label = primary
      const toggle = event => {
        event.preventDefault()
        event.stopPropagation()
        onToggle(entry.id)
      }
      const open = () => {
        if (disabled) return
        onOpen({ parentSessionId: props.parentSessionId, childSessionId: entry.id, mode: entry.mode })
      }
      return h('div', { className: 'sbb-node', style: level > 1 ? { marginLeft: 16 } : undefined },
        h('div', {
          className: 'sbb-row' + (disabled ? ' sbb-row-disabled' : ''),
          role: 'treeitem',
          tabIndex: disabled ? -1 : 0,
          'aria-level': level,
          'aria-disabled': disabled || undefined,
          'aria-expanded': canExpand ? isExpanded : undefined,
          onClick: open,
          onKeyDown: event => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault()
              open()
            }
          },
        },
        canExpand
          ? h('button', {
            type: 'button',
            tabIndex: -1,
            className: 'sbb-disclosure' + (isExpanded ? ' sbb-disclosure-open' : ''),
            'aria-label': t(isExpanded ? 'collapse' : 'expand', { label }),
            onClick: toggle,
          }, h(Chevron))
          : h('span', { className: 'sbb-disclosure-space' }),
        h('span', { className: 'sbb-dot-slot' }, h(Dot, { status })),
        h('span', { className: 'sbb-content' },
          h('span', { className: 'sbb-label' }, primary),
          h('span', { className: 'sbb-sub' }, secondaryParts.join(' · '))),
        (tokens !== undefined || ms !== undefined) && h('span', { className: 'sbb-metrics' },
          tokens !== undefined && h('span', null, formatTokens(tokens, t)),
          ms !== undefined && h('span', null, formatDuration(ms, t)))),
        isExpanded && h('div', null,
          childEntries.map(child => h(Row, {
            key: child.id,
            entry: child,
            parentSessionId: entry.id,
            level: level + 1,
            filter,
            summaries,
            catalogs,
            expanded,
            now,
            onToggle,
            onOpen,
            t,
          }))),
      )
    }

    function progressText(entries, t) {
      let running = 0
      let completed = 0
      let failed = 0
      let idle = 0
      for (const entry of entries) {
        if (entry.status === 'running') running++
        else if (entry.status === 'completed') completed++
        else if (entry.status === 'failed') failed++
        else if (entry.status !== 'external') idle++
      }
      return [
        running > 0 ? t('progress.running', { count: running }) : null,
        completed > 0 ? t('progress.completed', { count: completed }) : null,
        failed > 0 ? t('progress.failed', { count: failed }) : null,
        idle > 0 ? t('progress.idle', { count: idle }) : null,
      ].filter(value => value !== null).join('\u2002·\u2002')
    }

    function createBoard(actions) {
      return function Board(props) {
      const t = typeof props.t === 'function' ? props.t : (key) => key
      const sessionId = props.sessionId
      const projections = props.useSessions(state => state.projectionsBySession)
      const summaries = props.useSessions(state => state.byId)
      const statuses = typeof props.useSessionStatus === 'function'
        ? props.useSessionStatus(value => value)
        : undefined
      const [open, setOpen] = React.useState(false)
      const [layer, setLayer] = React.useState('running')
      const [expanded, setExpanded] = React.useState(() => new Set())
      const [anchor, setAnchor] = React.useState(null)
      const triggerRef = React.useRef(null)
      const menuRef = React.useRef(null)
      const catalogs = React.useMemo(
        () => buildCatalogs(projections, summaries, statuses),
        [projections, summaries, statuses],
      )
      const isChild = summaries?.[sessionId]?.origin === 'subagent'
      const catalog = catalogs[sessionId]
      const entries = catalog?.entries ?? []
      const runningEntries = entries.filter(entry => entry.status === 'running')
      const settledEntries = entries.filter(entry => entry.status !== 'running')
      const [now, setNow] = React.useState(() => Date.now())
      const ticking = open && runningEntries.length > 0
      React.useEffect(() => {
        if (!ticking) return undefined
        const timer = setInterval(() => { setNow(Date.now()) }, 1000)
        return () => { clearInterval(timer) }
      }, [ticking])

      React.useEffect(() => {
        if (!open) return undefined
        const closeOutside = event => {
          if (event.target instanceof Node
            && !menuRef.current?.contains(event.target)
            && !triggerRef.current?.contains(event.target)) {
            setOpen(false)
          }
        }
        const dismiss = event => {
          if (event.key !== 'Escape') return
          event.preventDefault()
          setOpen(false)
          triggerRef.current?.focus()
        }
        document.addEventListener('pointerdown', closeOutside)
        document.addEventListener('keydown', dismiss)
        return () => {
          document.removeEventListener('pointerdown', closeOutside)
          document.removeEventListener('keydown', dismiss)
        }
      }, [open])

      // A subagent Session has no trigger until its own catalog arrives, so load
      // it on mount; a deeper child then keeps the tree recursive at any level.
      React.useEffect(() => {
        if (!isChild) return
        actions.refreshSession(sessionId)
      }, [isChild, sessionId])

      if (entries.length === 0) return null

      const onToggle = id => {
        setExpanded(current => {
          const next = new Set(current)
          if (next.has(id)) next.delete(id)
          else next.add(id)
          return next
        })
        actions.refreshSession(id)
      }

      const onOpen = address => {
        actions.openChildSession(address)
        setOpen(false)
      }

      const toggleOpen = () => {
        if (open) {
          setOpen(false)
          return
        }
        const rect = triggerRef.current?.getBoundingClientRect()
        const width = Math.min(360, window.innerWidth - 32)
        const maxLeft = Math.max(16, window.innerWidth - width - 16)
        const left = rect === undefined ? 16 : Math.min(Math.max(16, rect.left), maxLeft)
        const top = rect === undefined ? 88 : rect.bottom + 6
        setAnchor({ left, top, width })
        setLayer('running')
        setExpanded(new Set())
        setOpen(true)
        actions.refreshSession(sessionId)
      }

      const visibleEntries = layer === 'running' ? runningEntries : settledEntries
      const filter = layer
      const progress = progressText(entries, t)

      const menu = open && anchor !== null && createPortal(
        h('div', {
          ref: menuRef,
          className: 'sbb-menu',
          role: 'dialog',
          tabIndex: -1,
          'aria-label': layer === 'running' ? t('panel.title') : t('panel.finished'),
          style: { left: anchor.left, top: anchor.top, width: anchor.width },
        },
        h('div', { className: 'sbb-head' },
          layer === 'settled' && h('button', {
            type: 'button',
            className: 'sbb-head-button',
            'aria-label': t('panel.back'),
            onClick: () => { setLayer('running'); setExpanded(new Set()) },
          }, h(Back)),
          h('h3', { className: 'sbb-title' }, layer === 'running' ? t('panel.title') : t('panel.finished')),
          progress !== '' && h('span', { className: 'sbb-progress' }, progress)),
        h('div', { className: 'sbb-body', role: 'tree' },
          visibleEntries.length === 0
            ? h('p', { className: 'sbb-empty' }, layer === 'running' ? t('panel.empty') : t('panel.emptyFinished'))
            : visibleEntries.map(entry => h(Row, {
              key: entry.id,
              entry,
              parentSessionId: sessionId,
              level: 1,
              filter,
              summaries,
              catalogs,
              expanded,
              now,
              onToggle,
              onOpen,
              t,
            })),
          catalog?.state === 'error' && h('div', { className: 'sbb-error' },
            h('span', null, t('load.error')),
            h('button', { type: 'button', onClick: () => { actions.refreshSession(sessionId) } }, t('retry')))),
        layer === 'running' && settledEntries.length > 0 && h('button', {
          type: 'button',
          className: 'sbb-footer',
          onClick: () => { setLayer('settled'); setExpanded(new Set()) },
        }, h(Chevron), h('span', { className: 'sbb-footer-text' }, t('finished.button', { count: settledEntries.length })))),
        document.body,
      )

      return h(React.Fragment, null,
        h('style', { 'data-subagent-board': 'hide-native' }, HIDE_NATIVE),
        h('button', {
          ref: triggerRef,
          type: 'button',
          className: 'sbb-trigger',
          'aria-haspopup': 'dialog',
          'aria-expanded': open,
          'aria-label': t('count', { count: entries.length }),
          title: t('count', { count: entries.length }),
          onClick: toggleOpen,
        },
        h('span', { className: 'sbb-dot-slot' }, h(Users)),
        runningEntries.length > 0 && h('span', {
          className: 'sbb-trigger-dot',
          style: { background: STATE_COLOR.running },
          'aria-hidden': true,
        }),
        h('span', null, t('count', { count: entries.length }))),
        menu,
      )
      }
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

    /**
     * Ancestor breadcrumb for a subagent session: root › … › current.
     * Every segment except the current one opens that session, and a segment
     * shows a running dot while any subagent below it is still working.
     */
    function createLineage(actions) {
      return function Lineage(props) {
        const t = typeof props.t === 'function' ? props.t : (key) => key
        const sessionId = props.sessionId
        const summaries = typeof props.useSessions === 'function'
          ? props.useSessions(state => state.byId)
          : undefined
        const model = React.useMemo(() => {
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
          const busy = {}
          for (const node of chain) busy[node.id] = hasRunningDescendant(node.id, summaries)
          return { chain, busy }
        }, [summaries, sessionId])
        if (model.chain.length <= 1) return null
        const limit = 4
        const shown = model.chain.length > limit
          ? [model.chain[0], null, ...model.chain.slice(-2)]
          : model.chain
        return h('nav', { className: 'sbb-crumb', 'aria-label': t('lineage.aria') },
          shown.map((node, index) => {
            const separator = index === 0
              ? null
              : h('span', { className: 'sbb-crumb-sep', 'aria-hidden': true }, '\u203A')
            const body = node === null
              ? h('span', { className: 'sbb-crumb-gap' }, '\u2026')
              : h('button', {
                type: 'button',
                className: 'sbb-crumb-item',
                'aria-current': node.id === sessionId ? 'page' : undefined,
                title: node.title,
                disabled: node.id === sessionId,
                onClick: () => { actions.openSession(node.id) },
              },
              model.busy[node.id] === true && h('span', {
                className: 'sbb-crumb-dot',
                style: { background: STATE_COLOR.running },
                'aria-hidden': true,
              }),
              h('span', { className: 'sbb-crumb-text' }, node.title))
            return h(React.Fragment, { key: node === null ? 'gap' : node.id }, separator, body)
          }))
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
      const Board = createBoard({ openChildSession, refreshSession })
      ctx.slots.inject('conversation.session.header.actions', () => ctx.slots.register({
        name: 'conversation.session.header.actions',
        id: 'subagent-board',
        order: 10,
        locale: NS,
      }, Board))
      const Lineage = createLineage({ openSession: openSessionById })
      ctx.slots.inject('conversation.session.header.utilities', () => ctx.slots.register({
        name: 'conversation.session.header.utilities',
        id: 'subagent-lineage',
        // Left of the leading utilities (-10): the breadcrumb starts this row.
        order: -20,
        locale: NS,
      }, Lineage))
      },
    }
  },
})
