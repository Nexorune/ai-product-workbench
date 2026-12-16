# 本地开发与运行

本项目基于已有开源工作台持续定制。前端、后端、助手与技能均在当前源码内，内部目录和包标识为兼容已有数据而保留。

## 环境

- Node.js 22～24、Bun、Rust stable 与 Cargo。
- Python 3：本机启动器及项目状态、参考研究脚本使用。
- 使用模型、网站分析或本机软件分析前，配置相应模型服务或本机工具。

保持 `WorkbenchUi`、`WorkbenchCore`、`tools` 同级，从项目根目录执行：

```sh
cd WorkbenchUi
bun install --frozen-lockfile
bun run package
cd ../WorkbenchCore
cargo +stable build --locked -p workbench-app --bin workbenchcore
cd ..
tools/start-workbench.command
```

启动器优先使用现有工作目录中的 Bun，也可从 PATH 查找或通过 `PM_BUN` 指定可执行文件。后端使用 `WorkbenchCore/target/debug/workbenchcore`，页面使用 `WorkbenchUi/out/renderer`。

服务仅监听本机 `127.0.0.1:8860`，就绪后打开浏览器。本机开发版登录接受任意非空用户名和密码，远程认证规则独立；此启动入口没有开放远程访问。账号、项目、模型配置和聊天记录保存在 `runtime/`，干净源码交付不包含此目录。重新启动不会清空已有记录。

以上是本机默认行为（`PM_LOCAL_AUTH` 默认 true、`PM_ALLOW_REMOTE` 默认 false）。`tools/start-workbench.ts` 还支持环境变量 `PORT`、`PM_DATA_DIR`、`PM_ALLOW_REMOTE`、`PM_LOCAL_AUTH=false`（关闭 `--local`，改为真实账号密码 + JWT）、`PM_WORKBENCHCORE_BIN`、`PM_STATIC_DIR`；公网部署用到的 Dockerfile、入口脚本与平台步骤见 [公网部署](公网部署.md)。

## 产品流程

1. 选择「拆解产品」「规划产品」或「开发产品」，新建或继续一个本地项目。
2. 在参考产品研究中添加源码、网站、本机软件或已有报告，填写研究问题。
3. 审阅研究证据、推断和未知项，选择需要带入产品规划的发现。
4. 在“项目进展与成果”中依次完成需求体检、技术适配审核，再进入后端 MVP 开发。
5. 后端验收通过后进入正式前端；上线需手动启动，最后审核收尾。每阶段查看文档、截图、操作说明和真实验证记录。

详见[分阶段开发使用说明](分阶段开发使用说明.md)。原始开发规范仅复制接入，不回写原目录。

参见[拆解产品使用说明](拆解产品使用说明.md)。技能和工具链的实际可用性取决于本机配置；静态分析结果不等于运行验证。

## 电脑操作授权

电脑操作工具会独立请求应用授权。权限卡提供「允许本次会话」时，可选择在当前后台会话中复用对同一应用的授权；普通允许仍只针对当前请求。此授权不会跨后台重启保留，换应用、风险策略或请求其他权限仍须重新确认。

界面中的执行权限设置不会自动代替应用授权。升级后请刷新页面，再继续已保留的对话。

本轮实现与验证见[电脑操作授权修复](电脑操作授权修复-2026-10-27.md)。

## 更新与打包

当前定制版不配置默认远程更新或后端下载来源。

- 应用更新源：显式设置 `PM_WORKBENCH_UPDATE_FEED`，要求 HTTPS；后端 GitHub 更新查询也可显式设置 `AIONUI_GITHUB_REPO`。
- 桌面打包后端：使用 `AIONUI_BACKEND_LOCAL_BUNDLE_DIR` 或 `AIONUI_BACKEND_LOCAL_BINARY` 提供本地构建；需要远程下载时显式设置 `PM_WORKBENCH_BACKEND_REPO=owner/repo`。
- 技能市场外部来源：显式设置 `PM_WORKBENCH_SKILLS_MARKET_SOURCE`；未配置时不添加默认项目来源。

移动端为附带源码，未做真机或商店发布验收。移动端构建需自行配置应用标识、EAS 项目和商店提交参数；iOS 构建必须显式提供自己的 EXPO_APPLE_TEAM_ID 与 EXPO_APPLE_ID。

源码快照不包含桌面安装包或跨平台验证结果。桌面发行配置见 `WorkbenchUi/packages/desktop/electron-builder.yml`。

## 验证

```sh
cd WorkbenchUi
bun run i18n:types
node scripts/check-i18n.js
bunx tsc --noEmit
bun run test -- --maxWorkers=2
cd ../WorkbenchCore
cargo +stable fmt --all -- --check
cargo +stable test --locked --workspace --no-fail-fast
```

数据库迁移文件不能修改，否则既有数据可能校验失败。具体脱敏范围与保留项见[脱敏交付说明](脱敏交付说明.md)。
