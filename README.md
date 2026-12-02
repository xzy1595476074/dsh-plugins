# dsh-plugins

四个给 DeepSeek Harness（DSH）用的插件。装在别的机器上时从 GitHub 拉取，更新靠 `git pull`，不用来回打压缩包。

## 目录

| 目录 | 包名 | 版本 | 作用 | 平台 |
|---|---|---|---|---|
| `dsh-cursor-projects` | `dsh-cursor-projects` | 0.2.0 | 浏览本地 Cursor 项目和会话，提交 Cursor CLI 任务 | Windows（调用 PowerShell 与 `Cursor.exe`） |
| `turn-finish-notifier` | `@local/turn-finish-notifier` | 1.2.0 | 一轮结束或等你回答时弹通知、闪任务栏、点通知跳回会话 | Windows 桌面版 |
| `provider-usage-widget` | `@local/provider-usage-widget` | 1.1.1 | 右下角浮窗显示各 provider 的官方用量 | 通用（Web 界面） |
| `turn-visibility` | `@local/turn-visibility` | 1.0.0 | 隐藏/恢复单轮对话，只影响显示 | 通用（Web 界面） |

`session-delete`（右键删除会话）不放在这个仓库里。

## 安装（推荐：克隆 + 目录安装）

前提：DSH 0.2.x，机器上装了 `git`。

一次装好，以后更新只要 `git pull`。

```sh
git clone https://github.com/xzy1595476074/dsh-plugins D:\dsh-plugins\dsh-plugins
```

然后打开侧边栏 **Plugins** → 添加插件，逐个填**目录的绝对路径**：

```
D:\dsh-plugins\dsh-plugins\dsh-cursor-projects
D:\dsh-plugins\dsh-plugins\turn-finish-notifier
D:\dsh-plugins\dsh-plugins\provider-usage-widget
D:\dsh-plugins\dsh-plugins\turn-visibility
```

装完重启应用（或刷新页面），在 Plugins 里确认状态为启用。

这种方式是 `link:` 安装：profile 里是指向该目录的链接，所以**目录不能删、不能挪**。

## 更新

在那个克隆目录里：

```sh
git pull
```

然后重启 DSH（或刷新页面），新代码就生效了。目录安装不需要卸载重装。

改过的插件如果改了 `package.json` 的 `version`，Plugins 页面显示的版本号会跟着变；功能不依赖版本号是否变化。

## 另一种：直接从 Git 安装（不留仓库副本）

不想在机器上留克隆目录时，可以让 pnpm 直接按提交安装。Plugins 页面填：

```
github:xzy1595476074/dsh-plugins#<40 位提交哈希>&path:/turn-visibility
```

四个插件分别把 `path:` 换成 `/dsh-cursor-projects`、`/turn-finish-notifier`、`/provider-usage-widget`、`/turn-visibility`。

取哈希：仓库 commit 页面复制完整 40 位，或 `git ls-remote https://github.com/xzy1595476074/dsh-plugins HEAD`。

**必须带哈希。** 不带哈希（写成 `#path:/...`）也能装上，但依赖不会钉到具体提交。

这条路的更新方式：**卸载该插件，再用新哈希重新装**。DSH 的 Plugins 页面只有官方可选插件才有「更新」按钮，第三方插件没有——页面上的提示写的是「按需安装的官方插件会在版本与 DSH 不同时提供“更新”。其他插件请先卸载再安装新版。」

## 开发

开发机上这四个目录用绝对路径安装（`link:`），改文件刷新即生效，不用 commit 也不用重新装。要发版时：改代码 → 改 `version` → `git commit` → `git push`，其它机器 `git pull` 即可。

注意：`provider-usage-widget/INSTALL.md` 里写的是 `dsh plugin --profile desktop ...`，这条命令在桌面版上跑不通（桌面 profile 由 Electron 应用独占管理，命令行会报 `profile "desktop" is managed exclusively by the Electron application`）。桌面版请走 Plugins 页面；非桌面 profile 才用那个命令。

## 安全

这是公开仓库，只跟踪上面四个插件目录（`.gitignore` 用白名单控制）。不要提交 API Key、`~/.dsh/.credentials.yaml`、会话记录或本机私有路径。
