#!/usr/bin/env node
/**
 * 生成 market/index.json（DSH 插件市场索引，format 1）。
 *
 * 用法：
 *   node scripts/market-index.mjs                 # 用 HEAD 提交作为 source.commit
 *   node scripts/market-index.mjs --commit <sha>  # 指定提交（默认 HEAD）
 *
 * 发版顺序：先提交并推送插件代码，再跑这个脚本，再提交并推送索引。
 * 索引里的 commit 必须是「已经包含这些插件代码」的提交，所以不能和代码改动放在同一个提交里。
 */
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const REPO = 'https://github.com/xzy1595476074/dsh-plugins'
const RAW = 'https://raw.githubusercontent.com/xzy1595476074/dsh-plugins/main'
const AUTHOR = 'xzy1595476074'

/** 展示信息；包名、版本、engines 从各自的 package.json 读，不在这里重复维护。 */
const PLUGINS = [
  {
    dir: 'dsh-cursor-projects',
    title: { en: 'Cursor projects', zh: 'Cursor 项目' },
    description: {
      en: 'Browse local Cursor projects and sessions, and submit durable Cursor CLI tasks from a DSH session.',
      zh: '在 DSH 里浏览本机 Cursor 项目和会话，并把任务提交给 Cursor CLI。',
    },
  },
  {
    dir: 'turn-finish-notifier',
    title: { en: 'Turn finished notifier', zh: '完成通知' },
    description: {
      en: 'Windows toast, taskbar flash, and click-to-open when a turn finishes or the conversation waits on you.',
      zh: '一轮结束或需要你回答时弹 Windows 通知、闪任务栏，点通知回到那个会话。',
    },
  },
  {
    dir: 'provider-usage-widget',
    title: { en: 'API usage widget', zh: 'API 用量浮窗' },
    description: {
      en: 'A floating card showing the selected API provider usage windows, reset times, and local goals.',
      zh: '右下角浮窗显示所选 provider 的官方用量、重置时间和本地目标。',
    },
  },
  {
    dir: 'turn-visibility',
    title: { en: 'Turn visibility', zh: '隐藏单轮对话' },
    description: {
      en: 'Hide one turn in a conversation and show it again later. Presentation only: the log and model context are unchanged.',
      zh: '隐藏某一轮对话，随时恢复。只影响显示，会话日志和模型上下文不变。',
    },
  },
  {
    dir: 'subagent-board',
    title: { en: 'Subagent board', zh: '子智能体面板' },
    description: {
      en: 'Agent chain in the session header: every level opens its own menu, running and settled subagents each get a column, and every state has its color.',
      zh: '会话头部的智能体层级链：点任一级弹出自己的菜单，运行中与已结束的子智能体各自成列，状态用颜色区分。',
    },
  },
  {
    dir: 'top-nav-tabs',
    title: { en: 'Top navigation tabs', zh: '顶部页签导航' },
    description: {
      en: 'One tab row in the conversation header: a workspace picker, the workspace session tabs, and the panel entries as tabs.',
      zh: '把工作区下拉、当前工作区的会话页签、插件与自动化等页面入口收进会话标题栏的一行页签。',
    },
  },
  {
    dir: 'release-button',
    title: { en: 'Release button', zh: '一键发布' },
    description: {
      en: 'A Release tab in the Plugins section: check the work tree, type the versions, then commit, push, rebuild the market index and wait until it is live.',
      zh: '插件页里多一个「发布」页签：检查工作区、手填版本号，然后提交、推送、重建索引并等线上生效。',
    },
  },
  {
    dir: 'goal-anchor',
    title: { en: 'Main goal anchor', zh: '主目标锚点' },
    description: {
      en: 'A floating panel that keeps the approved main goal and up to five subgoals in view. Organizers may request a goal change, but only the user can approve it.',
      zh: '浮窗常驻显示已批准的主目标和最多五条子任务；组织者只能申请改主目标，必须你批准才生效。',
    },
  },
]

function headCommit () {
  const flag = process.argv.indexOf('--commit')
  if (flag !== -1) {
    const given = process.argv[flag + 1]
    if (!given || !/^[0-9a-f]{40}$/u.test(given)) throw new Error('--commit 需要 40 位小写十六进制哈希')
    return given
  }
  return execFileSync('git', ['rev-parse', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).trim()
}

const commit = headCommit()
const publishTimestamp = Math.floor(Date.now() / 1000)

const plugins = PLUGINS.map((entry) => {
  const manifest = JSON.parse(readFileSync(join(ROOT, entry.dir, 'package.json'), 'utf8'))
  const engines = {}
  const dshRange = manifest.engines?.dsh
  if (typeof dshRange === 'string') engines.dsh = dshRange
  return {
    name: manifest.name,
    title: entry.title,
    description: entry.description,
    icon: `${RAW}/${entry.dir}/icon.svg`,
    author: AUTHOR,
    repository: { url: REPO, directory: entry.dir },
    metadata: { keywords: ['dsh', 'deepseek-harness', entry.dir] },
    versions: [
      {
        version: manifest.version,
        publishTimestamp,
        source: { type: 'git', url: REPO, commit, path: entry.dir },
        engines,
      },
    ],
  }
})

const index = {
  format: 1,
  title: { en: 'dsh-plugins by xzy1595476074', zh: '熊先生的 DSH 插件' },
  description: {
    en: 'Personal DeepSeek Harness plugins, installed straight from this repository.',
    zh: '自用的 DeepSeek Harness 插件，直接从本仓库按提交安装。',
  },
  metadata: {},
  plugins,
}

const out = join(ROOT, 'market', 'index.json')
mkdirSync(dirname(out), { recursive: true })
writeFileSync(out, `${JSON.stringify(index, null, 2)}\n`, 'utf8')

console.log(`wrote ${out}`)
console.log(`commit ${commit}, ${plugins.length} plugins`)
for (const plugin of plugins) console.log(`- ${plugin.name}@${plugin.versions[0].version}  path:/${plugin.versions[0].source.path}`)
