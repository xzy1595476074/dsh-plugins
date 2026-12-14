/**
 * Top navigation tabs: one row in the conversation header that carries the
 * workspace picker and the selected workspace's session tabs, replacing the
 * left column's everyday job. The header title and the View tab row are hidden;
 * Trajectory moves to the header's far-right corner, and the left column
 * collapses once per page load. Panel pages keep a slim return strip in the
 * frame's bottom seat so the row is never a dead end.
 */
window.__ModuleLoader__.load({
  id: '@local/top-nav-tabs',
  factory(require) {
    const React = require('react');
    const h = React.createElement;

    const NS = 'topNavTabs';

    const ZH = {
      toggleSidebar: '展开 / 收起侧栏',
      selectWorkspace: '切换工作区',
      workspace: '工作区',
      newSession: '新会话',
      untitled: '未命名会话',
      running: '正在运行',
      backToChat: '返回会话',
      trajectory: '轨迹',
    };

    const EN = {
      toggleSidebar: 'Show or hide the sidebar',
      selectWorkspace: 'Switch workspace',
      workspace: 'Workspace',
      newSession: 'New session',
      untitled: 'Untitled session',
      running: 'Running',
      backToChat: 'Back to chat',
      trajectory: 'Trajectory',
    };

    const CSS = `
      .dnt-root { display: flex; align-items: center; gap: 6px; height: 26px; min-width: 0; max-width: min(66vw, calc(100vw - 460px)); font-size: 12px; color: var(--dsw-alias-label-secondary); }
      .dnt-icon { box-sizing: border-box; display: inline-flex; align-items: center; justify-content: center; width: 26px; height: 26px; flex: none; padding: 0; border: 0; border-radius: 6px; background: transparent; color: inherit; cursor: pointer; }
      .dnt-icon:hover { background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); }
      .dnt-icon:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: -2px; }
      .dnt-ws { box-sizing: border-box; height: 26px; min-width: 108px; max-width: 168px; flex: none; padding: 0 4px; border: 0.5px solid var(--dsw-alias-border-l1); border-radius: 6px; background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-secondary); font: inherit; cursor: pointer; }
      .dnt-ws:hover { color: var(--dsw-alias-label-primary); }
      .dnt-ws option { background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); }
      .dnt-sep { width: 1px; height: 15px; flex: none; background: var(--dsw-alias-border-l1); }
      .dnt-tabs { display: flex; align-items: center; box-sizing: border-box; height: 26px; gap: 4px; flex: 0 1 auto; min-width: 0; overflow-x: auto; overflow-y: hidden; }
      .dnt-tabs::-webkit-scrollbar { height: 4px; }
      .dnt-tabs::-webkit-scrollbar-button { width: 0; height: 0; display: none; }
      .dnt-tabs::-webkit-scrollbar-track { background: transparent; }
      .dnt-tabs::-webkit-scrollbar-thumb { border-radius: 2px; background: var(--dsw-alias-border-l2); }
      .dnt-tabs::-webkit-scrollbar-thumb:hover { background: var(--dsw-alias-state-idle-primary); }
      .dnt-tab { box-sizing: border-box; display: inline-flex; align-items: center; gap: 6px; height: 22px; max-width: 180px; flex: none; padding: 0 9px; border: 0.5px solid transparent; border-radius: 8px; background: transparent; color: inherit; font: inherit; cursor: pointer; white-space: nowrap; }
      .dnt-tab:hover { background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); }
      .dnt-tab[data-active] { background: var(--dsw-alias-bg-layer-1); border-color: var(--dsw-alias-border-l1); color: var(--dsw-alias-label-primary); }
      .dnt-tab:focus-visible, .dnt-entry:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: -2px; }
      .dnt-tab-title { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
      .dnt-spin { box-sizing: border-box; width: 10px; height: 10px; flex: none; border-radius: 50%; border: 1.5px solid var(--dsw-alias-border-l2); border-top-color: var(--dsw-alias-brand-primary); animation: dnt-spin 0.9s linear infinite; }
      @keyframes dnt-spin { to { transform: rotate(360deg); } }
      @media (prefers-reduced-motion: reduce) { .dnt-spin { animation-duration: 2.4s; } }
      .dnt-entries { display: flex; align-items: center; gap: 2px; flex: none; margin-left: auto; overflow: hidden; }
      .dnt-entry { display: inline-flex; align-items: center; height: 26px; flex: none; padding: 0 9px; border: 0.5px solid transparent; border-radius: 8px; background: transparent; color: inherit; font: inherit; cursor: pointer; white-space: nowrap; }
      .dnt-entry:hover { background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); }
      .dnt-entry[data-active] { background: var(--dsw-alias-bg-layer-1); border-color: var(--dsw-alias-border-l1); color: var(--dsw-alias-label-primary); }
      .dnt-bottom { display: flex; align-items: center; gap: 8px; height: 36px; padding: 0 14px; background: var(--dsw-alias-bg-base); border-top: 0.5px solid var(--dsw-alias-border-l3); font-size: 12px; color: var(--dsw-alias-label-secondary); }
      .dnt-error { max-width: 60vw; overflow: hidden; font-size: 12px; color: var(--dsw-alias-state-error-primary); text-overflow: ellipsis; white-space: nowrap; }
      .dnt-corner { color: var(--dsw-alias-label-tertiary); }
      .dnt-corner[data-active] { background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); }
      /* The active session tab states which session is open, so the header title is redundant. */
      div:has(> [data-conversation-header-corner]) > div > nav { display: none; }
      /* Mode / subagents / jobs sit at the right edge instead of queueing behind the tabs. */
      div:has(> [data-conversation-header-corner]) > div:first-child { mask-image: none; }
      div:has(> [data-conversation-header-corner]) > div:first-child > div:last-child { margin-left: auto; }
      /* The View tabs move out of the header row; the corner control owns Trajectory. */
      div:has(> [data-conversation-tabs]) { display: none; }
      header:has([data-conversation-tabs]) { min-height: 0; padding-bottom: 10px; }
    `;

    /** Keeps one failing component from blanking its seat, and reports why. */
    class Boundary extends React.Component {
      constructor(props) {
        super(props);
        this.state = { error: null };
      }

      static getDerivedStateFromError(error) {
        return { error };
      }

      componentDidCatch(error) {
        try { console.error('[top-nav-tabs]', error); } catch (problem) { /* no console */ }
      }

      render() {
        const error = this.state.error;
        if (error) {
          const message = String((error && error.message) || error);
          return h('div', { className: 'dnt-error', title: message }, '顶部导航出错：' + message.slice(0, 160));
        }
        return this.props.children;
      }
    }

    function guarded(Component) {
      return function GuardedSeat(props) {
        return h(Boundary, null, h(Component, props));
      };
    }

    /** The hiding rules live in their own always-mounted entry so a seat crash cannot remove them. */
    function GlobalStyles() {
      return h('style', null, CSS);
    }

    /** The share handed to both seat occupants. */
    let sharedNav = null;
    /** Collapse the shipped sidebar once per page load, not on every remount. */
    let autoCollapsed = false;

    function translator(fn) {
      return function t(key) {
        if (typeof fn === 'function') {
          try {
            const value = fn(key);
            if (typeof value === 'string' && value !== key) return value;
          } catch (error) { /* fall through to the bundled dictionary */ }
        }
        return ZH[key] || key;
      };
    }

    function useObs(obs) {
      const [value, setValue] = React.useState(() => obs.getSnapshot());
      React.useEffect(() => obs.subscribe(() => setValue(obs.getSnapshot())), [obs]);
      return value;
    }

    /** The single session the main view retains, i.e. the one on screen. */
    function mainSessionId(list) {
      if (!list || !Array.isArray(list.ids)) return undefined;
      for (const id of list.ids) {
        const summary = list.byId ? list.byId[id] : undefined;
        const retained = summary && summary.retainedBy ? summary.retainedBy.mainView : undefined;
        if (typeof retained === 'number' && retained > 0) return id;
      }
      return undefined;
    }

    /** Mirrors the shipped sidebar's panel entries, in their registered order. */
    function usePanelEntries(nav) {
      const [revision, setRevision] = React.useState(0);
      React.useEffect(() => {
        try {
          return nav.slots.subscribe('sidebar.panellist', () => setRevision(value => value + 1));
        } catch (error) {
          return undefined;
        }
      }, [nav]);
      return React.useMemo(() => {
        let stored = [];
        try {
          stored = nav.slots.entriesOfSlot('sidebar.panellist') || [];
        } catch (error) {
          stored = [];
        }
        return stored.map((entry) => {
          const options = entry && entry.options ? entry.options : {};
          let label = options.label;
          if (typeof label === 'function') {
            try { label = label(); } catch (error) { label = undefined; }
          }
          return {
            id: options.id,
            order: typeof options.order === 'number' ? options.order : 0,
            label: typeof label === 'string' && label !== '' ? label : options.id,
          };
        }).filter(entry => typeof entry.id === 'string' && entry.id !== '')
          .sort((left, right) => left.order - right.order);
      }, [nav, revision]);
    }

    function TopNav(rawProps) {
      const nav = rawProps.nav || sharedNav;
      const t = React.useMemo(() => translator(rawProps.t), [rawProps.t]);
      const workspaces = useObs(nav.workspaces);
      const sessions = useObs(nav.sessions);
      const panelInfo = useObs(nav.panelInfo);

      const items = workspaces && Array.isArray(workspaces.items) ? workspaces.items : [];
      const archived = React.useMemo(
        () => new Set((workspaces && workspaces.archivedSessionIds) || []),
        [workspaces],
      );
      const currentId = mainSessionId(sessions);
      const currentWorkspace = currentId === undefined
        ? undefined
        : items.find(workspace => workspace.sessionIds.indexOf(currentId) !== -1);
      const activeWorkspace = currentWorkspace || items[0];
      const activePanelId = panelInfo ? panelInfo.activePanelId : null;
      const inConversation = activePanelId === null;

      const tabs = React.useMemo(() => {
        if (!activeWorkspace) return [];
        const byId = sessions && sessions.byId ? sessions.byId : {};
        return activeWorkspace.sessionIds
          .map(id => byId[id])
          .filter(summary => summary !== undefined)
          .filter(summary => !archived.has(summary.id) || summary.id === currentId)
          // Blank Sessions are the provisional New Session row the sidebar keeps out of its list;
          // only show one while it is the Session on screen, so abandoned tabs never pile up.
          .filter(summary => summary.blank !== true || summary.id === currentId)
          .map(summary => {
            const title = summary.blank === true
              ? t('newSession')
              : (typeof summary.title === 'string' && summary.title.trim() !== '' ? summary.title : t('untitled'));
            return {
              id: summary.id,
              title,
              running: summary.running === true,
            };
          })
          // Running Sessions come first so a busy tab is never buried in the row;
          // sort is stable, so each group keeps the workspace's own order.
          .sort((left, right) => Number(right.running) - Number(left.running));
      }, [activeWorkspace, sessions, archived, currentId, t]);

      const openSession = (sessionId) => {
        try { nav.selectPanel(null); } catch (error) { /* no conversation panel to select */ }
        nav.openSession(sessionId);
      };

      const pickWorkspace = (event) => {
        const workspaceId = event.target.value;
        const target = items.find(workspace => workspace.workspaceId === workspaceId);
        if (!target) return;
        if (currentWorkspace && target.workspaceId === currentWorkspace.workspaceId) return;
        if (currentId !== undefined && target.sessionIds.indexOf(currentId) !== -1) return;
        const byId = sessions && sessions.byId ? sessions.byId : {};
        const pick = target.sessionIds.find(id => byId[id] !== undefined && !archived.has(id));
        if (pick !== undefined) openSession(pick);
        else {
          try { nav.selectPanel(null); } catch (error) { /* no conversation panel to select */ }
          nav.startSession(workspaceId);
        }
      };

      const tabsRef = React.useRef(null);
      // Reordering running tabs changes the row without changing its length,
      // so key the scroll effect on the id order, not on tabs.length.
      const tabOrder = tabs.map(tab => tab.id).join('\u0000');
      React.useEffect(() => {
        const element = tabsRef.current;
        if (element === null || currentId === undefined) return;
        const active = element.querySelector('[data-active]');
        if (active !== null && typeof active.scrollIntoView === 'function') {
          active.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        }
      }, [currentId, tabOrder]);

      const onTabsWheel = (event) => {
        const element = event.currentTarget;
        if (element.scrollWidth <= element.clientWidth) return;
        element.scrollLeft += event.deltaY !== 0 ? event.deltaY : event.deltaX;
      };

      return h('div', { className: 'dnt-root' }, [
        h('select', {
          key: 'workspace',
          className: 'dnt-ws',
          title: t('selectWorkspace'),
          'aria-label': t('selectWorkspace'),
          value: activeWorkspace ? activeWorkspace.workspaceId : '',
          onChange: pickWorkspace,
        }, items.map(workspace => h('option', {
          key: workspace.workspaceId,
          value: workspace.workspaceId,
        }, workspace.title && workspace.title.trim() !== '' ? workspace.title : workspace.path))),
        h('span', { key: 'separator', className: 'dnt-sep' }),
        h('div', {
          key: 'tabs',
          ref: tabsRef,
          className: 'dnt-tabs',
          role: 'tablist',
          'aria-label': t('workspace'),
          onWheel: onTabsWheel,
        },
          tabs.map(tab => h('button', {
            key: tab.id,
            type: 'button',
            role: 'tab',
            className: 'dnt-tab',
            'data-active': inConversation && tab.id === currentId ? 'true' : undefined,
            'aria-selected': inConversation && tab.id === currentId ? 'true' : 'false',
            'aria-busy': tab.running ? 'true' : undefined,
            title: tab.title,
            onClick: () => { openSession(tab.id); },
          }, [
            tab.running
              ? h('span', { key: 'spin', className: 'dnt-spin', title: t('running'), 'aria-hidden': true })
              : null,
            h('span', { key: 'title', className: 'dnt-tab-title' }, tab.title),
          ]))),
        h('style', { key: 'style' }, CSS),
      ]);
    }

    /** Panel pages unmount the conversation header; this strip keeps a way back. */
    function PanelReturnStrip(rawProps) {
      const nav = rawProps.nav || sharedNav;
      const t = translator(rawProps.t);
      const panelInfo = useObs(nav.panelInfo);
      const entries = usePanelEntries(nav);
      const activePanelId = panelInfo ? panelInfo.activePanelId : null;
      if (activePanelId === null) return null;
      return h('div', { className: 'dnt-bottom' }, [
        h('button', {
          key: 'back',
          type: 'button',
          className: 'dnt-entry',
          onClick: () => { nav.selectPanel(null); },
        }, '← ' + t('backToChat')),
        h('span', { key: 'separator', className: 'dnt-sep' }),
        h('div', { key: 'entries', className: 'dnt-entries' },
          entries.map(entry => h('button', {
            key: entry.id,
            type: 'button',
            className: 'dnt-entry',
            'data-active': activePanelId === entry.id ? 'true' : undefined,
            onClick: () => {
              try { nav.selectPanel(entry.id); } catch (error) { /* the page is not mounted */ }
            },
          }, entry.label))),
        h('style', { key: 'style' }, CSS),
      ]);
    }

    /** Locale-independent identity of the shipped Trajectory View tab. */
    const TRAJECTORY_LABELS = new Set([
      '轨迹', 'Trajectory', '軌跡', 'Trayectoria', 'Trajectoire',
      'Ausführungsverlauf', 'Траектория', 'Trajetória',
    ]);

    function viewTabButtons() {
      if (typeof document === 'undefined') return [];
      try {
        const strip = document.querySelector('[data-conversation-tabs]');
        if (strip === null) return [];
        return Array.from(strip.querySelectorAll('[role="tab"]'));
      } catch (error) {
        return [];
      }
    }

    function trajectoryButton() {
      const buttons = viewTabButtons();
      if (buttons.length === 0) return undefined;
      const named = buttons.find(button => TRAJECTORY_LABELS.has((button.textContent || '').trim()));
      if (named !== undefined) return named;
      // The shipped Chat View is fixed first, so two tabs mean the other one is Trajectory.
      return buttons.length === 2 ? buttons[1] : undefined;
    }

    /** The shipped View tabs leave the header; this is their only remaining control. */
    function TrajectoryCorner(rawProps) {
      const t = translator(rawProps.t);
      const [available, setAvailable] = React.useState(false);
      const [active, setActive] = React.useState(false);
      const sync = React.useCallback(() => {
        const button = trajectoryButton();
        setAvailable(button !== undefined);
        setActive(button !== undefined && button.getAttribute('aria-selected') === 'true');
      }, []);
      React.useEffect(() => {
        sync();
        const timer = setInterval(sync, 1000);
        return () => { clearInterval(timer); };
      }, [sync]);
      if (!available) return null;
      return h('div', null, [
        h('button', {
          key: 'trajectory',
          type: 'button',
          className: 'dnt-icon dnt-corner',
          'data-active': active ? 'true' : undefined,
          title: t('trajectory'),
          'aria-label': t('trajectory'),
          'aria-pressed': active ? 'true' : 'false',
          onClick: () => {
            const button = trajectoryButton();
            if (button === undefined) return;
            if (button.getAttribute('aria-selected') === 'true') {
              const chat = viewTabButtons()[0];
              if (chat !== undefined && chat !== button) chat.click();
            } else {
              button.click();
            }
            sync();
          },
        }, h('svg', { viewBox: '0 0 16 16', width: 15, height: 15, 'aria-hidden': true }, [
          h('circle', { key: 'd1', cx: 3.6, cy: 4, r: 1.15, fill: 'currentColor' }),
          h('circle', { key: 'd2', cx: 3.6, cy: 8, r: 1.15, fill: 'currentColor' }),
          h('circle', { key: 'd3', cx: 3.6, cy: 12, r: 1.15, fill: 'currentColor' }),
          h('path', {
            key: 'lines', d: 'M7 4h5.4M7 8h5.4M7 12h5.4',
            stroke: 'currentColor', strokeWidth: 1.2, strokeLinecap: 'round',
          }),
        ])),
        h('style', { key: 'style' }, CSS),
      ]);
    }

    function sidebarCollapsed() {
      if (typeof document === 'undefined') return true;
      try {
        return document.querySelector('[data-sidebar-collapsed]') !== null;
      } catch (error) {
        return true;
      }
    }

    return {
      inject: ['slots', 'layout', 'uiWorkspace', 'workspaces', 'sessions', 'locale'],
      apply(ctx) {
        const nav = {
          slots: ctx.slots,
          panelInfo: ctx.layout.panelInfo,
          workspaces: ctx.workspaces.list,
          sessions: ctx.sessions.list,
          selectPanel: (panelId) => { ctx.layout.selectPanel(panelId); },
          toggleSidebar: () => { ctx.layout.toggleSidebar(); },
          openSession: (sessionId) => { ctx.uiWorkspace.openSession(sessionId); },
          startSession: (workspaceId) => { ctx.uiWorkspace.startSession(workspaceId); },
        };
        sharedNav = nav;

        ctx.effect(
          () => ctx.locale.register(NS, { zh: ZH, en: EN, ja: EN, es: EN, fr: EN, de: EN, ru: EN, pt: EN }),
          'top-nav-tabs: dictionaries',
        );

        const attempt = (label, register) => {
          try {
            register();
            return null;
          } catch (error) {
            try { console.error('[top-nav-tabs] ' + label, error); } catch (problem) { /* no console */ }
            return error;
          }
        };

        attempt('styles', () => {
          ctx.slots.inject('shell.overlay', () => ctx.slots.register({
            name: 'shell.overlay',
            id: 'top-nav-tabs-style',
          }, GlobalStyles));
        });

        const headerFailure = attempt('header row', () => {
          ctx.slots.inject('conversation.header.leading', () => ctx.slots.register({
            name: 'conversation.header.leading',
            locale: NS,
            inject: () => ({ nav }),
          }, guarded(TopNav)));
        });
        if (headerFailure) {
          // Leave a visible reason in the seat instead of failing silently.
          try {
            const message = String((headerFailure && headerFailure.message) || headerFailure).slice(0, 160);
            ctx.slots.inject('conversation.header.leading', () => ctx.slots.register(
              { name: 'conversation.header.leading' },
              () => h('div', { className: 'dnt-error', title: message }, '顶部导航注册失败：' + message),
            ));
          } catch (second) {
            try { console.error('[top-nav-tabs] header fallback', second); } catch (problem) { /* no console */ }
          }
        }

        attempt('panel return strip', () => {
          ctx.slots.inject('shell.bottom', () => ctx.slots.register({
            name: 'shell.bottom',
            locale: NS,
            inject: () => ({ nav }),
          }, guarded(PanelReturnStrip)));
        });

        attempt('trajectory corner', () => {
          ctx.slots.inject('conversation.session.header.corner', () => ctx.slots.register({
            name: 'conversation.session.header.corner',
            locale: NS,
          }, guarded(TrajectoryCorner)));
        });

        ctx.effect(() => {
          if (autoCollapsed) return;
          const timer = setTimeout(() => {
            if (autoCollapsed) return;
            autoCollapsed = true;
            if (!sidebarCollapsed()) {
              try { ctx.layout.toggleSidebar(); } catch (error) { /* layout service unavailable */ }
            }
          }, 600);
          return () => { clearTimeout(timer); };
        }, 'top-nav-tabs: collapse the left column once per load');
      },
    };
  },
});
