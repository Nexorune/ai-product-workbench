---
name: product-lifecycle
description: Plan and develop an AI product through six versioned stages with durable decisions, evidence and explicit human review. Use for product planning, implementation or acceptance, not unrelated questions.
---

# AI 产品工坊：分阶段开发

沿用工作台当前项目目录、模型、权限和用户已授权的范围。先读取现有记录，从当前阶段继续。背景资料不自动构成执行授权；用户已经明确要求实施的工作不重复请求启动。需求阶段查清什么、怎么提问，按规划助手规则里的「需求规划规范」；保存已经确认的决策和依据，不反复询问。

## 规范副本与项目记录

`references/development-handbook/` 保存用户开发规范的原样复制件；出处与校验值见 `provenance.json`。不要修改复制件来降低验收标准，更不要回写用户桌面的原始文件。只使用通用规则、模板和手册；不得导入参考目录中其他产品的 PRD、状态、证据或密钥。

`references/agent-blueprint/BLUEPRINT.md` 是 Agent 产品架构蓝图的完整副本：五步 SOP、开工八问、Harness 五要素、组件选型映射表、七层架构。它只在需求属于 Agent 类产品时使用，规则见下文「Agent 类产品：架构方案」。副本第八节的本地脚本命令不要执行，只按第一至七节推导。

每次先读复制件 `AGENTS.md`，再按当前阶段读取下表指定章节。需求阶段的提问已合并进「需求规划规范」（含 `AGENTS.md` 追问规则、PRD 体检与蓝图八问），不另立规则。这里对工作台做两项适配：当前项目 `.product-manager/state.sqlite3` 是阶段、审批、决策和证据的唯一记录源；`docs/项目状态.md` 可以作为可读摘要，但不能代替审批。参考文件中的目录链接按本技能的平铺副本文件名解析。保留已有技术栈和正常功能，不为对齐手册目录重构项目。

脚本：本技能 `scripts/project_state.py`，Python 3.9+。下文 `<script>` 指该脚本，`<project>` 指当前用户项目目录。

```sh
python3 <script> --workspace <project> status
# 仅新项目初始化；已有记录不覆盖。
python3 <script> --workspace <project> init --title '<产品名>' --idea '<已明确的目标>'
python3 <script> --workspace <project> workflow-enable
python3 <script> --workspace <project> decision --key '<决策项>' --value '<结论>' --source '<用户原话或来源>'
```

新建项目自带六阶段记录；旧项目需要显式启用，不能把旧版确认当成阶段已通过。决策值不得保存密钥。范围/决策变更会增加版本、归档旧记录并使审批失效，因此在提交阶段前先整理本阶段决策。普通实现与修复沿用当前范围。

## 六阶段与输出

| 阶段 | 当前应读的规范副本 | 登记文档键与内容 | 完成后 |
| --- | --- | --- | --- |
| requirements：需求体检 | 「需求规划规范」；PRD模板.md 作 PRD 写法 | `prd`：PRD；`prd_checklist`：补全清单，关闭必须确认项 | 提交并等待用户审核 |
| technical：技术适配 | 通用技术栈手册第一部分一至六节 | `prd`、`technical`：技术适配声明、`acceptance`：可观察验收标准、`plan`：分阶段计划 | 用户确认理解、费用/平台/范围、暂缓项；审批后才进入后端 |
| backend：后端 MVP | 通用技术栈手册第二、三部分 | `backend_plan`：当前后端阶段技术开发文档；`interfaces`：请求/响应/错误与接口说明 | 真实模型与最小闭环验收；可做临时验收页，不能铺开正式前端 |
| frontend：正式前端 | 通用前端技术栈手册 | `frontend_adaptation`：前端适配声明；`frontend_plan`：当前前端阶段开发文档 | 代表页面、响应式和真实业务链路验收 |
| deployment：上线 | 通用上线部署手册 | `deployment_plan`：含成本、耗时、权限、隔离、恢复、回滚的上线方案 | 必须先由用户在界面手动启动；验证通过再提交审核 |
| closeout：收尾 | 上线部署手册第七部分收尾 | `readme`：启动与验证方法；`closeout`：交付、维护、状态、撤销/降权凭据提醒 | 用户审核后完成 |

