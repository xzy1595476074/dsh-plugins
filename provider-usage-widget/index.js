/**
 * Provider usage HUD - Host half.
 *
 * Answers "how much of the quota the selected API provider defines have I
 * used?" from the provider's own endpoints, and serves that answer plus the
 * user's local goals to the floating Client card.
 *
 * Data policy: only official provider data is displayed. When an endpoint is
 * absent, the snapshot says so instead of falling back to local estimates.
 */
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'

const STATE_ROUTE = '/api/provider-usage/state'
const GOALS_ROUTE = '/api/provider-usage/goals'
const CACHE_MS = 30_000
const FETCH_TIMEOUT_MS = 15_000
const USELESS_LIMIT = 10_000_000
const WINDOW_PERIOD_DAYS = { weekly: 7, monthly: 30 }
const PI_AI_ENTRY = '@deepseek-ai/dsh-llm-pi-ai'
const DEEPSEEK_ENTRY = '@deepseek-ai/dsh-llm-deepseek'

const KNOWN_LABELS = {
  'opencode-go': 'OpenCode Go',
  'opencode': 'OpenCode',
  'deepseek-official': 'DeepSeek',
  'deepseek-account': 'DeepSeek Account',
  'deepseek': 'DeepSeek',
  'openrouter': 'OpenRouter',
  'command-code': 'Command Code',
  'anthropic': 'Anthropic',
  'openai': 'OpenAI',
}

const OPENCODE_USAGE_URL = 'https://opencode.ai/zen/go/v1/usage'
const OPENROUTER_KEY_URL = 'https://openrouter.ai/api/v1/key'
const OPENROUTER_CREDITS_URL = 'https://openrouter.ai/api/v1/credits'
const DEEPSEEK_BALANCE_URL = 'https://api.deepseek.com/user/balance'

function dataDirectory () {
  const home = process.env.DSH_HOME || join(homedir(), '.dsh')
  return join(home, 'provider-usage')
}

function goalsFile () {
  return join(dataDirectory(), 'goals.json')
}

function baselinesFile () {
  return join(dataDirectory(), 'baselines.json')
}

function beijingDayKey (timestamp = Date.now()) {
  return new Date(timestamp + 8 * 60 * 60 * 1000).toISOString().slice(0, 10)
}

function jsonResponse (value, status = 200) {
  return new Response(JSON.stringify(value), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
    },
  })
}

function bounded (value, min, max) {
  const number = Number(value)
  if (!Number.isFinite(number)) return undefined
  return Math.min(max, Math.max(min, number))
}

function finite (value) {
  const number = Number(value)
  return Number.isFinite(number) ? number : undefined
}

function hostOf (baseURL) {
  if (typeof baseURL !== 'string' || baseURL.length === 0) return ''
  try {
    return new URL(baseURL).hostname.toLowerCase()
  } catch {
    return ''
  }
}

function authHeaders (key) {
  return { authorization: `Bearer ${key}` }
}

function errorMessage (error) {
  return String(error && error.message ? error.message : error)
}

function text (zh, en) {
  return { zh, en }
}

async function fetchJson (url, options = {}) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS)
  const relay = () => controller.abort()
  options.signal?.addEventListener?.('abort', relay, { once: true })
  try {
    const response = await fetch(url, {
      method: 'GET',
      headers: { accept: 'application/json', ...(options.headers || {}) },
      redirect: 'follow',
      signal: controller.signal,
    })
    const text = await response.text()
    let data
    try {
      data = JSON.parse(text)
    } catch {
      data = undefined
    }
    return { ok: response.ok, status: response.status, data, text }
  } catch (error) {
    return { ok: false, status: 0, data: undefined, text: '', error: errorMessage(error) }
  } finally {
    clearTimeout(timer)
    options.signal?.removeEventListener?.('abort', relay)
  }
}

function safeCall (callback, fallback) {
  try {
    return callback()
  } catch {
    return fallback
  }
}

/** Read the raw configuration of the named Loader entries, without touching profile files. */
function readEntryConfigs (ctx, names) {
  const rows = []
  const editor = ctx.get('configEditor')
  if (editor !== undefined && typeof editor.configuration === 'function') {
    const configured = safeCall(() => editor.configuration(), [])
    for (const row of configured) {
      const name = row?.entry?.options?.name ?? row?.entry?.name
      if (!names.has(name)) continue
      rows.push({ name, config: { ...(row.inherited || {}), ...(row.override || {}) } })
    }
  }

  if (rows.length === 0) {
    const loader = ctx.get('loader')
    if (loader !== undefined && typeof loader.entries === 'function') {
      const entries = safeCall(() => loader.entries(), [])
      for (const entry of entries) {
        const name = entry?.options?.name
        if (!names.has(name)) continue
        rows.push({ name, config: entry?.options?.config || {} })
      }
    }
  }

  return rows
}

/** Read the pi-ai provider profiles from the live loader tree. */
function readProviderProfiles (ctx) {
  const merged = new Map()

  for (const row of readEntryConfigs(ctx, new Set([PI_AI_ENTRY]))) {
    const providers = row.config.providers
    if (providers === null || typeof providers !== 'object' || Array.isArray(providers)) continue
    for (const [id, profile] of Object.entries(providers)) {
      if (profile === null || typeof profile !== 'object') continue
      merged.set(id, { ...(merged.get(id) || {}), ...profile })
    }
  }

  return merged
}

