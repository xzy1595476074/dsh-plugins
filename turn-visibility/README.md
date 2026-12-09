# Hide turns

Hides a single turn in a conversation and brings it back later. Presentation
only: **the session log and the model context are not changed.**

## Why it hides instead of deleting

DSH stores every conversation as an append-only event log, and a turn's events
cannot be removed from it in place: the writer holds the file while the session
is open, and the seq numbers after the cut would have to be renumbered. Deleting
a turn is therefore a rewrite of the whole log, not an edit — see the session
log format in `$DSH_HOME/sessions/`. Hiding keeps the operation reversible and
touches nothing.

## What it adds

- A small eye button at the end of every turn (in the per-turn tail area, above
  the message actions). Clicking it hides that turn.
- A counter in the session header that appears as soon as one turn is hidden.
  Clicking it reveals every hidden turn in that session, dimmed, so any of them
  can be unhidden; clicking again restores the hidden state.
- A short notice after each change.

Hidden turns are collapsed with one stylesheet rule per session, scoped to the
open conversation:

```css
[data-conversation-session="<id>"] [data-chat-turn="<turn>"] { display: none !important; }
```

No chat component is replaced, so streaming, paging and scroll behaviour keep
working.

## The turn rail

The right-hand turn rail is drawn by the built-in Chat plugin, which cannot read
this plugin's store. So the Client half publishes the hidden set to the page:

```js
window.__dshTurnVisibility = { sessions, reveal }
window.dispatchEvent(new Event('dsh-turn-visibility'))
```

published on every change (and once at startup). The locally patched Chat
bundle reads that snapshot and gives hidden turns no rail mark, no reading
position and no jump target; a session in the dimmed "reveal" state keeps its
marks so the turns can still be reached and unhidden. Without the bridge (plugin
off, or a stock Chat bundle) the rail simply shows every turn.

The rail side lives outside this repository:
`F:\Downloads\dsh-work\tools\rail-switch\` documents and applies it.

## Where the state lives

`$DSH_HOME/turn-visibility/sessions.json`

```json
{ "version": 1, "sessions": { "session-…": [3, 5] } }
```

The file is written atomically and only when something changes; deleting it, or
turning the plugin off, makes every hidden turn visible again. Nothing is
written into a session log.

## Limits

- The model still receives hidden turns, and search, export and fork still
  contain them. Use this to tidy the view, not to remove content.
- Only the conversation view is affected; the trajectory view lists events as
  before.
- A hidden turn's numbers stay fixed, so hiding turn 3 never shifts other turns.
- If the header counter is gone, nothing is hidden in that session.
