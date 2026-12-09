/**
 * Turn visibility — Client half.
 *
 * Hiding a turn is presentation only: the session log is untouched, so the
 * model still sees the turn and the Harness's own export or search still
 * contains it. What this half does:
 *
 *   1. One per-turn control at the end of each turn hides that turn.
 *   2. A stylesheet scoped to the open conversation
 *      (`[data-conversation-session=…] [data-chat-turn=…]`) collapses the
 *      hidden rows. Nothing is replaced, so the chat keeps working normally.
 *   3. A session-header control shows how many turns are hidden and reveals
 *      them (dimmed) so any of them can be unhidden again.
 *
 * The hidden set lives on the Host, so it survives a reload and is shared by
 * every open page; the reveal toggle is local to this page.
 */
window.__ModuleLoader__.load({
  id: '@local/turn-visibility',
  factory (require) {
    const React = require('react')
    const h = React.createElement
    const { useEffect, useState } = React

    const NS = 'turnVisibility'
    const STATE_ROUTE = '/api/turn-visibility/state'
    const SET_ROUTE = '/api/turn-visibility/set'

    const EN = {
      'hide.action': 'Hide this turn',
      'hide.actionHidden': 'Unhide this turn',
      'hide.done': 'Turn {turn} hidden. The header shows hidden turns so you can restore them.',
      'hide.undone': 'Turn {turn} is visible again.',
      'hide.failed': 'The turn could not be hidden: {message}',
      'header.show': 'Show {count} hidden turns (dimmed)',
      'header.restore': 'Restore the hidden state',
      'header.failed': 'Hidden turns could not be loaded: {message}',
      'hint.presentation': 'Hidden turns are still in the conversation log and still sent to the model; this only changes what the page shows.',
    }

    const ZH = {
      'hide.action': '隐藏这一轮',
      'hide.actionHidden': '取消隐藏这一轮',
      'hide.done': '第 {turn} 轮已隐藏。右上角的眼睛按钮可以把隐藏的轮次找回来。',
      'hide.undone': '第 {turn} 轮已恢复显示。',
      'hide.failed': '隐藏失败：{message}',
      'header.show': '显示 {count} 个隐藏轮次（暗显）',
      'header.restore': '恢复隐藏状态',
      'header.failed': '读取隐藏轮次失败：{message}',
      'hint.presentation': '隐藏只是不在页面上显示，日志和模型上下文里仍然有这一轮。',
    }

    /** Replace `{name}` placeholders. */
    const fill = (text, params) => {
      if (typeof text !== 'string') return ''
      if (params === undefined) return text
      return text.replace(/\{([a-z]+)\}/gi, (match, name) => {
        const value = params[name]
        return value === undefined || value === null ? match : String(value)
      })
    }

    /** A tiny readable store shared by both controls. */
    const createStore = () => {
      let value = { sessions: {}, reveal: {}, error: '' }
      const listeners = new Set()
      return {
        get: () => value,
        set: (next) => {
          value = next
          for (const listener of listeners) listener()
        },
        subscribe: (listener) => {
          listeners.add(listener)
          return () => { listeners.delete(listener) }
        },
      }
    }

    /** Subscribe a component to the store. */
    const useStore = (store) => {
      const [value, setValue] = useState(store.get())
      useEffect(() => {
        const update = () => setValue(store.get())
        update()
        return store.subscribe(update)
      }, [store])
      return value
    }

    /** Escape one value for a CSS attribute selector. */
    const attr = (value) => String(value).replace(/[\\"]/g, character => `\\${character}`)

    /**
     * Build the stylesheet for every session with hidden turns, plus the two
     * rules that keep the per-turn control quiet until the turn is hovered.
     * @param sessions - session id to hidden turn numbers.
     * @param reveal - session ids whose hidden turns are temporarily shown.
     * @returns CSS text.
     */
    const buildCss = (sessions, reveal) => {
      const rules = [
        '[data-turn-visibility-action]{opacity:.45;transition:opacity 120ms ease}',
        "[data-turn-visibility-action]:hover,[data-turn-visibility-action]:focus-visible,[data-chat-turn]:hover [data-turn-visibility-action],[data-turn-visibility-action][data-hidden='true']{opacity:1}",
      ]
      for (const [sessionId, turns] of Object.entries(sessions)) {
        if (!Array.isArray(turns) || turns.length === 0) continue
        const scope = `[data-conversation-session="${attr(sessionId)}"]`
        const selectors = turns.map(turn => `${scope} [data-chat-turn="${Number(turn)}"]`)
        rules.push(reveal[sessionId] === true
          ? `${selectors.join(', ')} { opacity: 0.38; }`
          : `${selectors.join(', ')} { display: none !important; }`)
      }
      return rules.join('\n')
    }

    /** The session behind one chat row: the slot prop, else the open conversation. */
    const sessionOf = (candidate) => {
      if (typeof candidate === 'string' && candidate.length > 0) return candidate
      try {
        const element = document.querySelector('[data-conversation-session]')
        const value = element === null ? null : element.getAttribute('data-conversation-session')
        return typeof value === 'string' && value.length > 0 ? value : ''
      } catch {
        return ''
      }
    }

    /** One 16px glyph, drawn locally so no icon package import is needed. */
    function EyeIcon ({ off }) {
      const outline = off
        ? 'M2.2 8s2.2-3.6 5.8-3.6c1 0 1.9.3 2.7.8M13.8 8s-2.2 3.6-5.8 3.6c-1 0-1.9-.3-2.7-.8'
        : 'M1.6 8S3.9 4.2 8 4.2 14.4 8 14.4 8 12.1 11.8 8 11.8 1.6 8 1.6 8Z'
      return h('svg', {
        viewBox: '0 0 16 16',
        width: 14,
        height: 14,
        fill: 'none',
        stroke: 'currentColor',
        strokeWidth: 1.3,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
        'aria-hidden': true,
      },
      h('path', { d: outline }),
      off ? null : h('circle', { cx: 8, cy: 8, r: 2.1 }),
      off ? h('path', { d: 'M2.6 2.6l10.8 10.8' }) : null)
    }

    const iconButton = {
      display: 'inline-flex',
      alignItems: 'center',
      justifyContent: 'center',
      gap: '4px',
      height: '22px',
      minWidth: '22px',
      padding: '0 5px',
      borderRadius: '6px',
      border: '1px solid transparent',
      background: 'transparent',
      color: 'var(--dsw-alias-label-secondary, #5b6270)',
      font: 'inherit',
      fontSize: '11px',
      cursor: 'pointer',
      opacity: 0.55,
    }

    /** A quiet inline pill sized like the surrounding secondary labels. */
    const pill = {
      display: 'inline-flex',
      alignSelf: 'flex-start',
      alignItems: 'center',
      gap: '4px',
      height: '20px',
      padding: '0 6px',
      borderRadius: '6px',
      border: '1px solid transparent',
      background: 'transparent',
      color: 'var(--dsw-alias-label-tertiary, #7b828f)',
      font: 'inherit',
      fontSize: '11.5px',
      lineHeight: 1,
      whiteSpace: 'nowrap',
      cursor: 'pointer',
    }

    /**
     * The turn number behind the slot's owner prop. The Chat passes its turn
     * record (turn/start, steps, turn/end), not the bare number, so read the
     * number out of it instead of trusting the shape.
     * @param value - owner `turn` prop.
     * @returns the turn number, or null when the prop carries none.
     */
    const turnNumberOf = (value) => {
      const candidates = [value]
      if (value !== null && typeof value === 'object') {
        candidates.push(value.turn, value.id, value.start?.data?.turn, value.end?.data?.turn)
      }
      for (const candidate of candidates) {
        if (typeof candidate === 'number' && Number.isSafeInteger(candidate) && candidate >= 0) return candidate
      }
      return null
    }

    /** The per-turn control at the end of one turn: a small labelled pill. */
    function TurnHideAction (props) {
      const turn = turnNumberOf(props.turn)
      const sessionId = sessionOf(props.sessionId)
      const state = useStore(props.store)
      if (turn === null) return null
      const hidden = Array.isArray(state.sessions[sessionId]) && state.sessions[sessionId].includes(turn)
      const revealed = state.reveal[sessionId] === true
      const label = hidden && revealed ? props.t('hide.actionHidden') : props.t('hide.action')
      return h('button', {
        type: 'button',
        'data-turn-visibility-action': '',
        'data-turn': String(turn),
        ...(hidden ? { 'data-hidden': 'true' } : {}),
        // Negative margins keep the pill inside the turn's existing 16px footer
        // gap, so adding it does not open a new line under every answer.
        style: {
          ...pill,
          marginTop: '-6px',
          marginBottom: '-6px',
        },
        title: label,
        'aria-label': label,
        onClick: (event) => {
          event.preventDefault()
          event.stopPropagation()
          void props.toggleTurn(sessionId, turn, !hidden)
        },
      }, h(EyeIcon, { off: !hidden }), h('span', null, label))
    }

    /** The session-header control: how many turns are hidden, and reveal them. */
    function HiddenTurnsControl (props) {
      const sessionId = sessionOf(props.sessionId)
      const state = useStore(props.store)
      const turns = Array.isArray(state.sessions[sessionId]) ? state.sessions[sessionId] : []
      if (turns.length === 0) return null
      const revealed = state.reveal[sessionId] === true
      const label = revealed
        ? props.t('header.restore')
        : props.t('header.show', { count: turns.length })
      return h('button', {
        type: 'button',
        style: { ...iconButton, opacity: revealed ? 1 : 0.75, borderColor: 'var(--dsw-alias-border-l1, rgba(127,127,127,0.28))' },
        title: label,
        'aria-label': label,
        onClick: (event) => {
          event.preventDefault()
          props.toggleReveal(sessionId)
        },
      }, h(EyeIcon, { off: false }), h('span', null, String(turns.length)))
    }

    return {
      inject: ['slots', 'contextMenus', 'locale'],
      apply (ctx) {
        const locale = ctx.locale
        try {
          locale.register(NS, { en: EN, zh: ZH })
        } catch {
          // An existing namespace is not fatal; the bound translator still works.
        }
        const ownT = (key, params) => fill(locale.bind(NS)(key, params), params)
        const store = createStore()

        const notify = (text, success) => {
          try {
            ctx.contextMenus.notify(text, success)
          } catch {
            // Feedback is best-effort.
          }
        }

        // The stylesheet the page consults; one element, updated in place.
        const style = document.createElement('style')
        style.setAttribute('data-turn-visibility', '')
        document.head.appendChild(style)
        ctx.effect(() => () => { style.remove() }, 'turn-visibility: stylesheet')

        const render = () => {
          try {
            style.textContent = buildCss(store.get().sessions, store.get().reveal)
          } catch {
            style.textContent = ''
          }
        }
        ctx.effect(() => store.subscribe(render), 'turn-visibility: stylesheet sync')

        /** Read the Host's state once, so a reload shows the same hidden turns. */
        const load = async () => {
          try {
            const response = await window.fetch(STATE_ROUTE, { credentials: 'same-origin', cache: 'no-store' })
            const payload = await response.json()
            if (!response.ok || payload === null || typeof payload !== 'object' || payload.ok !== true) {
              throw new Error(payload !== null && typeof payload === 'object' && typeof payload.message === 'string'
                ? payload.message
                : `HTTP ${response.status}`)
            }
            store.set({ ...store.get(), sessions: payload.sessions ?? {} })
          } catch (error) {
            notify(ownT('header.failed', { message: error instanceof Error ? error.message : String(error) }))
          }
          render()
        }

        /** Hide or reveal one turn, then mirror the Host's answer. */
        const toggleTurn = async (sessionId, turn, hidden) => {
          if (sessionId === '') {
            notify(ownT('hide.failed', { message: 'no session' }))
            return
          }
          try {
            const response = await window.fetch(SET_ROUTE, {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify({ sessionId, turn, hidden }),
              credentials: 'same-origin',
              cache: 'no-store',
            })
            const payload = await response.json().catch(() => null)
            if (!response.ok || payload === null || typeof payload !== 'object' || payload.ok !== true) {
              throw new Error(payload !== null && typeof payload === 'object' && typeof payload.message === 'string'
                ? payload.message
                : `HTTP ${response.status}`)
            }
            const sessions = { ...store.get().sessions }
            const turns = Array.isArray(payload.turns) ? payload.turns : []
            if (turns.length === 0) delete sessions[sessionId]
            else sessions[sessionId] = turns
            store.set({ ...store.get(), sessions })
            notify(ownT(hidden ? 'hide.done' : 'hide.undone', { turn }), hidden)
          } catch (error) {
            notify(ownT('hide.failed', { message: error instanceof Error ? error.message : String(error) }))
          }
        }

        /** Flip the dimmed preview for one session. */
        const toggleReveal = (sessionId) => {
          const reveal = { ...store.get().reveal }
          if (reveal[sessionId] === true) delete reveal[sessionId]
          else reveal[sessionId] = true
          store.set({ ...store.get(), reveal })
        }

        // Announce the hidden set to the page. The turn rail is drawn by the
        // built-in Chat plugin, which cannot read this store: it listens for
        // `dsh-turn-visibility` and reads `window.__dshTurnVisibility` so a
        // hidden turn never gets a rail mark. Published state only, never the
        // store itself, so the rail cannot mutate it.
        const publishVisibility = () => {
          try {
            const value = store.get()
            window.__dshTurnVisibility = {
              sessions: value.sessions,
              reveal: value.reveal,
            }
            window.dispatchEvent(new Event('dsh-turn-visibility'))
          } catch {
            // A page without window (tests) simply skips the bridge.
          }
        }
        ctx.effect(() => store.subscribe(publishVisibility), 'turn-visibility: rail bridge')
        publishVisibility()

        ctx.slots.inject('conversation.chat.turnTail', () => ctx.slots.register({
          name: 'conversation.chat.turnTail',
          id: 'turn-visibility.hide',
          order: 900,
          locale: NS,
          inject: (sessionId) => ({ sessionId: typeof sessionId === 'string' ? sessionId : '' }),
        }, props => h(TurnHideAction, {
          ...props,
          t: typeof props.t === 'function' ? props.t : ownT,
          store,
          toggleTurn,
        })))

        ctx.slots.inject('conversation.session.header.utilities', () => ctx.slots.register({
          name: 'conversation.session.header.utilities',
          id: 'turn-visibility.control',
          order: 30,
          locale: NS,
          inject: (sessionId) => ({ sessionId: typeof sessionId === 'string' ? sessionId : '' }),
        }, props => h(HiddenTurnsControl, {
          ...props,
          t: typeof props.t === 'function' ? props.t : ownT,
          store,
          toggleReveal,
        })))

        void load()
      },
    }
  },
})