function providerLabel (ctx, id, profile) {
  if (typeof profile?.displayName === 'string' && profile.displayName.length > 0 && profile.displayName !== id) {
    return profile.displayName
  }
  if (KNOWN_LABELS[id] !== undefined) return KNOWN_LABELS[id]
  const configurable = safeCall(() => ctx.get('llm')?.listConfigurableProviders?.(), [])
  const known = Array.isArray(configurable) ? configurable.find(entry => entry?.provider === id) : undefined
  if (known !== undefined && typeof known.displayName === 'string' && known.displayName.length > 0
    && known.displayName !== id) {
    return known.displayName
  }
  const registered = safeCall(() => ctx.get('llm')?.listProviders?.(), [])
  const live = Array.isArray(registered) ? registered.find(entry => entry?.id === id) : undefined
  if (live !== undefined && typeof live.name === 'string' && live.name.length > 0 && live.name !== id) return live.name
  return id
}

function providerDefaultBaseURL (ctx, id) {
  const configurable = safeCall(() => ctx.get('llm')?.listConfigurableProviders?.(), [])
  const known = Array.isArray(configurable) ? configurable.find(entry => entry?.provider === id) : undefined
  return typeof known?.defaultBaseURL === 'string' ? known.defaultBaseURL : ''
}

function providerApi (profile) {
  return typeof profile?.api === 'string' ? profile.api : ''
}

function chooseAdapter (id, profile, defaultBaseURL) {
  const baseURL = typeof profile?.baseURL === 'string' && profile.baseURL.length > 0
    ? profile.baseURL
    : defaultBaseURL
  const host = hostOf(baseURL)
  if (id === 'opencode-go' || host === 'opencode.ai' || host.endsWith('.opencode.ai')) return 'opencode-go'
  if (id === 'command-code' || id === 'commandcode' || host === 'api.commandcode.ai' || host.endsWith('.commandcode.ai')) return 'commandcode'
  if (id === 'openrouter' || host === 'openrouter.ai' || host.endsWith('.openrouter.ai')) return 'openrouter'
  if (id === 'deepseek-account') return 'deepseek-account-balance'
  if (id === 'deepseek' || id === 'deepseek-official' || host === 'api.deepseek.com') return 'deepseek-balance'
  const api = providerApi(profile)
  if (host.length > 0 && (api.startsWith('openai-') || api.length === 0 || profile?.declared === true)) {
    return 'gateway'
  }
  return 'unknown'
}

async function resolveApiKey (ctx, profile, providerId, adapter) {
  const credentials = ctx.get('credentials')
  if (credentials === undefined) return { present: false, ref: undefined, value: undefined }

  const refs = []
  if (typeof profile?.apiKeyEnv === 'string' && profile.apiKeyEnv.length > 0) refs.push(profile.apiKeyEnv)
  if (providerId === 'opencode-go') refs.push('OPENCODE_GO_API_KEY', 'OPENCODE_API_KEY')
  if (providerId === 'command-code' || providerId === 'commandcode') refs.push('COMMAND_CODE_API_KEY')
  if (providerId === 'openrouter') refs.push('OPENROUTER_API_KEY')
  if (providerId === 'deepseek' || providerId === 'deepseek-official') refs.push('DEEPSEEK_API_KEY')
  if (adapter === 'deepseek-balance') refs.push('DEEPSEEK_API_KEY')

  for (const ref of refs) {
    const resolved = await safeCallAsync(() => credentials.resolve?.(ref), undefined)
    if (resolved !== undefined && typeof resolved.value === 'string' && resolved.value.length > 0) {
      return { present: true, ref, value: resolved.value, source: resolved.source }
    }
  }

  // A stored sign-in record (llm-pi-ai/<provider>) may carry the key instead.
  try {
    const record = await credentials.readRecord?.(`llm-pi-ai/${providerId}`)
    if (record !== undefined && record !== null) {
      const value = typeof record.key === 'string' && record.key.length > 0
        ? record.key
        : (typeof record.payload?.key === 'string' ? record.payload.key : undefined)
      if (value !== undefined) return { present: true, ref: refs[0], value, source: 'record' }
    }
  } catch {
    // Absent or unreadable record is the same fact here: no stored sign-in.
  }

  return { present: false, ref: refs[0], value: undefined }
}

async function safeCallAsync (callback, fallback) {
  try {
    return await callback()
  } catch {
    return fallback
  }
}

function localDateString (date) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function startOfWeek (now) {
  const date = new Date(now)
  const offset = (date.getDay() + 6) % 7
  date.setDate(date.getDate() - offset)
  date.setHours(0, 0, 0, 0)
  return date
}

function startOfMonth (now) {
  const date = new Date(now)
  date.setDate(1)
  date.setHours(0, 0, 0, 0)
  return date
}

function parsePercent (value) {
  const number = finite(value)
  if (number === undefined || number < 0) return undefined
  return number
}

function windowPercent (used, limit) {
  if (finite(limit) !== undefined && Number(limit) > 0) {
    return Math.max(0, (Number(used) / Number(limit)) * 100)
  }
  return undefined
}

function percentWindow (id, label, entry, periodDays = WINDOW_PERIOD_DAYS[id]) {
  const percent = parsePercent(entry?.percent)
  if (percent === undefined) return undefined
  return {
    id,
    label,
    unit: 'percent',
    used: percent,
    limit: 100,
    percent,
    resetsAt: typeof entry?.resetsAt === 'string' ? entry.resetsAt : undefined,
    providerStatus: typeof entry?.status === 'string' ? entry.status : undefined,
    ...(periodDays === undefined ? {} : { periodDays }),
  }
}

function usdWindow (id, label, used, limit, resetsAt) {
  const amount = finite(used)
  if (amount === undefined) return undefined
  const cap = finite(limit)
  return {
    id,
    label,
    unit: 'usd',
    used: amount,
    limit: cap !== undefined && cap > 0 ? cap : undefined,
    percent: windowPercent(amount, cap),
    resetsAt: typeof resetsAt === 'string' ? resetsAt : undefined,
  }
}

