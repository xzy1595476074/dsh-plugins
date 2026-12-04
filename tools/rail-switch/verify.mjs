/**
 * Offline verification for the rail patch set.
 *
 *   node tools/rail-switch/verify.mjs
 *
 * Checks, in order:
 *   1. the client bundle compiles after the scrollbar patch;
 *   2. the human-only filter keeps human turns and drops auto rounds;
 *   3. the reading-position fraction lands between the visible marks;
 *   4. the mini-scrollbar geometry (thumb, tick visibility, pointer mapping);
 *   5. the host `/goal` fold attaches the command to the next turn once.
 */
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import { patchedClient, GEOMETRY_SOURCE } from './patch.mjs'

const HERE = 'F:/Downloads/dsh-work/tools/rail-switch'
const baseline = readFileSync(`${HERE}/baseline-client.js`, 'utf8')
const patched = patchedClient(baseline)

// 1. compile --------------------------------------------------------------
new vm.Script(patched, { filename: 'ui-chat-client.patched.js' })
console.log('ok: patched client bundle compiles')

// 2..3. rail merge helpers ------------------------------------------------
function extractFunction(text, signature) {
  const from = text.indexOf(signature)
  if (from < 0) throw new Error(`missing ${signature}`)
  let depth = 0
  for (let index = from; index < text.length; index++) {
    const char = text[index]
    if (char === '{') depth++
    else if (char === '}') {
      depth--
      if (depth === 0) return text.slice(from, index + 1)
    }
  }
  throw new Error(`unbalanced ${signature}`)
}

const railSource = [
  extractFunction(patched, 'function outlineEntry('),
  extractFunction(patched, 'function outlineEntries('),
  extractFunction(patched, 'function railHumanOnlyOn('),
  extractFunction(patched, 'function railHostTurns('),
  extractFunction(patched, 'function railPosition('),
  extractFunction(patched, 'function mergeTurnRailItemsRaw('),
  extractFunction(patched, 'function mergeTurnRailItems('),
].join('\n')

const railFactory = new vm.Script(`(function(window,SessionSeq,EMPTY_ITEMS$1){${railSource};return{mergeTurnRailItems,railPosition}})`)
const buildRail = store => railFactory.runInNewContext({})(
  { localStorage: { getItem: key => store[key] ?? null } },
  value => value,
  [],
)

const outline = [
  { turn: 1, seq: 10, prompt: '把导航改一下', response: '好的' },
  { turn: 2, seq: 20, prompt: '/goal 完成以下内容的修改', response: '开始' },
  { turn: 3, seq: 30, prompt: '', response: '自动续跑第 3 轮' },
  { turn: 4, seq: 40, prompt: '', response: '自动续跑第 4 轮' },
  { turn: 5, seq: 50, prompt: '', response: '我发的一张图' },
  { turn: 6, seq: 60, prompt: '', response: '自动续跑第 6 轮' },
  { turn: 7, seq: 70, prompt: '再改一处', response: '好' },
]
const loaded = [
  { turn: 1, anchorKey: 'k1', prompt: '把导航改一下', response: '好的', human: true },
  { turn: 2, anchorKey: 'k2', prompt: '', response: '开始', human: false },
  { turn: 5, anchorKey: 'k5', prompt: '', response: '我发的一张图', human: true },
  { turn: 7, anchorKey: 'k7', prompt: '再改一处', response: '好', human: true },
]

const off = buildRail({ 'dsh.rail.humanOnly': '0' }).mergeTurnRailItems(loaded, outline)
const on = buildRail({}).mergeTurnRailItems(loaded, outline)
assert.equal(off.map(item => item.turn).join(','), '1,2,3,4,5,6,7', 'switch off keeps every turn')
assert.equal(on.map(item => item.turn).join(','), '1,2,5,7', 'switch on keeps human turns, including the /goal turn')
console.log('ok: switch off ->', off.map(item => item.turn).join(','))
console.log('ok: switch on  ->', on.map(item => item.turn).join(','))

const rail = buildRail({})
const position = rail.railPosition(on, loaded, outline, 3)
assert.ok(position !== null && position > 1 && position < 2, `turn 3 sits between marks 1 and 2, got ${String(position)}`)
console.log('ok: position for hidden turn 3 ->', position)

