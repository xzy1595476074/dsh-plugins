/**
 * Provider usage HUD - Client half.
 *
 * A frame-wide floating card: drag it, collapse it, switch the provider being
 * watched, and set local goals. All numbers come from the Host half, which
 * reads the provider's own usage endpoint.
 */
window.__ModuleLoader__.load({
  id: '@local/provider-usage-widget',
  factory (require) {
    const React = require('react')
    const h = React.createElement
    const { useCallback, useEffect, useMemo, useRef, useState } = React

    const NS = 'providerUsage'
    const STATE_PATH = '/api/provider-usage/state'
    const GOALS_PATH = '/api/provider-usage/goals'
    const POS_STORAGE = 'dsh-provider-usage-position'
    const COLLAPSED_STORAGE = 'dsh-provider-usage-collapsed'
    const PROVIDER_STORAGE = 'dsh-provider-usage-provider'
    const REFRESH_MS = 60_000

    const EN = {
      title: 'Usage',
      followDefault: 'Follow default ({provider})',
      provider: 'Provider',
      loading: 'Reading…',
      refresh: 'Refresh',
      settings: 'Set goals',
      collapse: 'Collapse',
      expand: 'Expand',
      updated: 'Updated {time}',
      official: 'Official API',
      goal: 'Goal {value}',
      noGoal: 'No goal',
      setGoal: 'Set goal',
      reset: '{date} reset',
      resetIn: ' · {time} left',
      resetDue: 'Reset time reached',
      used: 'used',
      limit: 'limit',
      remaining: 'remaining',
      settingsTitle: 'Goals',
      settingsHint: 'Saved on this machine only; never sent to the provider.',
      save: 'Save',
      saving: 'Saving…',
      clear: 'Clear goals',
      saved: 'Saved',
      retry: 'Retry',
      unavailable: 'Official usage unavailable',
      noWindows: 'This provider API returned no per-period usage.',
      balance: 'Balance',
      error: 'Could not read usage',
      total: 'Total',
      rolling: 'Rolling window',
      weekly: 'This week',
      monthly: 'This month',
      daily: 'Today',
      lifetime: 'Lifetime',
      source: 'Source: {url}',
      note: 'Only official provider data is shown. Nothing is estimated locally.',
      collapsedLabel: 'Usage',
      closeSettings: 'Close',
      adapterOpencode: 'Official usage API',
      adapterGateway: 'Gateway billing API',
      adapterBalance: 'Balance API',
      adapterOpenrouter: 'OpenRouter API',
      adapterUnknown: 'No usage API',
      shares: '{count} parts',
      shareValue: '{filled} / {count} parts',
      todayDay: 'Day {day}/{days}',
      quotaPosition: 'today’s quota ends at {percent}%',
      todayHint: 'The dashed line marks the end of today’s quota share in the period, not the actual elapsed time.',
      segmentHint: 'The {count}-part split is proportional: the filled shares are the official percentage × {count}.',
      dailyTitle: 'Daily usage · last 30 days',
      dailyTotal: 'total {total}',
      dailyUtc: 'UTC day',
      dailyNote: 'Official export buckets workspace usage by UTC day (08:00 Beijing); today may be partial.',
      dailyUnavailable: 'Daily usage unavailable',
      dailyLess: 'less',
      dailyMore: 'more',
      dailyTooltip: '{date} · {cost} · {requests} requests · {tokens} tokens',
      dailyToday: 'today (partial)',
    }

    const ZH = {
      title: '用量',
      followDefault: '跟随默认（{provider}）',
      provider: 'Provider',
      loading: '读取中…',
      refresh: '刷新',
      settings: '设置目标',
      collapse: '收起',
      expand: '展开',
      updated: '更新于 {time}',
      official: '官方接口',
      goal: '目标 {value}',
      noGoal: '未设目标',
      setGoal: '设置目标',
      reset: '{date} 重置',
      resetIn: ' · 剩 {time}',
      resetDue: '已到重置时间',
      used: '已用',
      limit: '额度',
      remaining: '剩余',
      settingsTitle: '目标',
      settingsHint: '只保存在本机，不会发送给 provider。',
      save: '保存',
      saving: '保存中…',
      clear: '清除目标',
      saved: '已保存',
      retry: '重试',
      unavailable: '官方用量接口不可用',
      noWindows: '该 provider 的接口没有返回按周期划分的用量。',
      balance: '余额',
      error: '读取用量失败',
      total: '累计',
      rolling: '滚动窗口',
      weekly: '本周',
      monthly: '本月',
      daily: '今日',
      lifetime: '累计',
      source: '数据来源：{url}',
      note: '只显示 provider 官方数据，不做本地估算。',
      collapsedLabel: '用量',
      closeSettings: '关闭',
      adapterOpencode: '官方用量接口',
      adapterGateway: '网关账单接口',
      adapterBalance: '余额接口',
      adapterOpenrouter: 'OpenRouter 接口',
      adapterUnknown: '未接入用量接口',
      shares: '{count} 份',
      shareValue: '{filled} / {count} 份',
      todayDay: '今天第 {day}/{days} 天',
      quotaPosition: '今日额度位置 {percent}%',
      todayHint: '虚线标在今天这份额度的末尾，不是实际时间进度。',
      segmentHint: '{count} 份等分：填充份数 = 官方百分比 × {count}，不是天数。',
      dailyTitle: '每日用量 · 最近 30 天',
      dailyTotal: '合计 {total}',
      dailyUtc: 'UTC 日',
      dailyNote: '官方导出按 UTC 日（北京时间 08:00 切日）汇总工作区用量；今日可能不完整。',
      dailyUnavailable: '每日用量暂时不可用',
      dailyLess: '少',
      dailyMore: '多',
      dailyTooltip: '{date} · {cost} · {requests} 次请求 · {tokens} tokens',
      dailyToday: '今日（不完整）',
    }

    const CSS = `
.pu-root{position:fixed;z-index:45;font:inherit;font-size:12px;line-height:1.45;color:var(--dsw-alias-label-primary);-webkit-font-smoothing:antialiased}
.pu-card{width:328px;max-width:calc(100vw - 24px);max-height:calc(100dvh - 24px);overflow:auto;background:var(--dsw-alias-bg-overlay);border:1px solid var(--dsw-alias-border-l1);border-radius:14px;box-shadow:0 14px 40px rgba(0,0,0,.22),0 2px 8px rgba(0,0,0,.10)}
.pu-header{display:flex;align-items:center;gap:8px;padding:10px 12px 8px;cursor:grab;user-select:none}
.pu-header:active{cursor:grabbing}
.pu-dot{width:8px;height:8px;border-radius:50%;background:var(--dsw-alias-state-success-primary);flex:none}
.pu-dot-warn{background:var(--dsw-alias-state-warn-primary)}
.pu-dot-error{background:var(--dsw-alias-state-error-primary)}
.pu-dot-idle{background:var(--dsw-alias-state-idle-primary)}
.pu-head-text{min-width:0;flex:1}
.pu-name{font-weight:600;font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.pu-sub{font-size:11px;color:var(--dsw-alias-label-secondary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.pu-icon-btn{appearance:none;background:transparent;border:0;border-radius:7px;width:24px;height:24px;display:flex;align-items:center;justify-content:center;color:var(--dsw-alias-label-secondary);cursor:pointer;padding:0;flex:none}
.pu-icon-btn:hover{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary)}
.pu-body{padding:2px 12px 12px}
.pu-provider-row{display:flex;align-items:center;gap:6px;margin:0 0 12px}
.pu-select-wrap{position:relative;flex:1;min-width:0}
.pu-select{width:100%;appearance:none;background:var(--dsw-alias-bg-layer-2);border:1px solid var(--dsw-alias-border-l1);border-radius:8px;color:var(--dsw-alias-label-primary);font:inherit;font-size:11.5px;padding:5px 24px 5px 8px;cursor:pointer;text-overflow:ellipsis}
.pu-caret{position:absolute;right:8px;top:50%;transform:translateY(-50%);pointer-events:none;color:var(--dsw-alias-label-secondary);font-size:10px}
.pu-window{margin:12px 0 0}
.pu-window:first-of-type{margin-top:0}
.pu-window-head{display:flex;align-items:baseline;justify-content:space-between;gap:8px;margin-bottom:5px}
.pu-window-label{font-size:11.5px;color:var(--dsw-alias-label-secondary)}
.pu-window-value{font-size:15px;font-weight:650;font-variant-numeric:tabular-nums;letter-spacing:-.01em}
.pu-window-limit{font-size:11px;color:var(--dsw-alias-label-secondary);font-weight:400;margin-left:2px}
.pu-bar{position:relative;height:6px;border-radius:999px;background:var(--dsw-alias-bg-layer-2);overflow:hidden}
.pu-fill{position:absolute;inset:0 auto 0 0;border-radius:999px;background:var(--dsw-alias-brand-primary);transition:width .35s ease}
.pu-fill.pu-warn{background:var(--dsw-alias-state-warn-primary)}
.pu-fill.pu-error{background:var(--dsw-alias-state-error-primary)}
.pu-segments{position:relative;display:flex;gap:0;height:8px;align-items:stretch}
.pu-seg{position:relative;flex:1;min-width:0;background:var(--dsw-alias-bg-layer-2);overflow:hidden}
.pu-seg:first-child{border-top-left-radius:2px;border-bottom-left-radius:2px}
.pu-seg:last-child{border-top-right-radius:2px;border-bottom-right-radius:2px}
.pu-seg + .pu-seg::before{content:'';position:absolute;left:0;top:0;bottom:0;width:1px;background:var(--dsw-alias-bg-overlay);z-index:1}
.pu-seg-fill{display:block;height:100%;background:var(--dsw-alias-brand-primary);transition:width .35s ease}
.pu-seg-fill.pu-warn{background:var(--dsw-alias-state-warn-primary)}
.pu-seg-fill.pu-error{background:var(--dsw-alias-state-error-primary)}
.pu-today{position:absolute;top:-5px;bottom:-5px;width:0;border-left:2px dashed var(--dsw-alias-label-secondary);opacity:.8;z-index:3;transform:translateX(-1px)}
.pu-today-dot{position:absolute;top:-4px;left:-4px;width:6px;height:6px;border-radius:50%;background:var(--dsw-alias-label-secondary);border:1px solid var(--dsw-alias-bg-overlay)}
.pu-timeline{display:flex;justify-content:space-between;gap:8px;margin-top:4px;font-size:10.5px;color:var(--dsw-alias-label-secondary)}
.pu-daily{margin-top:12px;padding-top:10px;border-top:1px solid var(--dsw-alias-border-l1)}
.pu-daily-head{display:flex;justify-content:space-between;align-items:baseline;gap:8px;font-size:11px;color:var(--dsw-alias-label-secondary);margin-bottom:6px}
.pu-daily-tz{font-size:9.5px;border:1px solid var(--dsw-alias-border-l1);border-radius:4px;padding:0 4px}
.pu-heat{display:flex;gap:1px;height:12px}
.pu-heat-cell{flex:1;min-width:0;border-radius:2px;background:var(--dsw-alias-bg-layer-2)}
.pu-heat-cell.pu-heat-1,.pu-legend-swatch.pu-heat-1{background:var(--dsw-alias-state-success-primary);opacity:.45}
.pu-heat-cell.pu-heat-2,.pu-legend-swatch.pu-heat-2{background:var(--dsw-alias-state-warn-primary);opacity:.45}
.pu-heat-cell.pu-heat-3,.pu-legend-swatch.pu-heat-3{background:var(--dsw-alias-state-warn-primary);opacity:.8}
.pu-heat-cell.pu-heat-4,.pu-legend-swatch.pu-heat-4{background:var(--dsw-alias-state-error-primary);opacity:.9}
.pu-heat-cell.pu-heat-today{outline:1px solid var(--dsw-alias-label-primary);outline-offset:1px}
.pu-daily-foot{display:flex;justify-content:space-between;align-items:center;gap:8px;margin-top:6px;font-size:10px;color:var(--dsw-alias-label-secondary)}
.pu-legend{display:flex;align-items:center;gap:3px}
.pu-legend-swatch{display:inline-block;width:7px;height:7px;border-radius:2px}
.pu-share{font-size:10px;font-weight:400;color:var(--dsw-alias-label-secondary);margin-left:6px;font-variant-numeric:tabular-nums;white-space:nowrap}
.pu-goal{position:absolute;top:-2px;bottom:-2px;width:2px;border-radius:1px;background:var(--dsw-alias-label-primary);opacity:.55;z-index:2}
.pu-meta{display:flex;justify-content:space-between;gap:8px;margin-top:4px;font-size:10.5px;color:var(--dsw-alias-label-secondary)}
.pu-goal-text{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.pu-goal-link{color:var(--dsw-alias-brand-primary);cursor:pointer;text-decoration:underline;text-underline-offset:2px}
.pu-empty{margin:10px 0 2px;padding:10px;border-radius:10px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary);font-size:11.5px}
.pu-empty.pu-error{color:var(--dsw-alias-state-error-primary)}
.pu-note{margin-top:9px;font-size:10.5px;color:var(--dsw-alias-label-secondary);line-height:1.45}
.pu-footer{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:10px;padding-top:8px;border-top:1px solid var(--dsw-alias-border-l1);font-size:10px;color:var(--dsw-alias-label-secondary)}
.pu-footer-right{display:flex;align-items:center;gap:6px;white-space:nowrap}
.pu-settings{margin-top:10px;padding:10px;border-radius:10px;background:var(--dsw-alias-bg-layer-2)}
.pu-settings-title{font-size:11px;font-weight:600;margin-bottom:6px}
.pu-settings-row{display:flex;align-items:center;gap:8px;margin:6px 0}
.pu-settings-row span{flex:1;font-size:11px;color:var(--dsw-alias-label-secondary)}
.pu-settings-unit{flex:none;font-size:10px;color:var(--dsw-alias-label-secondary)}
.pu-input{width:78px;background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l1);border-radius:6px;color:var(--dsw-alias-label-primary);font:inherit;font-size:11px;padding:3px 6px;text-align:right}
.pu-btn{appearance:none;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);border-radius:7px;font:inherit;font-size:11px;padding:4px 10px;cursor:pointer}
.pu-btn.primary{background:transparent;border-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-brand-primary);font-weight:600}
.pu-btn:disabled{opacity:.55;cursor:default}
.pu-actions{display:flex;gap:8px;justify-content:flex-end;margin-top:8px}
.pu-hint{margin-top:6px;font-size:10px;color:var(--dsw-alias-label-secondary);line-height:1.4}
.pu-pill{display:flex;align-items:center;gap:8px;padding:8px 12px;border-radius:999px;background:var(--dsw-alias-bg-overlay);border:1px solid var(--dsw-alias-border-l1);box-shadow:0 10px 28px rgba(0,0,0,.18);cursor:pointer;max-width:290px;font:inherit;color:var(--dsw-alias-label-primary);text-align:left;touch-action:none;user-select:none}
.pu-pill-text{font-size:12px;font-weight:600;white-space:nowrap}
.pu-pill-sub{font-size:11px;color:var(--dsw-alias-label-secondary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.pu-skeleton{height:6px;border-radius:999px;background:linear-gradient(90deg,var(--dsw-alias-bg-layer-2),var(--dsw-alias-bg-layer-1),var(--dsw-alias-bg-layer-2));background-size:200% 100%;animation:pu-shimmer 1.2s linear infinite}
.pu-spinner{width:12px;height:12px;border-radius:50%;border:1.5px solid var(--dsw-alias-border-l2);border-top-color:var(--dsw-alias-brand-primary);animation:pu-spin .8s linear infinite;flex:none}
@keyframes pu-shimmer{0%{background-position:200% 0}100%{background-position:-200% 0}}
@keyframes pu-spin{to{transform:rotate(360deg)}}
`

    function readStorage (key) {
      try {
        return window.localStorage.getItem(key)
      } catch {
        return null
      }
    }

    function writeStorage (key, value) {
      try {
        if (value === null || value === undefined) window.localStorage.removeItem(key)
        else window.localStorage.setItem(key, value)
      } catch {
        // Storage may be unavailable; the card still works without persistence.
      }
    }

    function loadPosition () {
      try {
        const raw = readStorage(POS_STORAGE)
        if (raw === null) return null
        const parsed = JSON.parse(raw)
        if (parsed !== null && typeof parsed === 'object'
          && Number.isFinite(parsed.left) && Number.isFinite(parsed.top)) {
          return { left: parsed.left, top: parsed.top }
        }
      } catch {
        // Ignore malformed stored position.
      }
      return null
    }

    function clampPosition (position) {
      if (position === null) return null
      const maxLeft = Math.max(8, window.innerWidth - 96)
      const maxTop = Math.max(8, window.innerHeight - 64)
      return {
        left: Math.min(Math.max(8, position.left), maxLeft),
        top: Math.min(Math.max(8, position.top), maxTop),
      }
    }

    function localeIsChinese (locale) {
      const active = locale?.getSnapshot?.()?.active || ''
      return String(active).toLowerCase().startsWith('zh')
    }

    function pickText (value, zh) {
      if (typeof value === 'string') return value
      if (value !== null && typeof value === 'object') {
        if (zh && typeof value.zh === 'string') return value.zh
        if (typeof value.en === 'string') return value.en
        if (typeof value.zh === 'string') return value.zh
      }
      return ''
    }

    function translate (locale, key, vars) {
      const active = String(locale?.getSnapshot?.()?.active || '').toLowerCase()
      const dict = active.startsWith('zh') ? ZH : EN
      let text = dict[key] ?? ZH[key] ?? EN[key] ?? key
      if (vars !== undefined && vars !== null) {
        for (const [name, value] of Object.entries(vars)) {
          text = text.split(`{${name}}`).join(String(value))
        }
      }
      return text
    }

    function useLocaleTick (locale) {
      const [, setTick] = useState(0)
      useEffect(() => {
        if (locale === undefined || locale === null || typeof locale.subscribe !== 'function') return undefined
        return locale.subscribe(() => setTick((value) => value + 1))
      }, [locale])
    }

    function formatMoney (value) {
      const number = Number(value)
      if (!Number.isFinite(number)) return '—'
      return `$${number.toFixed(2)}`
    }

    function formatPercent (value) {
      const number = Number(value)
      if (!Number.isFinite(number)) return '—'
      const rounded = Math.round(number * 10) / 10
      return `${Number.isInteger(rounded) ? rounded : rounded.toFixed(1)}%`
    }

    function displayValue (window) {
      if (window.unit === 'usd') return formatMoney(window.used)
      return formatPercent(window.used)
    }

    function formatGoal (window, goal) {
      if (goal === null || goal === undefined || !Number.isFinite(Number(goal))) return null
      return window.unit === 'usd' ? formatMoney(goal) : formatPercent(goal)
    }

    function barPercent (window) {
      if (window.unit === 'percent') return Math.max(0, Math.min(100, Number(window.used) || 0))
      const limit = Number(window.limit)
      if (Number.isFinite(limit) && limit > 0) return Math.max(0, Math.min(100, (Number(window.used) / limit) * 100))
      const goal = Number(window.goal)
      if (Number.isFinite(goal) && goal > 0) return Math.max(0, Math.min(100, (Number(window.used) / goal) * 100))
      return 0
    }

    function goalMarkerPercent (window) {
      const goal = Number(window.goal)
      if (!Number.isFinite(goal) || goal <= 0) return null
      if (window.unit === 'percent') return Math.max(0, Math.min(100, goal))
      const limit = Number(window.limit)
      if (Number.isFinite(limit) && limit > 0) return Math.max(0, Math.min(100, (goal / limit) * 100))
      return 100
    }

    function levelOf (window) {
      const used = Number(window.used)
      const hasGoal = window.goal !== null && window.goal !== undefined
      const goal = hasGoal ? Number(window.goal) : NaN
      if (window.unit === 'percent') {
        if (Number.isFinite(used) && used >= 100) return 'error'
        if (Number.isFinite(goal) && goal > 0 && used >= goal) return 'warn'
        return 'brand'
      }
      const limit = Number(window.limit)
      if (Number.isFinite(limit) && limit > 0 && used >= limit) return 'error'
      if (Number.isFinite(goal) && goal > 0 && used >= goal) return 'warn'
      return 'brand'
    }

    function formatDuration (ms, zh) {
      const minutes = Math.max(1, Math.floor(ms / 60_000))
      const days = Math.floor(minutes / 1440)
      const hours = Math.floor((minutes % 1440) / 60)
      const rest = minutes % 60
      const parts = []
      if (days > 0) parts.push(zh ? `${days} 天` : `${days}d`)
      if (hours > 0) parts.push(zh ? `${hours} 小时` : `${hours}h`)
      if (days === 0 && rest > 0) parts.push(zh ? `${rest} 分钟` : `${rest}m`)
      if (parts.length === 0) return zh ? '不到 1 分钟' : '<1m'
      return parts.join(' ')
    }

    function formatReset (iso, zh, t) {
      if (typeof iso !== 'string') return ''
      const date = new Date(iso)
      if (Number.isNaN(date.getTime())) return ''
      const localeTag = zh ? 'zh-CN' : 'en-US'
      const when = date.toLocaleString(localeTag, {
        month: 'numeric',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
      if (date.getTime() <= Date.now()) return t('resetDue')
      return `${t('reset', { date: when })}${t('resetIn', { time: formatDuration(date.getTime() - Date.now(), zh) })}`
    }

    function windowLabel (window, t) {
      const known = { rolling: 'rolling', weekly: 'weekly', monthly: 'monthly', daily: 'daily', lifetime: 'lifetime' }
      return known[window.id] === undefined ? window.label : t(known[window.id])
    }

    function dayQuotaPositionOf (window) {
      const days = Number(window.periodDays)
      if (!Number.isFinite(days) || days <= 0) return null
      if (typeof window.resetsAt !== 'string') return null
      const end = new Date(window.resetsAt).getTime()
      if (!Number.isFinite(end)) return null
      const periodMs = days * 86_400_000
      const start = end - periodMs
      const elapsed = Math.max(0, Math.min(periodMs, Date.now() - start))
      const day = Math.min(days, Math.max(1, Math.floor(elapsed / 86_400_000) + 1))
      return {
        // The marker sits at the END of today's share, so it lands on a cell
        // boundary instead of floating inside the current cell.
        percent: (day / days) * 100,
        day,
        days,
      }
    }

    function IconRefresh () {
      return h('svg', {
        width: 14, height: 14, viewBox: '0 0 16 16', fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round', strokeLinejoin: 'round',
        'aria-hidden': true,
      },
      h('path', { d: 'M13.5 6.5A5.5 5.5 0 1 0 14 9' }),
      h('path', { d: 'M14 3v4h-4' }))
    }

    function IconSliders () {
      return h('svg', {
        width: 14, height: 14, viewBox: '0 0 16 16', fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round',
        'aria-hidden': true,
      },
      h('path', { d: 'M2.5 4.5h11' }),
      h('path', { d: 'M2.5 8h11' }),
      h('path', { d: 'M2.5 11.5h11' }),
      h('circle', { cx: 6, cy: 4.5, r: 1.4, style: { fill: 'var(--dsw-alias-bg-overlay)' } }),
      h('circle', { cx: 10.5, cy: 8, r: 1.4, style: { fill: 'var(--dsw-alias-bg-overlay)' } }),
      h('circle', { cx: 5, cy: 11.5, r: 1.4, style: { fill: 'var(--dsw-alias-bg-overlay)' } }))
    }

    function IconPlus () {
      return h('svg', {
        width: 14, height: 14, viewBox: '0 0 16 16', fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round',
        'aria-hidden': true,
      },
      h('path', { d: 'M8 3v10' }),
      h('path', { d: 'M3 8h10' }))
    }

    function IconMinus () {
      return h('svg', {
        width: 14, height: 14, viewBox: '0 0 16 16', fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round',
        'aria-hidden': true,
      },
      h('path', { d: 'M3 8h10' }))
    }

    function SegmentBar ({ count, percent, level, marker, todayPercent, todayHint, hint }) {
      const scaled = (percent / 100) * count
      return h('div', { className: 'pu-segments', 'aria-hidden': true, title: hint },
        Array.from({ length: count }, (_, index) => {
          const fill = Math.max(0, Math.min(1, scaled - index)) * 100
          return h('span', { className: 'pu-seg', key: index },
            h('span', {
              className: `pu-seg-fill${level === 'warn' ? ' pu-warn' : level === 'error' ? ' pu-error' : ''}`,
              style: { width: `${fill}%` },
            }))
        }),
        marker === null ? null : h('div', { className: 'pu-goal', style: { left: `${marker}%` } }),
        todayPercent === null || todayPercent === undefined
          ? null
          : h('div', {
              className: 'pu-today',
              style: { left: `${Math.max(0, Math.min(100, todayPercent))}%` },
              title: todayHint,
            }, h('span', { className: 'pu-today-dot' })))
    }

    function WindowRow ({ window: item, t, zh, onGoal }) {
      const label = windowLabel(item, t)
      const value = displayValue(item)
      const limit = Number(item.limit)
      const showLimit = item.unit === 'usd' && Number.isFinite(limit) && limit > 0
      const percent = barPercent(item)
      const marker = goalMarkerPercent(item)
      const level = levelOf(item)
      const goalText = formatGoal(item, item.goal)
      const resetText = formatReset(item.resetsAt, zh, t)
      const segmentCount = item.id === 'weekly' ? 7 : item.id === 'monthly' ? 30 : 0
      const goalNumber = Number(item.goal)
      const hasScale = item.unit === 'percent' || showLimit || (Number.isFinite(goalNumber) && goalNumber > 0)
      const useSegments = segmentCount > 0 && hasScale
      const shares = useSegments ? ` · ${t('shares', { count: segmentCount })}` : ''
      const dayPosition = dayQuotaPositionOf(item)
      const dayPercentText = dayPosition === null
        ? ''
        : (Number.isInteger(dayPosition.percent) ? String(dayPosition.percent) : dayPosition.percent.toFixed(1))
      const shareValue = useSegments && item.unit === 'percent'
        ? h('span', {
            className: 'pu-share',
            title: t('segmentHint', { count: segmentCount }),
          }, t('shareValue', {
            filled: ((percent / 100) * segmentCount).toFixed(1),
            count: segmentCount,
          }))
        : null

      const scale = !hasScale
        ? null
        : useSegments
          ? h(SegmentBar, {
              count: segmentCount,
              percent,
              level,
              marker,
              todayPercent: dayPosition === null ? null : dayPosition.percent,
              todayHint: t('todayHint'),
              hint: t('segmentHint', { count: segmentCount }),
            })
          : h('div', { className: 'pu-bar' },
            h('div', {
              className: `pu-fill${level === 'warn' ? ' pu-warn' : ''}${level === 'error' ? ' pu-error' : ''}`,
              style: { width: `${Math.max(percent, percent > 0 ? 2 : 0)}%` },
            }),
            marker === null ? null : h('div', { className: 'pu-goal', style: { left: `${marker}%` } }))

      return h('div', { className: 'pu-window' },
        h('div', { className: 'pu-window-head' },
          h('span', { className: 'pu-window-label' }, `${label}${shares}`),
          h('span', { className: 'pu-window-value' },
            value,
            showLimit ? h('span', { className: 'pu-window-limit' }, ` / ${formatMoney(limit)}`) : null,
            shareValue)),
        scale,
        dayPosition === null
          ? null
          : h('div', { className: 'pu-timeline' },
            h('span', null, t('todayDay', { day: dayPosition.day, days: dayPosition.days })),
            h('span', null, t('quotaPosition', { percent: dayPercentText }))),
        h('div', { className: 'pu-meta' },
          h('span', { className: 'pu-goal-text' }, goalText === null
            ? (typeof onGoal === 'function'
                ? h('span', {
                    className: 'pu-goal-link',
                    role: 'button',
                    tabIndex: 0,
                    onClick: onGoal,
                    onKeyDown: (event) => {
                      if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault()
                        onGoal()
                      }
                    },
                  }, t('setGoal'))
                : t('noGoal'))
            : t('goal', { value: goalText })),
          h('span', null, resetText)))
    }

    function DailyHeatmap ({ daily, t, zh }) {
      if (daily === null || typeof daily !== 'object') return null
      if (daily.error !== undefined) {
        return h('div', { className: 'pu-daily' },
          h('div', { className: 'pu-daily-head' },
            h('span', null, t('dailyTitle')),
            h('span', { className: 'pu-daily-tz' }, t('dailyUtc'))),
          h('div', { className: 'pu-note' },
            `${t('dailyUnavailable')}：${pickText(daily.message, zh) || daily.error}`))
      }
      const days = Array.isArray(daily.days) ? daily.days : []
      if (days.length === 0) return null
      const q = daily.quantiles !== null && typeof daily.quantiles === 'object' ? daily.quantiles : {}
      const q50 = Number(q.p50) || 0
      const q75 = Number(q.p75) || 0
      const q90 = Number(q.p90) || 0
      const levelOf = (cost) => {
        if (!(cost > 0)) return 0
        if (q50 > 0 && cost <= q50) return 1
        if (q75 > 0 && cost <= q75) return 2
        if (q90 > 0 && cost <= q90) return 3
        return 4
      }
      const localeTag = zh ? 'zh-CN' : 'en-US'
      const today = days[days.length - 1]?.date
      const note = pickText(daily.note, zh) || t('dailyNote')
      return h('div', { className: 'pu-daily' },
        h('div', { className: 'pu-daily-head' },
          h('span', null, t('dailyTitle')),
          h('span', { className: 'pu-daily-tz' }, t('dailyUtc'))),
        h('div', { className: 'pu-heat' }, days.map((day) => {
          const cost = Number(day.costUsd) || 0
          const requests = Number(day.requests) || 0
          const tokens = Number(day.tokens) || 0
          const title = t('dailyTooltip', {
            date: day.date,
            cost: formatMoney(cost),
            requests: requests.toLocaleString(localeTag),
            tokens: tokens.toLocaleString(localeTag),
          }) + (day.date === today ? ` · ${t('dailyToday')}` : '')
          return h('span', {
            key: day.date,
            className: `pu-heat-cell pu-heat-${levelOf(cost)}${day.date === today ? ' pu-heat-today' : ''}`,
            title,
          })
        })),
        h('div', { className: 'pu-daily-foot' },
          h('span', { className: 'pu-legend' },
            t('dailyLess'),
            [1, 2, 3, 4].map(level => h('span', { key: level, className: `pu-legend-swatch pu-heat-${level}` })),
            t('dailyMore')),
          h('span', null, t('dailyTotal', { total: formatMoney(Number(daily.totalCostUsd) || 0) }))),
        h('div', { className: 'pu-note' }, note))
    }

    function Card ({ ctx }) {
      const locale = ctx.get('locale')
      useLocaleTick(locale)
      const zh = localeIsChinese(locale)
      const t = (key, vars) => translate(locale, key, vars)

      const [snapshot, setSnapshot] = useState(null)
      const [loading, setLoading] = useState(false)
      const [error, setError] = useState(null)
      const [collapsed, setCollapsed] = useState(() => readStorage(COLLAPSED_STORAGE) === '1')
      const [position, setPosition] = useState(loadPosition)
      const [selected, setSelected] = useState(() => readStorage(PROVIDER_STORAGE) || '')
      const [settingsOpen, setSettingsOpen] = useState(false)
      const [draft, setDraft] = useState({})
      const [saving, setSaving] = useState(false)
      const [saveError, setSaveError] = useState(null)
      const [saved, setSaved] = useState(false)

      const cardRef = useRef(null)
      const dragRef = useRef(null)
      const pillDragRef = useRef(null)
      const lastPosition = useRef(position)
      const requestSeq = useRef(0)

      useEffect(() => {
        lastPosition.current = position
      }, [position])

      const requestState = useCallback(async (providerId, force) => {
        const query = new URLSearchParams()
        if (providerId) query.set('provider', providerId)
        if (force) query.set('refresh', '1')
        const suffix = query.toString().length > 0 ? `?${query.toString()}` : ''
        const response = await window.fetch(`${STATE_PATH}${suffix}`, {
          cache: 'no-store',
          credentials: 'same-origin',
        })
        if (!response.ok) throw new Error(`HTTP ${response.status}`)
        return await response.json()
      }, [])

      const refresh = useCallback(async (force) => {
        const seq = ++requestSeq.current
        setLoading(true)
        setError(null)
        try {
          const next = await requestState(selected, force)
          if (seq !== requestSeq.current) return
          setSnapshot(next)
        } catch (caught) {
          if (seq !== requestSeq.current) return
          setError(String(caught && caught.message ? caught.message : caught))
        } finally {
          if (seq === requestSeq.current) setLoading(false)
        }
      }, [requestState, selected])

      useEffect(() => {
        void refresh(false)
        const timer = window.setInterval(() => {
          if (document.visibilityState === 'visible') void refresh(false)
        }, REFRESH_MS)
        return () => window.clearInterval(timer)
      }, [refresh])

      useEffect(() => {
        const onResize = () => setPosition((current) => clampPosition(current))
        window.addEventListener('resize', onResize)
        return () => window.removeEventListener('resize', onResize)
      }, [])

      useEffect(() => {
        if (!saved) return undefined
        const timer = window.setTimeout(() => setSaved(false), 1800)
        return () => window.clearTimeout(timer)
      }, [saved])

      const toggleCollapsed = () => {
        setCollapsed((current) => {
          const next = !current
          writeStorage(COLLAPSED_STORAGE, next ? '1' : '0')
          return next
        })
      }

      const onProviderChange = (event) => {
        const value = event.target.value
        setSnapshot(null)
        setError(null)
        setLoading(true)
        setSelected(value)
        setSettingsOpen(false)
        writeStorage(PROVIDER_STORAGE, value || null)
      }

      const startDrag = (event) => {
        if (event.button !== 0) return
        if (event.target !== null && typeof event.target.closest === 'function') {
          if (event.target.closest('button, select, input, a')) return
        }
        const rect = cardRef.current?.getBoundingClientRect()
        if (rect === undefined) return
        dragRef.current = { dx: event.clientX - rect.left, dy: event.clientY - rect.top }
        setPosition({ left: rect.left, top: rect.top })
        try {
          event.currentTarget.setPointerCapture?.(event.pointerId)
        } catch {
          // Pointer capture is best-effort.
        }
        event.preventDefault()
      }

      const onDragMove = (event) => {
        if (dragRef.current === null) return
        if (event.buttons === 0) {
          endDrag()
          return
        }
        const next = clampPosition({
          left: event.clientX - dragRef.current.dx,
          top: event.clientY - dragRef.current.dy,
        })
        if (next !== null) {
          lastPosition.current = next
          setPosition(next)
        }
      }

      const endDrag = () => {
        if (dragRef.current === null) return
        dragRef.current = null
        if (lastPosition.current !== null) {
          writeStorage(POS_STORAGE, JSON.stringify(lastPosition.current))
        }
      }

      const startPillDrag = (event) => {
        if (event.button !== 0) return
        const rect = event.currentTarget.getBoundingClientRect()
        pillDragRef.current = {
          startX: event.clientX,
          startY: event.clientY,
          dx: event.clientX - rect.left,
          dy: event.clientY - rect.top,
          width: rect.width,
          height: rect.height,
          moved: false,
        }
        try {
          event.currentTarget.setPointerCapture?.(event.pointerId)
        } catch {
          // Pointer capture is best-effort.
        }
        event.preventDefault()
      }

      const movePillDrag = (event) => {
        const drag = pillDragRef.current
        if (drag === null) return
        if (event.buttons === 0) {
          endPillDrag(event, true)
          return
        }
        if (!drag.moved
          && Math.abs(event.clientX - drag.startX) + Math.abs(event.clientY - drag.startY) < 4) {
          return
        }
        drag.moved = true
        const maxLeft = Math.max(8, window.innerWidth - drag.width - 8)
        const maxTop = Math.max(8, window.innerHeight - drag.height - 8)
        const next = {
          left: Math.min(Math.max(8, event.clientX - drag.dx), maxLeft),
          top: Math.min(Math.max(8, event.clientY - drag.dy), maxTop),
        }
        lastPosition.current = next
        setPosition(next)
      }

      const endPillDrag = (event, cancelled) => {
        const drag = pillDragRef.current
        if (drag === null) return
        pillDragRef.current = null
        try {
          event.currentTarget.releasePointerCapture?.(event.pointerId)
        } catch {
          // The pill may already be gone after a collapse or expand.
        }
        if (cancelled) return
        if (drag.moved) {
          if (lastPosition.current !== null) {
            writeStorage(POS_STORAGE, JSON.stringify(lastPosition.current))
          }
          return
        }
        toggleCollapsed()
      }

      const openSettings = () => {
        const next = {}
        for (const window of snapshot?.windows || []) {
          next[window.id] = window.goal === null || window.goal === undefined ? '' : String(window.goal)
        }
        setDraft(next)
        setSaveError(null)
        setSettingsOpen(true)
      }

      const saveGoals = async () => {
        if (snapshot === null) return
        const goals = {}
        for (const [id, value] of Object.entries(draft)) {
          if (value === '' || value === null || value === undefined) {
            goals[id] = null
            continue
          }
          const number = Number(value)
          if (!Number.isFinite(number) || number < 0) continue
          goals[id] = number
        }
        setSaving(true)
        setSaveError(null)
        try {
          const response = await window.fetch(GOALS_PATH, {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ provider: snapshot.provider.id, goals }),
          })
          const result = await response.json().catch(() => null)
          if (!response.ok || result?.ok !== true) {
            throw new Error(result?.message || `HTTP ${response.status}`)
          }
          setSaving(false)
          setSaved(true)
          setSettingsOpen(false)
          void refresh(true)
        } catch (caught) {
          setSaving(false)
          setSaveError(String(caught && caught.message ? caught.message : caught))
        }
      }

      const providers = useMemo(() => {
        const list = Array.isArray(snapshot?.providers) ? snapshot.providers.slice() : []
        if (selected && !list.some((entry) => entry.id === selected)) {
          list.push({ id: selected, label: selected })
        }
        return list
      }, [snapshot, selected])

      const headline = (() => {
        if (snapshot === null) return null
        const list = Array.isArray(snapshot.windows) ? snapshot.windows : []
        const weekly = list.find((item) => item.id === 'weekly')
        const fallback = list[0]
        const chosen = weekly || fallback
        if (chosen !== undefined) return `${windowLabel(chosen, t)} ${displayValue(chosen)}`
        if (Array.isArray(snapshot.extras) && snapshot.extras.length > 0) return snapshot.extras[0].value
        return null
      })()

      const statusLevel = snapshot?.status === 'ok'
        ? (snapshot.windows?.some((item) => levelOf(item) === 'error') ? 'error'
          : snapshot.windows?.some((item) => levelOf(item) === 'warn') ? 'warn' : 'ok')
        : snapshot === null ? 'idle' : 'error'

      const subtitle = (() => {
        const provider = snapshot?.provider
        if (provider === undefined || provider === null) return '—'
        if (snapshot?.selection?.provider === provider.id && snapshot.selection.model) return snapshot.selection.model
        if (provider.adapter === 'gateway') return t('adapterGateway')
        if (provider.adapter === 'deepseek-balance') return t('adapterBalance')
        if (provider.adapter === 'deepseek-account-balance') return t('adapterBalance')
        if (provider.adapter === 'opencode-go') return t('adapterOpencode')
        if (provider.adapter === 'openrouter') return t('adapterOpenrouter')
        return t('adapterUnknown')
      })()

      const defaultProviderLabel = providers.find((entry) => entry.id === snapshot?.selection?.provider)?.label
        || snapshot?.selection?.provider
        || '—'

      const style = position !== null ? { left: position.left, top: position.top } : { right: 20, bottom: 20 }

      if (collapsed) {
        return h('div', { className: 'pu-root', style },
          h('div', {
            className: 'pu-pill',
            role: 'button',
            tabIndex: 0,
            'aria-label': t('expand'),
            title: t('expand'),
            onPointerDown: startPillDrag,
            onPointerMove: movePillDrag,
            onPointerUp: (event) => endPillDrag(event, false),
            onPointerCancel: (event) => endPillDrag(event, true),
            onKeyDown: (event) => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault()
                toggleCollapsed()
              }
            },
          },
            h('style', null, CSS),
            h('span', { className: `pu-dot${statusLevel === 'warn' ? ' pu-dot-warn' : statusLevel === 'error' ? ' pu-dot-error' : statusLevel === 'idle' ? ' pu-dot-idle' : ''}` }),
            h('span', { className: 'pu-pill-text' }, t('collapsedLabel')),
            headline === null ? null : h('span', { className: 'pu-pill-sub' }, headline),
            h('span', { className: 'pu-icon-btn', 'aria-hidden': true }, h(IconPlus))))
      }

      return h('div', { className: 'pu-root', style, ref: cardRef },
        h('style', null, CSS),
        h('div', { className: 'pu-card' },
          h('div', {
            className: 'pu-header',
            onPointerDown: startDrag,
            onPointerMove: onDragMove,
            onPointerUp: endDrag,
            onPointerCancel: endDrag,
          },
          h('span', { className: `pu-dot${statusLevel === 'warn' ? ' pu-dot-warn' : statusLevel === 'error' ? ' pu-dot-error' : statusLevel === 'idle' ? ' pu-dot-idle' : ''}` }),
          h('div', { className: 'pu-head-text' },
            h('div', { className: 'pu-name' }, snapshot?.provider?.label || snapshot?.provider?.id || t('title')),
            h('div', { className: 'pu-sub' }, subtitle)),
          loading ? h('span', { className: 'pu-spinner', 'aria-hidden': true }) : null,
          h('button', { className: 'pu-icon-btn', type: 'button', title: t('refresh'), 'aria-label': t('refresh'), onClick: () => void refresh(true) }, h(IconRefresh)),
          snapshot?.windows?.length > 0
            ? h('button', { className: 'pu-icon-btn', type: 'button', title: t('settings'), 'aria-label': t('settings'), onClick: openSettings }, h(IconSliders))
            : null,
          h('button', { className: 'pu-icon-btn', type: 'button', title: t('collapse'), 'aria-label': t('collapse'), onClick: toggleCollapsed }, h(IconMinus))),

          h('div', { className: 'pu-body' },
            providers.length > 1 || selected
              ? h('div', { className: 'pu-provider-row' },
                h('div', { className: 'pu-select-wrap' },
                  h('select', {
                    className: 'pu-select',
                    value: selected,
                    'aria-label': t('provider'),
                    onChange: onProviderChange,
                  },
                  h('option', { value: '' }, t('followDefault', { provider: defaultProviderLabel })),
                  providers.map((entry) => h('option', { key: entry.id, value: entry.id }, entry.label))),
                  h('span', { className: 'pu-caret', 'aria-hidden': true }, '▾')))
              : null,

            error !== null
              ? h('div', { className: 'pu-empty pu-error' }, `${t('error')}: ${error}`)
              : null,

            snapshot === null && loading
              ? h('div', { className: 'pu-window' },
                h('div', { className: 'pu-skeleton', style: { width: '64%' } }),
                h('div', { className: 'pu-skeleton', style: { width: '100%', marginTop: '8px' } }))
              : null,

            snapshot !== null && snapshot.status !== 'ok'
              ? h('div', { className: 'pu-empty' },
                h('div', { style: { fontWeight: 600, marginBottom: '3px' } }, snapshot.status === 'error' ? t('error') : t('unavailable')),
                h('div', null, pickText(snapshot.message, zh) || t('noWindows')),
                h('div', { className: 'pu-actions' },
                  h('button', { className: 'pu-btn', type: 'button', onClick: () => void refresh(true) }, t('retry'))))
              : null,

            snapshot !== null && snapshot.status === 'ok'
              ? (snapshot.windows || []).map((item) => h(WindowRow, { key: item.id, window: item, t, zh, onGoal: openSettings }))
              : null,

            snapshot?.daily !== undefined && snapshot.daily !== null
              ? h(DailyHeatmap, { daily: snapshot.daily, t, zh })
              : null,

            snapshot !== null && snapshot.status === 'ok' && (snapshot.windows || []).length === 0
              && (snapshot.extras || []).length === 0
              ? h('div', { className: 'pu-empty' }, t('noWindows'))
              : null,

            snapshot !== null && Array.isArray(snapshot.extras) && snapshot.extras.length > 0
              ? h('div', null, snapshot.extras.map((extra, index) => h('div', { className: 'pu-window', key: `${pickText(extra.label, zh)}-${index}` },
                h('div', { className: 'pu-window-head' },
                  h('span', { className: 'pu-window-label' }, pickText(extra.label, zh)),
                  h('span', { className: 'pu-window-value' }, extra.value)),
                extra.detail === undefined ? null : h('div', { className: 'pu-meta' }, h('span', null, pickText(extra.detail, zh))))))
              : null,

            snapshot?.note !== undefined && snapshot.note !== null && pickText(snapshot.note, zh).length > 0
              ? h('div', { className: 'pu-note' }, pickText(snapshot.note, zh))
              : null,

            snapshot?.provider?.adapter === 'unknown' && snapshot.status === 'unavailable'
              ? h('div', { className: 'pu-note' }, t('note'))
              : null,

            settingsOpen && snapshot !== null
              ? h('div', { className: 'pu-settings' },
                h('div', { className: 'pu-settings-title' }, t('settingsTitle')),
                (snapshot.windows || []).map((item) => h('label', { className: 'pu-settings-row', key: item.id },
                  h('span', null, windowLabel(item, t)),
                  h('input', {
                    className: 'pu-input',
                    type: 'number',
                    min: 0,
                    step: item.unit === 'usd' ? 0.01 : 1,
                    value: draft[item.id] ?? '',
                    placeholder: item.unit === 'usd' ? '0.00' : '80',
                    onChange: (event) => {
                      const value = event.target.value
                      setDraft((current) => ({ ...current, [item.id]: value }))
                    },
                  }),
                  h('span', { className: 'pu-settings-unit' }, item.unit === 'usd' ? 'USD' : '%'))),
                saveError === null ? null : h('div', { className: 'pu-note pu-error' }, saveError),
                h('div', { className: 'pu-hint' }, t('settingsHint')),
                h('div', { className: 'pu-actions' },
                  h('button', { className: 'pu-btn', type: 'button', onClick: () => setSettingsOpen(false) }, t('closeSettings')),
                  h('button', { className: 'pu-btn primary', type: 'button', disabled: saving, onClick: () => void saveGoals() }, saving ? t('saving') : t('save'))))
              : null,

            h('div', { className: 'pu-footer' },
              h('span', null, snapshot === null
                ? t('loading')
                : `${t('updated', { time: new Date(snapshot.at).toLocaleTimeString(zh ? 'zh-CN' : 'en-US', { hour: '2-digit', minute: '2-digit' }) })}${saved ? ` · ${t('saved')}` : ''}`),
              h('span', { className: 'pu-footer-right' },
                h('span', { title: snapshot?.source === undefined ? t('official') : t('source', { url: snapshot.source }) }, t('official')))))))
    }

    return {
      inject: ['slots', 'locale'],
      apply (ctx) {
        const locale = ctx.get('locale')
        if (locale !== undefined && locale !== null && typeof locale.register === 'function') {
          try {
            locale.register(NS, 'en', EN)
            locale.register(NS, 'zh', ZH)
          } catch {
            // A locale registration conflict must not stop the card from rendering.
          }
        }
        ctx.slots.inject('shell.overlay', () => ctx.slots.register({
          name: 'shell.overlay',
          id: 'provider-usage-widget',
          order: 40,
        }, () => h(Card, { ctx })))
      },
    }
  },
})