async function fetchOpencodeGo ({ key, baseURL, signal }) {
  const candidates = []
  candidates.push(OPENCODE_USAGE_URL)
  if (typeof baseURL === 'string' && baseURL.length > 0) {
    try {
      const url = new URL(baseURL)
      if (url.hostname === 'opencode.ai' || url.hostname.endsWith('.opencode.ai')) {
        const path = url.pathname.replace(/\/+$/, '')
        if (path.length > 0) candidates.push(`${url.origin}${path}/v1/usage`)
      }
    } catch {
      // A malformed configured endpoint is skipped; the canonical URL remains.
    }
  }

  let last = undefined
  for (const url of [...new Set(candidates)]) {
    const result = await fetchJson(url, { headers: authHeaders(key), signal })
    if (result.ok && result.data !== null && typeof result.data === 'object') {
      const usage = result.data.usage ?? result.data
      const windows = [
        percentWindow('rolling', '滚动窗口', usage.rolling),
        percentWindow('weekly', '本周', usage.weekly),
        percentWindow('monthly', '本月', usage.monthly),
      ].filter(Boolean)
      if (windows.length === 0) {
        return {
          status: 'error',
          message: text(
            '接口返回 200，但没有 rolling/weekly/monthly 用量字段',
            'The endpoint returned 200 without rolling/weekly/monthly usage fields',
          ),
          source: url,
        }
      }
      return {
        status: 'ok',
        windows,
        source: url,
        capabilities: ['percent-windows', 'reset-times'],
      }
    }
    last = result
    if (result.status !== 404) break
  }

  const detail = last?.error ?? (last?.status ? `HTTP ${last.status}` : undefined)
  return {
    status: 'error',
    message: text(
      `读取 OpenCode Go 用量失败：${detail ?? '请求失败'}`,
      `Could not read OpenCode Go usage: ${detail ?? 'request failed'}`,
    ),
    source: candidates[0],
  }
}

async function fetchOpenrouter ({ key, signal }) {
  const [keyResult, creditsResult] = await Promise.all([
    fetchJson(OPENROUTER_KEY_URL, { headers: authHeaders(key), signal }),
    fetchJson(OPENROUTER_CREDITS_URL, { headers: authHeaders(key), signal }),
  ])
  if (!keyResult.ok) {
    const detail = keyResult.error ?? `HTTP ${keyResult.status}`
    return {
      status: 'error',
      message: text(
        `读取 OpenRouter 用量失败：${detail}`,
        `Could not read OpenRouter usage: ${detail}`,
      ),
      source: OPENROUTER_KEY_URL,
    }
  }
  const data = keyResult.data?.data ?? keyResult.data ?? {}
  // These usage fields are spend per period. The key limit is a lifetime
  // credit, so it is shown as an account fact instead of a per-period cap.
  const windows = [
    usdWindow('daily', '今日', data.usage_daily),
    usdWindow('weekly', '本周', data.usage_weekly),
    usdWindow('monthly', '本月', data.usage_monthly),
  ].filter(Boolean)
  const extras = []
  const credits = creditsResult.ok ? creditsResult.data?.data : undefined
  if (credits !== undefined) {
    const total = finite(credits.total_credits)
    const used = finite(credits.total_usage)
    if (total !== undefined) {
      extras.push({
        label: text('账户额度', 'Account credit'),
        value: `$${total.toFixed(2)}`,
        detail: used === undefined ? undefined : text(`已用 $${used.toFixed(2)}`, `used $${used.toFixed(2)}`),
      })
    }
  }
  const limit = finite(data.limit)
  const remaining = finite(data.limit_remaining)
  if (limit !== undefined && limit > 0) {
    extras.push({
      label: text('Key 额度', 'Key limit'),
      value: `$${limit.toFixed(2)}`,
      detail: remaining === undefined ? undefined : text(`剩余 $${remaining.toFixed(2)}`, `remaining $${remaining.toFixed(2)}`),
    })
  }
  if (windows.length === 0 && extras.length === 0) {
    return {
      status: 'unavailable',
      message: text('OpenRouter 接口没有返回用量字段', 'The OpenRouter endpoint returned no usage fields'),
      source: OPENROUTER_KEY_URL,
    }
  }
  return {
    status: 'ok',
    windows,
    extras,
    source: OPENROUTER_KEY_URL,
    capabilities: ['usd-windows'],
  }
}

