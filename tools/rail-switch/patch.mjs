/**
 * Rail mini-scrollbar patch for the installed DSH client.
 *
 * The right-hand turn rail (the ladder of turn marks) scrolls internally once it
 * overflows, but shows no scrollbar. This patch adds a thin bar on the marks'
 * left, inside the rail frame's existing 28px width, so nothing else moves:
 *   - drag the thumb, or click the track to jump there (the thumb centers on the click);
 *   - hidden when the ladder fits; the 8px column stays reserved so marks never shift;
 *   - a 1px reading tick appears only while the reading position is outside the
 *     thumb (i.e. while you are browsing away from where you actually read).
 *
 * The patch is applied on top of the saved baseline (the v3 bundle that already
 * carries the human-only filter, position marker and Settings row) and written to
 * the app.asar.unpacked copy the installed archive header already points at.
 *
 *   node tools/rail-switch/patch.mjs            # apply
 *   node tools/rail-switch/patch.mjs --dry-run  # validate anchors only
 *   node tools/rail-switch/restore.mjs          # put the untouched bundles back
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const UNPACKED = 'D:\\DeepseekHarness\\resources\\app.asar.unpacked'
const CLIENT_TARGET = join(UNPACKED, 'dsh', 'node_modules', '@deepseek-ai', 'dsh-client-ui-chat', 'lib', 'client.js')
const HOST_TARGET = join(UNPACKED, 'dsh', 'node_modules', '@deepseek-ai', 'dsh-session-turn-outline', 'lib', 'index.js')
const BASELINE_CLIENT = join(HERE, 'baseline-client.js')
const BASELINE_HOST = join(HERE, 'baseline-host-outline.js')

/** Replace one anchor exactly once. */
export function replaceOnce(source, anchor, replacement, label) {
  const first = source.indexOf(anchor)
  if (first < 0) throw new Error(`anchor missing: ${label}`)
  if (source.indexOf(anchor, first + 1) >= 0) throw new Error(`anchor not unique: ${label}`)
  return source.slice(0, first) + replacement + source.slice(first + anchor.length)
}

/** Pure geometry for one rail thumb; exported for the offline unit test. */
export const GEOMETRY_SOURCE = [
  'function railTrackGeometry(totalSize,viewHeight,scrollTop,readingRatio){',
  'const maxScroll=Math.max(0,totalSize-viewHeight);',
  'const overflow=maxScroll>1&&viewHeight>0;',
  'const trackHeight=Math.max(0,viewHeight);',
  'const thumbHeight=overflow?Math.min(trackHeight,Math.max(16,trackHeight*viewHeight/totalSize)):trackHeight;',
  'const travel=Math.max(0,trackHeight-thumbHeight);',
  'const thumbTop=overflow&&maxScroll>0?Math.min(travel,Math.max(0,scrollTop*trackHeight/totalSize)):0;',
  'const readingTop=readingRatio===void 0||readingRatio===null||trackHeight<=0?null:Math.min(trackHeight,Math.max(0,readingRatio*trackHeight));',
  'const showReading=overflow&&readingTop!==null&&(readingTop<thumbTop-1||readingTop>thumbTop+thumbHeight+1);',
  'return{overflow,maxScroll,trackHeight,thumbHeight,thumbTop,travel,readingTop,showReading}}',
  'function railOffsetForPointer(clientY,rectTop,grab,travel,maxScroll){',
  'if(travel<=0||maxScroll<=0)return 0;',
  'const local=Math.min(travel,Math.max(0,clientY-rectTop-grab));',
  'return local/travel*maxScroll}',
].join('')

