# 一键发布

插件页（设置 → 插件）里多一个 **发布** 页签，把「改完插件之后要做的收尾」变成两步：先检查，再发布。

## 检查做什么

- 读 `git status`，列出所有改动文件，标出哪些属于哪个插件目录；
- 对改动文件逐个校验：JS 语法（`node --check`）、JSON 解析、`cordis.patch.yml` 的 YAML 解析、UTF-8 BOM；
- 用本机 `~/.dsh/.credentials.yaml` 里的真实密钥值扫一遍改动文件，同时扫常见密钥形态（`sk-`、`oc_`、`gh*`、`Bearer` 长串）；
- 给每个有改动的插件算出 patch +1 的建议版本号。

任何一项不过，发布按钮保持禁用。

## 发布做什么

按顺序执行，每步的状态和日志都显示在页面上：

1. 把你填的版本号写进各插件 `package.json`；
2. `git add -A` + `git commit`；
3. `git push`（自动用 `gh` 的凭据助手，因为插件进程没有交互终端）；
4. 跑 `scripts/market-index.mjs` 重建 `market/index.json`；
5. 提交并推送索引；
6. 轮询线上索引（GitHub Pages），直到新版本号出现或超时。

任何一步失败就停下，保留原始错误，不会继续往下推。

## 安全设计

- **两步**：检查通过之前发布按钮点不了；发布按钮需要点两次才真正开始（第二次显示“再点一次确认发布”）。
- **版本号手填**：检查只给建议值，输入框里可以改，发布用的就是你填的值。
- **密钥不进日志**：扫描只报告命中的文件路径和数量，不打印密钥值。
- **超时**：每条子进程 3 分钟，等线上索引最多 10 分钟。

## 配置

`cordis.patch.yml` 里的 `config` 可改：

| 键 | 默认值 | 说明 |
|---|---|---|
| `repoPath` | `F:\Downloads\dsh-work` | 仓库根目录 |
| `branch` | `main` | 发布分支 |
| `remote` | `origin` | 远端名 |
| `indexUrl` | Pages 上的索引地址 | 发布后轮询这个地址确认生效 |
| `credentialsFile` | `~/.dsh/.credentials.yaml` | 密钥扫描的对照来源 |
| `pagesTimeoutMs` | `600000` | 等线上索引的上限 |
| `pagesPollMs` | `15000` | 轮询间隔 |

## 前提

- 机器上有 `git` 和 `gh`，且 `gh auth status` 已登录（推送和 Pages 查询都走它）；
- 插件进程能访问 GitHub（和 `git push` 的网络条件一样）。
