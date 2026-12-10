/**
 * Client half of the turn-finish notifier.
 *
 * The notification click happens outside the page: Windows runs a protocol
 * handler that records the Session and brings the window forward. This half is
 * what turns that record into navigation — it polls the Host half's pending
 * route, drives `uiWorkspace.openSession`, and keeps the target selected while
 * the shell finishes its own startup restoration, which would otherwise put the
 * previously open Session back on screen.
 *
 * It renders nothing, so it is loaded eagerly rather than by a Slot.
 */
window.__ModuleLoader__.load({
  id: '@local/turn-finish-notifier',
  factory () {
    const PENDING_PATH = '/turn-notifier/pending'
    const POLL_MS = 1000
    /** A page younger than this is still booting, so its selection may be restored over ours. */
    const COLD_BOOT_MS = 20000
    /** Minimum hold after a cold start, before "it stayed selected long enough" can end it. */
    const COLD_MIN_MS = 2200
    /** Minimum hold on a settled page. */
    const WARM_MIN_MS = 900
    /** Hard cap; also the longest a restore can keep winning and still be corrected. */
    const COLD_MAX_MS = 9000
    const WARM_MAX_MS = 4500
    /** The target must stay selected this long before the hold ends and the click is acknowledged. */
    const STABLE_MS = 1600
    const STEP_MS = 320
    /** Used only when the live selection cannot be read at all. */
    const BLIND_ATTEMPTS = [0, 400, 1000, 2000, 3500, 5000]

    const sleep = (ms) => new Promise((resolve) => { window.setTimeout(resolve, ms) })

    return {
      // Declared so the page provides the navigation service this half drives,
      // and so activation waits for it instead of polling into a missing API.
      inject: ['uiWorkspace'],
      apply (ctx) {
        const openedAt = Date.now()
        let disposed = false
        let busy = false
        let handledNonce = ''

        const workspaceOf = () => ctx.get('uiWorkspace') ?? ctx.uiWorkspace

        /**
         * The Session the shell currently shows. `uiWorkspace.selection` is the
         * store its own `replaceMain` writes, so reading it is the only way to
         * tell whether our navigation survived the shell's restore.
         */
        const selectedId = () => {
          try {
            const snapshot = workspaceOf()?.selection?.getSnapshot?.()
            return snapshot !== null && typeof snapshot === 'object' && typeof snapshot.sessionId === 'string'
              ? snapshot.sessionId
              : undefined
          } catch {
            return undefined
          }
        }

        const select = (workspace, sessionId) => {
          try {
            workspace.openSession(sessionId)
            return true
          } catch {
            return false
          }
        }

        /**
         * Keep the target selected until it sticks, or give up after a bounded
         * window. Returns whether the live selection could be read at all, which
         * the acknowledgement reports so a trace shows the strategy used.
         */
        const hold = async (workspace, sessionId) => {
          const observable = (() => {
            try {
              return typeof workspaceOf()?.selection?.getSnapshot === 'function'
            } catch {
              return false
            }
          })()

          if (!observable) {
            for (const delay of BLIND_ATTEMPTS) {
              if (disposed) return false
              if (delay > 0) await sleep(delay)
              select(workspace, sessionId)
            }
            return false
          }

          const cold = Date.now() - openedAt < COLD_BOOT_MS
          const startedAt = Date.now()
          const minMs = cold ? COLD_MIN_MS : WARM_MIN_MS
          const maxMs = cold ? COLD_MAX_MS : WARM_MAX_MS
          let stableSince = 0

          while (!disposed) {
            const now = Date.now()
            if (selectedId() === sessionId) {
              // Once the target has been on screen long enough, the shell's own
              // restore has either finished or never fought us — stop holding so
              // a deliberate click elsewhere is never yanked back.
              if (stableSince === 0) stableSince = now
              if (now - stableSince >= STABLE_MS && now - startedAt >= minMs) return true
            } else {
              stableSince = 0
              select(workspace, sessionId)
            }
            if (now - startedAt > maxMs) return true
            await sleep(STEP_MS)
          }
          return true
        }

        const acknowledge = async (nonce, observable) => {
          if (typeof nonce !== 'string' || nonce.length === 0) return
          try {
            await window.fetch(`${PENDING_PATH}?ack=${encodeURIComponent(nonce)}&obs=${observable ? 1 : 0}`, {
              cache: 'no-store',
              credentials: 'same-origin',
            })
          } catch {
            // The Host keeps the request; a later poll retries the acknowledgement.
          }
        }

        const takeRequest = async () => {
          if (disposed || busy) return
          busy = true
          try {
            // A relative request travels the same authenticated path as the
            // page's own API calls: HTTP in a browser, the shell bridge in the
            // desktop app.
            const response = await window.fetch(PENDING_PATH, { cache: 'no-store', credentials: 'same-origin' })
            if (response.status !== 200) return
            const payload = await response.json()
            const sessionId = payload !== null && typeof payload === 'object' ? payload.sessionId : undefined
            if (typeof sessionId !== 'string' || sessionId.length === 0) return

            const workspace = workspaceOf()
            if (workspace === undefined || workspace === null || typeof workspace.openSession !== 'function') return

            const nonce = typeof payload.nonce === 'string' ? payload.nonce : ''
            let observable = false
            if (nonce !== handledNonce) {
              handledNonce = nonce
              observable = await hold(workspace, sessionId)
              if (typeof window.focus === 'function') window.focus()
            }
            await acknowledge(nonce, observable)
          } catch {
            // The Host half is missing, the page is closing, or the request
            // failed; the next tick tries again.
          } finally {
            busy = false
          }
        }

        const start = () => {
          void takeRequest()
          const timer = window.setInterval(() => { void takeRequest() }, POLL_MS)
          return () => {
            disposed = true
            window.clearInterval(timer)
          }
        }

        if (typeof ctx.effect === 'function') {
          ctx.effect(() => start())
        } else {
          start()
        }
      },
    }
  },
})
