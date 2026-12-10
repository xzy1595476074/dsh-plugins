# 完成提醒 · Turn finished notifier

Windows 侧的“轮到你了”提醒，两种情况都会响：

- **这一轮结束了** —— 产出好了，可以看了；
- **这一轮停在你身上** —— agent 在等你选一个答案，或在等你批准一次工具调用。

弹系统通知、闪烁任务栏，**点击通知直接打开对应的会话**。

## 它什么时候响

一轮结束：

- 触发点是一轮对话真正结束的持久事件 `turn/end`，不是界面渲染、不是 token 停顿，所以一**轮**只响一次。
- 默认只在 `completed`（正常完成）、`error`（出错）、`max-tokens`（输出被截断）、`blocked`（被阻断）时提醒；你自己按了停止的 `aborted` 不会打扰你。
- 一轮结束后若 1.5 秒内又自动开始下一轮（目标续跑、自动跟进），这一轮的提醒会被撤掉，只提醒真正停下来的那一刻。

需要你动手：

- `user-questions/request`：agent 问你问题（含 `/plan` 之类需要确认的交互）。
- `approval/request`：某个工具调用在等你批准。
- **这两种情况下这一轮不会结束**（`turn/end` 根本不会来），所以旧版本会一片安静 —— 这就是“对话需要我选择，但我完全不知道”的原因。
- 这类通知用 Windows 的 **reminder 场景**：停留在屏幕上、留在通知中心，直到你处理；你答完之后插件会**自动把它收回去**，避免处理完了还挂着一条“等你选择”。
- 同一会话的提醒共用一个 tag，新提醒会替换旧的，不会堆一串。
- 子会话（subagent）默认不提醒，避免一个任务拆成十个子任务时连环弹窗。

## 提醒长什么样

1. **Windows 通知**：`已完成：<会话标题>` / `需要你选择：<会话标题>` / `需要你批准：<会话标题>`；正文是这个问题的题干和可选项。
2. **任务栏闪烁**：即使开了“专注助手 / 勿扰模式”把通知吞掉了，任务栏按钮也会闪 6 次，直到你切回窗口为止。
3. 通知提示音跟随系统默认（可在配置里静音）。
4. **点击通知** = 把 Harness 窗口拉到前台 + 切到对应的会话。

## 点击跳转是怎么做到的

页面没法被外部进程直接“推”，所以这条链路是四段：

```
点击通知
  → Windows 调用 dsh-turn-notifier: 协议
    → open-session.ps1 把 {sessionId} 写进 %TEMP%\dsh-turn-notifier\pending.json
      → 顺便 dsh://open 把窗口拉起来
        → 页面里的 Client 半边每秒轮询 /turn-notifier/pending
          → Host 把请求重复交付（2 分钟内有效），页面调 uiWorkspace.openSession(sessionId)
            → 页面按住这个会话，直到确认选中，然后回一个 ack 让 Host 删掉请求
```

两个和“跳不过去”直接相关的细节：

- **请求不是一次性的**：页面启动慢、或者中途重新加载，下一次轮询还能拿到同一个目标；页面确认跳转成功后才 ack，Host 收到 ack 才删。
- **页面会按住目标**：桌面壳子启动时会把上次打开的会话恢复回来，这一步有网络往返，可能晚于我们的跳转几百毫秒到几秒。所以 Client 半边在跳转后会持续核对当前选中的会话（读 `uiWorkspace.selection`），发现被恢复操作顶掉就再跳一次；冷启动按住 9 秒，已在运行的页面按住 2.5 秒。

- 应用没在跑也没关系：`dsh://open` 会把它启动起来，页面加载后会取走那次点击。
- 超过 2 分钟的旧点击请求会被忽略。

## 配置

配置在包的 `cordis.patch.yml` 里，改完重启应用生效。