async function fetchDeepseekBalance ({ key, baseURL, signal }) {
  let url = DEEPSEEK_BALANCE_URL
  if (typeof baseURL === 'string' && baseURL.length > 0) {
    try {
      const parsed = new URL(baseURL)
      if (parsed.hostname === 'api.deepseek.com' || parsed.hostname.endsWith('.deepseek.com')) {
        url = `${parsed.origin}/user/balance`
      }
    } catch {
      // Keep the public endpoint for a malformed configured base URL.
    }
  }
  const result = await fetchJson(url, { headers: authHeaders(key), signal })
  if (!result.ok) {
    const detail = result.error ?? `HTTP ${result.status}`
    return {
      status: 'error',
      message: text(
        `读取 DeepSeek 余额失败：${detail}`,
        `Could not read DeepSeek balance: ${detail}`,
      ),
      source: url,
    }
  }
  const infos = Array.isArray(result.data?.balance_infos) ? result.data.balance_infos : []
  if (infos.length === 0) {
    return {
      status: 'unavailable',
      message: text('该接口没有返回余额明细', 'The endpoint returned no balance details'),
      source: url,
    }
  }
  const extras = infos.map((info) => {
    const currency = String(info.currency ?? 'CNY').toUpperCase()
    const total = finite(info.total_balance)
    const granted = finite(info.granted_balance)
    const topped = finite(info.topped_up_balance)
    const value = total === undefined ? '—' : `${currency} ${total.toFixed(2)}`
    const detailZh = []
    const detailEn = []
    if (granted !== undefined) {
      detailZh.push(`赠送 ${granted.toFixed(2)}`)
      detailEn.push(`granted ${granted.toFixed(2)}`)
    }
    if (topped !== undefined) {
      detailZh.push(`充值 ${topped.toFixed(2)}`)
      detailEn.push(`topped up ${topped.toFixed(2)}`)
    }
    return {
      label: text('账户余额', 'Account balance'),
      value,
      detail: detailZh.length === 0 ? undefined : text(detailZh.join(' / '), detailEn.join(' / ')),
    }
  })
  return {
    status: 'ok',
    windows: [],
    extras,
    source: url,
    capabilities: ['balance-only'],
    note: text(
      'DeepSeek 余额接口不提供按周/月划分的用量。',
      'The DeepSeek balance endpoint does not provide weekly or monthly usage.',
    ),
  }
}

async function fetchDeepseekAccountBalance (ctx) {
  const account = ctx.get('deepseekAccount')
  if (account === undefined || account === null || typeof account.getBalance !== 'function') {
    return {
      status: 'unavailable',
      message: text(
        'DeepSeek 账号服务不可用，无法读取余额。',
        'The DeepSeek account service is unavailable, so its balance cannot be read.',
      ),
    }
  }

  let result
  try {
    result = await account.getBalance({
      version: '1.0.0',
      locale: 'zh-CN',
      timezoneOffsetSeconds: -new Date().getTimezoneOffset() * 60,
    })
  } catch (error) {
    return {
      status: 'error',
      message: text(
        `读取 DeepSeek 账号余额失败：${errorMessage(error)}`,
        `Could not read the DeepSeek account balance: ${errorMessage(error)}`,
      ),
    }
  }

  if (result === null) {
    return {
      status: 'unavailable',
      message: text(
        'DeepSeek 官方账号未登录，请先在设置里登录。',
        'Not signed in to a DeepSeek account; sign in from Settings first.',
      ),
    }
  }

  if (result.status !== 'ready') {
    return {
      status: 'error',
      message: text(
        'DeepSeek 账号接口返回失败，请稍后重试。',
        'The DeepSeek account endpoint returned a failure; try again later.',
      ),
    }
  }

  const extras = []
  const addWallet = (wallet, label, hideZero) => {
    if (wallet === null || typeof wallet !== 'object') return
    const raw = typeof wallet.balance === 'string' ? wallet.balance : String(wallet.balance ?? '')
    if (raw.length === 0) return
    const numeric = Number(raw)
    if (!Number.isFinite(numeric)) return
    if (hideZero && numeric === 0) return
    extras.push({
      label,
      value: `${String(wallet.currency ?? 'CNY').toUpperCase()} ${numeric.toFixed(2)}`,
    })
  }
  for (const wallet of Array.isArray(result.value) ? result.value : []) {
    addWallet(wallet, text('账户余额', 'Account balance'), false)
  }
  for (const wallet of Array.isArray(result.bonusWallets) ? result.bonusWallets : []) {
    addWallet(wallet, text('赠送余额', 'Bonus balance'), true)
  }

  if (extras.length === 0) {
    return {
      status: 'unavailable',
      message: text(
        'DeepSeek 账号接口没有返回余额明细。',
        'The DeepSeek account endpoint returned no balance details.',
      ),
    }
  }

  return {
    status: 'ok',
    windows: [],
    extras,
    source: 'deepseek-account',
    capabilities: ['balance-only'],
    note: text(
      'DeepSeek 官方账号余额；该接口不提供按周/月划分的用量。',
      'Official DeepSeek account balance; the endpoint provides no weekly or monthly usage.',
    ),
  }
}

function commandcodeOrigin (baseURL) {
  const fallback = 'https://api.commandcode.ai'
  if (typeof baseURL !== 'string' || baseURL.length === 0) return fallback
  try {
    return new URL(baseURL).origin
  } catch {
    return fallback
  }
}

function commandcodePlanLabel (planId) {
  if (typeof planId !== 'string' || planId.length === 0) return ''
  if (planId.includes('pro')) return 'Pro'
  if (planId.includes('goat')) return 'GOAT'
  if (planId.includes('max')) return 'Max'
  if (planId.includes('go')) return 'Go'
  return planId
}

function commandcodeResetIso (value) {
  const number = Number(value)
  if (Number.isFinite(number) && number > 0) return new Date(number).toISOString()
  return typeof value === 'string' ? value : undefined
}

function commandcodePercent (used, cap) {
  const amount = finite(used)
  const limit = finite(cap)
  if (amount === undefined || limit === undefined || limit <= 0) return undefined
  return (amount / limit) * 100
}

