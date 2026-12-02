# 移植与安装

这个目录就是完整的 DSH 组合包（bundle），不含 API Key、密码或本机路径。
目标机器只安装它，再配置自己的 provider 凭据即可。

## 包里有什么

- `index.js`：Host 半，读取 provider 配置和凭据、调用官方用量接口。
- `client.js`：Client 半，右下角浮窗。
- `cordis.patch.yml`：安装时插入的插件行。
- `locale/`、`docs/`、`icon.svg`：插件页标题、说明和图标。

## 方式 A：tarball + `dsh` 命令行（推荐，目标机器有 dsh CLI 时）

1. 在目标机器上把 tarball 放到任意目录，例如 `D:\dsh-plugins\provider-usage-widget-1.1.2.tgz`。
2. 如果目标机器已经装过同名旧版，先卸载：

   ```sh
   dsh plugin --profile desktop remove @local/provider-usage-widget
   ```

3. 安装（Desktop 应用的 profile 通常是 `desktop`）：

   ```sh
   dsh plugin --profile desktop add "D:\dsh-plugins\provider-usage-widget-1.1.2.tgz"
   ```

   如果目标不是 Desktop，把 `desktop` 换成实际 profile 名（`dsh web` 常见为 `web`）。
4. 重启 DSH，或刷新 Web 页面。
5. 打开侧边栏 **Plugins**，确认出现 **API 用量浮窗** 并已启用。

tarball 是标准 npm 包，pnpm 会把它安装到 profile 的 `node_modules`；安装后可以删掉 tarball，但以后重装 profile 时最好保留它。

## 方式 B：源码目录 + Web 界面（目标机器没有 dsh CLI 时）

1. 把 `provider-usage-widget-source-1.1.2.zip` 解压到目标机器，例如解压到 `D:\dsh-plugins`，会得到 `D:\dsh-plugins\provider-usage-widget`。
2. 打开 DSH → 侧边栏 **Plugins** → **Add plugin**。
3. 在输入框里填解压后**包含 `package.json` 的那层目录**的绝对路径，例如 `D:\dsh-plugins\provider-usage-widget`。
4. 点 **Install**，然后刷新页面。
5. 在 **Plugins** 里确认 **API 用量浮窗** 已启用。

这种方式是 `link:` 安装：目标机器会一直引用这个目录，**不要删除或移动它**。

## 方式 C：发布到 npm（可选，想要一条命令安装时）

当前包名 `@local/provider-usage-widget` 是本地占位名，`private: true`，不能直接发布。
如果要发布：

1. 把 `name` 改成你自己拥有的 npm 包名（例如 `@yourname/dsh-provider-usage-widget`）。
2. 把 `private` 改成 `false`，并按需要补 `license`。
3. `npm publish --access public`（或 `pnpm publish`）。
4. 目标机器：**Plugins** → **Add plugin** → 填包名；或

   ```sh
   dsh plugin --profile desktop add @yourname/dsh-provider-usage-widget
   ```

## 安装后

- 浮窗在右下角；拖动标题移动，点减号收成小胶囊，小胶囊也能拖动。
- 浮窗顶部的 provider 下拉可以切换要看的 provider； **Follow default** 跟随模型菜单里的默认 provider。
- 点 **设置目标** 设置个人目标；目标保存在本机 `$DSH_HOME/provider-usage/goals.json`（Windows 通常是 `C:\Users\<你>\.dsh\provider-usage\goals.json`），不会上传。
- 迁移目标值时，把旧机器的这个 `goals.json` 复制到新机器同一位置即可。

## 凭据与数据

- 包里没有 API Key。OpenCode Go、网关、OpenRouter 等用量读取的是目标机器 profile 里已有的 provider 配置和凭据。
- DeepSeek Account 余额读取的是目标机器 DSH 的官方账号登录状态；没登录时卡片会提示先登录。
- 只显示 provider 官方接口返回的数据；接口不提供周/月用量时，卡片直接说明不可用，不做本地估算。

## 兼容与卸载

- `package.json` 里声明了 `engines.dsh: ">=0.2.2-rc.5 <0.3.0"`，即当前 0.2.x 版本。
  目标 DSH 版本不同时，安装器可能拒绝；确认 API 兼容后再调整这个范围。
- 卸载：

  ```sh
  dsh plugin --profile desktop remove @local/provider-usage-widget
  ```

  或在 **Plugins** 里卸载。
- 安装插件等于允许它的代码在 DSH 进程里运行，只安装你信任的包。

## 迁移清单

1. 复制 tarball 或源码目录到目标机器。
2. 用方式 A 或方式 B 安装。
3. 重启 DSH / 刷新页面。
4. 确认目标机器已有对应 provider 的凭据；DeepSeek Account 需要先登录。
5. 需要保留目标时，复制 `goals.json`。
