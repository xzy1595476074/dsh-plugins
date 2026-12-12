// Headless smoke test: fake React + fake DOM driving the real client.js bundle.
// Run with: node test/smoke.cjs
// Headless smoke test for subagent-board 1.0.6: fake React + fake DOM.
// Exercises the real client.js bundle: chain render, level menu, columns,
// row menu, counts, navigation callbacks and Escape close.

const fs = require('fs')
const path = require('path')

const FILE = path.join(__dirname, '..', 'client.js')

// ---------- fake DOM ----------
class Node {}
class El extends Node {
  constructor(tag) {
    super()
    this.tagName = tag
    this.children = []
    this.props = {}
    this.className = ''
    this.text = ''
    this.dataset = {}
  }
  appendChild(child) {
    if (child === null || child === undefined) return child
    this.children.push(child)
    return child
  }
  getBoundingClientRect() {
    return { left: 640, top: 12, right: 740, bottom: 40, width: 100, height: 28 }
  }
  contains(node) {
    if (node === this) return true
    return this.children.some(child => child?.contains?.(node))
  }
  addEventListener() {}
  removeEventListener() {}
  get textContent() {
    return this.text + this.children.map(child => (typeof child === 'string' ? child : child.textContent)).join('')
  }
  set textContent(value) {
    this.text = String(value)
  }
}

const listeners = { pointerdown: [], keydown: [] }
const document = {
  head: new El('head'),
  body: new El('body'),
  createElement: tag => new El(tag),
  addEventListener: (type, fn) => { (listeners[type] || (listeners[type] = [])).push(fn) },
  removeEventListener: (type, fn) => { listeners[type] = (listeners[type] || []).filter(item => item !== fn) },
}
const window = { innerWidth: 1280, innerHeight: 900 }
globalThis.document = document
globalThis.window = window
globalThis.Node = Node

function dispatch(type, target) {
  const event = { target, key: type === 'keydown' ? 'Escape' : undefined, preventDefault() {}, stopPropagation() {} }
  for (const fn of (listeners[type] || []).slice()) fn(event)
}

// ---------- fake React ----------
const instances = new Map()
let current = null
let effectQueue = []
let rendering = false
let renderRoot = null

function Fragment(props) { return props.children }

function createElement(type, props, ...children) {
  const flat = []
  const push = value => {
    if (value === null || value === undefined || value === false || value === true) return
    if (Array.isArray(value)) { value.forEach(push); return }
    flat.push(value)
  }
  children.forEach(push)
  return { type, props: props || {}, children: flat }
}

function createPortal(children, container) {
  return { portal: true, children: Array.isArray(children) ? children : [children], container }
}

function instanceAt(key) {
  if (!instances.has(key)) instances.set(key, { hooks: [], cursor: 0 })
  return instances.get(key)
}

function depsChanged(previous, next) {
  if (previous === undefined) return true
  if (previous.length !== next.length) return true
  return previous.some((value, index) => !Object.is(value, next[index]))
}

const React = {
  createElement,
  Fragment,
  useState(initial) {
    const inst = current
    const index = inst.cursor++
    if (!(index in inst.hooks)) inst.hooks[index] = typeof initial === 'function' ? initial() : initial
    const set = value => {
      inst.hooks[index] = typeof value === 'function' ? value(inst.hooks[index]) : value
      scheduleRender()
    }
    return [inst.hooks[index], set]
  },
  useEffect(fn, deps) {
    const inst = current
    const index = inst.cursor++
    const previous = inst.hooks[index]
    if (previous === undefined || depsChanged(previous.deps, deps)) {
      effectQueue.push({ inst, index, fn, cleanup: previous?.cleanup })
    }
  },
  useMemo(fn, deps) {
    const inst = current
    const index = inst.cursor++
    const previous = inst.hooks[index]
    if (previous === undefined || depsChanged(previous.deps, deps)) {
      const value = fn()
      inst.hooks[index] = { deps, value }
      return value
    }
    return previous.value
  },
  useRef(initial) {
    const inst = current
    const index = inst.cursor++
    if (inst.hooks[index] === undefined) inst.hooks[index] = { current: initial }
    return inst.hooks[index]
  },
}

function runEffects() {
  const queue = effectQueue
  effectQueue = []
  for (const item of queue) {
    if (typeof item.cleanup === 'function') item.cleanup()
    const cleanup = item.fn()
    item.inst.hooks[item.index] = { deps: [Symbol('ran')], cleanup: typeof cleanup === 'function' ? cleanup : undefined }
  }
}

