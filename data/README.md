# Anderson Realty · Class 05 学生练习

你要为内部经纪团队设计一个预挂牌工作台。使用虚构案例 `CASE-DEMO-001`、阶段 `pre_listing`。从仓库根目录打开 Coding Agent，课堂 Prompt 中的 `data/...` 路径可直接使用。原型使用本地模拟数据。

## 输入资料

| 资料 | 用途 |
| --- | --- |
| [客户简报](../discovery/00_client_brief.md) | 理解用户、业务问题和待验证的试点假设 |
| [内部政策](agency_policy.md) | 查找权限、证据、营销事实和版本审批规则 |
| [批准清单](approved_checklist.md) 与 [文档索引](docs_index.csv) | 逐项核对文档库存、适用性和跟进状态 |
| [房产事实](property_facts.md) | 通过 `PF-*` 条目追查声明、核验状态和来源 |
| [工具契约草案](../design/tool_contracts.json) | 审查输入、输出、授权及保存与送审的交接 |

索引中的 `D*` 是文档编号。已收到的五份模拟文档可以按编号打开。

| 编号 | 模拟原文 |
| --- | --- |
| `D01` | [卖方问卷](documents/D01.md) |
| `D02` | [验房报告](inspection_report.md)。在报告内用 `INS-*` 定位原文证据 |
| `D03` | [卖方平面图摘录](documents/D03.md)。面积仍待核实 |
| `D04` | [HVAC 维护发票摘录](documents/D04.md) |
| `D09` | [经纪公司核验记录](documents/D09.md)。核验范围仅限卧室、浴室和住宅类型 |

`D05` 和 `D06` 是缺件，`D07` 的 HOA 适用性未知，`D08` 的签署状态待确认。这四项只有索引记录。

## 练习步骤

从仓库根目录打开 Coding Agent，按顺序复制以下学生版 Prompt。完成并核对当前产物后再开始下一步。第 01 步的盘点留在会话里；其余步骤的文档和原型分别保存在 `docs/` 和 `frontend/`。

| 步骤 | Prompt | 产物 |
| --- | --- | --- |
| 01 | [盘点证据](../class05_prompts/01_inspect.txt) | 会话中的只读盘点 |
| 02 | [编写 PRD](../class05_prompts/02_prd.txt) | `docs/PRD.md` |
| 03 | [设计工作流](../class05_prompts/03_workflow.txt) | `docs/workflow.md` |
| 04 | [编写 MVP 技术系统设计](../class05_prompts/04_architecture.txt) | `docs/architecture.md` · 组件、数据库 schema、API 与工具、同步／异步 |
| 05 | [实现交互原型](../class05_prompts/05_ui.txt) | `frontend/index.html` |
| 06 | [定义契约与 Eval](../class05_prompts/06_contracts.txt) · [INS-03 走查示例](../docs/eval_worked_example.md) | `docs/contracts.md`、`docs/eval_plan.md` |
| 07 | [审查并拆任务](../class05_prompts/07_backlog.txt) | `docs/review.md`、`docs/backlog.md` |

1. **盘点证据。** 先只读资料，分别记录确认事实、待确认事项和缺件。沿 `PF-02 → D03` 回查面积，再沿 `PF-01 → D09` 回查已核实属性。
2. **设计流程。** 使用仓库的 [Class 05 里程碑](../docs/milestone.md) 完成 PRD、工作流和[技术设计](../docs/architecture.md)。走查 D09 升版后哪条记录保留历史、API 如何告知待重审、旧决定如何被拒绝。
3. **做交互原型。** 在 `frontend/` 中用这些资料实现文档筛选、验房原文查看、营销草稿预览以及模拟退回。记录运行步骤。
4. **验收并拆任务。** 用工具契约草案和你的工作流完成契约、Eval 计划与 Backlog。记录需要澄清的定义，例如保存草稿是否触发正式送审，以及关联来源版本更新后如何重审。

先跑两条检查。打开 Missing 时只看到 `D05` 和 `D06`，Unknown 只看到 `D07`。预览营销草稿时，能够回查 `PF-01 / D09` 的三项已核实属性，`D03` 的面积保留在待核实项。将观察到的结果写入 [AI 协作日志](../journal/ai-work-journal.md)。