/** The bar component: no JSX, only createElement through the bundle's jsx runtime. */
export const COMPONENT_SOURCE = [
  'function RailMiniScrollbar({virtualizer,positionRatio}){',
  'const trackRef=(0,react.useRef)(null);',
  'const dragRef=(0,react.useRef)(null);',
  'const totalSize=virtualizer.getTotalSize();',
  'const viewHeight=virtualizer.scrollRect?.height??0;',
  'const scrollTop=virtualizer.scrollOffset??0;',
  'const geometry=railTrackGeometry(totalSize,viewHeight,scrollTop,positionRatio===void 0?null:positionRatio);',
  'const scrollToOffset=(offset)=>{const max=geometry.maxScroll;virtualizer.scrollToOffset(Math.min(max,Math.max(0,offset)))};',
  'const dragTo=(clientY,grab)=>{const element=trackRef.current;if(element===null)return;const rect=element.getBoundingClientRect();scrollToOffset(railOffsetForPointer(clientY,rect.top,grab,geometry.travel,geometry.maxScroll))};',
  'const onPointerDown=(event)=>{if(!geometry.overflow)return;const element=trackRef.current;if(element===null)return;const rect=element.getBoundingClientRect();const y=event.clientY-rect.top;const onThumb=y>=geometry.thumbTop&&y<=geometry.thumbTop+geometry.thumbHeight;const grab=onThumb?y-geometry.thumbTop:geometry.thumbHeight/2;dragRef.current={pointerId:event.pointerId,grab};if(!onThumb)dragTo(event.clientY,grab);element.setPointerCapture(event.pointerId);event.preventDefault();event.stopPropagation()};',
  'const onPointerMove=(event)=>{const state=dragRef.current;if(state===null||state===void 0||state.pointerId!==event.pointerId)return;dragTo(event.clientY,state.grab)};',
  'const endDrag=(event)=>{const state=dragRef.current;if(state===null||state===void 0||state.pointerId!==event.pointerId)return;dragRef.current=null;const element=trackRef.current;if(element!==null&&element.hasPointerCapture(event.pointerId))element.releasePointerCapture(event.pointerId)};',
  'const parts=[];',
  'parts.push((0,react_jsx_runtime.jsx)(`div`,{key:`track`,style:{position:`absolute`,left:`3px`,top:`0`,width:`2px`,height:`100%`,borderRadius:`1px`,background:`var(--dsw-alias-border-l4)`,opacity:.55,pointerEvents:`none`}}));',
  'parts.push((0,react_jsx_runtime.jsx)(`div`,{key:`thumb`,style:{position:`absolute`,left:`2px`,top:geometry.thumbTop+`px`,width:`4px`,height:geometry.thumbHeight+`px`,borderRadius:`2px`,background:`var(--dsw-alias-label-tertiary)`,opacity:.75,pointerEvents:`none`}}));',
  'if(geometry.showReading)parts.push((0,react_jsx_runtime.jsx)(`div`,{key:`reading`,style:{position:`absolute`,left:`0`,top:geometry.readingTop+`px`,width:`8px`,height:`1px`,background:`var(--dsw-alias-label-primary)`,opacity:.5,pointerEvents:`none`}}));',
  'return(0,react_jsx_runtime.jsx)(`div`,{style:{position:`absolute`,left:`0`,top:`0`,bottom:`0`,width:`8px`,zIndex:2,pointerEvents:`none`},children:geometry.overflow?(0,react_jsx_runtime.jsxs)(`div`,{ref:trackRef,role:`scrollbar`,"aria-label":`轮次导航滚动条`,"aria-orientation":`vertical`,style:{position:`absolute`,inset:`0`,cursor:`pointer`,touchAction:`none`,pointerEvents:`auto`},onPointerDown,onPointerMove,onPointerUp:endDrag,onPointerCancel:endDrag,children:parts}):null})}',
].join('')

/** Arc the rail receives the new element as its first nav child. */
const RAIL_ANCHOR = 'function TurnNavigatorRail({items,activeTurn,busyTurn,onNavigate,positionRatio,t},ref){'
const CHILDREN_ANCHOR = 'children:[positionRatio===void 0||positionRatio===null?null:'
const CHILDREN_AFTER = 'children:[(0,react_jsx_runtime.jsx)(RailMiniScrollbar,{virtualizer,positionRatio},`rail-mini`),positionRatio===void 0||positionRatio===null?null:'

/** Apply this patch's edits to the baseline client bundle. */
export function patchedClient(baseline) {
  if (baseline.includes('RailMiniScrollbar')) throw new Error('baseline already carries the scrollbar patch')
  let next = replaceOnce(baseline, RAIL_ANCHOR, GEOMETRY_SOURCE + COMPONENT_SOURCE + RAIL_ANCHOR, 'rail component')
  next = replaceOnce(next, CHILDREN_ANCHOR, CHILDREN_AFTER, 'rail nav children')
  return next
}

function main() {
  const dryRun = process.argv.includes('--dry-run')
  if (!existsSync(BASELINE_CLIENT)) throw new Error(`missing baseline: ${BASELINE_CLIENT}`)
  const baseline = readFileSync(BASELINE_CLIENT, 'utf8')
  const patched = patchedClient(baseline)
  const host = readFileSync(BASELINE_HOST, 'utf8')
  console.log(JSON.stringify({
    clientBaselineBytes: Buffer.byteLength(baseline, 'utf8'),
    clientPatchedBytes: Buffer.byteLength(patched, 'utf8'),
    hostBytes: Buffer.byteLength(host, 'utf8'),
    clientTarget: CLIENT_TARGET,
    hostTarget: HOST_TARGET,
  }, null, 2))
  if (dryRun) {
    console.log('dry run: nothing written')
    return
  }
  writeFileSync(CLIENT_TARGET, patched, 'utf8')
  writeFileSync(HOST_TARGET, host, 'utf8')
  console.log('applied: patched bundles written to app.asar.unpacked; restart DSH to load them')
}

if (process.argv[1] !== undefined && fileURLToPath(import.meta.url) === process.argv[1]) main()
