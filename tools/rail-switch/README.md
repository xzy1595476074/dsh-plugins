# 右侧轮次导航：开关 + 位置提示 + 迷你滚动条

对已安装的 DSH 客户端/宿主包做本机补丁。当前包含四件事：

1. **只列我的输入**：导航隐藏目标模式自动续跑的轮次（设置 → 通用有开关，默认开）；
2. **命令算输入**：`/goal`、`/goal edit`、`/compact` 这类仅日志命令会作为下一轮的导航标签；
3. **位置提示**：阅读位置落在被隐藏的轮次时，导航在相邻两格之间画一条位置线，并让自动跟随用它定位；
4. **迷你滚动条**：刻度梯子溢出时，在刻度**左侧**出现一根细滚动条，可拖动、可点轨道跳转；不溢出时只留 8px 列位、不绘制；当阅读位置不在滑块内时，条上出现一条 1px 的阅读位置刻度；
5. **尊重「隐藏此轮」**：`@local/turn-visibility` 隐藏的轮次在导航里彻底消失（不占格、不参与高亮、不能跳），该会话处于「临时显示隐藏轮」状态时又恢复显示；
6. **跟随位置**：导航视口按当前阅读位置实时跟随（不再依赖「上次已跟随过」的旧索引），跳转到锚点已不可见的刻度时退到最近的可用行。

## 为什么是补丁而不是插件

这几处都在内置包的预构建代码里（导航合并、设置行、刻度组件），DSH 没有给外部插件留出替换这些内部模块的接口，所以直接改内置包。改法是把目标文件标记成 `unpacked` 并写到 `resources/app.asar.unpacked/`，**不重打包 asar 数据区**（数据区逐字节未动，所有偏移不变，运行中的应用不受影响）。

两个目标文件：

```
resources/app.asar.unpacked/dsh/node_modules/@deepseek-ai/dsh-client-ui-chat/lib/client.js
resources/app.asar.unpacked/dsh/node_modules/@deepseek-ai/dsh-session-turn-outline/lib/index.js
```

## 迷你滚动条细节

- 元件：`RailMiniScrollbar`（`react.createElement` 直接写，无 JSX），几何计算抽成纯函数 `railTrackGeometry` / `railOffsetForPointer`，离线单测覆盖。
- 位置：导航框架原本 28px 宽，刻度靠右占 20px，左边 8px 是空的 —— 滚动条正好放进这 8px，所以刻度、预览卡片、位置线都不移位。
- 滑块：`max(16px, 视口/总高 × 轨道高)`，按主题 token `--dsw-alias-label-tertiary` 着色。
- 交互：按住滑块拖动（`setPointerCapture`，拖出条外不断）；点轨道时滑块中心对准点击位置；两端 clamp。
- 隐藏策略：不溢出时槽位保留、条不绘制，所以溢出前后刻度横向位置一致。
- 阅读刻度：`positionRatio` 映射到整条梯子的比例，只有落在滑块外才画（拖动浏览时给你一个“我实际读到哪”的参照）。

## 命令

```bat
F:\Downloads\dsh-work\tools\rail-switch\apply.cmd   :: 先离线校验，再写补丁；改完要重启 DSH
F:\Downloads\dsh-work\tools\rail-switch\restore.cmd :: 写回原始 bundle；同样需要重启
node F:\Downloads\dsh-work\tools\rail-switch\verify.mjs
```

`patch.mjs` 从 `baseline-client.js`（即已装 v3 文本）出发做增量改写，锚点缺失或不唯一会直接报错，不写文件。

## 已验证（离线）

- 补丁后的客户端 bundle 能编译；宿主 bundle 是原样写回；
- 过滤：开关关 → `1,2,3,4,5,6,7`；开 → `1,2,5,7`（2 是 `/goal` 轮，5 是纯图片真人轮）；
- 位置换算：落在隐藏轮 3 时返回 `1.5`；
- 滚动条几何：不溢出不画条、滑块按比例、拖动越界 clamp、点轨道居中、阅读刻度只在滑块外出现；
- 宿主折叠：`/goal …` 作为下一轮 prompt 且只消费一次；
- Electron 44.7 的 asar 通道能读到两个补丁 bundle，且归档头仍把两者标为 `unpacked`；
- 写入内容与 `patchedClient(baseline)` 的输出逐字符一致。

## 已知限制

- 只认斜杠命令；目标栏的暂停/恢复按钮写 `goal/change`，不产生导航标记。
- `pending` 命令附着到下一个轮次：`/goal show` 之后若没有轮次，标记会顺延到下一轮。
- 位置线/刻度按轮次序号插值，不按像素高度；长轮次内部是近似。
- 导航只过滤显示，日志与正文不变；编号会跳号；被隐藏轮次正在跑时没有当前轮高亮。
- 未加载历史里的纯图片真人轮会掉标记（已加载窗口内由 `human` 字段保留）。
- 迷你滚动条没有键盘操作；`aria-label` 是写死的中文，没走 locale 服务。
- DSH 升级会整体替换 `resources/`：补丁丢失，需按新版本重建 `baseline-*.js`（顶替 `original-*.js` 后重跑 `patch.mjs`）。

## 与 turn-visibility 的关系

「隐藏此轮」由 `@local/turn-visibility` 实现（`F:\Downloads\dsh-work\turn-visibility`）。它的客户端半把隐藏集合发布到页面：

```js
window.__dshTurnVisibility = { sessions, reveal }
window.dispatchEvent(new Event('dsh-turn-visibility'))
```

本补丁里的 `railHiddenSet()` 读这个快照，`mergeTurnRailItems` 据此丢掉刻度，ChatView 订阅事件重算。该会话处于「临时显示隐藏轮」状态时返回空集合，刻度恢复显示。没装这个插件时没有桥接对象，导航照旧显示所有轮次——两个改动可以各自独立工作。

`turn-visibility` 版本已从 1.0.0 提到 1.1.0；发布（提交 + 重生成 `market/index.json` + push）是单独一步，本工具不代做。

## 文件

| 文件 | 作用 |
|---|---|
| `patch.mjs` | 增量改写生成两个补丁 bundle 并写入 unpacked（基线是上一版补丁产物，不是上游原版） |
| `verify.mjs` | 编译校验 + 过滤/隐藏/位置/几何/跟随/宿主折叠单测 |
| `restore.mjs` | 把 `original-*.js` 写回 unpacked（彻底回到上游原版） |
| `baseline-client.js` / `baseline-host-outline.js` | 打补丁的基线（已含开关、命令标签、位置线） |
| `original-client.js` / `original-host-outline.js` | 从 asar 数据区恢复的原始文本（回滚用） |
| `probe-asar.cjs` | 用 Electron 的 asar 通道核对装好的 bundle |
| `apply.cmd` / `restore.cmd` | 双击入口 |
| `../asar.mjs` | 通用 asar 读工具（`info` / `cat` / `header` / `dump`） |
| `../recover-original.mjs` | 从数据区恢复被标记 unpacked 的原始载荷 |

## 来源与许可

`baseline-*.js` 和 `original-*.js` 是从本机安装的 DSH 包里取出的文本副本。原包 `@deepseek-ai/dsh-client-ui-chat`、`@deepseek-ai/dsh-session-turn-outline` 采用 MIT 许可（DSH 0.2.2-rc.5），版权归 DeepSeek 所有。这两个副本只用于离线改写、校验与回滚，不随任何插件分发；其它机器上要重新安装 DSH 后按上文重建基线。