async function fetchCommandcode ({ key, baseURL, signal }) {
  const origin = commandcodeOrigin(baseURL)
  const creditsUrl = `${origin}/alpha/billing/credits`
  const summaryUrl = `${origin}/alpha/usage/summary`
  const subscriptionUrl = `${origin}/alpha/billing/subscriptions`
  const [creditsResult, summaryResult, subscriptionResult] = await Promise.all([
    fetchJson(creditsUrl, { headers: authHeaders(key), signal }),
    fetchJson(summaryUrl, { headers: authHeaders(key), signal }),
    fetchJson(subscriptionUrl, { headers: authHeaders(key), signal }),
  ])

  if (!creditsResult.ok || creditsResult.data === null || typeof creditsResult.data !== 'object') {
    return {
      status: 'error',
      message: text(
        `Command Code 额度接口返回 HTTP ${creditsResult.status ?? 'error'}。`,
        `The Command Code credits endpoint returned HTTP ${creditsResult.status ?? 'error'}.`,
      ),
      source: creditsUrl,
    }
  }

  const credits = creditsResult.data.credits ?? {}
  const limits = creditsResult.data.windowLimits ?? {}
  const fiveHour = limits.fiveHour ?? {}
  const weekly = limits.weekly ?? {}
  const windows = []

  const fiveHourPercent = commandcodePercent(fiveHour.used, fiveHour.cap)
  if (fiveHourPercent !== undefined) {
    windows.push(percentWindow('five-hour', '5 小时', {
      percent: fiveHourPercent,
      resetsAt: commandcodeResetIso(fiveHour.resetAt),
      status: fiveHour.exceeded === true ? 'exceeded' : 'ok',
    }))
  }

  const weeklyPercent = commandcodePercent(weekly.used, weekly.cap)
  if (weeklyPercent !== undefined) {
    windows.push(percentWindow('weekly', '本周', {
      percent: weeklyPercent,
      resetsAt: commandcodeResetIso(weekly.resetAt),
      status: weekly.exceeded === true ? 'exceeded' : 'ok',
    }, 7))
  }

  const summary = summaryResult.ok && summaryResult.data !== null && typeof summaryResult.data === 'object'
    ? summaryResult.data
    : null
  const subscription = subscriptionResult.ok && subscriptionResult.data !== null && typeof subscriptionResult.data === 'object'
    ? (subscriptionResult.data.data ?? subscriptionResult.data)
    : null
  const remaining = finite(credits.monthlyCredits)
  const usedMonthly = finite(summary?.totalMonthlyCredits) ?? finite(summary?.totalCost)
  const monthlyCap = remaining !== undefined && usedMonthly !== undefined ? remaining + usedMonthly : undefined
  const monthlyPercent = commandcodePercent(usedMonthly, monthlyCap)

  let periodDays
  if (subscription !== null) {
    const start = Date.parse(subscription.currentPeriodStart)
    const end = Date.parse(subscription.currentPeriodEnd)
    if (Number.isFinite(start) && Number.isFinite(end) && end > start) {
      periodDays = Math.max(1, Math.round((end - start) / 86_400_000))
    }
  }

  if (monthlyPercent !== undefined) {
    windows.push(percentWindow('monthly', '本月', {
      percent: monthlyPercent,
      resetsAt: typeof subscription?.currentPeriodEnd === 'string' ? subscription.currentPeriodEnd : undefined,
      status: 'ok',
    }, periodDays))
  }

  const extras = []
  if (remaining !== undefined) {
    extras.push({
      label: text('剩余额度', 'Remaining credits'),
      value: `$${remaining.toFixed(2)}`,
    })
  }
  const plan = commandcodePlanLabel(subscription?.planId)
  if (plan.length > 0) {
    extras.push({ label: text('套餐', 'Plan'), value: plan })
  }

  return {
    status: windows.length > 0 ? 'ok' : 'error',
    ...(windows.length > 0 ? {} : {
      message: text(
        'Command Code 额度接口没有返回可用的 5 小时/周/月数据。',
        'The Command Code credits endpoint returned no usable 5-hour/weekly/monthly data.',
      ),
    }),
    windows,
    extras,
    source: creditsUrl,
    capabilities: ['percent-windows', 'reset-times', 'credits'],
    ...(monthlyPercent === undefined ? {
      note: text(
        '本月上限需要“剩余月度额度 + 本期已用”才能推算；当前缺少用量汇总，暂不显示本月百分比。',
        'The monthly cap needs remaining monthly credits plus credits used this period; without the usage summary, the monthly percentage is hidden.',
      ),
    } : {}),
  }
}

function gatewayBases (baseURL) {  const list = []
  if (typeof baseURL !== 'string' || baseURL.length === 0) return list
  try {
    const url = new URL(baseURL)
    const path = url.pathname.replace(/\/+$/, '')
    const clean = `${url.origin}${path}`
    list.push(clean)
    if (!/\/v\d+$/.test(path)) list.push(`${clean}/v1`)
    if (path.length > 0) list.push(`${url.origin}/v1`)
  } catch {
    // Ignore malformed endpoints.
  }
  return [...new Set(list)]
}

function usableLimit (value) {
  const number = finite(value)
  if (number === undefined || number <= 0 || number >= USELESS_LIMIT) return undefined
  return number
}