function renderNode(vnode, key) {
  if (vnode === null || vnode === undefined) return null
  if (typeof vnode === 'string' || typeof vnode === 'number') return String(vnode)
  if (vnode.portal === true) {
    const holder = new El('portal')
    for (const child of vnode.children) {
      const rendered = renderNode(child, key + 'p')
      if (rendered !== null) holder.appendChild(rendered)
    }
    return holder
  }
  if (Array.isArray(vnode)) {
    const holder = new El('fragment')
    vnode.forEach((child, index) => {
      const rendered = renderNode(child, key + '.' + index)
      if (rendered !== null) holder.appendChild(rendered)
    })
    return holder
  }
  if (vnode.type === Fragment) {
    const holder = new El('fragment')
    vnode.children.forEach((child, index) => {
      const rendered = renderNode(child, key + '.' + index)
      if (rendered !== null) holder.appendChild(rendered)
    })
    return holder
  }
  if (typeof vnode.type === 'function') {
    const inst = instanceAt(key)
    inst.cursor = 0
    const previous = current
    current = inst
    let output
    try { output = vnode.type(vnode.props) } finally { current = previous }
    const holder = new El('component')
    if (output !== null && output !== undefined) {
      const rendered = renderNode(output, key + '/')
      if (rendered !== null) holder.appendChild(rendered)
    }
    return holder
  }
  const element = new El(vnode.type)
  element.props = vnode.props
  if (vnode.props.className) element.className = vnode.props.className
  for (const name of Object.keys(vnode.props)) {
    if (name.startsWith('data-')) element.dataset[name.slice(5)] = vnode.props[name]
  }
  if (vnode.props.ref) vnode.props.ref.current = element
  vnode.children.forEach((child, index) => {
    const rendered = renderNode(child, key + ':' + index)
    if (rendered !== null) element.appendChild(rendered)
  })
  return element
}

function scheduleRender() {
  if (rendering) { renderRoot.pending = true; return }
  renderAll()
}

function renderAll() {
  rendering = true
  document.body.children = []
  effectQueue = []
  const tree = renderNode(createElement(renderRoot.component, renderRoot.props), 'root')
  document.body.appendChild(tree)
  rendering = false
  runEffects()
  if (renderRoot.pending === true) {
    renderRoot.pending = false
    renderAll()
  }
}

function boot(component, props) {
  renderRoot = { component, props, pending: false }
  renderAll()
}

function walk(node, out) {
  if (node === null || node === undefined) return out
  if (typeof node === 'string') { out.push(node); return out }
  if (node instanceof El) {
    out.push(node)
    for (const child of node.children) walk(child, out)
  }
  return out
}

const all = () => walk(document.body, []).filter(node => node instanceof El)
const byClass = name => all().filter(node => node.className.split(/\s+/).includes(name))
const textOf = node => (node instanceof El ? node.textContent : String(node))
const texts = () => {
  const bodyText = document.body.textContent
  return bodyText
}
const click = element => {
  const handler = element?.props?.onClick
  if (typeof handler !== 'function') throw new Error('no onClick on ' + element?.className)
  handler({ preventDefault() {}, stopPropagation() {}, currentTarget: element, target: element })
}
const menuItems = () => byClass('sbb-submenu-item')

function assert(condition, message) {
  if (!condition) {
    console.error('FAIL:', message)
    console.error('BODY TEXT:', texts())
    process.exit(1)
  }
  console.log('ok -', message)
}

// ---------- fixture ----------
const summaries = {
  root: { id: 'root', title: '项目A', origin: 'root' },
}
const catalogRoot = []
for (let index = 0; index < 3; index++) {
  const id = 'run' + index
  summaries[id] = { id, title: 'run' + index, origin: 'subagent', parentId: 'root', running: true }
  catalogRoot.push({ id, name: 'r' + index, label: '任务 R' + index, mode: 'continuable', status: 'running' })
}
for (let index = 0; index < 8; index++) {
  const id = 'done' + index
  summaries[id] = { id, title: 'done' + index, origin: 'subagent', parentId: 'root', running: false }
  catalogRoot.push({ id, name: 'd' + index, label: '任务 D' + index, mode: 'continuable', status: 'completed' })
}
summaries.run0 = { ...summaries.run0, projectionValues: {} }
// run0 has one running and one settled child of its own
for (const [id, status, running] of [['sub1', 'running', true], ['sub2', 'completed', false]]) {
  summaries[id] = { id, title: id, origin: 'subagent', parentId: 'run0', running, projectionValues: { subagentTiming: { lastTurnCompleted: status !== 'running' } } }
}