// 4. mini-scrollbar geometry ----------------------------------------------
const geometryFactory = new vm.Script(`(function(){${GEOMETRY_SOURCE};return{railTrackGeometry,railOffsetForPointer}})`)
const { railTrackGeometry, railOffsetForPointer } = geometryFactory.runInNewContext({})()

const fits = railTrackGeometry(302, 302, 0, null)
assert.equal(fits.overflow, false, 'ladder that fits has no scrollbar')
assert.equal(fits.showReading, false, 'no tick without overflow')

const tall = railTrackGeometry(1002, 302, 0, 1) // 100 marks, 302px tall view, reading at the very bottom
assert.equal(tall.overflow, true, 'tall ladder overflows')
assert.ok(Math.abs(tall.thumbHeight - 302 * 302 / 1002) < 1e-9, 'thumb is proportional')
assert.equal(tall.thumbTop, 0, 'thumb starts at the top')
assert.equal(tall.travel, 302 - tall.thumbHeight, 'travel is the free track')
assert.equal(tall.showReading, true, 'reading below the thumb shows a tick')

const scrolled = railTrackGeometry(1002, 302, 700, 0)
assert.equal(scrolled.overflow, true, 'still overflowing')
assert.ok(scrolled.thumbTop > 0, 'thumb moves with the scroll offset')
assert.equal(scrolled.showReading, true, 'reading position far above the thumb shows a tick')
assert.ok(scrolled.readingTop !== null && scrolled.readingTop < scrolled.thumbTop, 'tick sits above the thumb')

const insideThumb = railTrackGeometry(1002, 302, 700, 800 / 1002)
assert.equal(insideThumb.showReading, false, 'a tick inside the thumb is not drawn')

// pointer mapping: click the track centre with the thumb centred on the click
const clickOffset = railOffsetForPointer(151, 0, tall.thumbHeight / 2, tall.travel, tall.maxScroll)
assert.ok(clickOffset > tall.maxScroll * 0.4 && clickOffset < tall.maxScroll * 0.6, `click centers the thumb, got ${clickOffset}`)
assert.equal(railOffsetForPointer(999, 0, 0, tall.travel, tall.maxScroll), tall.maxScroll, 'dragging past the end clamps')
console.log('ok: geometry and pointer mapping')

// 5. host fold ------------------------------------------------------------
const host = readFileSync(`${HERE}/baseline-host-outline.js`, 'utf8')
const previewFn = host.slice(host.indexOf('function preview('), host.indexOf('const turnOutlineEntriesSchema'))
const applyBody = (() => {
  const from = host.indexOf('apply: (state, event) => {')
  if (from < 0) throw new Error('missing host apply')
  let depth = 0
  for (let index = host.indexOf('{', from); index < host.length; index++) {
    const char = host[index]
    if (char === '{') depth++
    else if (char === '}') {
      depth--
      if (depth === 0) return host.slice(host.indexOf('{', from) + 1, index)
    }
  }
  throw new Error('unbalanced host apply')
})()
const foldFactory = new vm.Script(`(function(){const PROMPT_PREVIEW_LIMIT=50;const RESPONSE_PREVIEW_LIMIT=120;${previewFn}
return (state, event) => {${applyBody}}})`)
const fold = foldFactory.runInNewContext({})()

let state = { turns: [], draft: '' }
state = fold(state, { type: 'command/run', seq: 5, data: { commandId: 'c1', name: 'goal', args: '完成以下内容的修改', source: { kind: 'user' } } })
assert.equal(state.pending, '/goal 完成以下内容的修改', 'command is buffered as the next turn label')
state = fold(state, { type: 'turn/start', seq: 6, data: { turn: 9 } })
assert.equal(state.turns.at(-1).prompt, '/goal 完成以下内容的修改', 'the following turn opens with the command as its label')
assert.equal(state.pending, undefined, 'the pending command is consumed once')
state = fold(state, { type: 'user/message', seq: 7, data: { source: { kind: 'user' }, content: [] } })
assert.equal(state.turns.at(-1).prompt, '/goal 完成以下内容的修改', 'a later human message does not overwrite the command label')
console.log('ok: host /goal fold labels the next turn once')

console.log('\nall checks passed')
