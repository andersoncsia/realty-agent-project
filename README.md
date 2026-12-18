# Student Project | Anderson Realty

先用本仓库的 [Anderson Realty 练习资料](data/README.md) 完成 Class 05 的产品设计、工作流、系统架构和可交互原型。Class 06 沿用同一案例，把只读清单写成可运行的 Agent。

## Agent Copilot Demo

[`agent-copilot/`](agent-copilot/README.md) 是一个可运行的独立 Demo：AI 读取虚构的购房合同，经人逐项确认后生成截止日时间线。启动命令、操作步骤和截图见该目录的 README。所有数据均为虚构。

## Class 07

打开 [Class 07 RAG、Embedding 与 Memory 实验](docs/class07_lab.md)，用同一个案件完成六个 Demo 和独立验收。学生实验可完全离线运行。

## Class 06

在 Class 05 之后打开 [Class 06 只读 Agent 实验](docs/class06_lab.md)。按顺序完成盘点、清单工具，并在 [Prompt 03](class06_prompts/03_runtime.txt) 创建和验收双轮 Agent Loop。

## 开始

1. 打开 [Class 05 里程碑](docs/milestone.md)，填写项目、目标用户、问题、已知证据和未确认假设。
2. 依次填写 [PRD](docs/PRD.md)、[工作流](docs/workflow.md) 和 [架构](docs/architecture.md)。先确认首版范围和可验收的用户故事。
3. 在 `frontend/` 中实现一个贯穿核心用户故事的交互原型。完成后在本页记录启动命令、入口、操作步骤和截图位置。
4. 补齐 [接口契约](docs/contracts.md)、[验收计划](docs/eval_plan.md) 和 [工程任务](docs/backlog.md)。记录 [AI 协作日志](journal/ai-work-journal.md)，并按里程碑提交工程决策、验证证据和 Git diff。

`skills/`、`backend/`、`agents/`、`tools/` 和 `evals/` 可按项目技术栈扩展。练习数据保存在仓库根目录的 `data/`，与课堂 Prompt 的数据路径一致。