const projections = {
  root: { state: 'ready', values: { subagentCatalog: catalogRoot } },
  run0: { state: 'ready', values: { subagentCatalog: [
    { id: 'sub1', name: 's1', label: '子任务一', mode: 'continuable', status: 'running' },
    { id: 'sub2', name: 's2', label: '子任务二', mode: 'continuable', status: 'completed' },
  ] } },
}
// One running grandchild so the in-menu tree has two levels to indent.
summaries.sub3 = {
  id: 'sub3', title: 'sub3', origin: 'subagent', parentId: 'sub1', running: true,
  projectionValues: { subagentTiming: { lastTurnCompleted: false } },
}
projections.sub1 = { state: 'ready', values: { subagentCatalog: [
  { id: 'sub3', name: 's3', label: '孙任务', mode: 'continuable', status: 'running' },
] } }
const store = { projectionsBySession: projections, byId: summaries }
const statuses = new Map()

const calls = []
const actions = {
  openChildSession: address => calls.push(['openChild', address]),
  refreshSession: id => calls.push(['refresh', id]),
  openSession: id => calls.push(['openSession', id]),
}

// ---------- load the real bundle ----------
const code = fs.readFileSync(FILE, 'utf8')
let definition = null
const fakeWindow = {
  __ModuleLoader__: { load: value => { definition = value } },
  localStorage: {
    store: {},
    getItem(key) { return this.store[key] === undefined ? null : this.store[key] },
    setItem(key, value) { this.store[key] = String(value) },
  },
}
new Function('window', code)(fakeWindow)
const factory = definition.factory
const moduleExports = factory(name => {
  if (name === 'react') return React
  if (name === 'react-dom') return { createPortal }
  throw new Error('unexpected require ' + name)
})

let registered = null
const ctx = {
  effect: fn => { fn() },
  locale: { register: () => {} },
  get: () => undefined,
  slots: {
    inject: (_name, callback) => callback(),
    register: (_options, component) => { registered = component },
  },
  uiWorkspace: { openSession: id => calls.push(['ui.openSession', id]) },
  sessions: { refreshProjections: () => Promise.resolve(), list: { getSnapshot: () => ({}) } },
}
moduleExports.apply(ctx)
assert(typeof registered === 'function', 'client bundle registers a header component')

const dict = {
  count: '{count} 个子智能体',
  'menu.open': '进入对话',
  'menu.children': '子智能体 {count}',
  'menu.inactive': '不活跃 {count}',
  'menu.aria': '{label} 的操作',
  'chain.mode.toMenu': '链段点击：改为弹菜单',
  'chain.mode.toColumns': '链段点击：改为展开列表',
  'chain.mode.title': '切换链段点击方式',
  'tree.head': '子智能体',
  'tree.back': '返回菜单',
  'tree.empty': '没有正在运行的子智能体',
  'chain.root': '主智能体',
  'chain.aria': '智能体层级导航',
  'column.empty': '没有子智能体',
  'column.loading': '正在读取…',
  'open.session': '打开会话',
  'mode.oneShot': '一次性',
  'mode.continuable': '可继续',
  'mode.unknown': '未知模式',
  'mode.external': '外部',
  'status.running': '进行中',
  'status.completed': '已完成',
  'status.aborted': '已停止',
  'status.failed': '异常结束',
  'status.idle': '未运行',
  'status.external': '外部执行',
  'tokens.plain': '{value} tok',
  'tokens.k': '{value}k tok',
  'tokens.m': '{value}M tok',
  'duration.s': '{seconds} 秒',
  'duration.ms': '{minutes} 分 {seconds} 秒',
  'duration.hm': '{hours} 时 {minutes} 分',
  'load.error': '读取子智能体目录失败',
  'retry': '重试',
}
const t = (key, params) => {
  let value = dict[key] === undefined ? key : dict[key]
  for (const [name, replacement] of Object.entries(params || {})) {
    value = value.split('{' + name + '}').join(String(replacement))
  }
  return value
}
const props = sessionId => ({
  sessionId,
  t,
  useSessions: selector => selector(store),
  useSessionStatus: selector => selector(statuses),
})

// ---------- root session ----------
boot(registered, props('root'))
assert(byClass('sbb-trigger').length === 0, 'no count trigger is rendered')
assert(!texts().includes('11 个子智能体'), 'header does not show a total subagent count')
assert(byClass('sbb-chain-seg').length === 1, 'root session shows only its own level')
assert(textOf(byClass('sbb-chain-seg')[0]).includes('主智能体'), 'first segment carries the main-agent label')

