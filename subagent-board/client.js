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
        'progress.aborted': '已停止 {count}',
        'progress.failed': '异常 {count}',
        'progress.idle': '未运行 {count}',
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
        'finished.button': '已结束 {count} 个',
        'tokens.plain': '{value} tok',
        'tokens.k': '{value}k tok',
        'tokens.m': '{value}M tok',
        'duration.hm': '{hours} 时 {minutes} 分',
        'duration.ms': '{minutes} 分 {seconds} 秒',
        'duration.s': '{seconds} 秒',
        'open': '打开会话',
        'menu.open': '进入对话',
        'menu.children': '子智能体 {count}',
        'menu.inactive': '不活跃 {count}',
        'menu.aria': '{label} 的操作',
        'expand': '展开 {label}',
        'collapse': '收起 {label}',
        'retry': '重试',
        'load.error': '读取子智能体目录失败',
        'lineage.aria': '智能体层级',
        'chain.root': '主智能体',
        'chain.aria': '智能体层级导航',
        'column.empty': '没有子智能体',
        'column.loading': '正在读取…',
        'open.session': '打开会话',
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
        'progress.aborted': '{count} stopped',
        'progress.failed': '{count} failed',
        'progress.idle': '{count} idle',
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
        'finished.button': '{count} finished',
        'tokens.plain': '{value} tok',
        'tokens.k': '{value}k tok',
        'tokens.m': '{value}M tok',
        'duration.hm': '{hours}h {minutes}m',
        'duration.ms': '{minutes}m {seconds}s',
        'duration.s': '{seconds}s',
        'open': 'Open conversation',
        'menu.open': 'Open conversation',
        'menu.children': 'Subagents {count}',
        'menu.inactive': 'Inactive {count}',
        'menu.aria': 'Actions for {label}',
        'expand': 'Expand {label}',
        'collapse': 'Collapse {label}',
        'retry': 'Retry',
        'load.error': 'Failed to read the subagent catalog',
        'lineage.aria': 'Agent hierarchy',
        'chain.root': 'Main agent',
        'chain.aria': 'Agent hierarchy navigation',
        'column.empty': 'No subagents',
        'column.loading': 'Loading…',
        'open.session': 'Open conversation',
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
.sbb-submenu{position:fixed;z-index:1001;display:flex;flex-direction:column;min-width:168px;padding:4px;background:var(--dsw-alias-bg-overlay);border:.5px solid var(--dsw-alias-border-l1);border-radius:var(--dsw-radius-md,10px);box-shadow:var(--dsw-elevation-prominent,0 8px 24px rgba(0,0,0,.16))}
.sbb-submenu-item{display:flex;align-items:center;width:100%;padding:6px 8px;border:0;border-radius:var(--dsw-radius-sm,6px);background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;line-height:17px;text-align:left;cursor:pointer;white-space:nowrap}
.sbb-submenu-item:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.05))}
.sbb-submenu-item:focus-visible{outline:none;background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.05))}
.sbb-submenu-item-disabled,.sbb-submenu-item[disabled]{color:var(--dsw-alias-label-tertiary,var(--dsw-alias-label-secondary));cursor:default;opacity:.6}
.sbb-submenu-item-disabled:hover,.sbb-submenu-item[disabled]:hover{background:transparent}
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
.sbb-chain{display:inline-flex;align-items:center;gap:2px;min-width:0;max-width:min(560px,48vw);overflow:hidden}
.sbb-head-inline{display:inline-flex;align-items:center;gap:6px;min-width:0}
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

    function entryName(entry) {
      return entry.name === undefined ? entry.id : entry.name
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
        entry, level, summaries, catalogs, expanded, now,
        onToggle, onOpen, t,
      } = props
      const [menuAt, setMenuAt] = React.useState(null)
      const rowRef = React.useRef(null)
      const submenuRef = React.useRef(null)

      React.useEffect(() => {
        if (menuAt === null) return undefined
        const close = event => {
          if (event.target instanceof Node
            && !submenuRef.current?.contains(event.target)
            && !rowRef.current?.contains(event.target)) {
            setMenuAt(null)
          }
        }
        const dismiss = event => {
          if (event.key === 'Escape') setMenuAt(null)
        }
        document.addEventListener('pointerdown', close)
        document.addEventListener('keydown', dismiss)
        return () => {
          document.removeEventListener('pointerdown', close)
          document.removeEventListener('keydown', dismiss)
        }
      }, [menuAt])

      const summary = summaries[entry.id]
      const status = entry.status
      const titled = titleOf(entry, summary)
      const primary = titled.primary
      const secondaryParts = []
      if (titled.detail !== undefined) secondaryParts.push(titled.detail)
      secondaryParts.push(modeLabel(entry, t))
      secondaryParts.push(statusLabel(status, t))
      const tokens = tokenTotal(summary?.projectionValues?.tokenUsage)
      const ms = durationOf(summary, status === 'running', now)
      const childEntries = catalogs[entry.id]?.entries ?? []
      const activeChildren = childEntries.filter(item => item.status === 'running')
      const doneChildren = childEntries.filter(item => item.status !== 'running')
      const mode = expanded.get(entry.id)
      const shownChildren = mode === 'settled' ? doneChildren : activeChildren
      const canExpand = entry.mode !== 'external' && childEntries.length > 0
      const isExpanded = canExpand && mode !== undefined
      const external = entry.mode === 'external'
      const disabled = external
      const label = primary
      const open = () => {
        if (disabled) return
        setMenuAt(null)
        onOpen({ parentSessionId: props.parentSessionId, childSessionId: entry.id, mode: entry.mode })
      }
      const openMenu = event => {
        event.preventDefault()
        event.stopPropagation()
        if (disabled) return
        const rect = rowRef.current?.getBoundingClientRect()
        setMenuAt(rect === undefined || rect === null
          ? { left: 120, top: 160 }
          : { left: Math.max(16, Math.min(rect.left + 16, window.innerWidth - 220)), top: rect.bottom + 4 })
      }
      const pick = nextMode => {
        setMenuAt(null)
        onToggle(entry.id, nextMode)
      }
      const submenu = menuAt === null ? null : createPortal(
        h('div', {
          ref: submenuRef,
          className: 'sbb-submenu',
          role: 'menu',
          'aria-label': t('menu.aria', { label }),
          style: { left: menuAt.left, top: menuAt.top },
          onClick: event => { event.stopPropagation() },
        },
        h('button', { type: 'button', role: 'menuitem', className: 'sbb-submenu-item', onClick: open },
          t('menu.open')),
        h('button', {
          type: 'button',
          role: 'menuitem',
          className: 'sbb-submenu-item' + (canExpand ? '' : ' sbb-submenu-item-disabled'),
          disabled: !canExpand,
          onClick: () => { if (canExpand) pick('running') },
        }, t('menu.children', { count: activeChildren.length })),
        h('button', {
          type: 'button',
          role: 'menuitem',
          className: 'sbb-submenu-item' + (doneChildren.length > 0 ? '' : ' sbb-submenu-item-disabled'),
          disabled: doneChildren.length === 0,
          onClick: () => { if (doneChildren.length > 0) pick('settled') },
        }, t('menu.inactive', { count: doneChildren.length }))),
        document.body,
      )
      return h('div', { className: 'sbb-node', style: level > 1 ? { marginLeft: 16 } : undefined },
        h('div', {
          ref: rowRef,
          className: 'sbb-row' + (disabled ? ' sbb-row-disabled' : ''),
          role: 'treeitem',
          tabIndex: disabled ? -1 : 0,
          'aria-level': level,
          'aria-disabled': disabled || undefined,
          'aria-expanded': canExpand ? isExpanded : undefined,
          onClick: openMenu,
          onKeyDown: event => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault()
              openMenu(event)
            }
          },
        },
        canExpand
          ? h('button', {
            type: 'button',
            tabIndex: -1,
            className: 'sbb-disclosure' + (isExpanded ? ' sbb-disclosure-open' : ''),
            'aria-label': t(isExpanded ? 'collapse' : 'expand', { label }),
            onClick: event => {
              event.preventDefault()
              event.stopPropagation()
              setMenuAt(null)
              onToggle(entry.id, mode === 'running' ? 'settled' : 'running')
            },
          }, h(Chevron))
          : h('span', { className: 'sbb-disclosure-space' }),
        h('span', { className: 'sbb-dot-slot' }, h(Dot, { status })),
        h('span', { className: 'sbb-content' },
          h('span', { className: 'sbb-label' }, primary),
          h('span', { className: 'sbb-sub' }, secondaryParts.join(' · '))),
        (tokens !== undefined || ms !== undefined) && h('span', { className: 'sbb-metrics' },
          tokens !== undefined && h('span', null, formatTokens(tokens, t)),
          ms !== undefined && h('span', null, formatDuration(ms, t)))),
        submenu,
        isExpanded && h('div', null,
          shownChildren.map(child => h(Row, {
            key: child.id,
            entry: child,
            parentSessionId: entry.id,
            level: level + 1,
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
      let aborted = 0
      let failed = 0
      let idle = 0
      for (const entry of entries) {
        if (entry.status === 'running') running++
        else if (entry.status === 'completed') completed++
        else if (entry.status === 'aborted') aborted++
        else if (entry.status === 'failed') failed++
        else if (entry.status !== 'external') idle++
      }
      return [
        running > 0 ? t('progress.running', { count: running }) : null,
        completed > 0 ? t('progress.completed', { count: completed }) : null,
        aborted > 0 ? t('progress.aborted', { count: aborted }) : null,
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
      const [expanded, setExpanded] = React.useState(() => new Map())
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
      // A level counts its own child Sessions only; external tasks are not children.
      const ownEntries = entries.filter(entry => entry.mode !== 'external')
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

      if (ownEntries.length === 0) return null

      const onToggle = (id, nextMode) => {
        setExpanded(current => {
          const next = new Map(current)
          if (next.get(id) === nextMode) next.delete(id)
          else next.set(id, nextMode)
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
        setExpanded(new Map())
        setOpen(true)
        actions.refreshSession(sessionId)
      }

      const visibleEntries = layer === 'running' ? runningEntries : settledEntries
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
            onClick: () => { setLayer('running'); setExpanded(new Map()) },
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
          onClick: () => { setLayer('settled'); setExpanded(new Map()) },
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
          'aria-label': t('count', { count: ownEntries.length }),
          title: t('count', { count: ownEntries.length }),
          onClick: toggleOpen,
        },
        h('span', { className: 'sbb-dot-slot' }, h(Users)),
        runningEntries.length > 0 && h('span', {
          className: 'sbb-trigger-dot',
          style: { background: STATE_COLOR.running },
          'aria-hidden': true,
        }),
        h('span', null, t('count', { count: ownEntries.length }))),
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
     * Header agent chain: main agent, first level, second level, and so on, with
     * the count chip of the level in view after it. Clicking a level opens its
     * direct children in a column to the right; a row that has children grows
     * one more column further right, and the arrow at a row end opens that
     * conversation.
     */
    function createChain(actions, Board) {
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
        const [menu, setMenu] = React.useState(null)
        const [now, setNow] = React.useState(() => Date.now())
        const menuRef = React.useRef(null)
        const columns = menu === null ? [] : menu.columns
        const ticking = columns.some(column => childRows(catalogs, column.parentId)
          .some(entry => entry.status === 'running'))
        React.useEffect(() => {
          if (!ticking) return undefined
          const timer = setInterval(() => { setNow(Date.now()) }, 1000)
          return () => { clearInterval(timer) }
        }, [ticking])
        React.useEffect(() => {
          if (menu === null) return undefined
          const closeOutside = event => {
            if (event.target instanceof Node && !menuRef.current?.contains(event.target)) setMenu(null)
          }
          const dismiss = event => {
            if (event.key !== 'Escape') return
            event.preventDefault()
            setMenu(null)
          }
          document.addEventListener('pointerdown', closeOutside)
          document.addEventListener('keydown', dismiss)
          return () => {
            document.removeEventListener('pointerdown', closeOutside)
            document.removeEventListener('keydown', dismiss)
          }
        }, [menu])
        const ownEntries = childRows(catalogs, sessionId).filter(entry => entry.mode !== 'external')
        if (chain.length <= 1 && ownEntries.length === 0) return null

        const openLevel = (node, element) => {
          const rect = element === undefined ? undefined : element.getBoundingClientRect()
          actions.refreshSession(node.id)
          setMenu({
            originId: node.id,
            left: rect === undefined ? 16 : Math.max(16, Math.min(rect.left, window.innerWidth - 268)),
            top: rect === undefined ? 88 : rect.bottom + 6,
            columns: [{ parentId: node.id }],
          })
        }
        const openConversation = (parentId, entry) => {
          if (entry.mode === 'external') return
          actions.openChildSession({ parentSessionId: parentId, childSessionId: entry.id, mode: entry.mode })
          setMenu(null)
        }
        const drill = (columnIndex, entry) => {
          if (entry.mode === 'external') return
          const kids = childRows(catalogs, entry.id).length
          if (kids === 0) {
            openConversation(columns[columnIndex]?.parentId ?? sessionId, entry)
            return
          }
          actions.refreshSession(entry.id)
          setMenu(current => current === null ? current : ({
            ...current,
            columns: [...current.columns.slice(0, columnIndex + 1), { parentId: entry.id }],
          }))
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
              'aria-haspopup': 'dialog',
              'aria-expanded': menu !== null && menu.originId === node.id,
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

        const overlay = menu !== null && createPortal(
          h('div', {
            ref: menuRef,
            className: 'sbb-columns',
            role: 'dialog',
            'aria-label': t('chain.aria'),
            style: {
              left: Math.max(16, Math.min(menu.left, window.innerWidth - (columns.length * 260 + 14) - 16)),
              top: menu.top,
            },
          },
          columns.map((column, columnIndex) => {
            const rows = childRows(catalogs, column.parentId)
              .slice()
              .sort((left, right) => statusRank(left.status) - statusRank(right.status))
            const parentTitle = summaries?.[column.parentId]?.title ?? column.parentId
            const activeId = columns[columnIndex + 1]?.parentId
            return h('div', { key: column.parentId + ':' + String(columnIndex), className: 'sbb-column' },
              h('div', { className: 'sbb-column-head' },
                h('button', {
                  type: 'button',
                  className: 'sbb-column-title',
                  title: parentTitle,
                  onClick: () => {
                    if (column.parentId === sessionId) return
                    actions.openSession(column.parentId)
                    setMenu(null)
                  },
                }, parentTitle),
                h('span', { className: 'sbb-column-count' }, t('count', { count: rows.filter(row => row.mode !== 'external').length }))),
              h('div', { className: 'sbb-column-body', role: 'menu' },
                rows.length === 0
                  ? h('p', { className: 'sbb-empty' }, catalogs[column.parentId]?.state === 'loading' ? t('column.loading') : t('column.empty'))
                  : rows.map(entry => {
                    const external = entry.mode === 'external'
                    const summary = summaries?.[entry.id]
                    const titled = titleOf(entry, summary)
                    const primary = titled.primary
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
                      className: 'sbb-column-row'
                        + (activeId === entry.id ? ' sbb-column-row-active' : '')
                        + (external ? ' sbb-row-disabled' : ''),
                    },
                    h('button', {
                      type: 'button',
                      className: 'sbb-column-main',
                      'aria-disabled': external || undefined,
                      onClick: () => { drill(columnIndex, entry) },
                    },
                    h('span', { className: 'sbb-dot-slot' }, h(Dot, { status: entry.status })),
                    h('span', { className: 'sbb-content' },
                      h('span', { className: 'sbb-label' }, primary),
                      h('span', { className: 'sbb-sub' }, secondary.join(' \u00B7 ')))),
                    !external && h('button', {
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
          h('div', { className: 'sbb-head-inline' },
            h('nav', { className: 'sbb-chain', 'aria-label': t('chain.aria') }, segments),
            h(Board, props)),
          overlay,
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
      const Board = createBoard({ openChildSession, refreshSession })
      const Chain = createChain({ openChildSession, refreshSession, openSession: openSessionById }, Board)
      ctx.slots.inject('conversation.session.header.utilities', () => ctx.slots.register({
        name: 'conversation.session.header.utilities',
        id: 'subagent-chain',
        // The chain opens this row; the count chip sits at its right end.
        order: -20,
        locale: NS,
      }, Chain))
      },
    }
  },
})