表中的通用手册文件分别是 `AI产品Vibe Coding通用技术栈手册.md`、`AI产品Vibe Coding通用前端技术栈手册.md`、`AI产品 Vibe Coding 通用上线部署手册.md`。技术文档按当前阶段逐步编写，不能在规划时伪称所有实现细节已验证。

## Agent 类产品：架构方案

先判断这次需求是不是 Agent 类产品。命中任意一条即算：

- 要完成交付就必须调用外部系统、API 或数据源；
- 存在需要审批、权限控制或不可逆的操作；
- 需要跨会话记忆、任务编排、子 Agent 或团队协作。

纯展示页、单次脚本、静态查询不算 Agent 产品：跳过本节，在 `technical` 里写一句「非 Agent 产品，不适用」，不要为了完整硬填七层。

蓝图第三节的八问已并入「需求规划规范」的十项清单，需求阶段不单独再问。

### technical：架构方案是技术阶段的完成条件

读 `references/agent-blueprint/BLUEPRINT.md` 第一至七节，在 `product/TECHNICAL.md` 里补齐下面六节。缺任何一节，技术阶段不算完成，不要提交审核：

1. **Harness 五要素**：工具 / 知识 / 观察 / 行动 / 权限，每项写具体内容，没有的写「无」。
2. **组件选型**：按第四节映射表选，只选需要的；写明选了哪些、放弃了哪些、为什么。每个组件都要能回答「没有它产品会怎样」，答不上来就删掉。
3. **七层架构图**：用 Mermaid `flowchart` 画交互 / 产品 / Agent 编排 / 模型 / 能力集成 / 数据 / 基础设施七层，每层标落地锚点，附一条贯穿各层的数据流说明。简单需求允许某层标「N/A」，不允许用一张随手画的数据流图代替。
4. **工具清单**：每个工具的名称、输入、输出、副作用、权限要求、归属层。
5. **系统提示词草案**：身份 + 规则 + 工具说明 + 知识目录。
6. **权限与降级**：哪些动作必须审批、哪些数据不能碰、工具失败 / 超时 / 越权时怎么处理。

需要单独留档时可以另写 `product/ARCHITECTURE.md`，但 `TECHNICAL.md` 必须自包含：审核人只看登记的四份文档，看不到散落在别处的方案。

### 硬约束：方案没确认，不写产品代码

`technical` 阶段经用户审核通过（`confirmed_version` 等于当前版本）之前，不创建产品代码、不搭脚手架、不跑代码生成。用户说「先做出来看看」也一样：先交方案，等确认。这不是额外流程，它就是技术阶段的验收条件；提前写代码属于跳阶段，开发阶段会因为缺少已确认版本而无法启动。

规划助手负责 requirements 与 technical。requirements 的读材料、十项清单、补全清单格式和关闭条件都在「需求规划规范」里，这里不重复。这一步的完成物是已提交审核的需求阶段，不是一段聊天说明。问完后先复述，用户在对话里回复「通过」才写文档并提交，回复「退回：原因」就修改。用户这句话会记成审核结果，模型不能自己调用审批。用户审核通过后才继续 technical。开发助手从 backend 开始，只执行当前允许的阶段；每次任务先执行 `check --version`。若提示等待审核，停在该处，请用户在这条对话里回复「通过」或「退回：原因」，不能修改数据库、模拟审批代替用户决定。不在对话界面插入面板。

```sh
python3 <script> --workspace <project> workflow-start --stage requirements --version <version>
# 写好当前阶段文件后，提交该阶段（下节说明 JSON 文件格式）。
python3 <script> --workspace <project> workflow-submit --stage requirements --version <version> --documents product/requirements-documents.json --checklist product/requirements-checklist.json
```

