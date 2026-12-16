<div align="center">
  <h1>AI 产品工坊</h1>
  <p><b>AI Product Workbench</b> — 把一个模糊的想法，一步步变成可验收、可上线的产品。</p>
  <img src="docs/promo/workbench-home.png" alt="AI 产品工坊 · 工作台首页" width="880" />
</div>

<br/>

AI 产品工坊是一个**本地运行的 AI 产品工作台**：它把「拆解参考产品 → 规划需求 → 开发实现 → 进展与验收」串成一条链路，让产品经理和独立开发者能在同一个项目目录里，带着多款 AI 编程 Agent，把想法推进到可上线的产品。

- **拆解产品**：以源码、网站、本机软件或旧报告为参考，结论分为「已观察事实 / 推断 / 未知」，每条都带证据；不确定就写未知，不把没看到说成没有。
- **规划产品**：只追问真正会改变方案的问题，产出 PRD 与验收标准；**确认会绑定到文档版本快照（SHA-256），文档一改，旧确认自动失效**。
- **开发产品**：按已确认的需求分阶段推进（需求体检 → 技术适配 → 后端 MVP → 正式前端 → 上线准备 → 交付收尾），每个阶段审批与验收留快照，上线需要你显式确认。
- **进展与成果**：需求、文档、决策、证据集中在一个面板；长文档默认折叠，想看再展开。
- **多 Agent 接入**：内置 Workbench CLI，同时可接入 Claude Code、Codex CLI、Cursor、Pi、Gemini CLI、CodeBuddy 等 40+ 款本机 CLI Agent——给会话选一个工作区，它们读写同一份文件与状态。

## 界面预览

> 以下截图均来自全新安装的演示实例（不含任何真实用户项目与对话数据）。

<table>
  <tr>
    <td width="50%"><img src="docs/promo/workbench-home.png" alt="工作台首页" /><br/><sub><b>工作台首页</b>：拆解 / 规划 / 开发三个角色，加上即时任务入口</sub></td>
    <td width="50%"><img src="docs/promo/assistants.png" alt="助手库" /><br/><sub><b>助手库</b>：官方助手覆盖拆解、规划、开发与日常办公，可绑定不同引擎</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/promo/agents.png" alt="智能体管理" /><br/><sub><b>多 Agent 接入</b>：内置引擎 + 40 余款 ACP 协议 CLI，可测试连接、自定义 Agent</sub></td>
    <td width="50%">
      <b>为什么需要它</b><br/><br/>
      <ul>
        <li>通用 AI 编程工具擅长写代码，却不负责把需求问清楚，也不管理验收与上线；</li>
        <li>「确认过」往往说不清是哪一版：文档改了两版，助手可能还按旧理解在做；</li>
        <li>换一个 Agent 就像换个人接手：上下文断了，只能靠人来回复制结论；</li>
        <li>看起来做完了，点进去功能可能是空的——验收拿不出证据。</li>
      </ul>
    </td>
  </tr>
</table>

## 它解决的三个问题

1. **别散**：项目状态存在 `项目目录/.product-manager/state.sqlite3`，需求、决策、证据、阶段快照都跟着项目走。
2. **别断**：任何 Agent 在同一个工作区里工作，起点都是同一份文件与状态。
3. **别说不清**：需求确认绑版本，阶段审批留快照，上线必须手动确认。

## 使用与开发

干净源码不包含依赖、编译结果、账号配置、密钥或聊天记录。首次使用需要先安装依赖并构建：

- 使用与构建说明见 [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md)
- 功能使用说明见 [docs/拆解产品使用说明.md](docs/拆解产品使用说明.md)、[docs/分阶段开发使用说明.md](docs/分阶段开发使用说明.md)
- 模型对比见 [WorkbenchUi/docs/guides/model-bench.zh-CN.md](WorkbenchUi/docs/guides/model-bench.zh-CN.md)
- 公网部署（可选）见 [docs/公网部署.md](docs/公网部署.md)

目录结构：`WorkbenchUi/` 为前端与桌面壳（Electron + React），`WorkbenchCore/` 为 Rust 后端，两者需保持同级。

## 说明与许可

本项目基于已有的开源工作台持续定制，通用会话、助手、团队及文件框架沿用既有实现，不声称全部代码为独立原创。许可证见 [LICENSE](LICENSE)；独立的第三方组件与工具保留各自的许可与条款。
