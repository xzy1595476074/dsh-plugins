/**
 * Client half of the turn-finish notifier.
 *
 * The notification click happens outside the page: Windows runs a protocol
 * handler that records the Session and brings the window forward. This half is
 * what turns that record into navigation — it polls the Host half's pending
 * route and selects the Session the notification was about.
 *
 * It renders nothing, so it is loaded eagerly rather than by a Slot.
 */
window.__ModuleLoader__.load({
  id: '@local/turn-finish-notifier',
  factory () {
    const PENDING_PATH = '/turn-notifier/pending'
    const POLL_MS = 1000

    return {
      // Declared so the page provides the navigation service this half drives,
      // and so activation waits for it instead of polling into a missing API.
      inject: ['uiWorkspace'],
      apply (ctx) {
        let disposed = false
        let inFlight = false

        const takeRequest = async () => {
          if (disposed || inFlight) return
          inFlight = true
          try {
            // A relative request travels the same authenticated path as the
            // page's own API calls: HTTP in a browser, the shell bridge in the
            // desktop app.
            const response = await window.fetch(PENDING_PATH, { cache: 'no-store', credentials: 'same-origin' })
            if (response.status !== 200) return
            const payload = await response.json()
            const sessionId = payload !== null && typeof payload === 'object' ? payload.sessionId : undefined
            if (typeof sessionId !== 'string' || sessionId.length === 0) return
            const workspace = ctx.get('uiWorkspace') ?? ctx.uiWorkspace
            if (workspace === undefined || workspace === null || typeof workspace.openSession !== 'function') return
            workspace.openSession(sessionId)
            if (typeof window.focus === 'function') window.focus()
          } catch {
            // The Host half is missing, the page is closing, or the request
            // failed; the next tick tries again.
          } finally {
            inFlight = false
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