async function fetchGateway ({ key, baseURL, signal }) {
  const bases = gatewayBases(baseURL)
  if (bases.length === 0) {
    return {
      status: 'unavailable',
      message: text(
        '该 provider 没有配置 baseURL，无法定位账单接口',
        'This provider has no configured baseURL, so its billing endpoint cannot be located',
      ),
    }
  }

  let subscription
  let base
  let last
  for (const candidate of bases) {
    const result = await fetchJson(`${candidate}/dashboard/billing/subscription`, {
      headers: authHeaders(key),
      signal,
    })
    if (result.ok && result.data !== null && typeof result.data === 'object') {
      subscription = result.data
      base = candidate
      break
    }
    last = result
    if (result.status !== 404) break
  }

  if (subscription === undefined) {
    const detail = last?.error ?? (last?.status ? `HTTP ${last.status}` : undefined)
    return {
      status: 'unavailable',
      message: text(
        `该 OpenAI 兼容网关没有提供 /dashboard/billing 账单接口（${detail ?? '无响应'}）`,
        `This OpenAI-compatible gateway does not expose the /dashboard/billing endpoints (${detail ?? 'no response'})`,
      ),
    }
  }

  const now = new Date()
  const today = localDateString(now)
  const weekStart = localDateString(startOfWeek(now))
  const monthStart = localDateString(startOfMonth(now))
  const usageUrl = (start) => `${base}/dashboard/billing/usage?start_date=${start}&end_date=${today}`

  const [weekResult, monthResult] = await Promise.all([
    fetchJson(usageUrl(weekStart), { headers: authHeaders(key), signal }),
    fetchJson(usageUrl(monthStart), { headers: authHeaders(key), signal }),
  ])

  const weekCents = weekResult.ok ? finite(weekResult.data?.total_usage) : undefined
  const monthCents = monthResult.ok ? finite(monthResult.data?.total_usage) : undefined

  if (weekCents === undefined && monthCents === undefined) {
    const detail = weekResult.error ?? monthResult.error ?? `HTTP ${weekResult.status || monthResult.status}`
    return {
      status: 'error',
      message: text(
        `读取网关账单失败：${detail}`,
        `Could not read the gateway bill: ${detail}`,
      ),
    }
  }

  const limit = usableLimit(subscription.hard_limit_usd)
    ?? usableLimit(subscription.system_hard_limit_usd)
    ?? usableLimit(subscription.soft_limit_usd)

  let lifetime = false
  if (weekCents !== undefined && monthCents !== undefined
    && Math.abs(weekCents - monthCents) < 1e-9 && weekCents > 0) {
    // The same total for two ranges usually means the gateway ignores the
    // dates. Confirm with an unmistakably empty historical range.
    const probe = await fetchJson(`${base}/dashboard/billing/usage?start_date=2000-01-01&end_date=2000-01-02`, {
      headers: authHeaders(key),
      signal,
    })
    const probeCents = probe.ok ? finite(probe.data?.total_usage) : undefined
    if (probeCents !== undefined && Math.abs(probeCents - weekCents) < 1e-9) lifetime = true
  }

  if (lifetime) {
    const used = (weekCents ?? monthCents) / 100
    return {
      status: 'ok',
      windows: [usdWindow('lifetime', '累计', used, limit)],
      source: `${base}/dashboard/billing`,
      capabilities: ['total-only'],
      note: text(
        '该网关忽略日期范围，只返回累计账单；因此不显示本周/本月拆分。',
        'This gateway ignores the date range and returns one lifetime total, so no weekly or monthly split is shown.',
      ),
    }
  }

  const windows = []
  if (weekCents !== undefined) windows.push(usdWindow('weekly', '本周', weekCents / 100))
  if (monthCents !== undefined) windows.push(usdWindow('monthly', '本月', monthCents / 100))
  const extras = []
  if (limit !== undefined) extras.push({ label: text('账户额度', 'Account limit'), value: `$${limit.toFixed(2)}` })
  return {
    status: 'ok',
    windows: windows.filter(Boolean),
    extras,
    source: `${base}/dashboard/billing`,
    capabilities: ['usd-windows'],
  }
}

function emptySnapshot (ctx, requestedProvider) {
  const selection = safeCall(() => ctx.get('agentDefaultModel')?.currentSelection?.(), undefined)
  const provider = requestedProvider || selection?.provider || ''
  return {
    ok: true,
    at: new Date().toISOString(),
    selection: selection === undefined ? null : {
      provider: selection.provider,
      model: selection.model,
      ...(selection.reasoningEffort === undefined ? {} : { reasoningEffort: String(selection.reasoningEffort) }),
    },
    providers: [],
    provider: {
      id: provider,
      label: provider,
      api: '',
      baseURL: '',
      credential: { ref: undefined, present: false },
      adapter: 'unknown',
    },
    status: 'unavailable',
    message: text('正在初始化。', 'Starting…'),
    windows: [],
    extras: [],
    goals: {},
  }
}

