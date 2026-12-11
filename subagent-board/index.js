/**
 * Host half of the subagent-board bundle.
 *
 * The Client can tell that a child's latest turn closed without finishing
 * (`subagentTiming.lastTurnCompleted === false`), but not why. This projection
 * keeps the durable `turn/end` reason kind so the panel can separate an
 * interrupted run from a failed one.
 */

/** The registry only requires a schema with `parse`; the state is already JSON. */
const schema = { parse: value => value }

export const inject = ['sessionProjections']

/**
 * Record why each Session's latest turn ended.
 * @param ctx - host plugin context.
 */
export async function apply(ctx) {
  try {
    const handle = await ctx.sessionProjections.register({
      key: 'subagentBoardOutcome',
      stateSchema: schema,
      init: () => ({ kind: null }),
      apply: (state, event) => {
        if (event.type !== 'turn/end') return state
        const kind = event.data?.reason?.kind
        if (typeof kind !== 'string' || kind === state.kind) return state
        return { kind }
      },
      wire: { viewSchema: schema, view: state => ({ kind: state.kind ?? null }) },
      stateVersion: 1,
    })
    ctx.effect(() => () => { void handle.dispose() }, 'subagent-board: outcome projection')
  } catch (error) {
    // The panel still works without it; failures fall back to a neutral color.
    console.warn('[subagent-board] outcome projection unavailable:', error)
  }
}