// ---------- default: chain click expands the running column ----------
click(byClass('sbb-chain-seg')[0])
assert(byClass('sbb-column').length === 1, 'chain click expands the running column directly')
assert(byClass('sbb-submenu').length === 0, 'chain click does not open a menu in column mode')
assert(byClass('sbb-column-row').length === 3, 'running column lists only running children')
assert(textOf(byClass('sbb-column-count')[0]) === '3 个子智能体', 'column head keeps its own count')

// row menu inside the column
click(byClass('sbb-column-main')[0])
let items = menuItems()
assert(items.length === 3, 'row carries the three-item menu')
assert(textOf(items[0]) === '进入对话', 'first item opens the conversation')
assert(items[0].props.disabled === false, 'row conversation can be opened')
assert(textOf(items[1]) === '子智能体 1', 'row menu counts its running children')
assert(textOf(items[2]) === '不活跃 1', 'row menu counts its settled children')

// the running item grows an indented tree inside the same menu
click(items[1])
const treeRows = byClass('sbb-tree-row')
assert(treeRows.length === 2, 'children item shows the running subtree two levels deep')
assert(byClass('sbb-submenu').length === 1, 'tree stays inside the same menu')
assert(textOf(treeRows[0]).includes('子任务一'), 'tree lists the direct child first')
assert(textOf(treeRows[1]).includes('孙任务'), 'tree nests the next level after it')
click(treeRows[0])
assert(calls.some(call => call[0] === 'ui.openSession' && call[1].childSessionId === 'sub1'), 'tree row opens its own conversation')

// back returns to the three-item menu, then inactive opens its own layer
click(byClass('sbb-chain-seg')[0])
click(byClass('sbb-column-main')[0])
items = menuItems()
click(items[1])
assert(byClass('sbb-tree-row').length === 2, 'tree opens again')
click(byClass('sbb-submenu-back')[0])
assert(menuItems().length === 3, 'back returns to the three-item menu')
click(menuItems()[2])
assert(byClass('sbb-column').length === 2, 'inactive opens a separate layer')
assert(byClass('sbb-submenu').length === 0, 'inactive layer closes the menu')

// arrow on a row opens that conversation directly
click(byClass('sbb-chain-seg')[0])
const arrow = byClass('sbb-column-open')[0]
click(arrow)
assert(calls.some(call => call[0] === 'ui.openSession' && call[1].childSessionId === 'run0'), 'row arrow opens the child conversation')

// Escape closes the column layer
click(byClass('sbb-chain-seg')[0])
dispatch('keydown', document.body)
assert(byClass('sbb-column').length === 0, 'Escape closes the column layer')

// ---------- menu mode via the column-head switch ----------
boot(registered, props('root'))
click(byClass('sbb-chain-seg')[0])
assert(byClass('sbb-column').length === 1, 'column opens before the switch')
click(byClass('sbb-column-mode')[0])
assert(fakeWindow.localStorage.getItem('dsh.subagent-board.chainClick') === 'menu', 'switch is remembered')
assert(byClass('sbb-column').length === 0, 'switch closes the column layer')
click(byClass('sbb-chain-seg')[0])
items = menuItems()
assert(items.length === 4, 'menu mode shows the three items plus the switch')
assert(textOf(items[3]) === '链段点击：改为展开列表', 'switch names the other behavior')
click(menuItems()[3])
assert(fakeWindow.localStorage.getItem('dsh.subagent-board.chainClick') === 'columns', 'switching back is remembered')
click(byClass('sbb-chain-seg')[0])
assert(byClass('sbb-column').length === 1, 'next chain click expands the column again')

// ---------- subagent session ----------
boot(registered, props('run0'))
const segments = byClass('sbb-chain-seg')
assert(segments.length === 2, 'subagent session shows root and its own level')
assert(textOf(segments[0]).includes('项目A'), 'root segment shows the main conversation')
click(segments[0])
assert(byClass('sbb-column').length === 1, 'root segment expands its running column')
click(byClass('sbb-column-title')[0])
assert(calls.some(call => call[0] === 'ui.openSession' && call[1] === 'root'), 'column head opens the main conversation')

// outside click closes the open layer
boot(registered, props('root'))
click(byClass('sbb-chain-seg')[0])
assert(byClass('sbb-column').length === 1, 'column opens again')
dispatch('pointerdown', document.body)
assert(byClass('sbb-column').length === 0, 'outside pointer closes the column layer')

console.log('\nALL PASS')