async function buildSnapshot (ctx, goalsState, requestedProvider, force) {
  const selection = safeCall(() => ctx.get('agentDefaultModel')?.currentSelection?.(), undefined)
  const providerId = requestedProvider || selection?.provider || ''
  const profiles = readProviderProfiles(ctx)
  const deepseekConfig = readEntryConfigs(ctx, new Set([DEEPSEEK_ENTRY]))[0]?.config || {}
  const baseProfile = profiles.get(providerId) || {}
  const defaultBaseURL = providerDefaultBaseURL(ctx, providerId)
  const providerForAdapter = providerId === 'deepseek-official'
    ? { ...deepseekConfig, ...baseProfile }
    : baseProfile
  const adapter = chooseAdapter(providerId, providerForAdapter, defaultBaseURL)
  const profile = adapter === 'deepseek-balance'
    ? {
        ...deepseekConfig,
        ...baseProfile,
        apiKeyEnv: baseProfile.apiKeyEnv || 'DEEPSEEK_API_KEY',
        baseURL: baseProfile.baseURL || deepseekConfig.baseURL,
      }
    : baseProfile
  const baseURL = typeof profile.baseURL === 'string' && profile.baseURL.length > 0
    ? profile.baseURL
    : defaultBaseURL
  const credential = await resolveApiKey(ctx, profile, providerId, adapter)
  const label = providerLabel(ctx, providerId, profile)

  const registered = safeCall(() => ctx.get('llm')?.listProviders?.(), [])
  const providers = (Array.isArray(registered) ? registered : [])
    .filter(entry => entry !== null && typeof entry === 'object' && typeof entry.id === 'string')
    .map(entry => ({ id: entry.id, label: providerLabel(ctx, entry.id, profiles.get(entry.id) || {}) }))
  if (selection?.provider !== undefined && !providers.some(entry => entry.id === selection.provider)) {
    providers.unshift({ id: selection.provider, label: providerLabel(ctx, selection.provider, profiles.get(selection.provider) || {}) })
  }

  const snapshot = {
    ok: true,
    at: new Date().toISOString(),
    selection: selection === undefined ? null : {
      provider: selection.provider,
      model: selection.model,
      ...(selection.reasoningEffort === undefined ? {} : { reasoningEffort: String(selection.reasoningEffort) }),
    },
    providers,
    provider: {
      id: providerId,
      label,
      api: providerApi(profile),
      baseURL,
      credential: { ref: credential.ref, present: credential.present, source: credential.source },
      adapter,
    },
    status: 'unavailable',
    message: '',
    windows: [],
    extras: [],
    goals: {},
    source: undefined,
    capabilities: [],
    note: undefined,
  }

  if (providerId.length === 0) {
    snapshot.message = text('当前没有选择 API provider。', 'No API provider is selected.')
    return snapshot
  }

  if (adapter === 'unknown') {
    snapshot.message = text(
      '该 provider 没有已实现的官方用量接口，未做本地估算。',
      'No official usage endpoint is implemented for this provider; no local estimate is used.',
    )
    return snapshot
  }

  if (!credential.present && adapter !== 'deepseek-account-balance') {
    snapshot.message = credential.ref
      ? text(
          `未找到凭据 ${credential.ref}，无法读取官方用量。`,
          `Credential ${credential.ref} was not found, so official usage cannot be read.`,
        )
      : text(
          '该 provider 没有配置凭据，无法读取官方用量。',
          'This provider has no configured credential, so official usage cannot be read.',
        )
    return snapshot
  }

  const result = adapter === 'opencode-go'
    ? await fetchOpencodeGo({ key: credential.value, baseURL, signal: undefined })
    : adapter === 'openrouter'
      ? await fetchOpenrouter({ key: credential.value, signal: undefined })
      : adapter === 'deepseek-balance'
        ? await fetchDeepseekBalance({ key: credential.value, baseURL, signal: undefined })
      : adapter === 'deepseek-account-balance'
        ? await fetchDeepseekAccountBalance(ctx)
        : adapter === 'commandcode'
          ? await fetchCommandcode({ key: credential.value, baseURL, signal: undefined })
          : await fetchGateway({ key: credential.value, baseURL, signal: undefined })

  const providerGoals = goalsState.providers?.[providerId] || {}
  const windows = Array.isArray(result.windows) ? result.windows : []
  const annotated = windows.map((window) => {
    const hasStored = Object.hasOwn(providerGoals, window.id)
    const stored = providerGoals[window.id]
    const numeric = stored === null || stored === undefined ? undefined : finite(stored)
    const goal = hasStored
      ? (numeric === undefined || numeric < 0 ? null : numeric)
      : null
    return { ...window, goal }
  })

  return {
    ...snapshot,
    status: result.status === 'ok' ? 'ok' : result.status === 'unavailable' ? 'unavailable' : 'error',
    message: result.message ?? '',
    windows: annotated,
    extras: Array.isArray(result.extras) ? result.extras : [],
    goals: Object.fromEntries(annotated.map(window => [window.id, window.goal])),
    source: result.source,
    capabilities: result.capabilities || [],
    note: result.note,
    fetchedAt: new Date().toISOString(),
    forced: force === true,
  }
}

