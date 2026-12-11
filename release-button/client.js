/**
 * Browser half of the release button: a "发布" tab inside the Plugins settings section.
 *
 * The flow is deliberately two steps — check first, then publish with the versions typed in.
 * Nothing here talks to git; every action goes through the Host routes.
 */
window.__ModuleLoader__.load({
  id: '@local/release-button',
  factory (require) {
    const React = require('react')
    const h = React.createElement

    const NS = 'release-button'

    const EN = {
      'tab': 'Release',
      'title': 'Release the plugin repository',
      'intro': 'Check the work tree, review what will go out, then publish. Publishing commits the code, pushes it, rebuilds the market index, pushes that, and waits for the published index to list the new versions.',
      'repo': 'Repository',
      'branch': 'Branch',
      'ahead': 'ahead',
      'behind': 'behind',
      'check': 'Check',
      'checking': 'Checking…',
      'publish': 'Publish',
      'publishing': 'Publishing…',
      'confirm': 'Click again to publish',
      'files': 'Changed files',
      'noChanges': 'Nothing to release: the work tree is clean.',
      'problems': 'Problems',
      'clear': 'No problems found.',
      'versions': 'Versions to publish',
      'current': 'current',
      'next': 'new',
      'none': 'No plugin directory has changes.',
      'progress': 'Progress',
      'log': 'Log',
      'idle': 'Not checked yet.',
      'passed': 'Check passed.',
      'failed': 'Check failed.',
      'done': 'Published.',
      'failedPublish': 'Publish stopped.',
      'refresh': 'Refresh',
      'hintEmpty': 'Change a plugin, then check again.',
      'updatesTab': 'Updates',
      'updatesTitle': 'Installed plugins vs the published index',
      'updatesIntro': 'Each row compares the version installed in this profile with the newest one the published index lists. Install or update goes straight through the plugin manager; a directory install is replaced by the indexed commit.',
      'refresh': 'Refresh',
      'plugin': 'Plugin',
      'installed': 'installed',
      'online': 'index',
      'notInstalled': 'not installed',
      'install': 'Install',
      'update': 'Update',
      'confirmReplace': 'Replace the link?',
      'current': 'up to date',
      'selfBlocked': 'Update this one from the plugin page: replacing it would unload this panel.',
      'updating': 'Working…',
      'updatesFailed': 'Could not read the index.',
      'linkWarning': 'This copy is a directory install. Updating replaces it with the indexed commit, so local edits stop tracking.',
    }

    const ZH = {
      'tab': '发布',
      'title': '发布插件仓库',
      'intro': '先检查工作区、确认这次要发什么，再点发布。发布会提交代码、推送、重建市场索引、推送索引，并等线上索引列出新版本。',
      'repo': '仓库',
      'branch': '分支',
      'ahead': '领先',
      'behind': '落后',
      'check': '检查',
      'checking': '检查中…',
      'publish': '发布',
      'publishing': '发布中…',
      'confirm': '再点一次确认发布',
      'files': '改动文件',
      'noChanges': '没有可发布的改动，工作区是干净的。',
      'problems': '问题',
      'clear': '没有发现问题。',
      'versions': '要发布的版本号',
      'current': '当前',
      'next': '改为',
      'none': '没有插件目录有改动。',
      'progress': '进度',
      'log': '日志',
      'idle': '还没检查。',
      'passed': '检查通过。',
      'failed': '检查未通过。',
      'done': '发布完成。',
      'failedPublish': '发布中断。',
      'refresh': '刷新',
      'hintEmpty': '改完插件后再检查一次。',
      'updatesTab': '更新',
      'updatesTitle': '已装插件与线上索引',
      'updatesIntro': '逐行比较本机安装的版本与线上索引里的最新版本。安装和更新都直接走插件管理器；目录安装的副本会被替换成索引里的提交。',
      'refresh': '刷新',
      'plugin': '插件',
      'installed': '已装',
      'online': '线上',
      'notInstalled': '未安装',
      'install': '安装',
      'update': '更新',
      'confirmReplace': '替换目录安装？',
      'current': '已是最新',
      'selfBlocked': '这个要在插件页手动更新：替换它会把本面板一起卸载。',
      'updating': '处理中…',
      'updatesFailed': '读取索引失败。',
      'linkWarning': '这个副本是目录安装。更新会替换成索引里的提交，本地改动就不再自动生效。',
    }

    const CSS = `
      .rb-root { display: flex; flex-direction: column; gap: 14px; padding: 4px 2px 24px; font-size: 13px; color: var(--dsw-alias-label-primary); }
      .rb-head h2 { margin: 0 0 4px; font-size: 15px; font-weight: 600; }
      .rb-head p { margin: 0; font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-secondary); }
      .rb-meta { display: flex; flex-wrap: wrap; gap: 6px 14px; font-size: 12px; color: var(--dsw-alias-label-secondary); }
      .rb-meta code { font-family: var(--dsw-font-mono, ui-monospace, monospace); color: var(--dsw-alias-label-primary); }
      .rb-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
      .rb-btn { box-sizing: border-box; height: 28px; padding: 0 12px; border: 0.5px solid var(--dsw-alias-border-l1); border-radius: 8px; background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); font: inherit; cursor: pointer; }
      .rb-btn:hover:not([disabled]) { background: var(--dsw-alias-bg-layer-2); }
      .rb-btn[disabled] { opacity: .45; cursor: not-allowed; }
      .rb-btn-primary { background: var(--dsw-alias-brand-primary); border-color: transparent; color: var(--dsw-alias-brand-contrast, #fff); }
      .rb-btn-primary:hover:not([disabled]) { filter: brightness(1.05); background: var(--dsw-alias-brand-primary); }
      .rb-btn-danger { border-color: var(--dsw-alias-state-warning-primary, #b26a00); color: var(--dsw-alias-state-warning-primary, #b26a00); }
      .rb-hint { font-size: 12px; color: var(--dsw-alias-label-secondary); }
      .rb-hint-ok { color: var(--dsw-alias-state-success-primary, #2c7a3f); }
      .rb-hint-bad { color: var(--dsw-alias-state-error-primary, #b42318); }
      .rb-card { border: 0.5px solid var(--dsw-alias-border-l1); border-radius: 10px; padding: 10px 12px; background: var(--dsw-alias-bg-layer-1); display: flex; flex-direction: column; gap: 8px; }
      .rb-card h3 { margin: 0; font-size: 12px; font-weight: 600; color: var(--dsw-alias-label-secondary); letter-spacing: .02em; }
      .rb-list { margin: 0; padding-left: 16px; font-size: 12px; line-height: 20px; }
      .rb-list code { font-family: var(--dsw-font-mono, ui-monospace, monospace); }
      .rb-problem { color: var(--dsw-alias-state-error-primary, #b42318); }
      .rb-table { width: 100%; border-collapse: collapse; font-size: 12px; }
      .rb-table th { text-align: left; font-weight: 500; color: var(--dsw-alias-label-secondary); padding: 4px 6px 6px 0; }
      .rb-table td { padding: 4px 6px 4px 0; vertical-align: middle; }
      .rb-table input { box-sizing: border-box; width: 108px; height: 26px; padding: 0 8px; border: 0.5px solid var(--dsw-alias-border-l1); border-radius: 6px; background: var(--dsw-alias-bg-base, var(--dsw-alias-bg-layer-1)); color: inherit; font: inherit; }
      .rb-steps { display: flex; flex-direction: column; gap: 6px; }
      .rb-step { display: flex; align-items: baseline; gap: 8px; font-size: 12px; }
      .rb-dot { flex: none; width: 8px; height: 8px; border-radius: 50%; background: var(--dsw-alias-border-l1); margin-top: 4px; }
      .rb-dot-running { background: var(--dsw-alias-brand-primary); }
      .rb-dot-done { background: var(--dsw-alias-state-success-primary, #2c7a3f); }
      .rb-dot-fail { background: var(--dsw-alias-state-error-primary, #b42318); }
      .rb-dot-warn { background: var(--dsw-alias-state-warning-primary, #b26a00); }
      .rb-detail { color: var(--dsw-alias-label-secondary); }
      .rb-log { margin: 0; padding: 8px 10px; max-height: 200px; overflow: auto; border-radius: 8px; background: var(--dsw-alias-bg-layer-2); font-family: var(--dsw-font-mono, ui-monospace, monospace); font-size: 11px; line-height: 16px; white-space: pre-wrap; word-break: break-all; }
    `

    /** JSON call against one Host route. */
    async function call (path, body) {
      const init = body === undefined ? {} : {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      }
      const response = await window.fetch(path, init)
      const text = await response.text()
      try {
        return JSON.parse(text)
      } catch {
        return { ok: false, message: `响应不是 JSON（HTTP ${response.status}）` }
      }
    }

    function ReleasePanel (props) {
      const t = typeof props.t === 'function' ? props.t : key => key
      const [status, setStatus] = React.useState(null)
      const [report, setReport] = React.useState(null)
      const [versions, setVersions] = React.useState({})
      const [busy, setBusy] = React.useState('')
      const [progress, setProgress] = React.useState(null)
      const [confirming, setConfirming] = React.useState(false)
      const [message, setMessage] = React.useState('')

      React.useEffect(() => {
        void refresh()
      }, [])

      React.useEffect(() => {
        if (progress === null || progress.running !== true) return undefined
        const timer = window.setInterval(() => { void poll() }, 1000)
        return () => window.clearInterval(timer)
      }, [progress])

      async function refresh () {
        const answer = await call('/api/release/status')
        if (answer.ok) {
          setStatus(answer)
          setVersions(current => {
            const next = { ...current }
            for (const plugin of answer.plugins) {
              if (next[plugin.dir] === undefined) next[plugin.dir] = plugin.version
            }
            return next
          })
        } else {
          setMessage(answer.message ?? '读取仓库失败')
        }
      }

      async function poll () {
        const answer = await call('/api/release/progress')
        if (answer.ok) setProgress(answer.progress)
      }

      async function check () {
        setBusy('check')
        setMessage('')
        setConfirming(false)
        try {
          const answer = await call('/api/release/check', {})
          if (!answer.ok) {
            setMessage(answer.message ?? '检查失败')
            return
          }
          const next = answer.report
          setReport(next)
          const suggested = {}
          for (const plugin of next.plugins) suggested[plugin.dir] = plugin.next
          setVersions(suggested)
        } finally {
          setBusy('')
        }
      }

      async function publish () {
        if (report === null || report.ok !== true) return
        if (confirming !== true) {
          setConfirming(true)
          return
        }
        setConfirming(false)
        setBusy('publish')
        setMessage('')
        const answer = await call('/api/release/publish', {
          versions,
          message: `Release ${Object.keys(versions).join(', ')}`,
        })
        setBusy('')
        if (!answer.ok) {
          setMessage(answer.message ?? '发布启动失败')
          return
        }
        setProgress({ running: true, phase: 'publish', steps: [], log: [] })
        void poll()
      }

      const ready = report !== null && report.ok === true
      const steps = progress?.steps ?? []
      const log = progress?.log ?? []
      const phase = progress?.phase ?? 'idle'

      return h('section', { className: 'rb-root' }, [
        h('style', { key: 'css' }, CSS),
        h('div', { key: 'head', className: 'rb-head' }, [
          h('h2', { key: 't' }, t('title')),
          h('p', { key: 'i' }, t('intro')),
        ]),
        status === null
          ? h('div', { key: 'meta', className: 'rb-meta' }, '…')
          : h('div', { key: 'meta', className: 'rb-meta' }, [
            h('span', { key: 'repo' }, t('repo') + '：', h('code', null, status.repoPath)),
            h('span', { key: 'branch' }, t('branch') + '：', h('code', null, status.branch)),
            h('span', { key: 'ahead' }, `${t('ahead')} ${status.ahead} / ${t('behind')} ${status.behind}`),
          ]),
        h('div', { key: 'row', className: 'rb-row' }, [
          h('button', {
            key: 'check',
            type: 'button',
            className: 'rb-btn',
            disabled: busy === 'check' || (progress?.running === true),
            onClick: () => { void check() },
          }, busy === 'check' ? t('checking') : t('check')),
          h('button', {
            key: 'publish',
            type: 'button',
            className: `rb-btn rb-btn-primary${confirming ? ' rb-btn-danger' : ''}`,
            disabled: !ready || busy === 'publish' || progress?.running === true,
            onClick: () => { void publish() },
          }, progress?.running === true ? t('publishing') : (confirming ? t('confirm') : t('publish'))),
          h('span', {
            key: 'hint',
            className: `rb-hint${report === null ? '' : (report.ok ? ' rb-hint-ok' : ' rb-hint-bad')}`,
          }, report === null
            ? t('idle')
            : (report.empty ? t('noChanges') : (report.ok ? t('passed') : `${t('failed')}（${report.problems.length}）`))),
        ]),
        message === '' ? null : h('div', { key: 'msg', className: 'rb-hint rb-hint-bad' }, message),
        report === null ? null : h('div', { key: 'files', className: 'rb-card' }, [
          h('h3', null, `${t('files')}（${report.fileCount}）`),
          report.changed.length === 0
            ? h('div', { className: 'rb-hint' }, t('noChanges'))
            : h('ul', { className: 'rb-list' }, report.changed.slice(0, 40).map(path => h('li', { key: path }, h('code', null, path)))),
        ]),
        report === null ? null : h('div', { key: 'versions', className: 'rb-card' }, [
          h('h3', null, t('versions')),
          report.plugins.length === 0
            ? h('div', { className: 'rb-hint' }, t('none'))
            : h('table', { className: 'rb-table' }, [
              h('thead', { key: 'h' }, h('tr', null, [
                h('th', { key: 'n' }, '插件'),
                h('th', { key: 'c' }, t('current')),
                h('th', { key: 'x' }, t('next')),
              ])),
              h('tbody', { key: 'b' }, report.plugins.map(plugin => h('tr', { key: plugin.dir }, [
                h('td', { key: 'n' }, h('code', null, plugin.name)),
                h('td', { key: 'c' }, plugin.current),
                h('td', { key: 'x' }, h('input', {
                  type: 'text',
                  value: versions[plugin.dir] ?? plugin.next,
                  onChange: (event) => {
                    const value = event.target.value
                    setVersions(current => ({ ...current, [plugin.dir]: value }))
                  },
                })),
              ]))),
            ]),
        ]),
        report === null ? null : h('div', { key: 'problems', className: 'rb-card' }, [
          h('h3', null, t('problems')),
          report.problems.length === 0
            ? h('div', { className: 'rb-hint rb-hint-ok' }, t('clear'))
            : h('ul', { className: 'rb-list' }, report.problems.map((problem, index) => h('li', { key: index, className: 'rb-problem' }, problem))),
          (report.warnings?.length ?? 0) === 0
            ? null
            : h('ul', { className: 'rb-list' }, report.warnings.map((warning, index) => h('li', { key: `w${index}`, className: 'rb-hint' }, warning))),
        ]),
        progress === null ? null : h('div', { key: 'progress', className: 'rb-card' }, [
          h('h3', null, t('progress')),
          h('div', { className: 'rb-steps' }, steps.map(entry => h('div', { key: entry.id, className: 'rb-step' }, [
            h('span', { key: 'd', className: `rb-dot rb-dot-${entry.status}` }),
            h('span', { key: 'l' }, entry.label),
            entry.detail === '' ? null : h('span', { key: 'x', className: 'rb-detail' }, entry.detail),
          ]))),
          h('div', { className: 'rb-hint' }, phase === 'done' ? t('done') : (phase === 'failed' ? t('failedPublish') : '')),
          log.length === 0 ? null : h('pre', { className: 'rb-log' }, log.join('\n')),
        ]),
      ])
    }

    function UpdatesPanel (props) {
      const t = typeof props.t === 'function' ? props.t : key => key
      const [rows, setRows] = React.useState(null)
      const [error, setError] = React.useState('')
      const [busy, setBusy] = React.useState('')
      const [result, setResult] = React.useState({})
      const [confirming, setConfirming] = React.useState('')

      React.useEffect(() => {
        void refresh()
      }, [])

      async function refresh () {
        setError('')
        const answer = await call('/api/release/updates')
        if (answer.ok !== true) {
          setError(answer.message ?? t('updatesFailed'))
          return
        }
        setRows(answer.rows ?? [])
      }

      async function act (row) {
        if (row.self === true || busy !== '') return
        if (row.link === true && confirming !== row.name) {
          setConfirming(row.name)
          return
        }
        setConfirming('')
        setBusy(row.name)
        const answer = await call('/api/release/upgrade', { name: row.name })
        setBusy('')
        setResult(current => ({
          ...current,
          [row.name]: { ok: answer.ok === true, message: answer.message ?? '' },
        }))
        await refresh()
      }

      return h('section', { className: 'rb-root' }, [
        h('style', { key: 'css' }, CSS),
        h('div', { key: 'head', className: 'rb-head' }, [
          h('h2', { key: 't' }, t('updatesTitle')),
          h('p', { key: 'i' }, t('updatesIntro')),
        ]),
        h('div', { key: 'row', className: 'rb-row' }, [
          h('button', { key: 'r', type: 'button', className: 'rb-btn', onClick: () => { void refresh() } }, t('refresh')),
          error === '' ? null : h('span', { key: 'e', className: 'rb-hint rb-hint-bad' }, error),
        ]),
        rows === null
          ? h('div', { key: 'loading', className: 'rb-hint' }, '…')
          : h('div', { key: 'card', className: 'rb-card' }, [
            h('table', { className: 'rb-table' }, [
              h('thead', { key: 'h' }, h('tr', null, [
                h('th', { key: 'p' }, t('plugin')),
                h('th', { key: 'i' }, t('installed')),
                h('th', { key: 'o' }, t('online')),
                h('th', { key: 'a' }, ''),
              ])),
              h('tbody', { key: 'b' }, rows.map(row => {
                const label = typeof row.title === 'string' ? row.title : row.name
                const note = result[row.name]
                const confirmingRow = confirming === row.name
                const action = row.kind === 'current'
                  ? h('span', { className: 'rb-hint rb-hint-ok' }, t('current'))
                  : h('button', {
                    type: 'button',
                    className: `rb-btn${confirmingRow ? ' rb-btn-danger' : ''}`,
                    disabled: row.self === true || busy !== '',
                    title: row.self === true ? t('selfBlocked') : (row.link === true ? t('linkWarning') : ''),
                    onClick: () => { void act(row) },
                  }, busy === row.name
                    ? t('updating')
                    : (confirmingRow ? t('confirmReplace') : (row.kind === 'missing' ? t('install') : t('update'))))
                return h('tr', { key: row.name }, [
                  h('td', { key: 'p' }, h('div', null, h('code', null, row.name)), h('div', { className: 'rb-hint' }, label)),
                  h('td', { key: 'i' }, row.installed ?? t('notInstalled')),
                  h('td', { key: 'o' }, row.latest),
                  h('td', { key: 'a' }, action),
                  note === undefined
                    ? null
                    : h('td', { key: 'n', className: `rb-hint ${note.ok ? 'rb-hint-ok' : 'rb-hint-bad'}` }, note.message),
                  confirmingRow && row.link === true
                    ? h('td', { key: 'w', className: 'rb-hint' }, t('linkWarning'))
                    : null,
                ])
              })),
            ]),
          ]),
      ])
    }

    return {
      inject: ['slots', 'locale'],
      apply (ctx) {
        let t = key => key
        const locale = ctx.get('locale')
        if (locale !== undefined && locale !== null) {
          if (typeof locale.register === 'function') {
            // A reload re-runs apply while the previous dictionary may still be
            // registered; the locale service refuses a duplicate (ns, locale).
            try {
              locale.register(NS, 'en', EN)
              locale.register(NS, 'zh', ZH)
            } catch {
              /* already registered by the previous instance */
            }
          }
          if (typeof locale.bind === 'function') t = locale.bind(NS)
        }
        ctx.slots.inject('settings.plugins.tab', () => ctx.slots.register({
          name: 'settings.plugins.tab',
          id: 'release',
          order: 40,
          label: () => t('tab'),
          locale: NS,
        }, ReleasePanel))
        ctx.slots.inject('settings.plugins.tab', () => ctx.slots.register({
          name: 'settings.plugins.tab',
          id: 'release-updates',
          order: 41,
          label: () => t('updatesTab'),
          locale: NS,
        }, UpdatesPanel))
      },
    }
  },
})
