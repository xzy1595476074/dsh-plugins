# 迁移到另一台 Windows 主机

这个包没有任何 npm 依赖、没有构建步骤，也不写死本机路径：拷过去装上就能用。
下面按顺序做即可。

## 0. 目标主机的要求

| 项 | 要求 |
|---|---|
| 系统 | Windows 10/11（`ToastNotificationManager` + `user32!FlashWindowEx` 是 Windows API） |
| 运行形态 | **DeepSeek Harness 桌面应用**。用 `dsh web` + 浏览器也能弹通知，但点击跳转依赖应用自己的 `dsh://` 协议，浏览器形态下这一段不生效 |
| PowerShell | `powershell.exe`（Windows PowerShell 5.1，系统自带） |
| DSH | 能在「插件」页面安装本地目录的版本（本包在 DSH 0.2.2 上验证） |

## 1. 拷贝目录

把整个 `turn-finish-notifier/` 目录放到目标主机上任意位置，例如：

```
D:\dsh-plugins\turn-finish-notifier\
```

必须一起带走的文件：

```
index.js            # Host 半边：识别 turn/end、发通知、一次性点击请求路由
client.js           # Client 半边：轮询并调用 uiWorkspace.openSession
notify.ps1          # 弹通知 + 闪任务栏 + 注册协议与通知发送方名字
open-session.ps1    # 协议处理：写点击请求 + 拉起窗口
cordis.patch.yml    # 配置
package.json        # 清单（含 dsh.bundle.patch 与 dsh.client）
locale/en.json
locale/zh.json
icon.svg
icon.png
```

`tools/` 是本机的开发脚本（图标生成、假 ctx 冒烟测试），可以不拷。

## 2. 安装

在目标主机的 DSH 里打开「插件」页面 → 安装 → 在输入框里粘贴**本地目录的绝对路径**
（输入框说明是「插件包名 / GitHub 仓库地址 / 本地目录路径」，示例提示为 Local directory）：

```
D:\dsh-plugins\turn-finish-notifier
```

也可以在那个会话里直接让 agent 装：

> 把这个本地目录装成 bundle：`D:\dsh-plugins\turn-finish-notifier`

安装成功会返回 `application: applied`，包名 `@local/turn-finish-notifier`，版本 `1.3.0`。

## 3. 第一次运行会自动做的事

- 第一次发通知时注册协议 `dsh-turn-notifier:`（`HKCU\Software\Classes\dsh-turn-notifier`），
  命令里带的是**本机当前路径**，所以每台机器各注册各的。
- 第一次发通知时写 `HKCU\Software\Classes\AppUserModelId\com.deepseek.dsh` 的
  `DisplayName` / `IconUri`，否则通知中心里没有发送方名字。

两条都是“缺了才写”，每发一次通知会校验一次协议命令是否与当前路径一致，目录挪了会自愈。

## 4. 新主机上需要按情况调的三项

改 `cordis.patch.yml` 后重启应用生效。

| 字段 | 什么时候要改 |
|---|---|
| `processName` | 默认 `DeepSeek Harness`。如果目标机的进程名/窗口进程不同（比如用 `dsh web` + 浏览器），闪任务栏会找不到窗口，日志会显示 `flash:0`。填成实际进程名即可 |
| `appId` | 默认 `com.deepseek.dsh`（桌面应用）。非桌面形态可换回 PowerShell 自己的 `{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\WindowsPowerShell\v1.0\powershell.exe` |
| `openSession` | 非桌面形态没有 `dsh://open`，把它设为 `false`，就只弹通知不跳转 |

## 5. 验收

1. 随便发一条消息，等这一轮结束：应弹出 `已完成：<会话标题>` 通知 + 任务栏闪烁。
2. 点通知：窗口到前台并切到那个会话。
3. 让 agent 问你一个问题（比如让它用 `ask_user_question`）：应弹出 `需要你选择：...`，并且这条通知**停留在屏幕/通知中心**；你答完之后它会自动消失。
4. 若第 2 步没反应，在 `cordis.patch.yml` 里打开 `traceFile`，重启后再触发一次，看 trace：
   - 有 `delivered` + `ok: true`：通知发出去了
   - 有 `clicked`：页面取走了点击请求，链路走到了页面
   - 两者都没有：Host 半边没识别到 `turn/end`，检查插件是否 `active`

## 6. 卸载

「插件」页面卸载 `Turn finished notifier`，然后删两个 HKCU 键：

```
HKCU\Software\Classes\dsh-turn-notifier
HKCU\Software\Classes\AppUserModelId\com.deepseek.dsh
```

## 7. 如果旧主机还要继续用

从旧主机卸载前不需要额外处理；如果只是把目录**移动**了位置，旧主机下一次发通知会自动把协议命令改成新路径。
注意此时 `%TEMP%\dsh-turn-notifier\pending.json` 是每台机器各自的临时文件，不随包迁移。