export async function apply (ctx) {
  let goalsState = { version: 1, providers: {} }
  try {
    const text = (await readFile(goalsFile(), 'utf8')).replace(/^\uFEFF/, '')
    const parsed = JSON.parse(text)
    if (parsed !== null && typeof parsed === 'object'
      && parsed.providers !== null && typeof parsed.providers === 'object'
      && !Array.isArray(parsed.providers)) {
      goalsState = { version: 1, providers: parsed.providers }
    }
  } catch (error) {
    if (error?.code !== 'ENOENT') {
      console.warn(`provider-usage: cannot read goals file: ${errorMessage(error)}`)
    }
  }

  let baselinesState = { version: 1, providers: {} }
  try {
    const text = (await readFile(baselinesFile(), 'utf8')).replace(/^\uFEFF/, '')
    const parsed = JSON.parse(text)
    if (parsed !== null && typeof parsed === 'object'
      && parsed.providers !== null && typeof parsed.providers === 'object'
      && !Array.isArray(parsed.providers)) {
      baselinesState = { version: 1, providers: parsed.providers }
    }
  } catch (error) {
    if (error?.code !== 'ENOENT') {
      console.warn(`provider-usage: cannot read baselines file: ${errorMessage(error)}`)
    }
  }

  let saveChain = Promise.resolve()
  const persistGoals = () => {
    saveChain = saveChain.then(async () => {
      await mkdir(dataDirectory(), { recursive: true })
      const file = goalsFile()
      const temp = `${file}.tmp`
      await writeFile(temp, `${JSON.stringify(goalsState, null, 2)}\n`, 'utf8')
      await rename(temp, file)
    }).catch((error) => {
      console.warn(`provider-usage: cannot save goals: ${errorMessage(error)}`)
      throw error
    })
    return saveChain
  }

  let baselineSaveChain = Promise.resolve()
  const persistBaselines = () => {
    baselineSaveChain = baselineSaveChain.then(async () => {
      await mkdir(dataDirectory(), { recursive: true })
      const file = baselinesFile()
      const temp = `${file}.tmp`
      await writeFile(temp, `${JSON.stringify(baselinesState, null, 2)}\n`, 'utf8')
      await rename(temp, file)
    }).catch((error) => {
      console.warn(`provider-usage: cannot save baselines: ${errorMessage(error)}`)
      throw error
    })
    return baselineSaveChain
  }

  const annotateToday = async (snapshot) => {
    if (snapshot === null || typeof snapshot !== 'object' || snapshot.status !== 'ok') return snapshot
    if (!Array.isArray(snapshot.windows) || snapshot.windows.length === 0) return snapshot
    const providerId = snapshot.provider?.id
    if (typeof providerId !== 'string' || providerId.length === 0) return snapshot
    const date = beijingDayKey()
    const now = new Date().toISOString()
    const provider = baselinesState.providers[providerId] ?? {}
    baselinesState.providers[providerId] = provider
    const day = provider[date] ?? {}
    provider[date] = day
    let changed = false
    const windows = snapshot.windows.map((window) => {
      if (window === null || typeof window !== 'object') return window
      if (window.unit !== 'percent' || (window.id !== 'weekly' && window.id !== 'monthly')) return window
      const current = Number(window.used)
      if (!Number.isFinite(current) || current < 0) return window
      let baseline = day[window.id]
      if (baseline === null || typeof baseline !== 'object'
        || !Number.isFinite(Number(baseline.percent)) || typeof baseline.at !== 'string') {
        baseline = { percent: current, at: now }
        day[window.id] = baseline
        changed = true
      }
      let delta = current - Number(baseline.percent)
      if (delta < 0) {
        // The quota reset after the day's baseline. The current bar is all
        // post-reset usage, so count it as today's addition.
        delta = current
        baseline = { percent: 0, at: now, reset: true }
        day[window.id] = baseline
        changed = true
      }
      return {
        ...window,
        today: {
          percent: Math.max(0, Math.min(current, delta)),
          baselinePercent: Number(baseline.percent),
          baselineAt: baseline.at,
          date,
          reset: baseline.reset === true,
        },
      }
    })
    if (changed) {
      const cutoff = beijingDayKey(Date.now() - 8 * 86_400_000)
      for (const key of Object.keys(provider)) {
        if (key < cutoff) {
          delete provider[key]
          changed = true
        }
      }
      await persistBaselines().catch(() => {})
    }
    return { ...snapshot, windows }
  }

  const cache = new Map()
  const pending = new Map()

  const snapshotFor = async (providerId, force) => {
    const key = providerId || ''
    const cached = cache.get(key)
    if (force !== true && cached !== undefined && Date.now() - cached.time < CACHE_MS) {
      return cached.snapshot
    }
    const running = pending.get(key)
    if (running !== undefined) return running
    const task = buildSnapshot(ctx, goalsState, providerId, force)
      .then(async (snapshot) => {
        const annotated = await annotateToday(snapshot)
        cache.set(key, { time: Date.now(), snapshot: annotated })
        return annotated
      })
      .catch((error) => {
        const fallback = emptySnapshot(ctx, providerId)
        fallback.status = 'error'
        fallback.message = text(
          `读取用量失败：${errorMessage(error)}`,
          `Could not read usage: ${errorMessage(error)}`,
        )
        return fallback
      })
      .finally(() => pending.delete(key))
    pending.set(key, task)
    return task
  }

  const saveGoals = async (payload) => {
    const provider = typeof payload?.provider === 'string' ? payload.provider.trim() : ''
    if (provider.length === 0 || provider.length > 200) throw new Error('provider is required')
    const goals = payload?.goals
    if (goals === null || typeof goals !== 'object' || Array.isArray(goals)) throw new Error('goals must be an object')

    const clean = {}
    for (const [id, value] of Object.entries(goals).slice(0, 20)) {
      if (!/^[a-z][a-z0-9-]{0,31}$/.test(id)) continue
      if (value === null) {
        clean[id] = null
        continue
      }
      const number = finite(value)
      if (number === undefined || number < 0 || number > 1_000_000_000) continue
      clean[id] = Math.round(number * 100) / 100
    }

    goalsState.providers[provider] = clean
    await persistGoals()
    cache.delete(provider)
    return { provider, goals: clean }
  }

  const stateHandler = async (request) => {
    try {
      const url = new URL(request.url, 'http://localhost')
      const provider = url.searchParams.get('provider')?.trim() || undefined
      const force = url.searchParams.get('refresh') === '1'
      const snapshot = await snapshotFor(provider, force)
      return jsonResponse(snapshot)
    } catch (error) {
      return jsonResponse({ ok: false, status: 'error', message: errorMessage(error) }, 500)
    }
  }

  const goalsFetchHandler = async (request) => {
    try {
      const payload = await request.json()
      const result = await saveGoals(payload)
      return jsonResponse({ ok: true, ...result })
    } catch (error) {
      return jsonResponse({ ok: false, message: errorMessage(error) }, 400)
    }
  }

  ctx.inject(['connection'], (child) => {
    const connection = child.connection
    if (connection === undefined || connection === null || typeof connection.fetch?.register !== 'function') return
    child.effect(() => connection.fetch.register({
      path: STATE_ROUTE,
      methods: ['GET'],
      requestBody: 'buffered',
      fetch: stateHandler,
    }), 'provider-usage: state route')
    child.effect(() => connection.fetch.register({
      path: GOALS_ROUTE,
      methods: ['POST'],
      requestBody: 'buffered',
      fetch: goalsFetchHandler,
    }), 'provider-usage: goals route')
  })
}