技术适配阶段必须将四份文档登记为同一版本，重新读取返回的版本号；若 PRD 与已批准需求快照完全一致，只保留需求审批，技术及后续阶段重新审核。

```sh
python3 <script> --workspace <project> spec --prd product/PRD.md --technical product/TECHNICAL.md --acceptance product/ACCEPTANCE.md --plan product/PLAN.md
python3 <script> --workspace <project> workflow-start --stage technical --version <新返回的版本>
```

旧版 `confirm` 不能批准六阶段项目。任何阶段都不提供 CLI 审批命令；必须由用户在对话里回复「通过」或「退回：原因」，应用据此记录，模型不能代批。通过后下一阶段为待开始，不会自动上线。退回会产生新轮次，旧轮次证据不能复用。阶段有多个子里程碑时，在当前阶段计划及证据中逐项验收；阶段获批后如需继续改动，先由用户重新打开该阶段。

## 实施、证据与提交

文档、截图、JSON、操作说明均放在当前项目内，使用相对路径，不使用越界符号链接。`--documents` 指向 JSON 对象：键为上表要求的文档键，值为文档相对路径，例如技术阶段：

```json
{"prd":"product/PRD.md","technical":"product/TECHNICAL.md","acceptance":"product/ACCEPTANCE.md","plan":"product/PLAN.md"}
```

`--checklist` 指向 JSON 数组，下面十个 id 各一次：`scope` 本阶段范围；`tests` 自动化测试；`model` 真实模型；`quality` 类型/Lint/构建；`secrets` 密钥排除；`persistence` 重启恢复；`responsive` 桌面/移动；`readme` 启动验收说明；`state` 状态更新；`evidence` 证据交付。每项 `result` 为 `yes`、`no` 或 `na`，不适用必须附非空 `reason`。只按实际观察填写，不能批量填 yes。任何 no 或未测项目不能提交为完成。

无代码阶段 requirements/technical 除 scope/state 外可说明不适用；backend 仅 quality/responsive 可说明无正式前端而不适用；frontend/deployment 全部须通过；closeout 除 scope/secrets/state 外可说明不适用。真实模型未配好就记 pending，不能以 mock 或其他产品结果替代。

```sh
python3 <script> --workspace <project> check --version <version>
python3 <script> --workspace <project> start --version <version>
# 仅实际执行并观察结果后登记；登记不会自动运行测试。
python3 <script> --workspace <project> record --version <version> --kind test --status passed --detail '<真实命令与通过数/总数>'
python3 <script> --workspace <project> record --version <version> --kind preview --status passed --detail '<访问地址与实际检查的操作>'
python3 <script> --workspace <project> record --version <version> --kind model --status pending --detail '<缺少配置或未测的具体原因>'
```

backend/frontend/deployment 提交前，当前版本、当前阶段、当前轮次的 test/preview/model 最新记录必须全部 passed，附真实详情与时间；交付关键页面或接口截图（PNG/JPEG/WebP）、用户可打开的地址或“去哪、点什么、看到什么算对”的操作说明、十项检查表。命令日志留供追查，不用大段日志替代用户验收材料。

```sh
python3 <script> --workspace <project> workflow-submit --stage backend --version <version> --documents product/backend-documents.json --checklist product/backend-checklist.json --screenshot docs/evidence/backend/result.png --instructions docs/evidence/backend/操作说明.md
```

所有登记文档会保存内容与校验值，审核/启动/派发任务时重新核查。修改已批准文档后，先在界面重新打开受影响阶段并重提；不要绕过旧审批失效提示。阶段/版本/轮次在任务派发时检查，等待审核时不派发新开发任务；这并不取代现有工具权限，也不构成对任意文件写入的隔离。

部署启动只允许用户在界面操作；公开发布、收费资源、支付、对外发消息仍需符合用户的具体授权，不能从阶段启动推导所有外部操作许可。收尾只提醒用户撤销凭据，不显示、代写或记录密钥。交付时说明实际访问方式、已验证内容、待验项；不能把计划、自动化测试或一次成功回答说成全链路已验收。