| 字段 | 默认值 | 说明 |
|---|---|---|
| `enabled` | `true` | 总开关 |
| `notifyOn` | `[completed, error, max-tokens, blocked]` | 哪些结束原因要提醒，可选 `aborted`／`interrupted`／`forked` |
| `toast` | `true` | 是否弹 Windows 通知 |
| `flashTaskbar` | `true` | 是否闪烁任务栏按钮 |
| `flashCount` | `6` | 闪烁次数（1–60） |
| `openSession` | `true` | 点击通知是否跳到对应会话（关掉就只弹不跳） |
| `notifyOnQuestion` | `true` | agent 提问（等你选择）时是否提醒 |
| `notifyOnApproval` | `true` | 工具调用等你批准时是否提醒 |
| `stickyAttention` | `true` | 需要你动手的通知是否用 reminder 场景（停留在屏幕和通知中心），关掉就是普通几秒通知 |
| `sound` | `true` | `false` 时通知静音 |
| `includeSubagents` | `false` | 子会话结束是否也提醒 |
| `previewChars` | `160` | 正文里回答摘要的长度，`0` 表示不放摘要 |
| `settleMs` | `1500` | 结束后的静默窗口，用于合并自动续跑的轮次 |
| `appId` | `com.deepseek.dsh` | 通知归属的 AppUserModelId |
| `senderName` | `DeepSeek Harness` | 通知里显示的发送方名称 |
| `processName` | `DeepSeek Harness` | 需要闪烁的进程名 |
| `traceFile` | `""` | 填一个路径后，每次触发都追加一行 JSON 记录，用于排查 |

例子：只闪任务栏、不弹通知也不跳转：

```yaml
- insert:
    - id: turn-finish-notifier
      name: '@local/turn-finish-notifier'
      config:
        toast: false
        openSession: false
```

## 对系统做了什么

- 调用 `powershell.exe` 运行同目录的 `notify.ps1`（WinRT 通知 + `user32!FlashWindowEx` 闪任务栏）。
- 注册协议 `dsh-turn-notifier:`（`HKCU\Software\Classes\dsh-turn-notifier`），点击通知时由它调用 `open-session.ps1`。每次发通知都会校验一次命令是否与当前路径一致，插件目录变了会自动修复。
- 在 `HKCU\Software\Classes\AppUserModelId\com.deepseek.dsh` 写入 `DisplayName`/`IconUri`，否则通知中心里没有发送方名字。
- 打开 Host 路由 `GET /turn-notifier/pending`，2 分钟内重复交付同一个点击请求，页面 ack 后删除。路由通过 `ctx.inject(['webServer'])` 绑定，webServer 晚于插件启动也不会漏注册。
- 不改 Harness 的会话日志，不追加任何事件，不阻塞对话。

要彻底撤销：删掉上面两个 HKCU 键，再卸载这个 bundle 即可。

## 排查

在 `cordis.patch.yml` 里设置 `traceFile: 'F:\\path\\trace.jsonl'`，重启后每次触发都会写一行：

- `scheduled`：识别到一轮结束，正在等静默窗口
- `delivered`：已经交给 PowerShell，`ok` 表示脚本返回了 `toast-ok`；`kind` 区分 `completed`／`error`／`question`／`approval`
- `withdrawn`：你答完问题或批完工具调用后，这条提醒被收回
- `clicked`：页面取走了一次点击请求
- `acked`：页面确认跳转完成，请求被删除
- `route-failed`：路由注册失败（`webServer` 拿不到，或已有同名路由）
- `failed`：投递出错

如果 `toast-ok` 但屏幕没有出现通知，检查 Windows「设置 → 系统 → 通知」里 `DeepSeek Harness` 是否被关闭，以及专注助手是否在运行。
如果点了没反应，先看 `clicked` 有没有出现：没有就是协议没被调用（检查 `dsh-turn-notifier` 协议是否还在注册表里），有就是页面侧没接上（刷新一次页面再试）。
