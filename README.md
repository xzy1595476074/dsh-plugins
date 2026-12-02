# dsh-plugins

四个给 DeepSeek Harness（DSH）用的插件，外加一个 DSH 插件市场索引。装好索引以后，在 DSH 的「插件 → 发现」里就能看到、安装、更新，不用打压缩包，也不用克隆仓库。

## 目录

| 目录 | 包名 | 版本 | 作用 | 平台 |
|---|---|---|---|---|
| `dsh-cursor-projects` | `dsh-cursor-projects` | 0.2.0 | 浏览本地 Cursor 项目和会话，提交 Cursor CLI 任务 | Windows（调用 PowerShell 与 `Cursor.exe`） |
| `turn-finish-notifier` | `@local/turn-finish-notifier` | 1.2.0 | 一轮结束或等你回答时弹通知、闪任务栏、点通知跳回会话 | Windows 桌面版 |
| `provider-usage-widget` | `@local/provider-usage-widget` | 1.1.2 | 右下角浮窗显示各 provider 的官方用量 | 通用（Web 界面） |
| `turn-visibility` | `@local/turn-visibility` | 1.0.0 | 隐藏/恢复单轮对话，只影响显示 | 通用（Web 界面） |

`session-delete`（右键删除会话）不放在这个仓库里。

## 通过插件索引安装（推荐）

索引地址（GitHub Pages，推荐）：

```
https://xzy1595476074.github.io/dsh-plugins/market/index.json
```

备用地址（有些网络下 `raw.githubusercontent.com` 的直连会被重置，报 `fetch failed: read ECONNRESET`）：

```
https://raw.githubusercontent.com/xzy1595476074/dsh-plugins/main/market/index.json
```

步骤：

1. 侧边栏 **插件** → **发现** → 右上角添加索引源 → 粘贴上面的地址 → 添加。
2. 「发现」里会出现这 4 个插件，点安装即可。安装走的是 `git+https` 按提交拉取，不需要克隆。
3. 以后仓库发了新版本，同一张卡片上会出现「更新」按钮，点一下就换成新提交。

索引文件是 `market/index.json`，格式是 DSH 的插件市场格式 1：每个插件列出包名、展示信息、以及每个版本从哪个 Git 提交的哪个子目录安装。

### 发版流程

索引里的提交必须「已经包含插件代码」，所以顺序不能反：

1. 改代码，改那个插件 `package.json` 的 `version`（必须比已发布的大，否则「发现」里不会出现更新）；
2. `git commit` + `git push`；
3. 跑 `node scripts/market-index.mjs` 重新生成 `market/index.json`，它会把四个插件的当前版本和当前 HEAD 提交写进去；
4. `git commit market/index.json` + `git push`；
5. 等约一分钟让 GitHub Pages 重建，再在「发现」页点刷新（索引本身有 10 分钟缓存）。

两份提交分开是刻意的：索引要指向一个真实存在的、含代码的提交。

## 另一种：克隆 + 目录安装

不想用索引、或者要边改边试时：

```sh
git clone https://github.com/xzy1595476074/dsh-plugins D:\dsh-plugins\dsh-plugins
```

在 **插件** → 添加插件 里填目录绝对路径（四个插件各填一次），例如 `D:\dsh-plugins\dsh-plugins\turn-visibility`。以后更新用 `git pull` 然后重启。

这种方式是 `link:` 安装：profile 里是指向该目录的链接，所以目录不能删、不能挪。

## 直接从 Git 地址安装

不想加索引也不想克隆时，可以手工填带提交哈希的地址：

```
github:xzy1595476074/dsh-plugins#<40 位提交哈希>&path:/turn-visibility
```

`path:` 换成四个插件各自的目录。取哈希：`git ls-remote https://github.com/xzy1595476074/dsh-plugins HEAD`。

注意：这条路没有「更新」按钮（DSH 的插件管理页只给官方插件一键更新），更新要卸载后重新装。带索引安装才有更新按钮。

## 开发

开发机上这四个目录用绝对路径安装（`link:`），改文件刷新即生效。要发版时按上面「发版流程」走。

注意：`provider-usage-widget/INSTALL.md` 里写的是 `dsh plugin --profile desktop ...`，这条命令在桌面版上跑不通（桌面 profile 由 Electron 应用独占管理，命令行会报 `profile "desktop" is managed exclusively by the Electron application`）。桌面版请走插件页面；非桌面 profile 才用那个命令。

## 安全

这是公开仓库，只跟踪四个插件目录、`market/`、`scripts/`（`.gitignore` 用白名单控制）。不要提交 API Key、`~/.dsh/.credentials.yaml`、会话记录或本机私有路径。
