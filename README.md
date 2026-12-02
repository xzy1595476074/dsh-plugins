# dsh-plugins

四个给 DeepSeek Harness（DSH）用的插件。装在别的机器上时从 GitHub 拉取，靠 DSH 自带的「更新」跟进新版本，不用来回打压缩包。

## 目录

| 目录 | 包名 | 版本 | 作用 | 平台 |
|---|---|---|---|---|
| `dsh-cursor-projects` | `dsh-cursor-projects` | 0.2.0 | 浏览本地 Cursor 项目和会话，提交 Cursor CLI 任务 | Windows（调用 PowerShell 与 `Cursor.exe`） |
| `turn-finish-notifier` | `@local/turn-finish-notifier` | 1.2.0 | 一轮结束或等你回答时弹通知、闪任务栏、点通知跳回会话 | Windows 桌面版 |
| `provider-usage-widget` | `@local/provider-usage-widget` | 1.1.1 | 右下角浮窗显示各 provider 的官方用量 | 通用（Web 界面） |
| `turn-visibility` | `@local/turn-visibility` | 1.0.0 | 隐藏/恢复单轮对话，只影响显示 | 通用（Web 界面） |

`session-delete`（右键删除会话）不放在这个仓库里。

## 安装

前提：DSH 0.2.x，机器上装了 `git`。

打开侧边栏 **Plugins** → 添加插件，填下面四行之一，把 `<commit>` 换成仓库当前提交的 **40 位完整哈希**：

```
github:xzy1595476074/dsh-plugins#<commit>&path:/dsh-cursor-projects
github:xzy1595476074/dsh-plugins#<commit>&path:/turn-finish-notifier
github:xzy1595476074/dsh-plugins#<commit>&path:/provider-usage-widget
github:xzy1595476074/dsh-plugins#<commit>&path:/turn-visibility
```

取哈希的两种办法：

- 在仓库的 commit 页面点复制，拿到 40 位哈希；
- 或者命令行：`git ls-remote https://github.com/xzy1595476074/dsh-plugins HEAD`

**必须带哈希。** 写成 `github:xzy1595476074/dsh-plugins#path:/turn-visibility` 也能装上，但 profile 里记的依赖不会钉到具体提交，DSH 不会给它「更新」按钮，以后只能卸载重装。

装完重启应用（或刷新页面），在 Plugins 里确认状态为启用。

## 更新

一次发版：

1. 改代码；
2. 改该插件 `package.json` 里的 `version`；
3. `git commit` + `git push`。

其它机器上：Plugins 页面找到对应插件点**更新**，它会把安装时钉的提交换成默认分支的最新提交。装完重启或刷新。

前提是这个插件当初是带哈希装的（见上一节）。

## 本地开发

开发机（Windows）上这四个目录是**绝对路径安装**（profile 里记成 `link:`），改文件立即生效，不用 commit 也不用点更新。要发版时再 commit + push 给别的机器用。

注意：`provider-usage-widget/INSTALL.md` 里写的是 `dsh plugin --profile desktop ...`，这条命令在桌面版上跑不通（桌面 profile 由 Electron 应用独占管理，命令行会报 `profile "desktop" is managed exclusively by the Electron application`）。桌面版请走 Plugins 页面；非桌面 profile 才用那个命令。

## 安全

这是公开仓库，只跟踪上面四个插件目录（`.gitignore` 里用白名单控制）。不要提交 API Key、`~/.dsh/.credentials.yaml`、会话记录或本机私有路径。
